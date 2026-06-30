import { Router, type IRouter } from "express";
import { eq, desc, and } from "drizzle-orm";
import { db, casesTable, appealsTable } from "@workspace/db";
import { OFFICERS } from "../lib/officers";
import { createNotification, createNotificationsForOfficers } from "../lib/notifier";

const router: IRouter = Router();

function serializeAppeal(row: typeof appealsTable.$inferSelect) {
  return {
    id: row.id,
    caseId: row.caseId,
    appealingOfficer: row.appealingOfficer,
    reason: row.reason,
    status: row.status,
    reviewedBy: row.reviewedBy ?? null,
    reviewNote: row.reviewNote ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

router.get("/cases/:id/appeals", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid case id" }); return; }

  const rows = await db
    .select()
    .from(appealsTable)
    .where(eq(appealsTable.caseId, id))
    .orderBy(desc(appealsTable.createdAt));

  res.json(rows.map(serializeAppeal));
});

router.post("/cases/:id/appeals", async (req, res): Promise<void> => {
  const caseId = parseInt(req.params.id, 10);
  if (isNaN(caseId)) { res.status(400).json({ error: "Invalid case id" }); return; }

  const body = req.body as Record<string, unknown>;
  const appealingOfficer = typeof body.appealingOfficer === "string" ? body.appealingOfficer.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!appealingOfficer) { res.status(400).json({ error: "appealingOfficer is required" }); return; }
  if (reason.length < 10) { res.status(400).json({ error: "reason must be at least 10 characters" }); return; }

  const [caseRow] = await db.select().from(casesTable).where(eq(casesTable.id, caseId));
  if (!caseRow) { res.status(404).json({ error: "Case not found" }); return; }
  if (caseRow.status !== "rejected") { res.status(400).json({ error: "Appeals can only be submitted for rejected cases" }); return; }

  const [existingAppeal] = await db
    .select()
    .from(appealsTable)
    .where(and(eq(appealsTable.caseId, caseId), eq(appealsTable.appealingOfficer, appealingOfficer)));
  if (existingAppeal) {
    res.status(409).json({ error: "An appeal from this officer for this case already exists" });
    return;
  }

  const [row] = await db
    .insert(appealsTable)
    .values({ caseId, appealingOfficer, reason, status: "pending" })
    .returning();

  req.log.info({ caseId, appealId: row.id }, "Appeal submitted");

  const reviewerNames = OFFICERS
    .map((o) => o.name)
    .filter((n) => n !== appealingOfficer);
  createNotificationsForOfficers(reviewerNames, {
    type: "appeal_submitted",
    title: "Appeal pending your review",
    body: `${appealingOfficer} submitted an appeal on Case #${caseId}. Your review is needed.`,
    caseId,
  }).catch(() => {});

  res.status(201).json(serializeAppeal(row));
});

router.get("/appeals", async (req, res): Promise<void> => {
  const status = req.query.status as string | undefined;

  const rows = await (
    status && ["pending", "upheld", "dismissed"].includes(status)
      ? db.select().from(appealsTable).where(eq(appealsTable.status, status as "pending" | "upheld" | "dismissed")).orderBy(desc(appealsTable.createdAt))
      : db.select().from(appealsTable).orderBy(desc(appealsTable.createdAt))
  );
  res.json(rows.map(serializeAppeal));
});

router.patch("/appeals/:id/review", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid appeal id" }); return; }

  const body = req.body as Record<string, unknown>;
  const status = body.status as string;
  const reviewedBy = typeof body.reviewedBy === "string" ? body.reviewedBy.trim() : "";
  const reviewNote = typeof body.reviewNote === "string" ? body.reviewNote.trim() : null;

  if (!["upheld", "dismissed"].includes(status)) {
    res.status(400).json({ error: "status must be upheld or dismissed" }); return;
  }
  if (!reviewedBy) { res.status(400).json({ error: "reviewedBy is required" }); return; }

  const [existing] = await db.select().from(appealsTable).where(eq(appealsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Appeal not found" }); return; }

  if (existing.status !== "pending") {
    res.status(409).json({ error: `Appeal is already ${existing.status} and cannot be reviewed again` }); return;
  }

  if (existing.appealingOfficer === reviewedBy) {
    res.status(403).json({ error: "An officer cannot review their own appeal" }); return;
  }

  const [row] = await db
    .update(appealsTable)
    .set({ status, reviewedBy, reviewNote: reviewNote || null })
    .where(and(eq(appealsTable.id, id), eq(appealsTable.status, "pending")))
    .returning();

  if (!row) {
    res.status(409).json({ error: "Appeal is no longer pending and cannot be reviewed again" }); return;
  }

  req.log.info({ appealId: id, status, reviewedBy }, "Appeal reviewed");

  createNotification({
    officer: row.appealingOfficer,
    type: "appeal_reviewed",
    title: `Your appeal was ${status}`,
    body: `${reviewedBy} reviewed your appeal on Case #${row.caseId}: ${status}. ${reviewNote ? `Note: ${reviewNote}` : ""}`.trim(),
    caseId: row.caseId,
  }).catch(() => {});

  res.json(serializeAppeal(row));
});

export default router;
