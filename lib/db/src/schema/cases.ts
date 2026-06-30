import { pgTable, serial, text, integer, jsonb, timestamp, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const AgentNoteSchema = z.object({
  agent: z.string().min(1),
  timestamp: z.string().min(1),
  severity: z.enum(["info", "warning", "error"]),
  message: z.string().min(1),
});

export const AgentNotesArraySchema = z.array(AgentNoteSchema);

export const casesTable = pgTable("cases", {
  id: serial("id").primaryKey(),
  applicantName: text("applicant_name").notNull(),
  nidNumber: text("nid_number").notNull(),
  claimedAddress: text("claimed_address").notNull(),
  loanAmount: integer("loan_amount").notNull(),
  status: text("status").notNull().default("pending"),
  trustScore: integer("trust_score").notNull().default(0),
  layerScores: jsonb("layer_scores").notNull().default({}),
  fallbacks: text("fallbacks").array().notNull().default([]),
  agentNotes: jsonb("agent_notes").notNull().default([]),
  assignedOfficer: text("assigned_officer"),
  gpsLat: real("gps_lat"),
  gpsLng: real("gps_lng"),
  gpsAccuracy: real("gps_accuracy"),
  premisesPhotoUrl: text("premises_photo_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertCaseSchema = createInsertSchema(casesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCase = z.infer<typeof insertCaseSchema>;
export type Case = typeof casesTable.$inferSelect;
