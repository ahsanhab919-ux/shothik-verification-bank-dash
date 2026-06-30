import { Router, type IRouter, type Request } from "express";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { eq, sql } from "drizzle-orm";
import { db, passkeyCredentialsTable, sessionsTable } from "@workspace/db";
import { randomBytes } from "crypto";
import {
  storeChallenge,
  consumeChallenge,
  pruneExpiredChallenges,
} from "../lib/challengeStore";

const router: IRouter = Router();

const RP_NAME = process.env.RELYING_PARTY_NAME ?? "Shothik";
const RP_ID = process.env.RELYING_PARTY_ID ??
  (process.env.REPLIT_DEV_DOMAIN ?? "localhost");
const RP_ORIGIN = process.env.RELYING_PARTY_ORIGIN ??
  (process.env.REPLIT_DEV_DOMAIN
    ? `https://${process.env.REPLIT_DEV_DOMAIN}`
    : "http://localhost");

function base64urlToBuffer(s: string): Buffer {
  return Buffer.from(s, "base64url");
}

router.post("/auth/passkey/registration-options", async (req, res): Promise<void> => {
  const { credentialType, caseId, officerName, enrollmentSecret } = req.body as {
    credentialType: "customer" | "officer";
    caseId?: number;
    officerName?: string;
    enrollmentSecret?: string;
  };

  if (!credentialType || !["customer", "officer"].includes(credentialType)) {
    res.status(400).json({ error: "credentialType must be 'customer' or 'officer'" });
    return;
  }
  if (credentialType === "customer" && !caseId) {
    res.status(400).json({ error: "caseId required for customer registration" });
    return;
  }
  if (credentialType === "officer") {
    if (!officerName) {
      res.status(400).json({ error: "officerName required for officer registration" });
      return;
    }
    const OFFICER_ENROLLMENT_SECRET = process.env.OFFICER_ENROLLMENT_SECRET;
    if (OFFICER_ENROLLMENT_SECRET && enrollmentSecret !== OFFICER_ENROLLMENT_SECRET) {
      res.status(403).json({ error: "Invalid enrollment secret." });
      return;
    }
  }

  const userName = credentialType === "customer" ? `case_${caseId}` : officerName!;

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
  await storeChallenge(challengeKey, options.challenge, null);
  pruneExpiredChallenges().catch(() => undefined);

  req.log.info({ credentialType, userName }, "Passkey registration options generated");
  res.json(options);
});

router.post("/auth/passkey/verify-registration", async (req, res): Promise<void> => {
  const { response, credentialType, caseId, officerName, enrollmentSecret } = req.body as {
    response: Record<string, unknown>;
    credentialType: "customer" | "officer";
    caseId?: number;
    officerName?: string;
    enrollmentSecret?: string;
  };

  if (credentialType === "officer") {
    const OFFICER_ENROLLMENT_SECRET = process.env.OFFICER_ENROLLMENT_SECRET;
    if (OFFICER_ENROLLMENT_SECRET && enrollmentSecret !== OFFICER_ENROLLMENT_SECRET) {
      res.status(403).json({ error: "Invalid enrollment secret." });
      return;
    }
  }

  const challengeKey = credentialType === "customer"
    ? `reg_customer_${caseId}`
    : `reg_officer_${officerName}`;

  const challengeEntry = await consumeChallenge(challengeKey);
  if (!challengeEntry) {
    res.status(400).json({ error: "Challenge expired or not found. Please try again." });
    return;
  }
  const expectedChallenge = challengeEntry.challenge;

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

  if (!credentialType || !["customer", "officer"].includes(credentialType)) {
    res.status(400).json({ error: "credentialType must be 'customer' or 'officer'" });
    return;
  }

  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    userVerification: "required",
    allowCredentials: [],
  });

  const nonce = randomBytes(16).toString("hex");
  await storeChallenge(`auth_${nonce}`, options.challenge, credentialType);
  pruneExpiredChallenges().catch(() => undefined);

  req.log.info({ credentialType }, "Passkey authentication options generated");
  res.json({ ...options, _authNonce: nonce });
});

