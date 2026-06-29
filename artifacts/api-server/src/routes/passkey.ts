import { Router, type IRouter } from "express";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { eq } from "drizzle-orm";
import { db, passkeyCredentialsTable, sessionsTable } from "@workspace/db";
import { randomBytes } from "crypto";

const router: IRouter = Router();

const RP_NAME = process.env.RELYING_PARTY_NAME ?? "Shothik";
const RP_ID = process.env.RELYING_PARTY_ID ??
  (process.env.REPLIT_DEV_DOMAIN ?? "localhost");
const RP_ORIGIN = process.env.RELYING_PARTY_ORIGIN ??
  (process.env.REPLIT_DEV_DOMAIN
    ? `https://${process.env.REPLIT_DEV_DOMAIN}`
    : "http://localhost");

interface ChallengeEntry {
  challenge: string;
  expiresAt: Date;
}

const challengeStore = new Map<string, ChallengeEntry>();

function storeChallenge(key: string, challenge: string) {
  challengeStore.set(key, {
    challenge,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
}

function consumeChallenge(key: string): string | null {
  const entry = challengeStore.get(key);
  if (!entry) return null;
  challengeStore.delete(key);
  if (entry.expiresAt < new Date()) return null;
  return entry.challenge;
}

function credIdToBase64url(id: Uint8Array): string {
  return Buffer.from(id).toString("base64url");
}

function base64urlToBuffer(s: string): Buffer {
  return Buffer.from(s, "base64url");
}

router.post("/auth/passkey/registration-options", async (req, res): Promise<void> => {
  const { credentialType, caseId, officerName } = req.body as {
    credentialType: "customer" | "officer";
    caseId?: number;
    officerName?: string;
  };

  if (!credentialType || !["customer", "officer"].includes(credentialType)) {
    res.status(400).json({ error: "credentialType must be 'customer' or 'officer'" });
    return;
  }
  if (credentialType === "customer" && !caseId) {
    res.status(400).json({ error: "caseId required for customer registration" });
    return;
  }
  if (credentialType === "officer" && !officerName) {
    res.status(400).json({ error: "officerName required for officer registration" });
    return;
  }

  const userName = credentialType === "customer"
    ? `case_${caseId}`
    : officerName!;

  const existingCredentials = await db
    .select()
    .from(passkeyCredentialsTable)
    .where(
      credentialType === "customer"
        ? eq(passkeyCredentialsTable.caseId, caseId!)
        : eq(passkeyCredentialsTable.officerName, officerName!)
    );

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    userName,
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    excludeCredentials: existingCredentials.map((c) => ({
      id: c.credentialId,
      type: "public-key" as const,
    })),
  });

  const challengeKey = credentialType === "customer"
    ? `reg_customer_${caseId}`
    : `reg_officer_${officerName}`;
  storeChallenge(challengeKey, options.challenge);

  req.log.info({ credentialType, userName }, "Passkey registration options generated");
  res.json(options);
});

router.post("/auth/passkey/verify-registration", async (req, res): Promise<void> => {
  const { response, credentialType, caseId, officerName } = req.body as {
    response: Record<string, unknown>;
    credentialType: "customer" | "officer";
    caseId?: number;
    officerName?: string;
  };

  const challengeKey = credentialType === "customer"
    ? `reg_customer_${caseId}`
    : `reg_officer_${officerName}`;

  const expectedChallenge = consumeChallenge(challengeKey);
  if (!expectedChallenge) {
    res.status(400).json({ error: "Challenge expired or not found. Please try again." });
    return;
  }

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: response as unknown as Parameters<typeof verifyRegistrationResponse>[0]["response"],
      expectedChallenge,
      expectedOrigin: RP_ORIGIN,
      expectedRPID: RP_ID,
      requireUserVerification: true,
    });
  } catch (err) {
    req.log.warn({ err }, "Passkey registration verification failed");
    res.status(400).json({ error: "Verification failed" });
    return;
  }

  if (!verification.verified || !verification.registrationInfo) {
    res.status(400).json({ error: "Verification failed" });
    return;
  }

  const { credential } = verification.registrationInfo;
  const credIdStr = credential.id;
  const pubKeyStr = Buffer.from(credential.publicKey).toString("base64url");
  const counter = credential.counter;

  await db.insert(passkeyCredentialsTable).values({
    credentialId: credIdStr,
    publicKey: pubKeyStr,
    counter,
    credentialType,
    caseId: credentialType === "customer" ? caseId ?? null : null,
    officerName: credentialType === "officer" ? officerName ?? null : null,
  }).onConflictDoUpdate({
    target: passkeyCredentialsTable.credentialId,
    set: { publicKey: pubKeyStr, counter },
  });

  req.log.info({ credentialType, credIdStr }, "Passkey registered");
  res.json({ verified: true, credentialId: credIdStr });
});

router.post("/auth/passkey/authentication-options", async (req, res): Promise<void> => {
  const { credentialType } = req.body as { credentialType: "customer" | "officer" };

  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    userVerification: "required",
    allowCredentials: [],
  });

  const challengeKey = `auth_${credentialType}_${Date.now()}`;
  storeChallenge("latest_auth_challenge", options.challenge);

  req.log.info({ credentialType }, "Passkey authentication options generated");
  res.json({ ...options, _challengeKey: challengeKey });
});

router.post("/auth/passkey/verify-authentication", async (req, res): Promise<void> => {
  const { response } = req.body as { response: Record<string, unknown> };

  const credentialIdFromResponse = response.id as string;
  if (!credentialIdFromResponse) {
    res.status(400).json({ error: "Missing credential id in response" });
    return;
  }

  const expectedChallenge = consumeChallenge("latest_auth_challenge");
  if (!expectedChallenge) {
    res.status(400).json({ error: "Challenge expired. Please try again." });
    return;
  }

  const [storedCred] = await db
    .select()
    .from(passkeyCredentialsTable)
    .where(eq(passkeyCredentialsTable.credentialId, credentialIdFromResponse));

  if (!storedCred) {
    res.status(404).json({ error: "Credential not found. Please register first." });
    return;
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: response as unknown as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge,
      expectedOrigin: RP_ORIGIN,
      expectedRPID: RP_ID,
      requireUserVerification: true,
      credential: {
        id: storedCred.credentialId,
        publicKey: new Uint8Array(base64urlToBuffer(storedCred.publicKey)),
        counter: storedCred.counter,
      },
    });
  } catch (err) {
    req.log.warn({ err }, "Passkey authentication verification failed");
    res.status(400).json({ error: "Authentication verification failed" });
    return;
  }

  if (!verification.verified) {
    res.status(400).json({ error: "Authentication failed" });
    return;
  }

  await db
    .update(passkeyCredentialsTable)
    .set({ counter: verification.authenticationInfo.newCounter })
    .where(eq(passkeyCredentialsTable.id, storedCred.id));

  let sessionToken: string | null = null;
  if (storedCred.credentialType === "officer" && storedCred.officerName) {
    const token = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await db.insert(sessionsTable).values({
      token,
      caseId: null,
      currentStep: 0,
      stepData: { officerName: storedCred.officerName },
      expiresAt,
    });
    sessionToken = token;
  }

  req.log.info(
    { credentialType: storedCred.credentialType, credentialId: credentialIdFromResponse },
    "Passkey authentication verified"
  );

  res.json({
    verified: true,
    caseId: storedCred.caseId ?? null,
    officerName: storedCred.officerName ?? null,
    sessionToken,
  });
});

export default router;
