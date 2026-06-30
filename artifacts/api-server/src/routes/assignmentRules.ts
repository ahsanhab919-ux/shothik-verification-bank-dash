import { Router, type IRouter } from "express";
import { eq, asc, desc, isNull, sql } from "drizzle-orm";
import { db, casesTable, assignmentRulesTable, autoAssignRunsTable } from "@workspace/db";
import { OFFICERS } from "../lib/officers";

const router: IRouter = Router();

const RISK_TIER_RANGES: Record<string, { min: number; max: number }> = {
  critical: { min: 0, max: 29 },
  high: { min: 30, max: 59 },
  medium: { min: 60, max: 79 },
  low: { min: 80, max: 100 },
};

const VALID_CONDITION_TYPES = [
  "loan_amount_gte",
  "loan_amount_lte",
  "risk_tier",
  "round_robin",
  "catch_all",
] as const;

type ConditionType = typeof VALID_CONDITION_TYPES[number];

function validateRuleInput(body: unknown): { data: {
  name: string;
  conditionType: ConditionType;
  conditionValue?: string | null;
  targetOfficer?: string | null;
  priority?: number;
  enabled?: boolean;
} } | { error: string } {
  if (typeof body !== "object" || body === null) return { error: "Body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.name !== "string" || b.name.trim() === "") return { error: "name is required" };
  if (!VALID_CONDITION_TYPES.includes(b.conditionType as ConditionType)) {
    return { error: `conditionType must be one of: ${VALID_CONDITION_TYPES.join(", ")}` };
  }
  if (b.priority != null && (typeof b.priority !== "number" || b.priority < 0)) {
    return { error: "priority must be a non-negative number" };
  }
  return {
    data: {
      name: b.name.trim(),
      conditionType: b.conditionType as ConditionType,
      conditionValue: typeof b.conditionValue === "string" ? b.conditionValue : null,
      targetOfficer: typeof b.targetOfficer === "string" ? b.targetOfficer : null,
      priority: typeof b.priority === "number" ? Math.floor(b.priority) : undefined,
      enabled: typeof b.enabled === "boolean" ? b.enabled : undefined,
    },
  };
}

function validateRuleUpdate(body: unknown): { data: Partial<{
  name: string;
  conditionType: ConditionType;
  conditionValue: string | null;
  targetOfficer: string | null;
  priority: number;
  enabled: boolean;
}> } | { error: string } {
  if (typeof body !== "object" || body === null) return { error: "Body must be an object" };
  const b = body as Record<string, unknown>;
  const data: Partial<{
    name: string;
    conditionType: ConditionType;
    conditionValue: string | null;
    targetOfficer: string | null;
    priority: number;
    enabled: boolean;
  }> = {};
  if ("name" in b) {
    if (typeof b.name !== "string" || b.name.trim() === "") return { error: "name must be a non-empty string" };
    data.name = b.name.trim();
  }
  if ("conditionType" in b) {
    if (!VALID_CONDITION_TYPES.includes(b.conditionType as ConditionType)) return { error: "invalid conditionType" };
    data.conditionType = b.conditionType as ConditionType;
  }
  if ("conditionValue" in b) data.conditionValue = typeof b.conditionValue === "string" ? b.conditionValue : null;
  if ("targetOfficer" in b) data.targetOfficer = typeof b.targetOfficer === "string" ? b.targetOfficer : null;
  if ("priority" in b) {
    if (typeof b.priority !== "number" || b.priority < 0) return { error: "priority must be a non-negative number" };
    data.priority = Math.floor(b.priority);
  }
  if ("enabled" in b) {
    if (typeof b.enabled !== "boolean") return { error: "enabled must be a boolean" };
    data.enabled = b.enabled;
  }
  return { data };
}

const VALID_RISK_TIERS = Object.keys(RISK_TIER_RANGES);

// Condition types whose match always routes to a single named officer. Without a
// targetOfficer the engine silently `continue`s past the matched rule, so the
// case ends up skipped — a confusing, invisible failure. round_robin is the only
// type that distributes across all officers and needs no targetOfficer.
const TYPES_REQUIRING_OFFICER: ConditionType[] = [
  "loan_amount_gte",
  "loan_amount_lte",
  "risk_tier",
  "catch_all",
];

/**
 * Validate the *semantics* of a complete rule (after any create/update merge).
 * The engine reads conditionValue/targetOfficer per conditionType; a rule that
 * is structurally valid but semantically wrong (non-numeric loan threshold,
 * misspelled risk tier, missing target officer) matches nothing or routes to a
 * phantom officer and silently breaks loan routing. Reject those at write time.
 * Returns an error string, or null when the rule is sound.
 */
function validateRuleSemantics(rule: {
  conditionType: ConditionType;
  conditionValue?: string | null;
  targetOfficer?: string | null;
}): string | null {
  const { conditionType, conditionValue, targetOfficer } = rule;

  if (conditionType === "loan_amount_gte" || conditionType === "loan_amount_lte") {
    const v = conditionValue?.trim() ?? "";
    if (!/^\d+$/.test(v)) {
      return `${conditionType} requires conditionValue to be a non-negative whole number`;
    }
  }

  if (conditionType === "risk_tier") {
    if (!conditionValue || !VALID_RISK_TIERS.includes(conditionValue)) {
      return `risk_tier requires conditionValue to be one of: ${VALID_RISK_TIERS.join(", ")}`;
    }
  }

  if (TYPES_REQUIRING_OFFICER.includes(conditionType)) {
    if (!targetOfficer || targetOfficer.trim() === "") {
      return `${conditionType} requires a targetOfficer`;
    }
  }

  return null;
}

function serializeRule(row: typeof assignmentRulesTable.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    conditionType: row.conditionType,
    conditionValue: row.conditionValue ?? null,
    targetOfficer: row.targetOfficer ?? null,
    priority: row.priority,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
  };
}

