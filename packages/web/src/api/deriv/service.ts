import { and, eq, lt } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { db } from "../database";
import { derivOrders, derivRuns } from "../database/schema";
import {
  apiRoot,
  contracts,
  getQuote,
  map,
  num,
  ProviderError,
  rec,
  strategies,
  txt,
  withSocket,
  type Account,
  type QuoteInput,
  type Send,
} from "./provider";
import { digest } from "./session";

export const executionReady = () =>
  Boolean(process.env.RAILWAY_ENVIRONMENT_ID && process.env.DERIV_DEMO_EXECUTION === "enabled");
export const nativeAutoEnabled = () =>
  executionReady() && process.env.DERIV_NATIVE_AUTO_VERIFIED === "enabled";
const workerUrl = () => {
  try {
    const u = new URL(process.env.RAILWAY_URL || "");
    return u.protocol === "https:" && !u.username && !u.password ? u.origin : null;
  } catch {
    return null;
  }
};
let lastHealth: { time: number; state: "Online" | "Slow" | "Offline" } | null = null;
export async function derivHealth(force = false) {
  if (!force && lastHealth && Date.now() - lastHealth.time < 15000) return lastHealth;
  const start = Date.now();
  try {
    const r = await fetch(`${apiRoot}/v1/health`, {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    const ok = r.status === 200 && (await r.text()) === "OK";
    lastHealth = {
      time: Date.now(),
      state: ok ? (Date.now() - start > 2000 ? "Slow" : "Online") : "Offline",
    };
  } catch {
    lastHealth = { time: Date.now(), state: "Offline" };
  }
  return lastHealth;
}
export async function health() {
  const remote = workerUrl();
  const railwayCheck = async (): Promise<"Online" | "Offline" | "Not configured"> => {
    if (process.env.RAILWAY_ENVIRONMENT_ID) return "Online";
    if (!remote) return "Not configured";
    try {
      const r = await fetch(`${remote}/api/health`, {
        signal: AbortSignal.timeout(3500),
        redirect: "error",
      });
      const body = rec(await r.json());
      return r.ok && body.status === "ok" ? "Online" : "Offline";
    } catch {
      return "Offline";
    }
  };
  const [deriv, railway] = await Promise.all([derivHealth(), railwayCheck()]);
  return { deriv: deriv.state, railway, checked: deriv.time };
}
const startDay = () => Math.floor(Date.now() / 86400000) * 86400;
function runs(raw: Record<string, unknown>) {
  const rows = rec(raw.auto_list).runs;
  if (!Array.isArray(rows))
    throw new ProviderError("Deriv did not return a verifiable automation status.");
  return map(rows, (r) => {
    const id = txt(r.run_id),
      status = txt(r.status);
    return id && (status === "running" || status === "paused")
      ? { id, status, params: rec(r.strategy_parameters), start: num(r.start_time) }
      : null;
  });
}
export async function snapshot(send: Send) {
  const [portfolio, history, auto, balance] = await Promise.allSettled([
    send({ portfolio: 1 }),
    send({ profit_table: 1, limit: 100, sort: "DESC", description: 1 }),
    send({ auto_list: 1 }),
    send({ balance: 1 }),
  ]);
  const open =
    portfolio.status === "fulfilled" && Array.isArray(rec(portfolio.value.portfolio).contracts)
      ? contracts(rec(portfolio.value.portfolio).contracts)
      : null;
  const rows = history.status === "fulfilled" ? rec(history.value.profit_table).transactions : null;
  const settled = Array.isArray(rows) ? contracts(rows) : null;
  const active =
    auto.status === "fulfilled"
      ? (() => {
          try {
            return runs(auto.value);
          } catch {
            return null;
          }
        })()
      : null;
  const b = balance.status === "fulfilled" ? num(rec(balance.value.balance).balance) : null;
  const todays = settled?.filter((x) => x.epoch != null && x.epoch >= startDay());
  const known =
    !!todays &&
    !!settled &&
    settled.length < 100 &&
    settled.every((x) => x.profit != null && x.epoch != null);
  const pnl = known ? todays.reduce((total, x) => total + (x.profit ?? 0), 0) : null;
  const wins = todays?.filter((x) => (x.profit ?? 0) > 0).length;
  return {
    open,
    history: settled,
    active,
    balance: b,
    realizedPnl: pnl,
    today:
      known && open
        ? todays.length + open.filter((x) => x.epoch != null && x.epoch >= startDay()).length
        : null,
    winRate: known && todays.length && wins != null ? (wins / todays.length) * 100 : null,
  };
}
export async function accountSnapshot(a: Account, token: string) {
  const x = await withSocket(a, token, snapshot);
  return {
    ...a,
    ...x,
    balance: x.balance ?? a.balance,
    runId: x.active?.[0]?.id ?? null,
    runStatus: x.active?.[0]?.status ?? null,
  };
}
export async function markets() {
  return withSocket(null, null, async (send) => {
    const [a, b] = await Promise.allSettled([
      send({ active_symbols: "brief" }),
      send({ auto_list_strategies: 1 }),
    ]);
    if (a.status === "rejected") throw a.reason;
    return {
      symbols: map(a.value.active_symbols, (r) => {
        const code = txt(r.underlying_symbol) || txt(r.symbol);
        return code
          ? {
              code,
              name: txt(r.underlying_symbol_name) || txt(r.display_name) || code,
              market: txt(r.market),
              open: num(r.exchange_is_open) === 1 && num(r.is_trading_suspended) !== 1,
            }
          : null;
      }),
      strategies: b.status === "fulfilled" ? strategies(b.value) : [],
    };
  });
}
export async function ticks(symbol: string) {
  return withSocket(null, null, async (send) => {
    const v = rec(
      (await send({ ticks_history: symbol, end: "latest", count: 60, style: "ticks" })).history,
    );
    if (!Array.isArray(v.prices) || !Array.isArray(v.times))
      throw new ProviderError("Deriv did not return tick history.");
    const times = v.times;
    return v.prices.flatMap((p, i) => {
      const price = num(p),
        epoch = num(times[i]);
      return price === null || epoch === null ? [] : [{ price, epoch }];
    });
  });
}

type Execute = QuoteInput & {
  op: "start" | "stop" | "pause" | "resume" | "buy" | "sell" | "auto";
  tradeMode: string;
  contractId?: string;
  target: number;
  max: number;
  risk: number;
  strategy: string;
  requestId: string;
};
const blocked = (message: string) => new ORPCError("PRECONDITION_FAILED", { message });
function activeGuard(data: Awaited<ReturnType<typeof snapshot>>, o: Execute) {
  if (
    data.open == null ||
    data.active == null ||
    data.today == null ||
    data.realizedPnl == null ||
    data.balance == null
  )
    throw blocked("Risk checks could not reconcile account data; no order was sent.");
  if (data.active.length)
    throw blocked("Stop the current automated run before placing another order.");
  if (data.open.length >= 3 || data.today >= o.max)
    throw blocked("An open-contract or daily trade limit was reached.");
  const lossGuard = Math.min(data.balance, data.balance - data.realizedPnl) * 0.05;
  if (lossGuard <= 0 || data.realizedPnl <= -lossGuard || data.realizedPnl >= o.target)
    throw blocked("The daily loss limit or configured target was reached.");
  const openStake = data.open.reduce((sum, c) => sum + (c.stake ?? Infinity), 0);
  if (
    !data.open.every((x) => x.epoch != null) ||
    o.stake > data.balance * Math.min(0.05, o.risk / 100) ||
    o.stake + openStake > data.balance ||
    -data.realizedPnl + openStake + o.stake > lossGuard
  )
    throw blocked("This stake exceeds the current risk allowance.");
  if (o.tradeMode !== "Normal") throw blocked("Specialized execution modes are not enabled.");
  return { lossGuard, openStake };
}
export async function execute(
  a: Account,
  token: string,
  o: Execute,
  owner?: { key: string; expires: number },
) {
  if (a.mode !== "demo") throw blocked("Real-money execution is disabled.");
  if (!executionReady())
    throw blocked("Trading is disabled until this backend is deployed and enabled on Railway.");
  if ((await derivHealth(true)).state === "Offline")
    throw blocked("Deriv is offline; no command was sent.");
  const now = Date.now(),
    account = digest(a.id),
    lock = `lock_${account}`,
    order = `order_${account}_${o.requestId}`;
  await db
    .delete(derivOrders)
    .where(and(eq(derivOrders.key, lock), lt(derivOrders.created, now - 120000)));
  const lease = await db
    .insert(derivOrders)
    .values({ key: lock, account, created: now })
    .onConflictDoNothing()
    .returning({ key: derivOrders.key });
  if (!lease.length) throw blocked("An earlier command is still being checked.");
  try {
    return await withSocket(a, token, async (send) => {
      const data = await snapshot(send);
      const previous = await db.select().from(derivOrders).where(eq(derivOrders.account, account));
      if (o.op === "pause" || o.op === "resume" || o.op === "stop") {
        const owned = data.active?.filter((r) =>
          previous.some((p) => p.key.startsWith("order_") && p.resultId === `run:${r.id}`),
        );
        if (!owned?.length) throw blocked("Deriv did not confirm an app-owned active run.");
        if (o.op === "resume") {
          const run = owned.find((x) => x.status === "paused");
          if (
            !run ||
            !nativeAutoEnabled() ||
            run.start == null ||
            run.start < startDay() ||
            data.open == null ||
            data.balance == null ||
            data.realizedPnl == null ||
            data.today == null ||
            data.active!.length !== 1
          )
            throw blocked("The paused run cannot be safely reconciled.");
          const remaining = num(run.params.max_contracts),
            stake = num(run.params.max_stake);
          const openStake = data.open.reduce((sum, c) => sum + (c.stake ?? Infinity), 0);
          const budget =
            Math.min(data.balance, data.balance - data.realizedPnl) * 0.05 +
            data.realizedPnl -
            openStake;
          if (
            remaining == null ||
            stake == null ||
            remaining + data.open.length > 3 ||
            remaining + data.today > o.max ||
            stake * remaining >= budget ||
            stake > (data.balance * o.risk) / 100 ||
            data.realizedPnl >= o.target
          )
            throw blocked("The original run limits no longer fit the current risk allowance.");
          const reply = await send({ auto_resume: 1, run_id: run.id });
          if (txt(rec(reply.auto_resume).run_id) !== run.id)
            throw new ProviderError("Deriv did not confirm the resumed run.");
          return { message: "Deriv confirmed the run resumed." };
        }
        const verb = `auto_${o.op}`;
        for (const run of owned) {
          const reply = await send({ [verb]: 1, run_id: run.id });
          if (txt(rec(reply[verb]).run_id) !== run.id)
            throw new ProviderError("Deriv did not confirm the run state.");
        }
        return {
          message:
            o.op === "stop"
              ? "Deriv confirmed stop. Open contracts remain open."
              : "Deriv confirmed the run is paused.",
        };
      }
      if (o.op === "sell") {
        if (
          !o.contractId ||
          !data.open?.some((c) => c.id === o.contractId) ||
          !Number.isSafeInteger(Number(o.contractId))
        )
          throw blocked("Deriv did not report this as an open contract.");
        const sell = rec((await send({ sell: Number(o.contractId), price: 0 })).sell);
        if (num(sell.sold_for) == null)
          throw new ProviderError(
            "Deriv did not confirm the sale. Reconcile the contract before retrying.",
          );
        return { message: `Deriv confirmed close of contract ${o.contractId}.` };
      }
      const guard = activeGuard(data, o);
      if (previous.some((r) => r.key.startsWith("order_") && r.resultId === null))
        throw blocked(
          "An earlier order has an uncertain result. Reconcile it before sending another order.",
        );
      if (o.op === "auto") {
        if (!nativeAutoEnabled() || !owner || owner.expires - Date.now() < 600000)
          throw blocked("The worker or OAuth session is not ready for background execution.");
        if ((startDay() + 86400) * 1000 - Date.now() < 600000)
          throw blocked("Wait for the next UTC trading day before starting automation.");
        const list = rec((await send({ auto_list_strategies: 1 })).auto_list_strategies).strategies;
        const s = Array.isArray(list)
          ? list.map(rec).find((v) => v.strategy_id === o.strategy)
          : undefined;
        const allowed = s?.supported_contract_types;
        if (!s || !Array.isArray(allowed) || !allowed.includes(o.kind))
          throw blocked("This strategy/contract combination was not offered by Deriv.");
        const schema = rec(s.parameters),
          params = rec(schema.properties);
        const keys = [
          "initial_stake",
          "max_stake",
          "stop_loss",
          "take_profit",
          "max_contracts",
          "unit",
        ];
        if (
          !["initial_stake", "max_stake", "stop_loss", "take_profit"].every(
            (k) => rec(params[k]).type === "string",
          ) ||
          rec(params.max_contracts).type !== "integer" ||
          !Array.isArray(schema.required) ||
          !schema.required.every((k) => typeof k === "string" && keys.includes(k))
        )
          throw blocked(
            "Deriv has not advertised all required controls for this strategy. No run was started.",
          );
        const p = await getQuote(send, a, o);
        const budget = guard.lossGuard + (data.realizedPnl ?? 0) - guard.openStake;
        // Cap worst-case total exposure even if every contract opened at once.
        const cap = Math.min(
          o.max - (data.today ?? 0),
          3 - (data.open?.length ?? 0),
          Math.ceil(budget / o.stake) - 1,
        );
        if (p.ask > o.stake || cap < 1)
          throw blocked("Proposal exceeds the remaining risk budget.");
        const settings: Record<string, string | number> = {
          initial_stake: String(o.stake),
          max_contracts: cap,
          max_stake: String(o.stake),
          stop_loss: String(Math.floor(budget * 100) / 100),
          take_profit: String(o.target - (data.realizedPnl ?? 0)),
        };
        if (schema.required.includes("unit")) {
          if (rec(params.unit).type !== "string")
            throw blocked("The trading strategy returned an incompatible unit requirement.");
          settings.unit = String(o.stake);
        }
        await reserve(order, account, now);
        const r = rec(
          (
            await submit(
              send,
              {
                auto_start: 1,
                strategy_id: o.strategy,
                strategy_parameters: settings,
                contract_template: {
                  amount: o.stake,
                  basis: "stake",
                  contract_type: o.kind,
                  underlying_symbol: o.symbol,
                  currency: a.currency,
                  duration: o.duration,
                  duration_unit: "s",
                },
              },
              order,
            )
          ).auto_start,
        );
        const id = txt(r.run_id);
        if (!id) throw new ProviderError("Deriv did not confirm a run ID.");
        try {
          await db.batch([
            db
              .update(derivOrders)
              .set({ resultId: `run:${id}` })
              .where(eq(derivOrders.key, order)),
            db
              .insert(derivRuns)
              .values({
                id,
                sessionKey: owner.key,
                accountId: a.id,
                status: "tracking",
                since: now,
                deadline: Math.min(owner.expires - 180000, (startDay() + 86400) * 1000 - 120000),
                targetCents: Math.round(o.target * 100),
                maxContracts: o.max,
                checked: now,
              }),
          ]);
        } catch {
          await send({ auto_stop: 1, run_id: id }).catch(() => null);
          throw new ProviderError(
            "Deriv started the run but tracking could not be saved. Verify the run in Deriv immediately.",
          );
        }
        return { message: `Deriv confirmed run ${id}.` };
      }
      await reserve(order, account, now);
      let p: Awaited<ReturnType<typeof getQuote>>;
      try {
        p = await getQuote(send, a, o);
        if (p.ask > o.stake) throw blocked("The live ask price exceeds your configured stake.");
      } catch (error) {
        await db.delete(derivOrders).where(eq(derivOrders.key, order));
        throw error;
      }
      const bought = rec((await submit(send, { buy: p.id, price: p.ask }, order)).buy),
        id = txt(bought.contract_id) || String(num(bought.contract_id) ?? "");
      if (!/^\d+$/.test(id))
        throw new ProviderError(
          "Deriv did not confirm a contract ID. Reconcile the account before retrying.",
        );
      await record(order, id);
      return { message: `Deriv confirmed contract ${id}.` };
    });
  } finally {
    await db
      .delete(derivOrders)
      .where(and(eq(derivOrders.key, lock), eq(derivOrders.created, now)));
  }
}
async function reserve(key: string, account: string, created: number) {
  const saved = await db
    .insert(derivOrders)
    .values({ key, account, created })
    .onConflictDoNothing()
    .returning({ key: derivOrders.key });
  if (!saved.length) throw blocked("This command has already been recorded.");
}
async function record(key: string, resultId: string) {
  await db.update(derivOrders).set({ resultId }).where(eq(derivOrders.key, key));
}

async function submit(send: Send, payload: Record<string, unknown>, key: string) {
  try {
    return await send(payload);
  } catch (error) {
    if (error instanceof ProviderError && error.rejected)
      await db.delete(derivOrders).where(eq(derivOrders.key, key));
    throw error;
  }
}
