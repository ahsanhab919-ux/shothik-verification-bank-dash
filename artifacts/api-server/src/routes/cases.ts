import { Router, type IRouter } from "express";
import { eq, and, ilike, sql, count, avg } from "drizzle-orm";
import { db, casesTable } from "@workspace/db";
import {
  CreateCaseBody,
  UpdateCaseBody,
  ListCasesResponse,
  GetCaseResponse,
  UpdateCaseResponse,
  CreateCaseResponse,
} from "@workspace/api-zod";
import { createNotification } from "../lib/notifier";

const router: IRouter = Router();

router.get("/cases", async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(100, parseInt(String(req.query.limit ?? "20"), 10) || 20);
  const offset = (page - 1) * limit;
  const status = req.query.status as string | undefined;
  const search = req.query.search as string | undefined;
  const assignedOfficer = req.query.assignedOfficer as string | undefined;

  const conditions = [];
  if (status) conditions.push(eq(casesTable.status, status));
  if (assignedOfficer) conditions.push(eq(casesTable.assignedOfficer, assignedOfficer));
  if (search) {
    conditions.push(
      sql`(${casesTable.applicantName} ilike ${"%" + search + "%"} OR ${casesTable.nidNumber} ilike ${"%" + search + "%"})`
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [countRow]] = await Promise.all([
    db.select().from(casesTable).where(where).orderBy(sql`${casesTable.createdAt} desc`).limit(limit).offset(offset),
    db.select({ total: count() }).from(casesTable).where(where),
  ]);

  const total = Number(countRow?.total ?? 0);
  const serialized = rows.map(serializeCase);

  res.json(
    ListCasesResponse.parse({ cases: serialized, total, page, limit })
  );
});

router.post("/cases", async (req, res): Promise<void> => {
  const parsed = CreateCaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { applicantName, nidNumber, claimedAddress, loanAmount } = parsed.data;

  const [row] = await db
    .insert(casesTable)
    .values({
      applicantName,
      nidNumber,
      claimedAddress,
      loanAmount,
      status: "pending",
      trustScore: 0,
      layerScores: {},
      fallbacks: [],
      agentNotes: [],
    })
    .returning();

  req.log.info({ caseId: row.id }, "Case created");
  res.status(201).json(CreateCaseResponse.parse(serializeCase(row)));
});

router.get("/cases/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid case id" });
    return;
  }

  const [row] = await db.select().from(casesTable).where(eq(casesTable.id, id));
  if (!row) {
    res.status(404).json({ error: "Case not found" });
    return;
  }

  res.json(GetCaseResponse.parse(serializeCase(row)));
});

router.patch("/cases/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid case id" });
    return;
  }

  const parsed = UpdateCaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.status != null) updates.status = parsed.data.status;
  if (parsed.data.trustScore != null) updates.trustScore = parsed.data.trustScore;
  if (parsed.data.layerScores != null) updates.layerScores = parsed.data.layerScores;
  if (parsed.data.fallbacks != null) updates.fallbacks = parsed.data.fallbacks;
  if (parsed.data.agentNotes != null) updates.agentNotes = parsed.data.agentNotes;
  if ("assignedOfficer" in parsed.data) updates.assignedOfficer = parsed.data.assignedOfficer;

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  const [row] = await db
    .update(casesTable)
    .set(updates)
    .where(eq(casesTable.id, id))
    .returning();

  if (!row) {
    res.status(404).json({ error: "Case not found" });
    return;
  }

  req.log.info({ caseId: row.id, status: row.status }, "Case updated");

  if (updates.assignedOfficer && typeof updates.assignedOfficer === "string") {
    createNotification({
      officer: updates.assignedOfficer,
      type: "assignment",
      title: "New case assigned to you",
      body: `Case #${row.id} (${row.applicantName}) has been assigned to you for verification.`,
      caseId: row.id,
    }).catch(() => {});
  }

  res.json(UpdateCaseResponse.parse(serializeCase(row)));
});

function serializeCase(row: typeof casesTable.$inferSelect) {
  return {
    id: row.id,
    applicantName: row.applicantName,
    nidNumber: row.nidNumber,
    claimedAddress: row.claimedAddress,
    loanAmount: row.loanAmount,
    status: row.status,
    trustScore: row.trustScore,
    layerScores: (row.layerScores as Record<string, unknown>) ?? {},
    fallbacks: row.fallbacks ?? [],
    agentNotes: (row.agentNotes as unknown[]) ?? [],
    assignedOfficer: row.assignedOfficer ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export default router;
