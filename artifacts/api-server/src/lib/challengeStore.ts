import { eq, lt } from "drizzle-orm";
import { db, passkeyChallengesTable } from "@workspace/db";

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export async function storeChallenge(
  key: string,
  challenge: string,
  credentialType: "customer" | "officer" | null,
): Promise<void> {
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
  await db
    .insert(passkeyChallengesTable)
    .values({ key, challenge, credentialType, expiresAt })
    .onConflictDoUpdate({
      target: passkeyChallengesTable.key,
      set: { challenge, credentialType, expiresAt },
    });
}

export async function consumeChallenge(
  key: string,
): Promise<{ challenge: string; credentialType: string | null } | null> {
  const [entry] = await db
    .select()
    .from(passkeyChallengesTable)
    .where(eq(passkeyChallengesTable.key, key));

  if (!entry) return null;

  await db
    .delete(passkeyChallengesTable)
    .where(eq(passkeyChallengesTable.key, key));

  if (entry.expiresAt < new Date()) return null;
  return { challenge: entry.challenge, credentialType: entry.credentialType };
}

export async function pruneExpiredChallenges(): Promise<void> {
  await db
    .delete(passkeyChallengesTable)
    .where(lt(passkeyChallengesTable.expiresAt, new Date()));
}
