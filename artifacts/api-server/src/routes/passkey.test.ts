import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";

const {
  mockInsert,
  mockSelect,
  mockDelete,
  mockUpdate,
  challengeMap,
  mockStoreChallenge,
  mockConsumeChallenge,
  mockPruneExpiredChallenges,
  mockGenerateRegistrationOptions,
  mockVerifyRegistrationResponse,
  mockGenerateAuthenticationOptions,
  mockVerifyAuthenticationResponse,
} = vi.hoisted(() => {
  const challengeMap = new Map<
    string,
    { challenge: string; credentialType: string | null }
  >();

  const mockInsert = vi.fn();
  const mockSelect = vi.fn();
  const mockDelete = vi.fn();
  const mockUpdate = vi.fn();

  const mockStoreChallenge = vi.fn(
    async (key: string, challenge: string, credentialType: string | null) => {
      challengeMap.set(key, { challenge, credentialType });
    },
  );
  const mockConsumeChallenge = vi.fn(async (key: string) => {
    const entry = challengeMap.get(key);
    if (!entry) return null;
    challengeMap.delete(key);
    return entry;
  });
  const mockPruneExpiredChallenges = vi.fn().mockResolvedValue(undefined);

  const mockGenerateRegistrationOptions = vi.fn().mockResolvedValue({
    challenge: "mock-reg-challenge",
    rp: { name: "Shothik", id: "localhost" },
    user: { id: "user-id", name: "test", displayName: "test" },
    pubKeyCredParams: [],
    timeout: 60000,
    excludeCredentials: [],
    authenticatorSelection: {},
    attestation: "none",
  });
  const mockVerifyRegistrationResponse = vi.fn();
  const mockGenerateAuthenticationOptions = vi.fn().mockResolvedValue({
    challenge: "mock-auth-challenge",
    rpId: "localhost",
    allowCredentials: [],
    userVerification: "required",
    timeout: 60000,
  });
  const mockVerifyAuthenticationResponse = vi.fn();

  return {
    mockInsert,
    mockSelect,
    mockDelete,
    mockUpdate,
    challengeMap,
    mockStoreChallenge,
    mockConsumeChallenge,
    mockPruneExpiredChallenges,
    mockGenerateRegistrationOptions,
    mockVerifyRegistrationResponse,
    mockGenerateAuthenticationOptions,
    mockVerifyAuthenticationResponse,
  };
});

vi.mock("@simplewebauthn/server", () => ({
  generateRegistrationOptions: mockGenerateRegistrationOptions,
  verifyRegistrationResponse: mockVerifyRegistrationResponse,
  generateAuthenticationOptions: mockGenerateAuthenticationOptions,
  verifyAuthenticationResponse: mockVerifyAuthenticationResponse,
}));

vi.mock("@workspace/db", () => ({
  db: {
    insert: mockInsert,
    select: mockSelect,
    delete: mockDelete,
    update: mockUpdate,
  },
  passkeyCredentialsTable: {
    credentialId: "cred_id",
    id: "id",
    officerName: "officer_name",
    credentialType: "credential_type",
  },
  passkeyChallengesTable: { key: "key", expiresAt: "expires_at" },
  sessionsTable: { token: "token" },
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((col: unknown, val: unknown) => ({ col, val, op: "eq" })),
  lt: vi.fn((col: unknown, val: unknown) => ({ col, val, op: "lt" })),
  sql: vi.fn(),
}));

vi.mock("../lib/challengeStore.js", () => ({
  CHALLENGE_TTL_MS: 300_000,
  storeChallenge: mockStoreChallenge,
  consumeChallenge: mockConsumeChallenge,
  pruneExpiredChallenges: mockPruneExpiredChallenges,
}));

import { buildApp } from "../test-utils/app.js";

function makeSelectReturning(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(rows),
    }),
  };
}

function makeInsertOk() {
  return {
    values: vi.fn().mockReturnValue({
      onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
    }),
  };
}

function makeDeleteOk() {
  return { where: vi.fn().mockResolvedValue(undefined) };
}

function makeUpdateOk(returnSet?: ReturnType<typeof vi.fn>) {
  const setFn = returnSet ?? vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
  return { set: setFn };
}

