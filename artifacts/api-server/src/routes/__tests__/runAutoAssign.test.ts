/**
 * Unit tests for the runAutoAssign function.
 *
 * These tests mock @workspace/db so they run without a real database.
 * They cover the four key branches that previously had no test coverage:
 *   1. No rules configured  → all cases skipped with "no rules configured"
 *   2. Partial-match rules  → unmatched cases appear in skippedCases with "no rule matched"
 *   3. enableFallback=true  → zero skippedCases; all assigned round-robin
 *   4. Round-robin index    → advances correctly across fallback and rule-based assignments
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockInsert, mockSelect, mockUpdate, mockDelete } = vi.hoisted(() => {
  const mockInsert = vi.fn();
  const mockSelect = vi.fn();
  const mockUpdate = vi.fn();
  const mockDelete = vi.fn();
  return { mockInsert, mockSelect, mockUpdate, mockDelete };
});

vi.mock("@workspace/db", () => ({
  db: {
    insert: mockInsert,
    select: mockSelect,
    update: mockUpdate,
    delete: mockDelete,
  },
  casesTable: {
    id: "id",
    assignedOfficer: "assigned_officer",
    loanAmount: "loan_amount",
    trustScore: "trust_score",
  },
  assignmentRulesTable: {
    id: "id",
    priority: "priority",
    enabled: "enabled",
  },
  autoAssignRunsTable: {},
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((_col: unknown, _val: unknown) => ({ op: "eq" })),
  asc: vi.fn((_col: unknown) => ({ op: "asc" })),
  desc: vi.fn((_col: unknown) => ({ op: "desc" })),
  isNull: vi.fn((_col: unknown) => ({ op: "isNull" })),
  sql: vi.fn((..._args: unknown[]) => ({ op: "sql" })),
}));

vi.mock("../../lib/notifier.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  createNotificationsForOfficers: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../lib/challengeStore.js", () => ({
  CHALLENGE_TTL_MS: 300_000,
  storeChallenge: vi.fn().mockResolvedValue(undefined),
  consumeChallenge: vi.fn().mockResolvedValue(null),
  pruneExpiredChallenges: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@simplewebauthn/server", () => ({
  generateRegistrationOptions: vi.fn().mockResolvedValue({}),
  verifyRegistrationResponse: vi.fn(),
  generateAuthenticationOptions: vi.fn().mockResolvedValue({}),
  verifyAuthenticationResponse: vi.fn(),
}));

import { eq } from "drizzle-orm";
import { runAutoAssign } from "../assignmentRules.js";

// Officer names in the same order as OFFICERS constant in lib/officers.ts
const OFFICER_NAMES = [
  "Md. Karim Ahmed",
  "Fatima Begum",
  "Tariq Hossain",
  "Nusrat Islam",
  "Shafiq Rahman",
];

function makeFluentSelect(rows: unknown[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {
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
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}

function makeInsertVoid() {
  return { values: vi.fn().mockResolvedValue(undefined) };
}

function makeDeleteVoid() {
  return { where: vi.fn().mockResolvedValue(undefined) };
}

function makeUpdateVoid() {
  return {
    set: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    }),
  };
}

function makeCase(id: number, loanAmount = 50_000, trustScore = 50) {
  return {
    id,
    applicantName: `Applicant ${id}`,
    nidNumber: `NID${id}`,
    claimedAddress: "Dhaka, Bangladesh",
    loanAmount,
    trustScore,
    status: "pending",
    assignedOfficer: null,
    gpsLat: null,
    gpsLng: null,
    gpsAccuracy: null,
    premisesPhotoUrl: null,
    layerScores: {},
    agentNotes: [],
    fallbacks: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeRule(
  id: number,
  conditionType: string,
  opts: {
    conditionValue?: string | null;
    targetOfficer?: string | null;
    priority?: number;
    enabled?: boolean;
  } = {}
) {
  return {
    id,
    name: `Rule ${id}`,
    conditionType,
    conditionValue: opts.conditionValue ?? null,
    targetOfficer: opts.targetOfficer ?? null,
    priority: opts.priority ?? 0,
    enabled: opts.enabled ?? true,
    createdAt: new Date(),
  };
}

function setupDb(cases: unknown[], rules: unknown[]) {
  mockSelect
    .mockReturnValueOnce(makeFluentSelect(cases))
    .mockReturnValueOnce(makeFluentSelect(rules));
  mockInsert.mockReturnValue(makeInsertVoid());
  mockUpdate.mockReturnValue(makeUpdateVoid());
  mockDelete.mockReturnValue(makeDeleteVoid());
}

describe("runAutoAssign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── No unassigned cases ───────────────────────────────────────────────────

  describe("when there are no unassigned cases", () => {
    it("returns zeros immediately without touching rules", async () => {
      setupDb([], []);

      const result = await runAutoAssign();

      expect(result.assigned).toBe(0);
      expect(result.skipped).toBe(0);
      expect(result.assignments).toEqual([]);
      expect(result.skippedCases).toEqual([]);
    });

    it("still persists a run record to the DB", async () => {
      setupDb([], []);

      await runAutoAssign();

      expect(mockInsert).toHaveBeenCalledTimes(1);
    });
  });

  // ── No rules configured ───────────────────────────────────────────────────

  describe("when no rules are configured (and enableFallback is false)", () => {
    it("skips all cases with reason 'no rules configured'", async () => {
      const cases = [makeCase(1), makeCase(2), makeCase(3)];
      setupDb(cases, []);

      const result = await runAutoAssign();

      expect(result.assigned).toBe(0);
      expect(result.skipped).toBe(3);
      expect(result.assignments).toEqual([]);
      expect(result.skippedCases).toHaveLength(3);
      for (const s of result.skippedCases) {
        expect(s.reason).toBe("no rules configured");
      }
    });

    it("includes the correct caseId in every skipped entry", async () => {
      const cases = [makeCase(10), makeCase(20)];
      setupDb(cases, []);

      const result = await runAutoAssign();

      const skippedIds = result.skippedCases.map((s) => s.caseId);
      expect(skippedIds).toContain(10);
      expect(skippedIds).toContain(20);
    });

    it("does not call db.update (no assignments made)", async () => {
      setupDb([makeCase(1)], []);

      await runAutoAssign();

      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  // ── No rules + enableFallback ─────────────────────────────────────────────

  describe("when no rules are configured but enableFallback=true", () => {
    it("assigns all cases round-robin and has zero skippedCases", async () => {
      const cases = [makeCase(1), makeCase(2), makeCase(3)];
      setupDb(cases, []);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.assigned).toBe(3);
      expect(result.skipped).toBe(0);
      expect(result.skippedCases).toEqual([]);
      expect(result.assignments).toHaveLength(3);
    });

    it("assigns officers in OFFICERS order starting from index 0", async () => {
      const cases = [makeCase(1), makeCase(2), makeCase(3)];
      setupDb(cases, []);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.assignments[0].officer).toBe(OFFICER_NAMES[0]);
      expect(result.assignments[1].officer).toBe(OFFICER_NAMES[1]);
      expect(result.assignments[2].officer).toBe(OFFICER_NAMES[2]);
    });

    it("wraps round-robin index when case count exceeds officer count", async () => {
      const cases = Array.from({ length: 7 }, (_, i) => makeCase(i + 1));
      setupDb(cases, []);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.assignments[0].officer).toBe(OFFICER_NAMES[0]);
      expect(result.assignments[5].officer).toBe(OFFICER_NAMES[0]); // wraps
      expect(result.assignments[6].officer).toBe(OFFICER_NAMES[1]);
    });

    it("labels fallback assignments with '(fallback round-robin)'", async () => {
      setupDb([makeCase(1)], []);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.assignments[0].ruleName).toBe("(fallback round-robin)");
    });
  });

  // ── Partial-match rules ───────────────────────────────────────────────────

  describe("when rules only match a subset of cases (enableFallback=false)", () => {
    it("unmatched cases appear in skippedCases with reason 'no rule matched'", async () => {
      // Rule: loan_amount_gte 100000 → only the high-value case matches.
      const cases = [
        makeCase(1, 50_000),   // won't match
        makeCase(2, 150_000),  // will match
        makeCase(3, 30_000),   // won't match
      ];
      const rules = [
        makeRule(1, "loan_amount_gte", {
          conditionValue: "100000",
          targetOfficer: OFFICER_NAMES[0],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      expect(result.assigned).toBe(1);
      expect(result.skipped).toBe(2);

      const assignedIds = result.assignments.map((a) => a.caseId);
      expect(assignedIds).toContain(2);

      const skippedIds = result.skippedCases.map((s) => s.caseId);
      expect(skippedIds).toContain(1);
      expect(skippedIds).toContain(3);

      for (const s of result.skippedCases) {
        expect(s.reason).toBe("no rule matched");
      }
    });

    it("assigns correct officer from the matching rule", async () => {
      const cases = [makeCase(1, 200_000)];
      const rules = [
        makeRule(1, "loan_amount_gte", {
          conditionValue: "100000",
          targetOfficer: OFFICER_NAMES[2],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      expect(result.assignments[0].officer).toBe(OFFICER_NAMES[2]);
      expect(result.assignments[0].ruleName).toBe("Rule 1");
    });

    it("risk_tier rule matches cases whose trustScore falls in the tier range", async () => {
      // "critical" tier: trustScore 0-29
      const cases = [
        makeCase(1, 50_000, 15),   // critical → match
        makeCase(2, 50_000, 65),   // medium  → no match
      ];
      const rules = [
        makeRule(1, "risk_tier", {
          conditionValue: "critical",
          targetOfficer: OFFICER_NAMES[0],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      expect(result.assigned).toBe(1);
      expect(result.assignments[0].caseId).toBe(1);
      expect(result.skippedCases[0].caseId).toBe(2);
      expect(result.skippedCases[0].reason).toBe("no rule matched");
    });

    it("loan_amount_lte rule skips cases above the threshold", async () => {
      const cases = [
        makeCase(1, 20_000),   // lte 50000 → match
        makeCase(2, 80_000),   // lte 50000 → no match
      ];
      const rules = [
        makeRule(1, "loan_amount_lte", {
          conditionValue: "50000",
          targetOfficer: OFFICER_NAMES[1],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      expect(result.assigned).toBe(1);
      expect(result.assignments[0].caseId).toBe(1);
      expect(result.skippedCases[0].caseId).toBe(2);
    });
  });

  // ── Partial-match rules + enableFallback ──────────────────────────────────

  describe("when rules match some cases and enableFallback=true", () => {
    it("zero cases appear in skippedCases", async () => {
      const cases = [
        makeCase(1, 50_000),   // won't match rule
        makeCase(2, 150_000),  // matches rule
        makeCase(3, 30_000),   // won't match rule
      ];
      const rules = [
        makeRule(1, "loan_amount_gte", {
          conditionValue: "100000",
          targetOfficer: OFFICER_NAMES[0],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.skipped).toBe(0);
      expect(result.skippedCases).toEqual([]);
      expect(result.assigned).toBe(3);
    });

    it("rule-matched cases use the rule's targetOfficer, not round-robin", async () => {
      const cases = [
        makeCase(1, 50_000),   // fallback
        makeCase(2, 150_000),  // matches rule → OFFICER_NAMES[0]
      ];
      const rules = [
        makeRule(1, "loan_amount_gte", {
          conditionValue: "100000",
          targetOfficer: OFFICER_NAMES[0],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      const ruleMatch = result.assignments.find((a) => a.caseId === 2)!;
      expect(ruleMatch.officer).toBe(OFFICER_NAMES[0]);
      expect(ruleMatch.ruleName).toBe("Rule 1");
    });
  });

  // ── Round-robin index advancement ─────────────────────────────────────────

  describe("round-robin index advances correctly", () => {
    it("round_robin conditionType increments the shared index", async () => {
      const cases = [makeCase(1), makeCase(2), makeCase(3)];
      const rules = [makeRule(1, "round_robin")];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      expect(result.assignments[0].officer).toBe(OFFICER_NAMES[0]);
      expect(result.assignments[1].officer).toBe(OFFICER_NAMES[1]);
      expect(result.assignments[2].officer).toBe(OFFICER_NAMES[2]);
    });

    it("fallback round-robin index advances correctly even when interleaved with targetOfficer rule assignments", async () => {
      // A specific rule (loan_amount_gte) assigns high-value cases to a fixed officer
      // — that path does NOT increment roundRobinIndex. Low-value cases find no match
      // and go to fallback, which DOES increment roundRobinIndex.
      // The test confirms the fallback counter starts at 0 and advances sequentially,
      // unaffected by the targetOfficer assignments sandwiched between them.
      const cases = [
        makeCase(1, 200_000), // rule match → OFFICER_NAMES[0] (no index change)
        makeCase(2, 30_000),  // no match → fallback, roundRobinIndex=0 → OFFICER_NAMES[0], index→1
        makeCase(3, 150_000), // rule match → OFFICER_NAMES[0] (no index change)
        makeCase(4, 40_000),  // no match → fallback, roundRobinIndex=1 → OFFICER_NAMES[1], index→2
      ];
      const rules = [
        makeRule(1, "loan_amount_gte", {
          conditionValue: "100000",
          targetOfficer: OFFICER_NAMES[0],
        }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.assigned).toBe(4);
      expect(result.skipped).toBe(0);

      const byId = Object.fromEntries(result.assignments.map((a) => [a.caseId, a]));
      // Rule-matched cases go to fixed targetOfficer (index untouched)
      expect(byId[1].officer).toBe(OFFICER_NAMES[0]);
      expect(byId[1].ruleName).toBe("Rule 1");
      expect(byId[3].officer).toBe(OFFICER_NAMES[0]);
      expect(byId[3].ruleName).toBe("Rule 1");
      // Fallback cases advance the shared round-robin index sequentially
      expect(byId[2].officer).toBe(OFFICER_NAMES[0]); // fallback at index 0
      expect(byId[2].ruleName).toBe("(fallback round-robin)");
      expect(byId[4].officer).toBe(OFFICER_NAMES[1]); // fallback at index 1
      expect(byId[4].ruleName).toBe("(fallback round-robin)");
    });

    it("round_robin rule type increments the shared index, and catches all unmatched cases so fallback is never reached", async () => {
      // A round_robin rule always matches every case unconditionally.
      // This verifies the index advances via the rule-based round_robin path
      // and confirms enableFallback has no effect when a round_robin rule is present.
      const cases = [
        makeCase(1, 500_000), // does NOT match loan_amount_lte → falls to round_robin rule
        makeCase(2, 30_000),  // does NOT match loan_amount_gte (high threshold) → falls to round_robin rule
        makeCase(3, 80_000),  // same → round_robin rule
      ];
      const rules = [
        makeRule(1, "loan_amount_gte", {
          conditionValue: "1000000", // very high → no case matches
          targetOfficer: OFFICER_NAMES[4],
        }),
        makeRule(2, "round_robin", { priority: 1 }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign(undefined, { enableFallback: true });

      expect(result.assigned).toBe(3);
      expect(result.skipped).toBe(0);
      // All assigned via the round_robin rule (not fallback)
      expect(result.assignments.every((a) => a.ruleName === "Rule 2")).toBe(true);
      // roundRobinIndex advances through each officer in order
      const byId = Object.fromEntries(result.assignments.map((a) => [a.caseId, a]));
      expect(byId[1].officer).toBe(OFFICER_NAMES[0]);
      expect(byId[2].officer).toBe(OFFICER_NAMES[1]);
      expect(byId[3].officer).toBe(OFFICER_NAMES[2]);
    });

    it("catch_all rule assigns via targetOfficer and never uses round-robin index", async () => {
      const cases = [makeCase(1), makeCase(2)];
      const rules = [
        makeRule(1, "catch_all", { targetOfficer: OFFICER_NAMES[4] }),
      ];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      for (const a of result.assignments) {
        expect(a.officer).toBe(OFFICER_NAMES[4]);
      }
    });

    it("pure round_robin rule wraps officer index after exhausting all officers", async () => {
      const cases = Array.from({ length: 6 }, (_, i) => makeCase(i + 1));
      const rules = [makeRule(1, "round_robin")];
      setupDb(cases, rules);

      const result = await runAutoAssign();

      expect(result.assignments[0].officer).toBe(OFFICER_NAMES[0]);
      expect(result.assignments[4].officer).toBe(OFFICER_NAMES[4]);
      expect(result.assignments[5].officer).toBe(OFFICER_NAMES[0]); // wraps back
    });
  });

  // ── Run record persistence ────────────────────────────────────────────────

  describe("run record persistence", () => {
    it("always inserts exactly one auto-assign run record", async () => {
      const cases = [makeCase(1), makeCase(2)];
      const rules = [makeRule(1, "catch_all", { targetOfficer: OFFICER_NAMES[0] })];
      setupDb(cases, rules);

      await runAutoAssign();

      expect(mockInsert).toHaveBeenCalledTimes(1);
    });

    it("persists the triggeredBy value passed in options", async () => {
      setupDb([], []);

      await runAutoAssign(undefined, { triggeredBy: "scheduler" });

      const insertArg = (mockInsert.mock.calls[0][0] as Record<string, unknown>);
      // insert is called with autoAssignRunsTable; values() receives the payload
      const valuesArg = (mockInsert.mock.results[0].value as { values: ReturnType<typeof vi.fn> }).values.mock.calls[0][0] as Record<string, unknown>;
      expect(valuesArg.triggeredBy).toBe("scheduler");
    });

    it("updates one DB row per assigned case", async () => {
      const cases = [makeCase(1), makeCase(2), makeCase(3)];
      const rules = [makeRule(1, "round_robin")];
      setupDb(cases, rules);

      await runAutoAssign();

      // 3 cases assigned → 3 updates
      expect(mockUpdate).toHaveBeenCalledTimes(3);
    });

    it("does not call db.update when all cases are skipped", async () => {
      const cases = [makeCase(1), makeCase(2)];
      setupDb(cases, []); // no rules, no fallback → all skipped

      await runAutoAssign();

      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  // ── Disabled-rule exclusion (#43) ─────────────────────────────────────────

  describe("only enabled rules are loaded", () => {
    // The mocked select cannot enforce a WHERE clause, so this asserts at the
    // query-construction level: runAutoAssign must filter the rules query with
    // eq(enabled, true). If that filter is ever dropped, disabled rules would
    // silently start matching cases — this test fails first.
    it("applies the enabled = true filter when loading rules", async () => {
      setupDb([makeCase(1)], []);

      await runAutoAssign();

      // assignmentRulesTable.enabled is mocked as the string "enabled".
      expect(vi.mocked(eq)).toHaveBeenCalledWith("enabled", true);
    });
  });

  // ── Run history retention prune (#40) ─────────────────────────────────────

  describe("run history retention", () => {
    it("prunes old run rows after persisting a new run", async () => {
      setupDb([makeCase(1)], [makeRule(1, "round_robin")]);

      await runAutoAssign();

      // persistAndReturn issues a single retention DELETE after the insert.
      expect(mockDelete).toHaveBeenCalledTimes(1);
    });

    it("prunes even on the early-return no-cases path", async () => {
      setupDb([], []);

      await runAutoAssign();

      expect(mockDelete).toHaveBeenCalledTimes(1);
    });
  });
});
