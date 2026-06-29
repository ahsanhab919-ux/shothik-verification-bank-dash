import { pgTable, serial, text, integer, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { casesTable } from "./cases";

export const passkeyCredentialTypeEnum = pgEnum("passkey_credential_type", [
  "customer",
  "officer",
]);

export const passkeyCredentialsTable = pgTable("passkey_credentials", {
  id: serial("id").primaryKey(),
  credentialId: text("credential_id").notNull().unique(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  credentialType: passkeyCredentialTypeEnum("credential_type").notNull(),
  caseId: integer("case_id").references(() => casesTable.id, { onDelete: "cascade" }),
  officerName: text("officer_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PasskeyCredential = typeof passkeyCredentialsTable.$inferSelect;
