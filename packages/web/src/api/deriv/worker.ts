import { and, eq, lt } from "drizzle-orm";
import { db } from "../database";
import { derivRuns } from "../database/schema";
import { accounts, rec, txt, withSocket } from "./provider";
import { derivHealth, snapshot } from "./service";
import { loadSession } from "./session";

// A persistent Railway deployment monitors Deriv-native Demo runs even with
// every browser tab closed. It never starts or repeats purchases on recovery.
export function startDerivWorker() {
  if (!process.env.RAILWAY_ENVIRONMENT_ID) return;
  let inProgress = false;
  const work = async () => {
    if (inProgress) return;
    inProgress = true;
    try {
      const ready = await derivHealth();
      if (ready.state === "Offline") return;
      const now = Date.now();
      const pending = await db
        .select()
        .from(derivRuns)
        .where(and(eq(derivRuns.status, "tracking"), lt(derivRuns.checked, now - 26000)))
        .limit(25);
      await Promise.allSettled(
        pending.map(async (row) => {
          const lock = await db
            .update(derivRuns)
            .set({ checked: now })
            .where(
              and(
                eq(derivRuns.id, row.id),
                eq(derivRuns.status, "tracking"),
                eq(derivRuns.checked, row.checked),
              ),
            )
            .returning({ id: derivRuns.id });
          if (!lock.length) return;
          const owner = await loadSession(row.sessionKey);
          if (!owner) {
            await db
              .update(derivRuns)
              .set({ status: "authorization_expired" })
              .where(eq(derivRuns.id, row.id));
            console.warn("A Deriv run could not be reconciled because its authorization expired.");
            return;
          }
          const a = (await accounts(owner.token)).find(
            (a) => a.id === row.accountId && a.mode === "demo",
          );
          if (!a) return;
          const done = await withSocket(a, owner.token, async (send) => {
            const state = await snapshot(send);
            if (state.active === null) return false;
            if (!state.active.some((x) => x.id === row.id)) return true;
            const loss =
              state.balance != null &&
              state.realizedPnl != null &&
              -state.realizedPnl >=
                Math.min(state.balance, state.balance - state.realizedPnl) * 0.05;
            const failLimits =
              loss ||
              (state.open?.length ?? 0) > 3 ||
              (state.today ?? 0) >= row.maxContracts ||
              (state.realizedPnl ?? 0) * 100 >= row.targetCents;
            if (!failLimits && now < row.deadline) return false;
            const r = await send({ auto_stop: 1, run_id: row.id });
            return txt(rec(r.auto_stop).run_id) === row.id;
          });
          if (done)
            await db.update(derivRuns).set({ status: "stopped" }).where(eq(derivRuns.id, row.id));
        }),
      );
    } catch {
      console.warn("Deriv worker could not complete its reconciliation cycle.");
    } finally {
      inProgress = false;
    }
  };
  void work();
  setInterval(() => void work(), 30000);
}
