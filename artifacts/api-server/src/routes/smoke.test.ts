import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";

const { mockInsert, mockSelect, mockUpdate, mockDelete, mockExecute } =
  vi.hoisted(() => {
    const mockInsert = vi.fn();
    const mockSelect = vi.fn();
    const mockUpdate = vi.fn();
    const mockDelete = vi.fn();
    const mockExecute = vi.fn();
    return { mockInsert, mockSelect, mockUpdate, mockDelete, mockExecute };
  });

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    db: {
      insert: mockInsert,
      select: mockSelect,
      update: mockUpdate,
      delete: mockDelete,
      execute: mockExecute,
    },
    casesTable: { id: "id", status: "status", assignedOfficer: "assigned_officer", createdAt: "created_at" },
    appealsTable: { caseId: "case_id", id: "id", status: "status", createdAt: "created_at" },
    assignmentRulesTable: { id: "id", priority: "priority", enabled: "enabled" },
    notificationsTable: { officer: "officer", readAt: "read_at", id: "id", createdAt: "created_at" },
    passkeyCredentialsTable: { credentialId: "credential_id", id: "id", officerName: "officer_name", caseId: "case_id" },
    passkeyChallengesTable: { key: "key", expiresAt: "expires_at" },
    sessionsTable: {},
    AgentNoteSchema: actual.AgentNoteSchema,
    AgentNotesArraySchema: actual.AgentNotesArraySchema,
  };
});

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((col: unknown, val: unknown) => ({ col, val, op: "eq" })),
  and: vi.fn((...args: unknown[]) => ({ args, op: "and" })),
  or: vi.fn((...args: unknown[]) => ({ args, op: "or" })),
  sql: vi.fn(),
  count: vi.fn(() => "count(*)"),
  desc: vi.fn((col: unknown) => ({ col, op: "desc" })),
  asc: vi.fn((col: unknown) => ({ col, op: "asc" })),
  isNull: vi.fn((col: unknown) => ({ col, op: "isNull" })),
  lt: vi.fn((col: unknown, val: unknown) => ({ col, val, op: "lt" })),
}));

vi.mock("../lib/notifier.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  createNotificationsForOfficers: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/challengeStore.js", () => ({
  CHALLENGE_TTL_MS: 300_000,
  storeChallenge: vi.fn().mockResolvedValue(undefined),
  consumeChallenge: vi.fn().mockResolvedValue(null),
  pruneExpiredChallenges: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@simplewebauthn/server", () => ({
  generateRegistrationOptions: vi.fn().mockResolvedValue({
    challenge: "mock-challenge",
    rp: { name: "Shothik", id: "localhost" },
    user: { id: "uid", name: "u", displayName: "u" },
    pubKeyCredParams: [],
    timeout: 60000,
    excludeCredentials: [],
    authenticatorSelection: {},
    attestation: "none",
  }),
  verifyRegistrationResponse: vi.fn(),
  generateAuthenticationOptions: vi.fn().mockResolvedValue({
    challenge: "mock-auth-challenge",
    rpId: "localhost",
    allowCredentials: [],
    userVerification: "required",
    timeout: 60000,
  }),
  verifyAuthenticationResponse: vi.fn(),
}));

import { buildApp } from "../test-utils/app.js";

function makeFluentSelect(rows: unknown[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const thenable: any = {
    from: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn().mockResolvedValue(rows),
    then<TResult1 = unknown>(
      onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
    ): Promise<TResult1> {
      return Promise.resolve(rows as unknown as TResult1).then(onfulfilled ?? undefined);
    },
  };
  thenable.from.mockReturnValue(thenable);
  thenable.where.mockReturnValue(thenable);
  thenable.orderBy.mockReturnValue(thenable);
  thenable.limit.mockReturnValue(thenable);
  return thenable;
}

function makeInsertReturning(row: unknown) {
  return {
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([row]),
    }),
  };
}

function makeUpdateReturning(row: unknown) {
  return {
    set: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(row != null ? [row] : []),
      }),
    }),
  };
}

function makeDeleteReturning(row: unknown) {
  return {
    where: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue(row != null ? [row] : []),
    }),
  };
}