describe("POST /api/auth/passkey/registration-options", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    challengeMap.clear();
    vi.clearAllMocks();

    mockInsert.mockReturnValue(makeInsertOk());
    mockSelect.mockReturnValue(makeSelectReturning([]));
    mockDelete.mockReturnValue(makeDeleteOk());

    mockGenerateRegistrationOptions.mockResolvedValue({
      challenge: "mock-reg-challenge",
      rp: { name: "Shothik", id: "localhost" },
      user: { id: "user-id", name: "test", displayName: "test" },
      pubKeyCredParams: [],
      timeout: 60000,
      excludeCredentials: [],
      authenticatorSelection: {},
      attestation: "none",
    });

    mockStoreChallenge.mockImplementation(
      async (key: string, challenge: string, credentialType: string | null) => {
        challengeMap.set(key, { challenge, credentialType });
      },
    );

    app = buildApp();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when credentialType is missing", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/credentialType/i);
  });

  it("returns 400 when credentialType is invalid", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({ credentialType: "admin" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/credentialType/i);
  });

  it("returns 400 when customer registration is missing caseId", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({ credentialType: "customer" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/caseId/i);
  });

  it("returns 400 when officer registration is missing officerName", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({ credentialType: "officer" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/officerName/i);
  });

  it("returns 403 when enrollment secret is wrong", async () => {
    const original = process.env.OFFICER_ENROLLMENT_SECRET;
    process.env.OFFICER_ENROLLMENT_SECRET = "correct-secret";

    try {
      const res = await request(app)
        .post("/api/auth/passkey/registration-options")
        .send({
          credentialType: "officer",
          officerName: "alice",
          enrollmentSecret: "wrong-secret",
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/enrollment secret/i);
    } finally {
      if (original === undefined) {
        delete process.env.OFFICER_ENROLLMENT_SECRET;
      } else {
        process.env.OFFICER_ENROLLMENT_SECRET = original;
      }
    }
  });

  it("returns 200 for officer registration when enrollment secret env var is not set", async () => {
    const original = process.env.OFFICER_ENROLLMENT_SECRET;
    delete process.env.OFFICER_ENROLLMENT_SECRET;

    try {
      const res = await request(app)
        .post("/api/auth/passkey/registration-options")
        .send({ credentialType: "officer", officerName: "alice" });

      expect(res.status).toBe(200);
      expect(res.body.challenge).toBeDefined();
    } finally {
      if (original !== undefined) {
        process.env.OFFICER_ENROLLMENT_SECRET = original;
      }
    }
  });

  it("returns 200 for valid customer registration and stores challenge", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({ credentialType: "customer", caseId: 42 });

    expect(res.status).toBe(200);
    expect(res.body.challenge).toBeDefined();
    expect(mockStoreChallenge).toHaveBeenCalledWith(
      "reg_customer_42",
      "mock-reg-challenge",
      null,
    );
  });

  it("returns 200 for valid officer registration with correct enrollment secret", async () => {
    const original = process.env.OFFICER_ENROLLMENT_SECRET;
    process.env.OFFICER_ENROLLMENT_SECRET = "secret123";

    try {
      const res = await request(app)
        .post("/api/auth/passkey/registration-options")
        .send({
          credentialType: "officer",
          officerName: "bob",
          enrollmentSecret: "secret123",
        });

      expect(res.status).toBe(200);
      expect(mockStoreChallenge).toHaveBeenCalledWith(
        "reg_officer_bob",
        "mock-reg-challenge",
        null,
      );
    } finally {
      if (original === undefined) {
        delete process.env.OFFICER_ENROLLMENT_SECRET;
      } else {
        process.env.OFFICER_ENROLLMENT_SECRET = original;
      }
    }
  });
});

describe("POST /api/auth/passkey/authentication-options", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    challengeMap.clear();
    vi.clearAllMocks();

    mockGenerateAuthenticationOptions.mockResolvedValue({
      challenge: "mock-auth-challenge",
      rpId: "localhost",
      allowCredentials: [],
      userVerification: "required",
      timeout: 60000,
    });

    mockStoreChallenge.mockImplementation(
      async (key: string, challenge: string, credentialType: string | null) => {
        challengeMap.set(key, { challenge, credentialType });
      },
    );

    app = buildApp();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when credentialType is missing", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/credentialType/i);
  });

  it("returns 400 when credentialType is invalid", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({ credentialType: "superuser" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/credentialType/i);
  });

  it("returns 200 and includes _authNonce for valid customer request", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({ credentialType: "customer" });

    expect(res.status).toBe(200);
    expect(res.body._authNonce).toBeDefined();
    expect(typeof res.body._authNonce).toBe("string");
    expect(res.body._authNonce.length).toBeGreaterThan(0);
  });

  it("returns 200 and includes _authNonce for valid officer request", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({ credentialType: "officer" });

    expect(res.status).toBe(200);
    expect(res.body._authNonce).toBeDefined();
    expect(res.body.challenge).toBe("mock-auth-challenge");
  });

  it("stores the challenge with the correct credentialType", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({ credentialType: "officer" });

    expect(res.status).toBe(200);
    const nonce = res.body._authNonce as string;
    expect(mockStoreChallenge).toHaveBeenCalledWith(
      `auth_${nonce}`,
      "mock-auth-challenge",
      "officer",
    );
  });
});

