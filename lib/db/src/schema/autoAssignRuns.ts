import { pgTable, serial, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

export const autoAssignRunsTable = pgTable("auto_assign_runs", {
  id: serial("id").primaryKey(),
  triggeredBy: text("triggered_by").notNull(),
  assignedCount: integer("assigned_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  assignments: jsonb("assignments").notNull().$type<{ caseId: number; officer: string; ruleName: string }[]>().default([]),
  skippedCases: jsonb("skipped_cases").notNull().$type<{ caseId: number; reason: string }[]>().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AutoAssignRun = typeof autoAssignRunsTable.$inferSelect;