const SAMPLE_CASE = {
  id: 1,
  applicantName: "Test User",
  nidNumber: "1234567890",
  claimedAddress: "Dhaka, Bangladesh",
  loanAmount: 50000,
  status: "pending",
  trustScore: 0,
  layerScores: {},
  fallbacks: [],
  agentNotes: [],
  assignedOfficer: null,
  gpsLat: null,
  gpsLng: null,
  gpsAccuracy: null,
  premisesPhotoUrl: null,
  createdAt: new Date("2024-01-01T00:00:00Z"),
  updatedAt: new Date("2024-01-01T00:00:00Z"),
};

const SAMPLE_APPEAL = {
  id: 1,
  caseId: 1,
  appealingOfficer: "officer_a",
  reason: "This was incorrectly rejected",
  status: "pending",
  reviewedBy: null,
  reviewNote: null,
  createdAt: new Date("2024-01-02T00:00:00Z"),
  updatedAt: new Date("2024-01-02T00:00:00Z"),
};

const SAMPLE_RULE = {
  id: 1,
  name: "High risk rule",
  conditionType: "risk_tier",
  conditionValue: "critical",
  targetOfficer: "officer_a",
  priority: 0,
  enabled: true,
  createdAt: new Date("2024-01-01T00:00:00Z"),
};

const SAMPLE_NOTIFICATION = {
  id: 1,
  officer: "officer_a",
  type: "assignment",
  title: "New case",
  body: "Case assigned",
  caseId: 1,
  readAt: null,
  createdAt: new Date("2024-01-01T00:00:00Z"),
};

describe("GET /api/healthz", () => {
  it("returns 200 with status ok", async () => {
    const app = buildApp();
    const res = await request(app).get("/api/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("GET /api/cases", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 200 with expected shape when no cases exist", async () => {
    mockSelect
      .mockReturnValueOnce(makeFluentSelect([]))
      .mockReturnValueOnce(makeFluentSelect([{ total: "0" }]));

    const res = await request(app).get("/api/cases");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      cases: expect.any(Array),
      total: 0,
      page: 1,
      limit: expect.any(Number),
    });
  });

  it("returns 200 with serialized case in list", async () => {
    mockSelect
      .mockReturnValueOnce(makeFluentSelect([SAMPLE_CASE]))
      .mockReturnValueOnce(makeFluentSelect([{ total: "1" }]));

    const res = await request(app).get("/api/cases");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.cases).toHaveLength(1);
    const c = res.body.cases[0];
    expect(c).toMatchObject({
      id: SAMPLE_CASE.id,
      applicantName: SAMPLE_CASE.applicantName,
      nidNumber: SAMPLE_CASE.nidNumber,
      status: SAMPLE_CASE.status,
      trustScore: SAMPLE_CASE.trustScore,
    });
    expect(typeof c.createdAt).toBe("string");
    expect(typeof c.updatedAt).toBe("string");
  });
});

describe("POST /api/cases", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when required fields are missing", async () => {
    const res = await request(app).post("/api/cases").send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it("returns 201 with created case shape on valid body", async () => {
    mockInsert.mockReturnValue(makeInsertReturning(SAMPLE_CASE));

    const res = await request(app).post("/api/cases").send({
      applicantName: "Test User",
      nidNumber: "1234567890",
      claimedAddress: "Dhaka, Bangladesh",
      loanAmount: 50000,
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: SAMPLE_CASE.id,
      applicantName: SAMPLE_CASE.applicantName,
      nidNumber: SAMPLE_CASE.nidNumber,
      status: "pending",
    });
    expect(typeof res.body.createdAt).toBe("string");
  });
});

describe("GET /api/cases/:id", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).get("/api/cases/not-a-number");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid/i);
  });

  it("returns 404 when case does not exist", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([]));
    const res = await request(app).get("/api/cases/9999");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it("returns 200 with case shape for existing case", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([SAMPLE_CASE]));
    const res = await request(app).get("/api/cases/1");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: SAMPLE_CASE.id,
      applicantName: SAMPLE_CASE.applicantName,
      status: "pending",
    });
    expect(typeof res.body.createdAt).toBe("string");
  });
});