function makeSessionSelectReturning(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(rows),
    }),
  };
}

const VALID_SESSION = {
  id: 1,
  token: "valid-token",
  stepData: { officerName: "alice" },
  expiresAt: new Date(Date.now() + 3_600_000),
};

describe("GET /api/auth/passkey/credentials", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when no x-session-token header is provided", async () => {
    const res = await request(app).get("/api/auth/passkey/credentials");
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/unauthorized/i);
  });

  it("returns 401 when session token is not found in DB", async () => {
    mockSelect.mockReturnValueOnce(makeSessionSelectReturning([]));

    const res = await request(app)
      .get("/api/auth/passkey/credentials")
      .set("x-session-token", "bad-token");

    expect(res.status).toBe(401);
  });

  it("returns 401 when session is expired", async () => {
    mockSelect.mockReturnValueOnce(
      makeSessionSelectReturning([{ ...VALID_SESSION, expiresAt: new Date(Date.now() - 1000) }])
    );

    const res = await request(app)
      .get("/api/auth/passkey/credentials")
      .set("x-session-token", "expired-token");

    expect(res.status).toBe(401);
  });

  it("returns 200 with credentials list on valid session", async () => {
    mockSelect
      .mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]))
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          {
            id: 1,
            credentialId: "cred-abc",
            officerName: "alice",
            credentialType: "officer",
            createdAt: new Date("2024-01-15T10:00:00Z"),
          },
          {
            id: 2,
            credentialId: "cred-def",
            officerName: "bob",
            credentialType: "officer",
            createdAt: new Date("2024-02-20T12:00:00Z"),
          },
        ])
      );

    const res = await request(app)
      .get("/api/auth/passkey/credentials")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.credentials)).toBe(true);
    expect(res.body.credentials).toHaveLength(2);
    expect(res.body.credentials[0]).toMatchObject({
      id: 1,
      credentialId: "cred-abc",
      officerName: "alice",
    });
    expect(typeof res.body.credentials[0].createdAt).toBe("string");
  });
});

describe("DELETE /api/auth/passkey/credentials/:id", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDelete.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    app = buildApp();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when no session token provided", async () => {
    const res = await request(app).delete("/api/auth/passkey/credentials/1");
    expect(res.status).toBe(401);
  });

  it("returns 400 for non-numeric id", async () => {
    mockSelect.mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]));

    const res = await request(app)
      .delete("/api/auth/passkey/credentials/abc")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid/i);
  });

  it("returns 404 when credential is not found", async () => {
    mockSelect
      .mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]))
      .mockReturnValueOnce(makeSessionSelectReturning([]));

    const res = await request(app)
      .delete("/api/auth/passkey/credentials/99")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it("returns 404 when credential is not an officer credential", async () => {
    mockSelect
      .mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]))
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 5, credentialId: "cust-cred", credentialType: "customer", officerName: null, createdAt: new Date() },
        ])
      );

    const res = await request(app)
      .delete("/api/auth/passkey/credentials/5")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(404);
  });

  it("returns 409 when revoking the officer's last credential", async () => {
    mockSelect
      .mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]))
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 7, credentialId: "officer-only-cred", credentialType: "officer", officerName: "bob", createdAt: new Date() },
        ])
      )
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 7, credentialId: "officer-only-cred", credentialType: "officer", officerName: "bob", createdAt: new Date() },
        ])
      );

    const res = await request(app)
      .delete("/api/auth/passkey/credentials/7")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/last passkey|locked out/i);
  });

  it("returns 200 and deletes the credential on success", async () => {
    const deletedWhere = vi.fn().mockResolvedValue(undefined);
    mockDelete.mockReturnValue({ where: deletedWhere });

    mockSelect
      .mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]))
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 3, credentialId: "officer-cred", credentialType: "officer", officerName: "bob", createdAt: new Date() },
        ])
      )
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 3, credentialId: "officer-cred", credentialType: "officer", officerName: "bob", createdAt: new Date() },
          { id: 4, credentialId: "officer-cred-2", credentialType: "officer", officerName: "bob", createdAt: new Date() },
        ])
      );

    const res = await request(app)
      .delete("/api/auth/passkey/credentials/3")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);
    expect(deletedWhere).toHaveBeenCalled();
  });

  it("invalidates all sessions for the revoked officer after deleting a credential", async () => {
    const deletedWhere = vi.fn().mockResolvedValue(undefined);
    mockDelete.mockReturnValue({ where: deletedWhere });

    mockSelect
      .mockReturnValueOnce(makeSessionSelectReturning([VALID_SESSION]))
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 3, credentialId: "officer-cred", credentialType: "officer", officerName: "charlie", createdAt: new Date() },
        ])
      )
      .mockReturnValueOnce(
        makeSessionSelectReturning([
          { id: 3, credentialId: "officer-cred", credentialType: "officer", officerName: "charlie", createdAt: new Date() },
          { id: 5, credentialId: "officer-cred-b", credentialType: "officer", officerName: "charlie", createdAt: new Date() },
        ])
      );

    const res = await request(app)
      .delete("/api/auth/passkey/credentials/3")
      .set("x-session-token", "valid-token");

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);

    // db.delete() must be called twice:
    //   1st call — remove the passkey credential row
    //   2nd call — remove all session rows for "charlie" so their active browser
    //              sessions are immediately invalidated
    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(deletedWhere).toHaveBeenCalledTimes(2);
  });
});

