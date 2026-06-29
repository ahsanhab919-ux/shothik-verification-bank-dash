import { Router, type IRouter } from "express";
import { eq, and, isNull, desc } from "drizzle-orm";
import { db, notificationsTable } from "@workspace/db";

const router: IRouter = Router();

function serializeNotification(row: typeof notificationsTable.$inferSelect) {
  return {
    id: row.id,
    officer: row.officer,
    type: row.type,
    title: row.title,
    body: row.body,
    caseId: row.caseId ?? null,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

router.get("/notifications", async (req, res): Promise<void> => {
  const officer = req.query.officer as string | undefined;
  const unreadOnly = req.query.unread === "true";

  if (!officer) {
    res.status(400).json({ error: "officer query param is required" });
    return;
  }

  const conditions = [eq(notificationsTable.officer, officer)];
  if (unreadOnly) conditions.push(isNull(notificationsTable.readAt));

  const rows = await db
    .select()
    .from(notificationsTable)
    .where(and(...conditions))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(50);

  res.json(rows.map(serializeNotification));
});

router.patch("/notifications/:id/read", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid notification id" }); return; }

  const [row] = await db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(eq(notificationsTable.id, id))
    .returning();

  if (!row) { res.status(404).json({ error: "Notification not found" }); return; }
  res.json(serializeNotification(row));
});

router.post("/notifications/mark-all-read", async (req, res): Promise<void> => {
  const body = req.body as Record<string, unknown>;
  const officer = typeof body.officer === "string" ? body.officer.trim() : "";
  if (!officer) { res.status(400).json({ error: "officer is required" }); return; }

  await db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(and(eq(notificationsTable.officer, officer), isNull(notificationsTable.readAt)));

  res.json({ ok: true });
});

export default router;