router.post("/auth/passkey/verify-authentication", async (req, res): Promise<void> => {
  const { response, _authNonce } = req.body as {
    response: Record<string, unknown>;
    _authNonce: string;
  };

  if (!_authNonce) {
    res.status(400).json({ error: "Missing auth nonce. Please start authentication again." });
    return;
  }

  const challengeEntry = await consumeChallenge(`auth_${_authNonce}`);
  if (!challengeEntry) {
    res.status(400).json({ error: "Challenge expired or invalid. Please try again." });
    return;
  }
  if (!challengeEntry.credentialType || !["customer", "officer"].includes(challengeEntry.credentialType)) {
    res.status(400).json({ error: "Invalid challenge entry." });
    return;
  }

  const credentialIdFromResponse = response.id as string;
  if (!credentialIdFromResponse) {
    res.status(400).json({ error: "Missing credential id in response" });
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

  if (storedCred.credentialType !== (challengeEntry.credentialType as string)) {
    req.log.warn(
      { expected: challengeEntry.credentialType, actual: storedCred.credentialType },
      "Credential type mismatch on authentication"
    );
    res.status(400).json({ error: "Credential type mismatch." });
    return;
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: response as unknown as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge: challengeEntry.challenge,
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

async function validateOfficerSession(req: Request): Promise<{ officerName: string } | null> {
  const token = req.headers["x-session-token"] as string | undefined;
  if (!token) return null;
  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.token, token));
  if (!session || session.expiresAt < new Date()) return null;
  const stepData = (session.stepData as Record<string, unknown>) ?? {};
  if (typeof stepData.officerName !== "string") return null;
  return { officerName: stepData.officerName };
}

router.get("/auth/passkey/credentials", async (req, res): Promise<void> => {
  const officer = await validateOfficerSession(req);
  if (!officer) {
    res.status(401).json({ error: "Unauthorized. A valid officer session token is required." });
    return;
  }

  const creds = await db
    .select()
    .from(passkeyCredentialsTable)
    .where(eq(passkeyCredentialsTable.credentialType, "officer"));

  res.json({
    credentials: creds.map((c) => ({
      id: c.id,
      officerName: c.officerName,
      credentialId: c.credentialId,
      createdAt: c.createdAt.toISOString(),
    })),
  });
});

router.delete("/auth/passkey/credentials/:id", async (req, res): Promise<void> => {
  const officer = await validateOfficerSession(req);
  if (!officer) {
    res.status(401).json({ error: "Unauthorized. A valid officer session token is required." });
    return;
  }

  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid credential ID." });
    return;
  }

  const [cred] = await db
    .select()
    .from(passkeyCredentialsTable)
    .where(eq(passkeyCredentialsTable.id, id));

  if (!cred || cred.credentialType !== "officer") {
    res.status(404).json({ error: "Officer credential not found." });
    return;
  }

  const officerCreds = await db
    .select()
    .from(passkeyCredentialsTable)
    .where(eq(passkeyCredentialsTable.officerName, cred.officerName!));

  if (officerCreds.length <= 1) {
    res.status(409).json({
      error: "Cannot revoke the last passkey for this officer. They would be permanently locked out.",
    });
    return;
  }

  await db.delete(passkeyCredentialsTable).where(eq(passkeyCredentialsTable.id, id));

  // Invalidate all active sessions for the officer whose credential was revoked.
  // This prevents a revoked officer from continuing to use an existing session token.
  if (cred.officerName) {
    await db
      .delete(sessionsTable)
      .where(sql`step_data->>'officerName' = ${cred.officerName}`);
  }

  req.log.info(
    { credentialDbId: id, targetOfficer: cred.officerName, revokedBy: officer.officerName },
    "Passkey credential revoked"
  );
  res.json({ deleted: true });
});

export default router;