describe("PATCH /api/cases/:id", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 for invalid id", async () => {
    const res = await request(app).patch("/api/cases/abc").send({ status: "approved" });
    expect(res.status).toBe(400);
  });

  it("returns 400 when body is invalid", async () => {
    const res = await request(app).patch("/api/cases/1").send({ status: "invalid-status" });
    expect(res.status).toBe(400);
  });

  it("returns 404 when case does not exist", async () => {
    mockUpdate.mockReturnValue(makeUpdateReturning(null));
    const res = await request(app).patch("/api/cases/999").send({ status: "approved" });
    expect(res.status).toBe(404);
  });

  it("returns 200 with updated case shape", async () => {
    const updated = { ...SAMPLE_CASE, status: "approved" };
    mockUpdate.mockReturnValue(makeUpdateReturning(updated));
    const res = await request(app).patch("/api/cases/1").send({ status: "approved" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("approved");
    expect(typeof res.body.updatedAt).toBe("string");
  });

  it("returns 400 when agentNotes contains an entry missing required fields (#33)", async () => {
    // A note missing `severity` and `timestamp` must be rejected by Zod before
    // reaching the DB.  Without agentNotes Zod validation, this would silently
    // store a malformed JSONB entry.
    const res = await request(app).patch("/api/cases/1").send({
      agentNotes: [{ agent: "GPS_VERIFIER", message: "Missing severity and timestamp" }],
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when an agentNote has an invalid severity value (#33)", async () => {
    const res = await request(app).patch("/api/cases/1").send({
      agentNotes: [{
        agent: "GPS_VERIFIER",
        timestamp: new Date().toISOString(),
        severity: "critical",
        message: "Unknown severity level",
      }],
    });
    expect(res.status).toBe(400);
  });
});

describe("GET /api/appeals", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 200 with array shape", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([]));
    const res = await request(app).get("/api/appeals");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("returns 200 with serialized appeal in list", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([SAMPLE_APPEAL]));
    const res = await request(app).get("/api/appeals");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    const a = res.body[0];
    expect(a).toMatchObject({
      id: SAMPLE_APPEAL.id,
      caseId: SAMPLE_APPEAL.caseId,
      appealingOfficer: SAMPLE_APPEAL.appealingOfficer,
      status: "pending",
      reviewedBy: null,
    });
    expect(typeof a.createdAt).toBe("string");
  });
});

describe("GET /api/cases/:id/appeals", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 for invalid case id", async () => {
    const res = await request(app).get("/api/cases/bad/appeals");
    expect(res.status).toBe(400);
  });

  it("returns 200 with empty array when no appeals", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([]));
    const res = await request(app).get("/api/cases/1/appeals");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe("POST /api/cases/:id/appeals", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when appealingOfficer is missing", async () => {
    const res = await request(app)
      .post("/api/cases/1/appeals")
      .send({ reason: "This should be reconsidered" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/appealingOfficer/i);
  });

  it("returns 400 when reason is too short", async () => {
    const res = await request(app)
      .post("/api/cases/1/appeals")
      .send({ appealingOfficer: "officer_a", reason: "short" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/reason/i);
  });

  it("returns 400 when case is not rejected", async () => {
    mockSelect.mockReturnValueOnce(makeFluentSelect([SAMPLE_CASE]));
    const res = await request(app).post("/api/cases/1/appeals").send({
      appealingOfficer: "officer_a",
      reason: "This case was incorrectly rejected and should be reconsidered.",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/rejected/i);
  });

  it("returns 201 with appeal shape for a rejected case", async () => {
    const rejectedCase = { ...SAMPLE_CASE, status: "rejected" };
    mockSelect.mockReturnValueOnce(makeFluentSelect([rejectedCase]));
    mockInsert.mockReturnValue(makeInsertReturning(SAMPLE_APPEAL));

    const res = await request(app).post("/api/cases/1/appeals").send({
      appealingOfficer: "officer_a",
      reason: "This case was incorrectly rejected and needs review.",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: SAMPLE_APPEAL.id,
      caseId: 1,
      appealingOfficer: "officer_a",
      status: "pending",
    });
    expect(typeof res.body.createdAt).toBe("string");
  });
});

