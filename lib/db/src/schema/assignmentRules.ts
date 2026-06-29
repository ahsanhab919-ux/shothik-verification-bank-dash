import { pgTable, serial, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";

export const assignmentRulesTable = pgTable("assignment_rules", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  conditionType: text("condition_type").notNull(),
  conditionValue: text("condition_value"),
  targetOfficer: text("target_officer"),
  priority: integer("priority").notNull().default(0),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AssignmentRule = typeof assignmentRulesTable.$inferSelect;