describe("POST /api/auth/passkey/verify-authentication", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    challengeMap.clear();
    vi.clearAllMocks();

    mockInsert.mockReturnValue(makeInsertOk());
    mockSelect.mockReturnValue(makeSelectReturning([]));
    mockDelete.mockReturnValue(makeDeleteOk());
    mockUpdate.mockReturnValue(makeUpdateOk());

    mockConsumeChallenge.mockImplementation(async (key: string) => {
      const entry = challengeMap.get(key);
      if (!entry) return null;
      challengeMap.delete(key);
      return entry;
    });

    app = buildApp();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when _authNonce is missing", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/verify-authentication")
      .send({ response: { id: "cred-id" } });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/nonce/i);
  });

  it("returns 400 with human-readable message when nonce is unknown or expired", async () => {
    mockConsumeChallenge.mockResolvedValueOnce(null);

    const res = await request(app)
      .post("/api/auth/passkey/verify-authentication")
      .send({ response: { id: "cred-id" }, _authNonce: "unknown-nonce" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expired|invalid/i);
  });

  it("returns 400 when credentialType mismatches (customer credential used for officer challenge)", async () => {
    mockConsumeChallenge.mockResolvedValueOnce({
      challenge: "the-challenge",
      credentialType: "officer",
    });

    mockSelect.mockReturnValue(
      makeSelectReturning([
        {
          id: 1,
          credentialId: "cred-id",
          publicKey: Buffer.from("fake-pubkey").toString("base64url"),
          counter: 0,
          credentialType: "customer",
          caseId: 99,
          officerName: null,
        },
      ]),
    );

    const res = await request(app)
      .post("/api/auth/passkey/verify-authentication")
      .send({ response: { id: "cred-id" }, _authNonce: "any-nonce" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/mismatch/i);
  });

  it("returns 200 on happy path for officer: counter updated and session token issued", async () => {
    mockConsumeChallenge.mockResolvedValueOnce({
      challenge: "the-challenge",
      credentialType: "officer",
    });

    mockSelect.mockReturnValue(
      makeSelectReturning([
        {
          id: 7,
          credentialId: "officer-cred-id",
          publicKey: Buffer.from("fake-pubkey").toString("base64url"),
          counter: 5,
          credentialType: "officer",
          caseId: null,
          officerName: "alice",
        },
      ]),
    );

    const updateSetFn = vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    });
    mockUpdate.mockReturnValue({ set: updateSetFn });
    mockInsert.mockReturnValue(makeInsertOk());

    mockVerifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 6 },
    });

    const res = await request(app)
      .post("/api/auth/passkey/verify-authentication")
      .send({ response: { id: "officer-cred-id" }, _authNonce: "valid-nonce" });

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(res.body.officerName).toBe("alice");
    expect(typeof res.body.sessionToken).toBe("string");
    expect(res.body.sessionToken.length).toBeGreaterThan(0);
    expect(updateSetFn).toHaveBeenCalledWith(
      expect.objectContaining({ counter: 6 }),
    );
  });

  it("returns 200 on happy path for customer: no session token issued", async () => {
    mockConsumeChallenge.mockResolvedValueOnce({
      challenge: "the-challenge",
      credentialType: "customer",
    });

    mockSelect.mockReturnValue(
      makeSelectReturning([
        {
          id: 3,
          credentialId: "customer-cred-id",
          publicKey: Buffer.from("fake-pubkey").toString("base64url"),
          counter: 2,
          credentialType: "customer",
          caseId: 42,
          officerName: null,
        },
      ]),
    );

    mockUpdate.mockReturnValue(makeUpdateOk());

    mockVerifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 3 },
    });

    const res = await request(app)
      .post("/api/auth/passkey/verify-authentication")
      .send({
        response: { id: "customer-cred-id" },
        _authNonce: "valid-nonce",
      });

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(res.body.caseId).toBe(42);
    expect(res.body.sessionToken).toBeNull();
  });
});
