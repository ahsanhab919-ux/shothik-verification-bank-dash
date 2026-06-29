import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const passkeyChallengesTable = pgTable("passkey_challenges", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  challenge: text("challenge").notNull(),
  credentialType: text("credential_type", { enum: ["customer", "officer"] }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PasskeyChallenge = typeof passkeyChallengesTable.$inferSelect;
