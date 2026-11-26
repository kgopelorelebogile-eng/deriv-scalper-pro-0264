export type Mode = "demo" | "real";
export type Account = { id: string; mode: Mode; currency: string; balance: number | null };
export type Contract = {
  id: string;
  symbol: string;
  stake: number | null;
  profit: number | null;
  epoch: number | null;
};
export type Proposal = {
  id: string;
  ask: number;
  payout: number | null;
  spot: number | null;
  expiry: number | null;
  description: string | null;
};
export type QuoteInput = { symbol: string; stake: number; duration: number; kind: "CALL" | "PUT" };
export type Strategy = { id: string; name: string; description: string | null };
export const apiRoot = "https://api.derivws.com";
const socketRoot = "wss://api.derivws.com/trading/v1/options/ws/";

export const num = (value: unknown) =>
  (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
  Number.isFinite(Number(value))
    ? Number(value)
    : null;
export const txt = (value: unknown) => (typeof value === "string" ? value : "");
export function map<T>(data: unknown, f: (row: Record<string, unknown>) => T | null): T[] {
  return Array.isArray(data)
    ? data.flatMap((row) => {
        const x = row && typeof row === "object" ? f(row) : null;
        return x === null ? [] : [x];
      })
    : [];
}
export const rec = (o: unknown): Record<string, unknown> =>
  o && typeof o === "object" ? (o as Record<string, unknown>) : {};
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status = 502,
    public readonly rejected = false,
  ) {
    super(message);
  }
}
export async function rest(path: string, token: string, method = "GET") {
  const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: "application/json" });
  if (process.env.DERIV_APP_ID) headers.set("Deriv-App-ID", process.env.DERIV_APP_ID);
  const r = await fetch(`${apiRoot}${path}`, {
    method,
    headers,
    signal: AbortSignal.timeout(5500),
    redirect: "error",
  });
  const j = rec(await r.json().catch(() => null));
  if (!r.ok) {
    const item = rec(Array.isArray(j.errors) ? j.errors[0] : j.error);
    throw new ProviderError(
      [txt(item.code), txt(item.message)].filter(Boolean).join(": ") ||
        `Deriv returned HTTP ${r.status}.`,
      r.status,
    );
  }
  return j.data;
}
export async function accounts(token: string): Promise<Account[]> {
  const rows = await rest("/trading/v1/options/accounts", token);
  const list = Array.isArray(rows) ? rows : rec(rows).accounts;
  if (!Array.isArray(list)) throw new ProviderError("Deriv did not return an account list.");
  return map(list, (r) => {
    const id = txt(r.account_id) || txt(r.loginid);
    const mode = txt(r.account_type).toLowerCase();
    const currency = txt(r.currency);
    return id && /^[A-Z]{3}$/.test(currency) && (mode === "demo" || mode === "real")
      ? { id, mode, currency, balance: num(r.balance) }
      : null;
  });
}
export async function withSocket<T>(
  account: Account | null,
  token: string | null,
  fn: (send: (payload: Record<string, unknown>) => Promise<Record<string, unknown>>) => Promise<T>,
) {
  let url = `${socketRoot}public`;
  if (account) {
    const data = rec(
      await rest(
        `/trading/v1/options/accounts/${encodeURIComponent(account.id)}/otp`,
        token!,
        "POST",
      ),
    );
    const raw = txt(data.url);
    if (!raw) throw new ProviderError("Deriv did not return a WebSocket URL.");
    const u = new URL(raw);
    if (
      u.protocol !== "wss:" ||
      u.host !== "api.derivws.com" ||
      u.pathname !== `/trading/v1/options/ws/${account.mode}` ||
      !u.searchParams.get("otp")
    )
      throw new ProviderError("Deriv returned an unexpected WebSocket URL.");
    url = raw;
  }
  const socket = new WebSocket(url);
  let seq = 0;
  const pending = new Map<
    number,
    {
      resolve: (v: Record<string, unknown>) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const fail = () => {
    for (const [id, r] of pending) {
      clearTimeout(r.timer);
      r.reject(new ProviderError("Deriv WebSocket closed before confirming the request."));
      pending.delete(id);
    }
  };
  socket.addEventListener("close", fail);
  socket.addEventListener("error", fail);
  socket.addEventListener("message", (event) => {
    let x: Record<string, unknown>;
    try {
      x = rec(JSON.parse(String(event.data)));
    } catch {
      return;
    }
    const id = num(x.req_id);
    if (id === null) return;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    clearTimeout(p.timer);
    const e = rec(x.error);
    if (e.code || e.message)
      p.reject(
        new ProviderError([txt(e.code), txt(e.message)].filter(Boolean).join(": "), 502, true),
      );
    else p.resolve(x);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new ProviderError("Deriv WebSocket did not connect in time.")),
        5000,
      );
      socket.addEventListener(
        "open",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      socket.addEventListener(
        "error",
        () => {
          clearTimeout(timer);
          reject(new ProviderError("Deriv WebSocket could not connect."));
        },
        { once: true },
      );
    });
    return await fn(
      (payload) =>
        new Promise((resolve, reject) => {
          const req_id = ++seq;
          const timer = setTimeout(() => {
            pending.delete(req_id);
            reject(
              new ProviderError(
                "Deriv did not acknowledge the request. Check account activity before trying again.",
              ),
            );
          }, 5000);
          pending.set(req_id, { resolve, reject, timer });
          try {
            socket.send(JSON.stringify({ ...payload, req_id }));
          } catch {
            clearTimeout(timer);
            pending.delete(req_id);
            reject(new ProviderError("Deriv socket is not available."));
          }
        }),
    );
  } finally {
    socket.close();
  }
}
export type Send = Parameters<Parameters<typeof withSocket>[2]>[0];
export async function getQuote(send: Send, account: Account, order: QuoteInput): Promise<Proposal> {
  const response = await send({
    proposal: 1,
    amount: order.stake,
    basis: "stake",
    contract_type: order.kind,
    underlying_symbol: order.symbol,
    currency: account.currency,
    duration: order.duration,
    duration_unit: "s",
  });
  const p = rec(response.proposal);
  const id = txt(p.id);
  const ask = num(p.ask_price);
  if (!id || ask == null || ask <= 0)
    throw new ProviderError("Deriv did not return a usable proposal.");
  return {
    id,
    ask,
    payout: num(p.payout),
    spot: num(p.spot),
    expiry: num(p.date_expiry),
    description: txt(p.longcode) || null,
  };
}
export function contracts(data: unknown): Contract[] {
  return map(data, (r) => {
    const raw = r.contract_id,
      id = txt(raw) || (num(raw) === null ? "" : String(raw));
    if (!/^\d+$/.test(id)) return null;
    const stake = num(r.buy_price),
      sold = num(r.sell_price);
    return {
      id,
      symbol: txt(r.underlying_symbol) || txt(r.symbol),
      stake,
      profit: sold === null || stake === null ? null : sold - stake,
      epoch: num(r.purchase_time) || num(r.date_start),
    };
  });
}
export function strategies(raw: Record<string, unknown>): Strategy[] {
  const block = rec(raw.auto_list_strategies);
  return map(
    Array.isArray(raw.auto_list_strategies) ? raw.auto_list_strategies : block.strategies,
    (r) => {
      const id = txt(r.strategy_id) || txt(r.id);
      return /^\w{1,64}$/.test(id)
        ? {
            id,
            name: txt(r.display_name) || txt(r.name) || id,
            description: txt(r.description) || null,
          }
        : null;
    },
  );
}