router.get("/assignment-rules", async (_req, res): Promise<void> => {
  const rules = await db
    .select()
    .from(assignmentRulesTable)
    .orderBy(asc(assignmentRulesTable.priority), asc(assignmentRulesTable.id));
  res.json(rules.map(serializeRule));
});

router.post("/assignment-rules", async (req, res): Promise<void> => {
  const result = validateRuleInput(req.body);
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const semanticError = validateRuleSemantics(result.data);
  if (semanticError) {
    res.status(400).json({ error: semanticError });
    return;
  }

  const [row] = await db
    .insert(assignmentRulesTable)
    .values({
      name: result.data.name,
      conditionType: result.data.conditionType,
      conditionValue: result.data.conditionValue ?? null,
      targetOfficer: result.data.targetOfficer ?? null,
      priority: result.data.priority ?? 0,
      enabled: result.data.enabled ?? true,
    })
    .returning();

  res.status(201).json(serializeRule(row));
});

router.patch("/assignment-rules/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const result = validateRuleUpdate(req.body);
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const updates: Record<string, unknown> = { ...result.data };

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  // Load the current rule so the partial update can be validated against the
  // merged result — e.g. changing only the conditionType must still satisfy the
  // value/officer requirements of the new type.
  const [existing] = await db
    .select()
    .from(assignmentRulesTable)
    .where(eq(assignmentRulesTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "Rule not found" });
    return;
  }

  const semanticError = validateRuleSemantics({
    conditionType: (("conditionType" in updates
      ? updates.conditionType
      : existing.conditionType) as ConditionType),
    conditionValue: "conditionValue" in updates
      ? (updates.conditionValue as string | null)
      : existing.conditionValue,
    targetOfficer: "targetOfficer" in updates
      ? (updates.targetOfficer as string | null)
      : existing.targetOfficer,
  });
  if (semanticError) {
    res.status(400).json({ error: semanticError });
    return;
  }

  const [row] = await db
    .update(assignmentRulesTable)
    .set(updates)
    .where(eq(assignmentRulesTable.id, id))
    .returning();

  if (!row) {
    res.status(404).json({ error: "Rule not found" });
    return;
  }

  res.json(serializeRule(row));
});

router.delete("/assignment-rules/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [row] = await db
    .delete(assignmentRulesTable)
    .where(eq(assignmentRulesTable.id, id))
    .returning();

  if (!row) {
    res.status(404).json({ error: "Rule not found" });
    return;
  }

  res.status(204).end();
});

const DEFAULT_RUN_HISTORY_RETENTION = 500;

/**
 * Maximum number of auto_assign_runs rows to keep. Configurable via the
 * AUTO_ASSIGN_RUN_RETENTION env var (positive integer); read at call time so
 * the value can be adjusted in tests. Without retention, the nightly scheduler
 * plus manual runs would grow this audit table without bound.
 */