describe("PATCH /api/appeals/:id/review", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when status is invalid", async () => {
    const res = await request(app)
      .patch("/api/appeals/1/review")
      .send({ status: "pending", reviewedBy: "officer_b" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/upheld|dismissed/i);
  });

  it("returns 400 when reviewedBy is missing", async () => {
    const res = await request(app)
      .patch("/api/appeals/1/review")
      .send({ status: "upheld" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/reviewedBy/i);
  });

  it("returns 404 when appeal does not exist", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([]));
    const res = await request(app)
      .patch("/api/appeals/999/review")
      .send({ status: "upheld", reviewedBy: "officer_b" });
    expect(res.status).toBe(404);
  });

  it("returns 409 when the appeal is already resolved (double-review guard)", async () => {
    // Simulate an appeal that has already been reviewed (status = "upheld").
    // This covers both the second-officer race and the client-side retry scenario.
    const resolvedAppeal = { ...SAMPLE_APPEAL, status: "upheld", reviewedBy: "officer_b" };
    mockSelect.mockReturnValue(makeFluentSelect([resolvedAppeal]));
    const res = await request(app)
      .patch("/api/appeals/1/review")
      .send({ status: "dismissed", reviewedBy: "officer_c" });
    expect(res.status).toBe(409);
    // The error message must clearly state the appeal can't be reviewed again.
    expect(res.body.error).toMatch(/already|no longer/i);
  });

  it("returns 409 when a dismissed appeal is retried (double-review guard)", async () => {
    const resolvedAppeal = { ...SAMPLE_APPEAL, status: "dismissed", reviewedBy: "officer_b" };
    mockSelect.mockReturnValue(makeFluentSelect([resolvedAppeal]));
    const res = await request(app)
      .patch("/api/appeals/1/review")
      .send({ status: "upheld", reviewedBy: "officer_c" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already|no longer/i);
  });

  it("returns 403 when reviewer is the appealing officer", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([SAMPLE_APPEAL]));
    const res = await request(app)
      .patch("/api/appeals/1/review")
      .send({ status: "upheld", reviewedBy: SAMPLE_APPEAL.appealingOfficer });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/cannot review their own appeal/i);
  });

  it("returns 200 with reviewed appeal shape", async () => {
    const reviewed = { ...SAMPLE_APPEAL, status: "upheld", reviewedBy: "officer_b" };
    mockSelect.mockReturnValue(makeFluentSelect([SAMPLE_APPEAL]));
    mockUpdate.mockReturnValue(makeUpdateReturning(reviewed));
    const res = await request(app)
      .patch("/api/appeals/1/review")
      .send({ status: "upheld", reviewedBy: "officer_b" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("upheld");
    expect(res.body.reviewedBy).toBe("officer_b");
  });
});

describe("GET /api/assignment-rules", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 200 with empty array", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([]));
    const res = await request(app).get("/api/assignment-rules");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("returns 200 with serialized rule shape", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([SAMPLE_RULE]));
    const res = await request(app).get("/api/assignment-rules");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    const r = res.body[0];
    expect(r).toMatchObject({
      id: SAMPLE_RULE.id,
      name: SAMPLE_RULE.name,
      conditionType: SAMPLE_RULE.conditionType,
      conditionValue: SAMPLE_RULE.conditionValue,
      targetOfficer: SAMPLE_RULE.targetOfficer,
      priority: SAMPLE_RULE.priority,
      enabled: SAMPLE_RULE.enabled,
    });
    expect(typeof r.createdAt).toBe("string");
  });
});

