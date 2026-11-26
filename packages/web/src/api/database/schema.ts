import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const derivSessions = sqliteTable("deriv_sessions", {
  key: text("key").primaryKey(),
  encrypted: text("encrypted").notNull(),
  expires: integer("expires").notNull(),
});
export const derivOrders = sqliteTable("deriv_orders", {
  key: text("key").primaryKey(),
  account: text("account").notNull(),
  created: integer("created").notNull(),
  resultId: text("result_id"),
});

export const derivRuns = sqliteTable("deriv_runs", {
  id: text("id").primaryKey(),
  sessionKey: text("session_key").notNull(),
  accountId: text("account_id").notNull(),
  status: text("status").notNull(),
  since: integer("since").notNull(),
  deadline: integer("deadline").notNull(),
  targetCents: integer("target_cents").notNull(),
  maxContracts: integer("max_contracts").notNull(),
  checked: integer("checked").notNull(),
});