function getRunHistoryRetention(): number {
  const raw = process.env.AUTO_ASSIGN_RUN_RETENTION;
  if (raw) {
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return DEFAULT_RUN_HISTORY_RETENTION;
}

export async function runAutoAssign(
  log?: { info: (obj: object, msg: string) => void },
  options?: { enableFallback?: boolean; triggeredBy?: string }
): Promise<{
  assigned: number;
  skipped: number;
  assignments: { caseId: number; officer: string; ruleName: string }[];
  skippedCases: { caseId: number; reason: string }[];
}> {
  const enableFallback = options?.enableFallback ?? false;
  const triggeredBy = options?.triggeredBy ?? "unknown";

  const [unassignedCases, rules] = await Promise.all([
    db
      .select()
      .from(casesTable)
      .where(isNull(casesTable.assignedOfficer))
      .orderBy(asc(casesTable.id)),
    db
      .select()
      .from(assignmentRulesTable)
      .where(eq(assignmentRulesTable.enabled, true))
      .orderBy(asc(assignmentRulesTable.priority), asc(assignmentRulesTable.id)),
  ]);

  async function persistAndReturn(result: {
    assigned: number;
    skipped: number;
    assignments: { caseId: number; officer: string; ruleName: string }[];
    skippedCases: { caseId: number; reason: string }[];
  }) {
    await db.insert(autoAssignRunsTable).values({
      triggeredBy,
      assignedCount: result.assigned,
      skippedCount: result.skipped,
      assignments: result.assignments,
      skippedCases: result.skippedCases,
    });

    // Retention: keep only the newest N rows so the audit table cannot grow
    // without bound from the nightly scheduler. id DESC is the tiebreaker so
    // rows inserted with identical timestamps prune deterministically.
    const retention = getRunHistoryRetention();
    await db.delete(autoAssignRunsTable).where(
      sql`${autoAssignRunsTable.id} NOT IN (
        SELECT id FROM ${autoAssignRunsTable}
        ORDER BY ${autoAssignRunsTable.createdAt} DESC, id DESC
        LIMIT ${retention}
      )`
    );
    log?.info(
      { assigned: result.assigned, skipped: result.skipped, skippedCaseIds: result.skippedCases.map((s) => s.caseId) },
      "Auto-assign run complete"
    );
    return result;
  }

  if (unassignedCases.length === 0) {
    return persistAndReturn({ assigned: 0, skipped: 0, assignments: [], skippedCases: [] });
  }

  if (rules.length === 0 && !enableFallback) {
    const skippedCases = unassignedCases.map((c) => ({
      caseId: c.id,
      reason: "no rules configured",
    }));
    return persistAndReturn({ assigned: 0, skipped: unassignedCases.length, assignments: [], skippedCases });
  }

  const officerNames = OFFICERS.map((o) => o.name);
  let roundRobinIndex = 0;

  const assignments: { caseId: number; officer: string; ruleName: string }[] = [];
  const skippedCases: { caseId: number; reason: string }[] = [];

  for (const c of unassignedCases) {
    let matched = false;

    for (const rule of rules) {
      let matches = false;

      if (rule.conditionType === "catch_all") {
        matches = true;
      } else if (rule.conditionType === "round_robin") {
        matches = true;
      } else if (rule.conditionType === "loan_amount_gte" && rule.conditionValue) {
        matches = c.loanAmount >= parseInt(rule.conditionValue, 10);
      } else if (rule.conditionType === "loan_amount_lte" && rule.conditionValue) {
        matches = c.loanAmount <= parseInt(rule.conditionValue, 10);
      } else if (rule.conditionType === "risk_tier" && rule.conditionValue) {
        const range = RISK_TIER_RANGES[rule.conditionValue];
        if (range) {
          matches = c.trustScore >= range.min && c.trustScore <= range.max;
        }
      }

      if (matches) {
        let officer: string;

        if (rule.conditionType === "round_robin") {
          officer = officerNames[roundRobinIndex % officerNames.length];
          roundRobinIndex++;
        } else if (rule.targetOfficer) {
          officer = rule.targetOfficer;
        } else {
          continue;
        }

        assignments.push({ caseId: c.id, officer, ruleName: rule.name });
        matched = true;
        break;
      }
    }

    if (!matched) {
      if (enableFallback) {
        const officer = officerNames[roundRobinIndex % officerNames.length];
        roundRobinIndex++;
        assignments.push({ caseId: c.id, officer, ruleName: "(fallback round-robin)" });
      } else {
        skippedCases.push({ caseId: c.id, reason: "no rule matched" });
      }
    }
  }

  if (assignments.length > 0) {
    await Promise.all(
      assignments.map(({ caseId, officer }) =>
        db
          .update(casesTable)
          .set({ assignedOfficer: officer })
          .where(eq(casesTable.id, caseId))
      )
    );
  }

  return persistAndReturn({
    assigned: assignments.length,
    skipped: skippedCases.length,
    assignments,
    skippedCases,
  });
}

router.get("/cases/auto-assign/history", async (req, res): Promise<void> => {
  const limitParam = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 20;
  const limit = isNaN(limitParam) || limitParam < 1 ? 20 : Math.min(limitParam, 100);

  const runs = await db
    .select()
    .from(autoAssignRunsTable)
    .orderBy(desc(autoAssignRunsTable.createdAt))
    .limit(limit);

  res.json(
    runs.map((r) => ({
      id: r.id,
      triggeredBy: r.triggeredBy,
      assignedCount: r.assignedCount,
      skippedCount: r.skippedCount,
      assignments: r.assignments,
      skippedCases: r.skippedCases,
      createdAt: r.createdAt.toISOString(),
    }))
  );
});

router.post("/cases/auto-assign", async (req, res): Promise<void> => {
  const body = req.body as Record<string, unknown> | undefined;
  const enableFallback = typeof body?.enableFallback === "boolean" ? body.enableFallback : false;
  const triggeredBy = typeof body?.triggeredBy === "string" && body.triggeredBy.trim() ? body.triggeredBy.trim() : "manual";
  const result = await runAutoAssign(req.log, { enableFallback, triggeredBy });
  res.json(result);
});

export default router;