describe("POST /api/assignment-rules", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when name is missing", async () => {
    const res = await request(app)
      .post("/api/assignment-rules")
      .send({ conditionType: "catch_all" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/name/i);
  });

  it("returns 400 when conditionType is invalid", async () => {
    const res = await request(app)
      .post("/api/assignment-rules")
      .send({ name: "Test Rule", conditionType: "invalid_type" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/conditionType/i);
  });

  it("returns 201 with rule shape on valid body", async () => {
    mockInsert.mockReturnValue(makeInsertReturning(SAMPLE_RULE));
    const res = await request(app).post("/api/assignment-rules").send({
      name: "High risk rule",
      conditionType: "risk_tier",
      conditionValue: "critical",
      targetOfficer: "officer_a",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: SAMPLE_RULE.id,
      name: SAMPLE_RULE.name,
      conditionType: "risk_tier",
      enabled: true,
    });
    expect(typeof res.body.createdAt).toBe("string");
  });

  it("returns 400 when a loan_amount rule has a non-numeric conditionValue", async () => {
    const res = await request(app).post("/api/assignment-rules").send({
      name: "Bad threshold",
      conditionType: "loan_amount_gte",
      conditionValue: "lots",
      targetOfficer: "officer_a",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/conditionValue/i);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("returns 400 when a risk_tier rule has an unknown tier", async () => {
    const res = await request(app).post("/api/assignment-rules").send({
      name: "Bad tier",
      conditionType: "risk_tier",
      conditionValue: "extreme",
      targetOfficer: "officer_a",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/risk_tier/i);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("returns 400 when a catch_all rule has no targetOfficer", async () => {
    const res = await request(app).post("/api/assignment-rules").send({
      name: "No target",
      conditionType: "catch_all",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/targetOfficer/i);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("returns 201 for a round_robin rule with no conditionValue or targetOfficer", async () => {
    mockInsert.mockReturnValue(
      makeInsertReturning({ ...SAMPLE_RULE, conditionType: "round_robin", conditionValue: null, targetOfficer: null }),
    );
    const res = await request(app).post("/api/assignment-rules").send({
      name: "Spread evenly",
      conditionType: "round_robin",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ conditionType: "round_robin" });
  });
});

describe("DELETE /api/assignment-rules/:id", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).delete("/api/assignment-rules/abc");
    expect(res.status).toBe(400);
  });

  it("returns 404 when rule does not exist", async () => {
    mockDelete.mockReturnValue(makeDeleteReturning(null));
    const res = await request(app).delete("/api/assignment-rules/9999");
    expect(res.status).toBe(404);
  });

  it("returns 204 on successful delete", async () => {
    mockDelete.mockReturnValue(makeDeleteReturning(SAMPLE_RULE));
    const res = await request(app).delete("/api/assignment-rules/1");
    expect(res.status).toBe(204);
  });
});

describe("GET /api/analytics", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 200 with expected shape when no data", async () => {
    mockExecute
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ approval_rate: null }] });

    const res = await request(app).get("/api/analytics");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      dailyStats: expect.any(Array),
      officerWorkload: expect.any(Array),
      approvalRate: expect.any(Number),
    });
  });

  it("returns 200 with computed dailyStats and officerWorkload", async () => {
    mockExecute
      .mockResolvedValueOnce({
        rows: [
          { date: "2024-01-01", status: "approved", cnt: "3" },
          { date: "2024-01-01", status: "rejected", cnt: "1" },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { officer: "officer_a", total: "4", pending: "0", approved: "3", rejected: "1", review: "0" },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ approval_rate: "75.0" }] });

    const res = await request(app).get("/api/analytics");
    expect(res.status).toBe(200);
    expect(res.body.dailyStats).toHaveLength(1);
    expect(res.body.dailyStats[0]).toMatchObject({ date: "2024-01-01", approved: 3, rejected: 1 });
    expect(res.body.officerWorkload).toHaveLength(1);
    expect(res.body.officerWorkload[0]).toMatchObject({ officer: "officer_a", total: 4 });
    expect(res.body.approvalRate).toBe(75);
  });
});

describe("GET /api/notifications", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when officer query param is missing", async () => {
    const res = await request(app).get("/api/notifications");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/officer/i);
  });

  it("returns 200 with array for a given officer", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([]));
    const res = await request(app).get("/api/notifications?officer=officer_a");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("returns 200 with serialized notification shape", async () => {
    mockSelect.mockReturnValue(makeFluentSelect([SAMPLE_NOTIFICATION]));
    const res = await request(app).get("/api/notifications?officer=officer_a");
    expect(res.status).toBe(200);
    const n = res.body[0];
    expect(n).toMatchObject({
      id: SAMPLE_NOTIFICATION.id,
      officer: "officer_a",
      type: "assignment",
      title: "New case",
      readAt: null,
    });
    expect(typeof n.createdAt).toBe("string");
  });
});

describe("POST /api/auth/passkey/registration-options", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockReturnValue(makeFluentSelect([]));
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when credentialType is missing", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({});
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

  it("returns 200 with challenge for valid customer registration request", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/registration-options")
      .send({ credentialType: "customer", caseId: 1 });
    expect(res.status).toBe(200);
    expect(res.body.challenge).toBeDefined();
  });
});

describe("POST /api/auth/passkey/authentication-options", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildApp();
  });

  afterEach(() => { vi.clearAllMocks(); });

  it("returns 400 when credentialType is missing", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/credentialType/i);
  });

  it("returns 200 with challenge and _authNonce for officer", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({ credentialType: "officer" });
    expect(res.status).toBe(200);
    expect(res.body.challenge).toBeDefined();
    expect(typeof res.body._authNonce).toBe("string");
    expect(res.body._authNonce.length).toBeGreaterThan(0);
  });

  it("returns 200 with challenge and _authNonce for customer", async () => {
    const res = await request(app)
      .post("/api/auth/passkey/authentication-options")
      .send({ credentialType: "customer" });
    expect(res.status).toBe(200);
    expect(res.body._authNonce).toBeDefined();
  });
});
