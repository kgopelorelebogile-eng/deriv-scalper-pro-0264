import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { base } from "../__core/app";
import { accounts, getQuote, ProviderError, withSocket } from "../deriv/provider";
import { oauthConfig, revoke, session } from "../deriv/session";
import {
  accountSnapshot,
  execute,
  executionReady,
  health,
  markets,
  nativeAutoEnabled,
  ticks,
} from "../deriv/service";

const mode = z.enum(["demo", "real"]);
const symbol = z.string().regex(/^[\w.-]{1,28}$/);
const quote = z.object({
  symbol,
  stake: z.number().finite().min(0.1).max(100000),
  duration: z.number().int().min(1).max(86400),
  kind: z.enum(["CALL", "PUT"]),
});
const protectedRPC = base.use(async ({ context, next }) => {
  const s = await session(context.headers);
  if (!s) throw new ORPCError("UNAUTHORIZED", { message: "Connect your Deriv account first." });
  return next({ context: { token: s.token, sessionKey: s.key, expires: s.expires } });
});
const write = protectedRPC.use(async ({ context, next }) => {
  if (context.headers.get("origin") !== oauthConfig()?.origin)
    throw new ORPCError("FORBIDDEN", {
      message: "The request did not originate from the registered terminal.",
    });
  return next();
});
async function provider<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ORPCError) throw e;
    if (e instanceof ProviderError)
      throw new ORPCError(e.status === 401 ? "UNAUTHORIZED" : "BAD_GATEWAY", {
        message: e.status === 401 ? "Deriv access expired. Sign out and connect again." : e.message,
      });
    throw new ORPCError("BAD_GATEWAY", {
      message: "The trading service did not confirm this request.",
    });
  }
}
async function select(token: string, mode: "demo" | "real") {
  const a = (await accounts(token)).find((a) => a.mode === mode);
  if (!a)
    throw new ORPCError("PRECONDITION_FAILED", {
      message: `No Deriv ${mode} options account was found.`,
    });
  return a;
}
export const terminal = {
  health: base.handler(health),
  session: base.handler(async ({ context }) => ({
    authenticated: Boolean(await session(context.headers)),
    oauthReady: Boolean(oauthConfig()),
    executionReady: executionReady(),
    nativeAutoEnabled: nativeAutoEnabled(),
  })),
  accounts: protectedRPC.handler(({ context }) => provider(() => accounts(context.token))),
  status: protectedRPC
    .input(z.object({ mode }))
    .handler(({ context, input }) =>
      provider(async () => accountSnapshot(await select(context.token, input.mode), context.token)),
    ),
  markets: protectedRPC.handler(() => provider(markets)),
  ticks: protectedRPC
    .input(z.object({ symbol }))
    .handler(({ input }) => provider(() => ticks(input.symbol))),
  proposal: protectedRPC.input(quote.extend({ mode })).handler(({ context, input }) =>
    provider(async () => {
      const a = await select(context.token, input.mode);
      return withSocket(a, context.token, (send) => getQuote(send, a, input));
    }),
  ),
  command: write
    .input(
      quote.extend({
        symbol: symbol.or(z.literal("")),
        mode,
        op: z.enum(["start", "stop", "pause", "resume", "buy", "sell", "auto"]),
        tradeMode: z.enum(["Normal", "Scalping", "Boom / Crash"]),
        contractId: z
          .string()
          .regex(/^\d{1,20}$/)
          .optional(),
        target: z.number().min(1).max(1e7),
        max: z.number().int().min(3).max(20),
        risk: z.number().min(0.5).max(2),
        strategy: z.string().regex(/^\w{0,64}$/),
        requestId: z.uuid(),
      }),
    )
    .handler(({ context, input }) =>
      provider(async () =>
        execute(await select(context.token, input.mode), context.token, input, {
          key: context.sessionKey,
          expires: context.expires,
        }),
      ),
    ),
  logout: write.handler(async ({ context }) =>
    provider(async () => {
      // Fail closed: do not discard the one session that can stop an authorized run.
      if (executionReady()) {
        const rows = await accounts(context.token);
        for (const a of rows.filter((x) => x.mode === "demo")) {
          const status = await accountSnapshot(a, context.token);
          if (!status.active)
            throw new ORPCError("PRECONDITION_FAILED", {
              message: "Could not verify run state. Sign-out did not stop any runs.",
            });
          if (status.runId)
            await execute(a, context.token, {
              op: "stop",
              symbol: "",
              stake: 1,
              duration: 60,
              kind: "CALL",
              tradeMode: "Normal",
              target: 500,
              max: 10,
              risk: 1,
              strategy: "",
              requestId: crypto.randomUUID(),
            });
        }
      }
      await revoke(context.headers);
      return { ok: true };
    }),
  ),
};
