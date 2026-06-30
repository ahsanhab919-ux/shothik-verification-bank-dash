/**
 * Integration tests: routes exercised against the real Postgres schema.
 *
 * These tests do NOT mock @workspace/db.  The Vitest setupFile
 * (integration-setup.ts) replaces it with a Drizzle instance that points to
 * an isolated test schema created fresh by the globalSetup.  Any mismatch
 * between the Drizzle schema definition and what the routes actually query
 * (renamed columns, dropped columns, wrong table names in raw SQL) surfaces
 * as a real query error — something the mocked smoke tests cannot catch.
 *
 * If DATABASE_URL is not set, the globalSetup fails with an explicit error
 * before any test runs.  There is no silent-skip mode.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { buildApp } from "../test-utils/app.js";

// Unique marker to scope test data within the test run.  Useful for
// readability if rows are ever inspected manually.
const TEST_NID = `INT_TEST_${Date.now()}`;

describe("Integration — cases & analytics routes against real DB schema", () => {
  const app = buildApp();
  let createdCaseId: number;

  beforeAll(async () => {
    // Create one test case via the real HTTP route so the full insert path
    // (Drizzle ORM → real column names) is exercised against the live schema.
    const res = await request(app)
      .post("/api/cases")
      .send({
        applicantName: "Integration Test User",
        nidNumber: TEST_NID,
        claimedAddress: "Dhaka, Bangladesh",
        loanAmount: 75000,
        gpsLat: 23.8103,
        gpsLng: 90.4125,
        gpsAccuracy: 40,
      });

    if (res.status !== 201) {
      throw new Error(
        `beforeAll: POST /api/cases failed — status ${res.status}: ${JSON.stringify(res.body)}`,
      );
    }
    createdCaseId = res.body.id as number;
  });

  // No afterAll data cleanup: the globalSetup teardown drops the entire test
  // schema (including all rows) after all test files finish.

  // ── POST /api/cases ──────────────────────────────────────────────────────

  describe("POST /api/cases", () => {
    it("returns 201 and a well-formed case object written to the real schema", async () => {
      const res = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Integration Test User 2",
          nidNumber: `${TEST_NID}_B`,
          claimedAddress: "Chittagong, Bangladesh",
          loanAmount: 30000,
        });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        applicantName: "Integration Test User 2",
        nidNumber: `${TEST_NID}_B`,
        status: "pending",
        loanAmount: 30000,
        trustScore: expect.any(Number),
        layerScores: expect.any(Object),
        agentNotes: expect.any(Array),
        fallbacks: expect.any(Array),
      });
      expect(typeof res.body.id).toBe("number");
      expect(typeof res.body.createdAt).toBe("string");
      expect(typeof res.body.updatedAt).toBe("string");
    });

    it("populates layerScores.gps when GPS coordinates are supplied", async () => {
      // This test is the canary for the layer_scores JSONB column.  If the
      // column is renamed in the schema (or the ORM field key changes), the
      // insert returns an empty object and this assertion fails — something
      // `expect.any(Object)` alone cannot detect.
      const res = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "GPS Layer Score Test User",
          nidNumber: `${TEST_NID}_GPS`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 50000,
          gpsLat: 23.8103,
          gpsLng: 90.4125,
          gpsAccuracy: 35,
        });

      expect(res.status).toBe(201);

      // layerScores must contain a populated `gps` key — not just `{}`.
      const layerScores = res.body.layerScores as Record<string, unknown>;
      expect(layerScores).toHaveProperty("gps");

      const gps = layerScores.gps as Record<string, unknown>;
      expect(["pass", "review", "fail"]).toContain(gps.status);
      expect(typeof gps.score).toBe("number");
      expect(gps).toHaveProperty("details");
    });

    it("populates layerScores.ipGeo when a resolvable IP is supplied alongside GPS", async () => {
      // Canary for the `ipGeo` key emitted by the POST /api/cases computation
      // in cases.ts.  If a developer renames `layerScores.ipGeo` to any other
      // key (e.g. `ipGeoLayer`, `ipGeolocation`), the PATCH→GET round-trip
      // canary cannot catch it because that test bypasses the computation
      // entirely.  This test exercises the computation path by injecting a
      // known public IP via X-Forwarded-For so geoip-lite resolves a real
      // country, which causes cases.ts to set layerScores.ipGeo.
      //
      // 8.8.8.8 is Google's public DNS resolver — geoip-lite reliably returns
      // a non-null result for it (country "US").  The exact country value is
      // intentionally not asserted; only the presence and shape of the key
      // matters so the canary remains resilient to database updates.
      const res = await request(app)
        .post("/api/cases")
        .set("X-Forwarded-For", "8.8.8.8")
        .send({
          applicantName: "IP Geo Layer Score Test User",
          nidNumber: `${TEST_NID}_IPGEO`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 45000,
          gpsLat: 23.8103,
          gpsLng: 90.4125,
          gpsAccuracy: 50,
        });

      expect(res.status).toBe(201);

      const layerScores = res.body.layerScores as Record<string, unknown>;

      // Primary canary: `ipGeo` key must be present and non-null.  A rename
      // in cases.ts causes this assertion to fail immediately.
      expect(layerScores).toHaveProperty("ipGeo");

      const ipGeo = layerScores.ipGeo as Record<string, unknown>;
      // Shape canary: the top-level LayerScore fields must be present.
      // If any field is renamed or removed in cases.ts, the test fails here.
      expect(["pass", "review", "fail"]).toContain(ipGeo.status);
      expect(typeof ipGeo.score).toBe("number");
      // details canary: IP-specific fields live inside `details`.
      const details = ipGeo.details as Record<string, unknown>;
      expect(typeof details.ipCountry).toBe("string");
      expect(typeof details.ipCity).toBe("string");
      expect(typeof details.note).toBe("string");
    });

    it("returns 400 when required fields are absent", async () => {
      const res = await request(app).post("/api/cases").send({});
      expect(res.status).toBe(400);
    });
  });

  // ── GET /api/cases ───────────────────────────────────────────────────────

  describe("GET /api/cases", () => {
    it("returns 200 with pagination wrapper shape", async () => {
      const res = await request(app).get("/api/cases");
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        cases: expect.any(Array),
        total: expect.any(Number),
        page: 1,
        limit: expect.any(Number),
      });
    });

    it("can filter by nidNumber search and find the test-inserted case", async () => {
      const res = await request(app).get(
        `/api/cases?search=${encodeURIComponent(TEST_NID)}`,
      );
      expect(res.status).toBe(200);
      expect(res.body.cases.length).toBeGreaterThanOrEqual(1);

      const found = (res.body.cases as Array<Record<string, unknown>>).find(
        (c) => c.nidNumber === TEST_NID,
      );
      expect(found).toBeDefined();
      expect(found!.applicantName).toBe("Integration Test User");
      // Dates must arrive as ISO strings, not Date objects
      expect(typeof found!.createdAt).toBe("string");
      expect(typeof found!.updatedAt).toBe("string");
    });

    it("returns trustScore and GPS columns read from the real DB", async () => {
      const res = await request(app).get(
        `/api/cases?search=${encodeURIComponent(TEST_NID)}`,
      );
      expect(res.status).toBe(200);

      const found = (res.body.cases as Array<Record<string, unknown>>).find(
        (c) => c.nidNumber === TEST_NID,
      );
      expect(found).toBeDefined();
      // GPS was supplied → trust score must be non-zero
      expect(found!.trustScore).toBeGreaterThan(0);
      expect(found!.gpsLat).toBeCloseTo(23.8103, 1);
      expect(found!.gpsLng).toBeCloseTo(90.4125, 1);
    });
  });

  // ── GET /api/cases/:id ───────────────────────────────────────────────────

  describe("GET /api/cases/:id", () => {
    it("returns 200 with the full case shape for an existing row", async () => {
      const res = await request(app).get(`/api/cases/${createdCaseId}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: createdCaseId,
        applicantName: "Integration Test User",
        nidNumber: TEST_NID,
        status: "pending",
        loanAmount: 75000,
        layerScores: expect.any(Object),
        agentNotes: expect.any(Array),
        fallbacks: expect.any(Array),
      });
    });

    it("agentNotes contains entries with the expected shape", async () => {
      // This test is the canary for the agent_notes JSONB column.  If the
      // column is renamed (or the ORM field key changes), the route returns
      // an empty array and this assertion fails — something
      // `expect.any(Array)` alone cannot detect.
      //
      // createdCaseId was created with GPS data in beforeAll, so the
      // GPS_VERIFIER agent always pushes at least one note.
      const res = await request(app).get(`/api/cases/${createdCaseId}`);
      expect(res.status).toBe(200);

      const agentNotes = res.body.agentNotes as unknown[];
      expect(agentNotes.length).toBeGreaterThan(0);

      // Every entry must have the four mandatory fields with correct types.
      for (const note of agentNotes as Record<string, unknown>[]) {
        expect(typeof note.agent).toBe("string");
        expect(typeof note.timestamp).toBe("string");
        expect(typeof note.severity).toBe("string");
        expect(typeof note.message).toBe("string");
      }

      // At least one note must come from the GPS_VERIFIER (case was created
      // with GPS coordinates).
      const gpsNote = (agentNotes as Record<string, unknown>[]).find(
        (n) => n.agent === "GPS_VERIFIER",
      );
      expect(gpsNote).toBeDefined();
    });

    it("returns 404 for a very large non-existent id", async () => {
      const res = await request(app).get("/api/cases/999999999");
      expect(res.status).toBe(404);
    });
  });

  // ── PATCH /api/cases/:id ─────────────────────────────────────────────────

  describe("PATCH /api/cases/:id", () => {
    it("persists a status update and the change is visible on re-fetch", async () => {
      const res = await request(app)
        .patch(`/api/cases/${createdCaseId}`)
        .send({ status: "review" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("review");
      expect(res.body.id).toBe(createdCaseId);

      // Confirm persistence by re-fetching through the ORM.
      const verify = await request(app).get(`/api/cases/${createdCaseId}`);
      expect(verify.status).toBe(200);
      expect(verify.body.status).toBe("review");
    });
  });

  // ── Appeals double-review guard (409) ────────────────────────────────────

  describe("PATCH /api/appeals/:id/review — double-review block", () => {
    let appealId: number;
    const FIRST_REVIEWER = "Officer Gamma";
    const SECOND_REVIEWER = "Officer Delta";

    beforeAll(async () => {
      // Create a fresh case for this suite.
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Double-Review Test User",
          nidNumber: `${TEST_NID}_DOUBLEREVIEW`,
          claimedAddress: "Rajshahi, Bangladesh",
          loanAmount: 15000,
        });
      if (caseRes.status !== 201) {
        throw new Error(
          `double-review setup: POST /api/cases failed — ${caseRes.status}: ${JSON.stringify(caseRes.body)}`,
        );
      }
      const appealCaseId = caseRes.body.id as number;

      // Move case to rejected so an appeal can be submitted.
      const rejectRes = await request(app)
        .patch(`/api/cases/${appealCaseId}`)
        .send({ status: "rejected" });
      if (rejectRes.status !== 200) {
        throw new Error(
          `double-review setup: PATCH status rejected failed — ${rejectRes.status}: ${JSON.stringify(rejectRes.body)}`,
        );
      }

      // Submit an appeal as a third officer (different from both reviewers).
      const appealRes = await request(app)
        .post(`/api/cases/${appealCaseId}/appeals`)
        .send({
          appealingOfficer: "Officer Echo",
          reason: "Verification data was incomplete at the time of review.",
        });
      if (appealRes.status !== 201) {
        throw new Error(
          `double-review setup: POST appeal failed — ${appealRes.status}: ${JSON.stringify(appealRes.body)}`,
        );
      }
      appealId = appealRes.body.id as number;

      // Submit the first review so the appeal is no longer pending.
      const firstReview = await request(app)
        .patch(`/api/appeals/${appealId}/review`)
        .send({
          status: "upheld",
          reviewedBy: FIRST_REVIEWER,
          reviewNote: "First legitimate review.",
        });
      if (firstReview.status !== 200) {
        throw new Error(
          `double-review setup: first review failed — ${firstReview.status}: ${JSON.stringify(firstReview.body)}`,
        );
      }
    });

    it("returns 409 when the same appeal is submitted for review a second time", async () => {
      const res = await request(app)
        .patch(`/api/appeals/${appealId}/review`)
        .send({
          status: "dismissed",
          reviewedBy: SECOND_REVIEWER,
          reviewNote: "Trying to override the first decision.",
        });

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: expect.any(String) });
      // The error message must clearly indicate the appeal is already resolved.
      expect(res.body.error as string).toMatch(/already|no longer/i);
    });

    it("network-retry scenario: same reviewer submitting again also gets 409", async () => {
      // Simulates a client-side retry (e.g. after a timeout where the first
      // request actually succeeded).  The guard must fire regardless of who
      // is retrying.
      const res = await request(app)
        .patch(`/api/appeals/${appealId}/review`)
        .send({
          status: "upheld",
          reviewedBy: FIRST_REVIEWER,
          reviewNote: "Retry after network timeout.",
        });

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: expect.any(String) });
    });
  });

  // ── Appeals self-review guard ─────────────────────────────────────────────

  describe("PATCH /api/appeals/:id/review — self-review block", () => {
    let appealId: number;
    const APPEALING_OFFICER = "Officer Alpha";
    const REVIEWING_OFFICER = "Officer Beta";

    beforeAll(async () => {
      // Create a fresh case for this suite.
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Self-Review Test User",
          nidNumber: `${TEST_NID}_SELFREVIEW`,
          claimedAddress: "Sylhet, Bangladesh",
          loanAmount: 20000,
        });
      if (caseRes.status !== 201) {
        throw new Error(
          `self-review setup: POST /api/cases failed — ${caseRes.status}: ${JSON.stringify(caseRes.body)}`,
        );
      }
      const appealCaseId = caseRes.body.id as number;

      // Move case to rejected so an appeal can be submitted.
      const rejectRes = await request(app)
        .patch(`/api/cases/${appealCaseId}`)
        .send({ status: "rejected" });
      if (rejectRes.status !== 200) {
        throw new Error(
          `self-review setup: PATCH status rejected failed — ${rejectRes.status}: ${JSON.stringify(rejectRes.body)}`,
        );
      }

      // Submit an appeal as APPEALING_OFFICER.
      const appealRes = await request(app)
        .post(`/api/cases/${appealCaseId}/appeals`)
        .send({
          appealingOfficer: APPEALING_OFFICER,
          reason: "The rejection was based on incomplete information.",
        });
      if (appealRes.status !== 201) {
        throw new Error(
          `self-review setup: POST appeal failed — ${appealRes.status}: ${JSON.stringify(appealRes.body)}`,
        );
      }
      appealId = appealRes.body.id as number;
    });

    it("returns 403 when reviewedBy matches the appealingOfficer", async () => {
      const res = await request(app)
        .patch(`/api/appeals/${appealId}/review`)
        .send({
          status: "upheld",
          reviewedBy: APPEALING_OFFICER,
          reviewNote: "Trying to approve my own appeal.",
        });

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: expect.any(String) });
    });

    it("returns 200 when a different officer reviews the appeal", async () => {
      const res = await request(app)
        .patch(`/api/appeals/${appealId}/review`)
        .send({
          status: "upheld",
          reviewedBy: REVIEWING_OFFICER,
          reviewNote: "Legitimate review by a different officer.",
        });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: appealId,
        status: "upheld",
        reviewedBy: REVIEWING_OFFICER,
      });
    });
  });

  // ── Appeals duplicate-submission guard (#31) ──────────────────────────────

  describe("POST /api/cases/:id/appeals — duplicate-appeal guard", () => {
    const DUP_OFFICER = "Officer Alpha";
    let dupCaseId: number;

    beforeAll(async () => {
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Duplicate Appeal Test User",
          nidNumber: `${TEST_NID}_DUPAPPEAL`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 15000,
        });
      if (caseRes.status !== 201) {
        throw new Error(`duplicate-appeal setup: POST /api/cases failed — ${caseRes.status}: ${JSON.stringify(caseRes.body)}`);
      }
      dupCaseId = caseRes.body.id as number;

      const rejectRes = await request(app)
        .patch(`/api/cases/${dupCaseId}`)
        .send({ status: "rejected" });
      if (rejectRes.status !== 200) {
        throw new Error(`duplicate-appeal setup: PATCH status rejected failed — ${rejectRes.status}`);
      }

      // First appeal — must succeed.
      const firstRes = await request(app)
        .post(`/api/cases/${dupCaseId}/appeals`)
        .send({ appealingOfficer: DUP_OFFICER, reason: "The rejection was based on incomplete information." });
      if (firstRes.status !== 201) {
        throw new Error(`duplicate-appeal setup: first appeal failed — ${firstRes.status}: ${JSON.stringify(firstRes.body)}`);
      }
    });

    it("returns 409 when the same officer submits a second appeal for the same case", async () => {
      const res = await request(app)
        .post(`/api/cases/${dupCaseId}/appeals`)
        .send({ appealingOfficer: DUP_OFFICER, reason: "The rejection was based on incomplete information." });

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: expect.any(String) });
    });
  });

  // ── Appeals already-reviewed guard (#31) ──────────────────────────────────

  describe("PATCH /api/appeals/:id/review — already-reviewed guard", () => {
    let reviewedAppealId: number;
    const OFFICER_A = "Officer Alpha";
    const OFFICER_B = "Officer Beta";

    beforeAll(async () => {
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Reviewed Appeal Test User",
          nidNumber: `${TEST_NID}_REVAPPEAL`,
          claimedAddress: "Chittagong, Bangladesh",
          loanAmount: 25000,
        });
      if (caseRes.status !== 201) {
        throw new Error(`reviewed-appeal setup: POST /api/cases failed — ${caseRes.status}`);
      }
      const reviewCaseId = caseRes.body.id as number;

      await request(app).patch(`/api/cases/${reviewCaseId}`).send({ status: "rejected" });

      const appealRes = await request(app)
        .post(`/api/cases/${reviewCaseId}/appeals`)
        .send({ appealingOfficer: OFFICER_A, reason: "The rejection was based on incomplete information." });
      if (appealRes.status !== 201) {
        throw new Error(`reviewed-appeal setup: POST appeal failed — ${appealRes.status}: ${JSON.stringify(appealRes.body)}`);
      }
      reviewedAppealId = appealRes.body.id as number;

      // First review — must succeed.
      const reviewRes = await request(app)
        .patch(`/api/appeals/${reviewedAppealId}/review`)
        .send({ status: "dismissed", reviewedBy: OFFICER_B, reviewNote: "Evidence was sufficient." });
      if (reviewRes.status !== 200) {
        throw new Error(`reviewed-appeal setup: first review failed — ${reviewRes.status}: ${JSON.stringify(reviewRes.body)}`);
      }
    });

    it("returns 409 when trying to review an already-reviewed appeal", async () => {
      const res = await request(app)
        .patch(`/api/appeals/${reviewedAppealId}/review`)
        .send({ status: "upheld", reviewedBy: OFFICER_B, reviewNote: "Changing my mind." });

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: expect.any(String) });
    });
  });

  // ── Appeals case-status guard (#52) ───────────────────────────────────────

  describe("POST /api/cases/:id/appeals — case must be rejected before an appeal", () => {
    // An appeal challenges a *rejected* loan decision.  The route guards this by
    // requiring the case to be in "rejected" status; appealing a case that is
    // still "pending" or already "approved" is meaningless and must be refused.
    // These tests lock in that guard so a refactor that relaxes the status check
    // (or queries the wrong column) surfaces as a failure here instead of
    // silently letting invalid appeals into the database.
    const APPEALING_OFFICER = "Officer Sierra";

    async function createCaseWithStatus(status: "pending" | "approved", nidSuffix: string): Promise<number> {
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: `Status Guard Test User ${nidSuffix}`,
          nidNumber: `${TEST_NID}_${nidSuffix}`,
          claimedAddress: "Khulna, Bangladesh",
          loanAmount: 18000,
        });
      if (caseRes.status !== 201) {
        throw new Error(
          `case-status guard setup: POST /api/cases failed — ${caseRes.status}: ${JSON.stringify(caseRes.body)}`,
        );
      }
      const id = caseRes.body.id as number;

      // A freshly created case is "pending"; only patch when we need "approved".
      if (status === "approved") {
        const patchRes = await request(app)
          .patch(`/api/cases/${id}`)
          .send({ status: "approved" });
        if (patchRes.status !== 200) {
          throw new Error(
            `case-status guard setup: PATCH status approved failed — ${patchRes.status}: ${JSON.stringify(patchRes.body)}`,
          );
        }
      }
      return id;
    }

    it("returns 400 when appealing a case that is still pending", async () => {
      const caseId = await createCaseWithStatus("pending", "APPEALPENDING");
      const res = await request(app)
        .post(`/api/cases/${caseId}/appeals`)
        .send({
          appealingOfficer: APPEALING_OFFICER,
          reason: "Trying to appeal before the case is even decided.",
        });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: expect.any(String) });
      expect(res.body.error as string).toMatch(/rejected/i);

      // The guard must not have created an appeal row.
      const listRes = await request(app).get(`/api/cases/${caseId}/appeals`);
      expect(listRes.status).toBe(200);
      expect(Array.isArray(listRes.body)).toBe(true);
      expect(listRes.body).toHaveLength(0);
    });

    it("returns 400 when appealing a case that is already approved", async () => {
      const caseId = await createCaseWithStatus("approved", "APPEALAPPROVED");
      const res = await request(app)
        .post(`/api/cases/${caseId}/appeals`)
        .send({
          appealingOfficer: APPEALING_OFFICER,
          reason: "Trying to appeal a case that was approved, not rejected.",
        });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: expect.any(String) });
      expect(res.body.error as string).toMatch(/rejected/i);

      const listRes = await request(app).get(`/api/cases/${caseId}/appeals`);
      expect(listRes.status).toBe(200);
      expect(listRes.body).toHaveLength(0);
    });
  });

  // ── Appeals concurrent-review optimistic lock (#53) ───────────────────────

  describe("PATCH /api/appeals/:id/review — concurrent reviews resolve to a single winner", () => {
    // The review route has two layers of protection against a double-review:
    // an application-level status check AND a DB-level optimistic lock
    // (UPDATE ... WHERE status = 'pending').  Either one can produce the 409,
    // and which one fires for a near-simultaneous pair depends on timing
    // (whether the second request's pre-check runs before the first commits).
    // This test does NOT try to isolate the optimistic lock specifically — it
    // verifies the user-facing guarantee that matters: two reviewers submitting
    // at the same instant resolve to exactly one winner (200) and one rejection
    // (409), the persisted decision matches the winner, and the loser's write is
    // discarded rather than silently overriding it.  If BOTH guards were removed
    // the pair would both return 200 and this test would fail.
    let appealId: number;
    const REVIEWER_ONE = "Officer Tango";
    const REVIEWER_TWO = "Officer Uniform";

    beforeAll(async () => {
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Concurrent Review Test User",
          nidNumber: `${TEST_NID}_CONCURRENT`,
          claimedAddress: "Barisal, Bangladesh",
          loanAmount: 32000,
        });
      if (caseRes.status !== 201) {
        throw new Error(
          `concurrent-review setup: POST /api/cases failed — ${caseRes.status}: ${JSON.stringify(caseRes.body)}`,
        );
      }
      const concurrentCaseId = caseRes.body.id as number;

      const rejectRes = await request(app)
        .patch(`/api/cases/${concurrentCaseId}`)
        .send({ status: "rejected" });
      if (rejectRes.status !== 200) {
        throw new Error(
          `concurrent-review setup: PATCH status rejected failed — ${rejectRes.status}: ${JSON.stringify(rejectRes.body)}`,
        );
      }

      const appealRes = await request(app)
        .post(`/api/cases/${concurrentCaseId}/appeals`)
        .send({
          appealingOfficer: "Officer Victor",
          reason: "Verification evidence was incomplete when the case was rejected.",
        });
      if (appealRes.status !== 201) {
        throw new Error(
          `concurrent-review setup: POST appeal failed — ${appealRes.status}: ${JSON.stringify(appealRes.body)}`,
        );
      }
      appealId = appealRes.body.id as number;
    });

    it("fires two simultaneous reviews and exactly one succeeds while the other gets 409", async () => {
      // Two different officers (neither is the appealing officer, so the
      // self-review guard is not what stops the loser) submit opposite decisions
      // at the same time.
      const [resA, resB] = await Promise.all([
        request(app)
          .patch(`/api/appeals/${appealId}/review`)
          .send({ status: "upheld", reviewedBy: REVIEWER_ONE, reviewNote: "Upholding the appeal." }),
        request(app)
          .patch(`/api/appeals/${appealId}/review`)
          .send({ status: "dismissed", reviewedBy: REVIEWER_TWO, reviewNote: "Dismissing the appeal." }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 409]);

      const winner = resA.status === 200 ? resA : resB;
      const loser = resA.status === 200 ? resB : resA;

      expect(loser.body).toMatchObject({ error: expect.any(String) });
      expect(loser.body.error as string).toMatch(/already|no longer|pending/i);

      // The persisted appeal must reflect the winner's decision exactly, proving
      // the loser's write was discarded rather than partially applied.
      const winnerReviewedBy = winner.body.reviewedBy as string;
      const winnerStatus = winner.body.status as string;
      expect(["upheld", "dismissed"]).toContain(winnerStatus);
      expect([REVIEWER_ONE, REVIEWER_TWO]).toContain(winnerReviewedBy);

      // Confirm the stored row matches the winner by listing the case's appeals.
      const caseId = winner.body.caseId as number;
      const listRes = await request(app).get(`/api/cases/${caseId}/appeals`);
      expect(listRes.status).toBe(200);
      const stored = (listRes.body as Array<{ id: number; status: string; reviewedBy: string | null }>).find(
        (a) => a.id === appealId,
      );
      expect(stored).toBeDefined();
      expect(stored?.status).toBe(winnerStatus);
      expect(stored?.reviewedBy).toBe(winnerReviewedBy);

      // A subsequent review attempt must also be refused — the appeal is settled.
      const followUp = await request(app)
        .patch(`/api/appeals/${appealId}/review`)
        .send({ status: "upheld", reviewedBy: "Officer Whiskey", reviewNote: "Late attempt." });
      expect(followUp.status).toBe(409);
    });
  });

  // ── layerScores JSONB key canary (#32) ────────────────────────────────────

  describe("PATCH /api/cases/:id + GET /api/cases/:id — layerScores JSONB key canary", () => {
    // If a developer renames a layerScores key (e.g. `gps` → `gpsLayer`), the
    // JSONB column stores the new name silently and any consumer relying on the
    // old key name receives `undefined`.  This test PATCHes a known layerScores
    // payload and asserts the exact key names survive the DB round-trip, making
    // any key rename visible as a test failure before it reaches production.

    it("layerScores keys survive a PATCH → GET round-trip through the real JSONB column", async () => {
      const knownScores = {
        gps: { score: 85, status: "pass", details: { inBangladesh: true, lat: 23.8, lng: 90.4 } },
        ipGeo: { score: 72, status: "pass", details: { ipCountry: "BD", ipCity: "Dhaka", note: "IP matches claimed address" } },
      };

      const patchRes = await request(app)
        .patch(`/api/cases/${createdCaseId}`)
        .send({ layerScores: knownScores });
      expect(patchRes.status).toBe(200);

      const getRes = await request(app).get(`/api/cases/${createdCaseId}`);
      expect(getRes.status).toBe(200);

      const { layerScores } = getRes.body as { layerScores: Record<string, unknown> };
      // Key-name canary: both `gps` and `ipGeo` must survive the round-trip.
      expect(layerScores).toHaveProperty("gps");
      expect(layerScores).toHaveProperty("ipGeo");
      expect((layerScores.gps as Record<string, unknown>).score).toBe(85);
    });
  });

  // ── GET /api/analytics ───────────────────────────────────────────────────

  describe("GET /api/analytics", () => {
    it("returns 200 — raw SQL queries resolve against the real schema columns", async () => {
      // The analytics route runs three raw SQL statements referencing the
      // 'cases' table by its actual column names (created_at, status,
      // assigned_officer, …).  A renamed column would cause a Postgres error
      // → 500 here, making this test the canary for raw-SQL / schema drift.
      const res = await request(app).get("/api/analytics");
      expect(res.status).toBe(200);
    });

    it("response has the expected top-level shape", async () => {
      const res = await request(app).get("/api/analytics");
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        dailyStats: expect.any(Array),
        officerWorkload: expect.any(Array),
        approvalRate: expect.any(Number),
      });
    });

    it("approvalRate is a finite number in [0, 100]", async () => {
      const res = await request(app).get("/api/analytics");
      expect(res.status).toBe(200);
      const { approvalRate } = res.body as { approvalRate: number };
      expect(Number.isFinite(approvalRate)).toBe(true);
      expect(approvalRate).toBeGreaterThanOrEqual(0);
      expect(approvalRate).toBeLessThanOrEqual(100);
    });

    it("dailyStats entries contain numeric per-status counts", async () => {
      const res = await request(app).get("/api/analytics");
      expect(res.status).toBe(200);
      for (const entry of res.body.dailyStats as Record<string, unknown>[]) {
        expect(typeof entry.date).toBe("string");
        for (const key of ["approved", "rejected", "pending", "review"]) {
          expect(typeof entry[key]).toBe("number");
        }
      }
    });

    it("officerWorkload entries contain numeric count fields", async () => {
      const res = await request(app).get("/api/analytics");
      expect(res.status).toBe(200);
      for (const entry of res.body
        .officerWorkload as Record<string, unknown>[]) {
        expect(typeof entry.officer).toBe("string");
        for (const key of ["total", "pending", "approved", "rejected", "review"]) {
          expect(typeof entry[key]).toBe("number");
        }
      }
    });
  });

  // ── Assignment-rules schema round-trip ────────────────────────────────────

  describe("POST + GET + DELETE /api/assignment-rules — schema column canary", () => {
    // This suite is the canary for the assignmentRulesTable schema.  If any
    // column is renamed (e.g. conditionType → condition_kind, targetOfficer →
    // assigned_officer, priority → rule_priority) the insert or select will
    // throw a real Postgres error — something the mocked smoke tests cannot
    // catch.  The rule is deleted in afterAll so it does not pollute the
    // auto-assign engine for other tests running in the same schema.

    let createdRuleId: number;

    const RULE_PAYLOAD = {
      name: `INT_TEST_RULE_${Date.now()}`,
      conditionType: "loan_amount_gte",
      conditionValue: "50000",
      targetOfficer: "Officer Alpha",
      priority: 5,
      enabled: true,
    };

    beforeAll(async () => {
      const res = await request(app)
        .post("/api/assignment-rules")
        .send(RULE_PAYLOAD);

      if (res.status !== 201) {
        throw new Error(
          `assignment-rules setup: POST /api/assignment-rules failed — status ${res.status}: ${JSON.stringify(res.body)}`,
        );
      }
      createdRuleId = res.body.id as number;
    });

    afterAll(async () => {
      if (createdRuleId != null) {
        await request(app).delete(`/api/assignment-rules/${createdRuleId}`);
      }
    });

    it("POST returns 201 with all assignmentRulesTable columns populated correctly", async () => {
      const res = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_TEST_RULE_SHAPE_${Date.now()}`,
          conditionType: "catch_all",
          conditionValue: null,
          targetOfficer: "Officer Beta",
          priority: 10,
          enabled: false,
        });

      expect(res.status).toBe(201);

      // Every column in assignmentRulesTable must round-trip correctly.
      // A renamed column causes the ORM insert to fail or return undefined,
      // which surfaces as a 500 or a missing field here.
      expect(res.body).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        conditionType: "catch_all",
        conditionValue: null,
        targetOfficer: "Officer Beta",
        priority: 10,
        enabled: false,
        createdAt: expect.any(String),
      });

      // Clean up the extra rule created by this test.
      await request(app).delete(`/api/assignment-rules/${res.body.id as number}`);
    });

    it("GET /api/assignment-rules returns the created rule with the full expected shape", async () => {
      // This exercises the SELECT path — a renamed column causes Drizzle to
      // return undefined/null for that field, causing the assertion to fail.
      const res = await request(app).get("/api/assignment-rules");
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);

      const found = (res.body as Record<string, unknown>[]).find(
        (r) => r.id === createdRuleId,
      );
      expect(found).toBeDefined();

      // Verify every serialized field — this is the schema drift canary.
      expect(found).toMatchObject({
        id: createdRuleId,
        name: RULE_PAYLOAD.name,
        conditionType: "loan_amount_gte",
        conditionValue: "50000",
        targetOfficer: "Officer Alpha",
        priority: 5,
        enabled: true,
        createdAt: expect.any(String),
      });

      // createdAt must be a valid ISO-8601 timestamp.
      expect(new Date(found!.createdAt as string).toISOString()).toBe(
        found!.createdAt,
      );
    });

    it("DELETE /api/assignment-rules/:id returns 204 and the rule is gone", async () => {
      // Create a throwaway rule to delete so the afterAll cleanup still has
      // the main rule available.
      const createRes = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_TEST_RULE_DELETE_${Date.now()}`,
          conditionType: "round_robin",
          priority: 99,
        });
      expect(createRes.status).toBe(201);
      const throwawayId = createRes.body.id as number;

      const deleteRes = await request(app).delete(
        `/api/assignment-rules/${throwawayId}`,
      );
      expect(deleteRes.status).toBe(204);

      // Confirm the rule no longer appears in the list.
      const listRes = await request(app).get("/api/assignment-rules");
      expect(listRes.status).toBe(200);
      const stillPresent = (listRes.body as Record<string, unknown>[]).find(
        (r) => r.id === throwawayId,
      );
      expect(stillPresent).toBeUndefined();
    });

    it("DELETE /api/assignment-rules/:id returns 404 for a non-existent rule", async () => {
      const res = await request(app).delete("/api/assignment-rules/999999999");
      expect(res.status).toBe(404);
    });
  });

  // ── Timeout-bound demonstration (#35) ─────────────────────────────────────

  describe("per-test timeout is enforced (#35)", () => {
    // The integration config sets an explicit, bounded testTimeout (10 s) so a
    // hung DB query surfaces quickly with a clear "test timed out" message
    // rather than dragging the suite. This test documents and verifies that
    // mechanism: it sleeps past a deliberately tiny per-test timeout. It is
    // skipped by default so CI stays green — un-skip it (or run with
    // `--testNamePattern`) to confirm Vitest reports:
    //   "Test timed out in 50ms."
    // The third argument to `it` overrides the suite-level testTimeout for this
    // single test.
    it.skip(
      "fails with a clear 'test timed out' message when a query exceeds the limit",
      async () => {
        // Simulate a stalled DB query that never returns inside the window.
        await new Promise((resolve) => setTimeout(resolve, 500));
      },
      50,
    );
  });

  // ── Auto-assign engine: rule → assignment (#38) ───────────────────────────

  describe("POST /api/cases/auto-assign — engine assigns case to the rule's target officer (#38)", () => {
    // The integration tests already prove assignment-rule rows round-trip
    // through the real schema. This suite closes the next gap: that the
    // auto-assign ENGINE actually reads a matching rule and writes the target
    // officer onto the case. A renamed column or a broken match branch would
    // silently skip every case — this test fails loudly if assignment stops
    // working end-to-end.
    let ruleId: number;
    let assignCaseId: number;
    const TARGET_OFFICER = "Officer Foxtrot";

    beforeAll(async () => {
      // A fresh unassigned case for this run.
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Auto-Assign Engine Test User",
          nidNumber: `${TEST_NID}_AUTOASSIGN`,
          claimedAddress: "Khulna, Bangladesh",
          loanAmount: 40000,
        });
      if (caseRes.status !== 201) {
        throw new Error(`auto-assign setup: POST /api/cases failed — ${caseRes.status}: ${JSON.stringify(caseRes.body)}`);
      }
      assignCaseId = caseRes.body.id as number;

      // A catch_all rule that targets a specific officer — matches every
      // unassigned case, so the case created above is guaranteed to be picked.
      const ruleRes = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_TEST_AUTOASSIGN_RULE_${Date.now()}`,
          conditionType: "catch_all",
          targetOfficer: TARGET_OFFICER,
          priority: 1,
          enabled: true,
        });
      if (ruleRes.status !== 201) {
        throw new Error(`auto-assign setup: POST /api/assignment-rules failed — ${ruleRes.status}: ${JSON.stringify(ruleRes.body)}`);
      }
      ruleId = ruleRes.body.id as number;
    });

    afterAll(async () => {
      // Remove the catch_all rule so it does not assign every case for the
      // later history suites running in the same shared schema.
      if (ruleId != null) {
        await request(app).delete(`/api/assignment-rules/${ruleId}`);
      }
    });

    it("assigns the case to the officer named in the matching rule", async () => {
      const res = await request(app)
        .post("/api/cases/auto-assign")
        .send({ triggeredBy: "int-test-38" });

      expect(res.status).toBe(200);
      expect(res.body.assigned).toBeGreaterThanOrEqual(1);

      // The case must now be assigned to the rule's target officer — read back
      // through GET so the assertion exercises the real SELECT path.
      const getRes = await request(app).get(`/api/cases/${assignCaseId}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.assignedOfficer).toBe(TARGET_OFFICER);
    });
  });

  // ── Auto-assign run history persistence (#39) ─────────────────────────────

  describe("GET /api/cases/auto-assign/history — mixed assigned + skipped run is recorded (#39)", () => {
    // A run that both assigns some cases and skips others must persist a single
    // history row whose counts match what the engine returned. A regression in
    // persistAndReturn (wrong counts, dropped row) would silently lose the
    // audit trail — this test compares the stored row against the engine's own
    // response.
    let ruleId: number;

    beforeAll(async () => {
      // High-loan case → matched by the rule below.
      const matchRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "History Matched User",
          nidNumber: `${TEST_NID}_HIST_MATCH`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 500000,
        });
      if (matchRes.status !== 201) {
        throw new Error(`history-mixed setup: matched case failed — ${matchRes.status}`);
      }

      // Low-loan case → NOT matched by the rule below, so it is skipped.
      const skipRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "History Skipped User",
          nidNumber: `${TEST_NID}_HIST_SKIP`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 1000,
        });
      if (skipRes.status !== 201) {
        throw new Error(`history-mixed setup: skipped case failed — ${skipRes.status}`);
      }

      // Only matches loans ≥ 100000 → guarantees at least one assigned and one
      // skipped case in the same run.
      const ruleRes = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_TEST_HIST_RULE_${Date.now()}`,
          conditionType: "loan_amount_gte",
          conditionValue: "100000",
          targetOfficer: "Officer Golf",
          priority: 1,
          enabled: true,
        });
      if (ruleRes.status !== 201) {
        throw new Error(`history-mixed setup: rule failed — ${ruleRes.status}: ${JSON.stringify(ruleRes.body)}`);
      }
      ruleId = ruleRes.body.id as number;
    });

    afterAll(async () => {
      if (ruleId != null) {
        await request(app).delete(`/api/assignment-rules/${ruleId}`);
      }
    });

    it("records a run whose assignedCount, skippedCount and triggeredBy match the engine result", async () => {
      const TRIGGER = "int-test-39-mixed";
      const runRes = await request(app)
        .post("/api/cases/auto-assign")
        .send({ triggeredBy: TRIGGER });
      expect(runRes.status).toBe(200);

      const { assigned, skipped } = runRes.body as { assigned: number; skipped: number };
      // Both arms of the run must have fired.
      expect(assigned).toBeGreaterThanOrEqual(1);
      expect(skipped).toBeGreaterThanOrEqual(1);

      const histRes = await request(app).get("/api/cases/auto-assign/history?limit=20");
      expect(histRes.status).toBe(200);
      expect(Array.isArray(histRes.body)).toBe(true);

      // History is ordered most-recent-first, so our run is at index 0.
      const latest = histRes.body[0] as {
        triggeredBy: string;
        assignedCount: number;
        skippedCount: number;
      };
      expect(latest.triggeredBy).toBe(TRIGGER);
      expect(latest.assignedCount).toBe(assigned);
      expect(latest.skippedCount).toBe(skipped);
    });
  });

  describe("GET /api/cases/auto-assign/history — early-return paths still persist a run (#39)", () => {
    // The two early-return branches of runAutoAssign (no unassigned cases / no
    // rules configured) must each still write a history row. Without coverage,
    // a refactor could `return` before persisting and silently drop these runs
    // from the audit trail.

    it("persists a run with zero counts when there are no unassigned cases", async () => {
      // Drain every unassigned case with a temporary catch_all rule so the
      // next run hits the "no unassigned cases" branch.
      const drainRule = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_TEST_DRAIN_RULE_${Date.now()}`,
          conditionType: "catch_all",
          targetOfficer: "Officer Hotel",
          priority: 1,
          enabled: true,
        });
      expect(drainRule.status).toBe(201);
      const drainRuleId = drainRule.body.id as number;

      await request(app).post("/api/cases/auto-assign").send({ triggeredBy: "int-test-39-drain" });
      // Remove the rule so the empty-case run isn't influenced by it.
      await request(app).delete(`/api/assignment-rules/${drainRuleId}`);

      const TRIGGER = "int-test-39-no-cases";
      const runRes = await request(app)
        .post("/api/cases/auto-assign")
        .send({ triggeredBy: TRIGGER });
      expect(runRes.status).toBe(200);
      expect(runRes.body.assigned).toBe(0);
      expect(runRes.body.skipped).toBe(0);

      const histRes = await request(app).get("/api/cases/auto-assign/history?limit=20");
      expect(histRes.status).toBe(200);
      const latest = histRes.body[0] as { triggeredBy: string; assignedCount: number; skippedCount: number };
      expect(latest.triggeredBy).toBe(TRIGGER);
      expect(latest.assignedCount).toBe(0);
      expect(latest.skippedCount).toBe(0);
    });

    it("persists a run that skips every case when no rules are configured", async () => {
      // Remove all rules so the engine hits the "no rules configured" branch.
      const existing = await request(app).get("/api/assignment-rules");
      for (const rule of existing.body as { id: number }[]) {
        await request(app).delete(`/api/assignment-rules/${rule.id}`);
      }

      // Insert one fresh unassigned case so there is something to skip.
      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "No-Rules Skip User",
          nidNumber: `${TEST_NID}_NORULES`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 20000,
        });
      expect(caseRes.status).toBe(201);

      const TRIGGER = "int-test-39-no-rules";
      const runRes = await request(app)
        .post("/api/cases/auto-assign")
        .send({ triggeredBy: TRIGGER });
      expect(runRes.status).toBe(200);
      expect(runRes.body.assigned).toBe(0);
      expect(runRes.body.skipped).toBeGreaterThanOrEqual(1);

      const histRes = await request(app).get("/api/cases/auto-assign/history?limit=20");
      expect(histRes.status).toBe(200);
      const latest = histRes.body[0] as { triggeredBy: string; assignedCount: number; skippedCount: number };
      expect(latest.triggeredBy).toBe(TRIGGER);
      expect(latest.assignedCount).toBe(0);
      expect(latest.skippedCount).toBe(runRes.body.skipped);
    });
  });

  // ── Disabled rules are excluded by the engine query (#43) ─────────────────

  describe("auto-assign excludes rules with enabled=false (#43)", () => {
    // Proves the `WHERE enabled = true` filter end-to-end against the real DB:
    // a rule that WOULD match the case has no effect while disabled, and starts
    // assigning only once enabled. A regression that drops the filter would let
    // disabled rules silently route cases to the wrong officer.
    const NID = `${TEST_NID}_DISABLED_RULE`;
    const TARGET = "Officer Disabled Rule";
    let ruleId: number;
    let caseId: number;

    beforeAll(async () => {
      // Clear any leftover rules so only our disabled rule is in play.
      const existing = await request(app).get("/api/assignment-rules");
      for (const r of existing.body as { id: number }[]) {
        await request(app).delete(`/api/assignment-rules/${r.id}`);
      }

      const caseRes = await request(app)
        .post("/api/cases")
        .send({
          applicantName: "Disabled Rule User",
          nidNumber: NID,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 800000,
        });
      expect(caseRes.status).toBe(201);
      caseId = caseRes.body.id as number;

      const ruleRes = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_TEST_DISABLED_${Date.now()}`,
          conditionType: "loan_amount_gte",
          conditionValue: "100000",
          targetOfficer: TARGET,
          priority: 1,
          enabled: false,
        });
      expect(ruleRes.status).toBe(201);
      ruleId = ruleRes.body.id as number;
    });

    afterAll(async () => {
      if (ruleId != null) await request(app).delete(`/api/assignment-rules/${ruleId}`);
    });

    it("does not assign via a disabled rule, then assigns once it is enabled", async () => {
      // Disabled → excluded from the rules query → case stays unassigned.
      const run1 = await request(app)
        .post("/api/cases/auto-assign")
        .send({ triggeredBy: "int-test-43-disabled" });
      expect(run1.status).toBe(200);

      const get1 = await request(app).get(`/api/cases/${caseId}`);
      expect(get1.status).toBe(200);
      expect(get1.body.assignedOfficer).toBeNull();

      // Enable the rule → it now matches → case is assigned to its target.
      const patch = await request(app)
        .patch(`/api/assignment-rules/${ruleId}`)
        .send({ enabled: true });
      expect(patch.status).toBe(200);

      const run2 = await request(app)
        .post("/api/cases/auto-assign")
        .send({ triggeredBy: "int-test-43-enabled" });
      expect(run2.status).toBe(200);

      const get2 = await request(app).get(`/api/cases/${caseId}`);
      expect(get2.status).toBe(200);
      expect(get2.body.assignedOfficer).toBe(TARGET);
    });
  });

  // ── Run history retention (#40) ───────────────────────────────────────────

  describe("auto-assign run history retention (#40)", () => {
    // The prune runs on every insert, so after N+k runs only the newest N rows
    // survive. Uses a tiny retention window via env so the test stays fast.
    const original = process.env.AUTO_ASSIGN_RUN_RETENTION;

    beforeAll(() => {
      process.env.AUTO_ASSIGN_RUN_RETENTION = "3";
    });

    afterAll(() => {
      if (original === undefined) delete process.env.AUTO_ASSIGN_RUN_RETENTION;
      else process.env.AUTO_ASSIGN_RUN_RETENTION = original;
    });

    it("keeps only the newest N runs in the table", async () => {
      for (let i = 0; i < 6; i++) {
        const r = await request(app)
          .post("/api/cases/auto-assign")
          .send({ triggeredBy: `ret-${i}` });
        expect(r.status).toBe(200);
      }

      const hist = await request(app).get("/api/cases/auto-assign/history?limit=100");
      expect(hist.status).toBe(200);

      const triggers = (hist.body as { triggeredBy: string }[]).map((r) => r.triggeredBy);
      expect(triggers).toHaveLength(3);
      // The newest 3 inserts (by id) survive; the oldest 3 are pruned.
      expect([...triggers].sort()).toEqual(["ret-3", "ret-4", "ret-5"]);
    });
  });

  // ── Rule semantic validation guards loan routing ──────────────────────────

  describe("assignment-rule semantic validation", () => {
    // A structurally-valid but semantically-broken rule (non-numeric loan
    // threshold, unknown risk tier, missing target officer) silently matches
    // nothing or routes to a phantom officer. These must be rejected at write
    // time, including when a PATCH changes the condition type of an existing rule.
    const created: number[] = [];

    afterAll(async () => {
      for (const id of created) {
        await request(app).delete(`/api/assignment-rules/${id}`);
      }
    });

    it("rejects a loan_amount rule with a non-numeric threshold", async () => {
      const res = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_BAD_THRESHOLD_${Date.now()}`,
          conditionType: "loan_amount_gte",
          conditionValue: "a lot",
          targetOfficer: "Officer India",
        });
      expect(res.status).toBe(400);
      if (res.body.id != null) created.push(res.body.id as number);
    });

    it("rejects a risk_tier rule with an unknown tier", async () => {
      const res = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_BAD_TIER_${Date.now()}`,
          conditionType: "risk_tier",
          conditionValue: "extreme",
          targetOfficer: "Officer India",
        });
      expect(res.status).toBe(400);
      if (res.body.id != null) created.push(res.body.id as number);
    });

    it("rejects a catch_all rule with no targetOfficer", async () => {
      const res = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_NO_TARGET_${Date.now()}`,
          conditionType: "catch_all",
        });
      expect(res.status).toBe(400);
      if (res.body.id != null) created.push(res.body.id as number);
    });

    it("rejects a PATCH that turns a round_robin rule into catch_all without a targetOfficer", async () => {
      // round_robin needs no officer, so the original rule is valid.
      const create = await request(app)
        .post("/api/assignment-rules")
        .send({
          name: `INT_RR_TO_CATCHALL_${Date.now()}`,
          conditionType: "round_robin",
          priority: 50,
          enabled: false,
        });
      expect(create.status).toBe(201);
      const id = create.body.id as number;
      created.push(id);

      // Switching to catch_all (which routes to a single officer) without
      // supplying one must be rejected against the merged rule state.
      const patch = await request(app)
        .patch(`/api/assignment-rules/${id}`)
        .send({ conditionType: "catch_all" });
      expect(patch.status).toBe(400);
      expect(patch.body.error).toMatch(/targetOfficer/i);

      // Supplying the officer alongside the type change is accepted.
      const patchOk = await request(app)
        .patch(`/api/assignment-rules/${id}`)
        .send({ conditionType: "catch_all", targetOfficer: "Officer India" });
      expect(patchOk.status).toBe(200);
      expect(patchOk.body.conditionType).toBe("catch_all");
    });
  });
});
