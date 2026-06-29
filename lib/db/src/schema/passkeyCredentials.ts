import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";

export const passkeyCredentialsTable = pgTable("passkey_credentials", {
  id: serial("id").primaryKey(),
  credentialId: text("credential_id").notNull().unique(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  credentialType: text("credential_type").notNull(),
  caseId: integer("case_id"),
  officerName: text("officer_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PasskeyCredential = typeof passkeyCredentialsTable.$inferSelect;
