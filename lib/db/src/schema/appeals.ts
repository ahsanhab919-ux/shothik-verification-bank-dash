import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";

export const appealsTable = pgTable("appeals", {
  id: serial("id").primaryKey(),
  caseId: integer("case_id").notNull(),
  appealingOfficer: text("appealing_officer").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  reviewedBy: text("reviewed_by"),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type Appeal = typeof appealsTable.$inferSelect;
