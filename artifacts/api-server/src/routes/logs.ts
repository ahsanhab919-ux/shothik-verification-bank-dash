import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, agentLogsTable } from "@workspace/db";
import {
  ListLogsResponse,
  CreateLogBody,
  CreateLogResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/logs", async (req, res): Promise<void> => {
  const limit = Math.min(200, parseInt(String(req.query.limit ?? "50"), 10) || 50);
  const caseIdRaw = req.query.caseId;
  const caseId = caseIdRaw ? parseInt(String(caseIdRaw), 10) : undefined;

  const rows = await db
    .select()
    .from(agentLogsTable)
    .where(caseId && !isNaN(caseId) ? eq(agentLogsTable.caseId, caseId) : undefined)
    .orderBy(desc(agentLogsTable.createdAt))
    .limit(limit);

  const serialized = rows.map(serializeLog).reverse();
  res.json(ListLogsResponse.parse(serialized));
});

router.post("/logs", async (req, res): Promise<void> => {
  const parsed = CreateLogBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [row] = await db
    .insert(agentLogsTable)
    .values({
      level: parsed.data.level,
      agentName: parsed.data.agentName,
      message: parsed.data.message,
      caseId: parsed.data.caseId ?? null,
    })
    .returning();

  res.status(201).json(CreateLogResponse.parse(serializeLog(row)));
});

function serializeLog(row: typeof agentLogsTable.$inferSelect) {
  return {
    id: row.id,
    level: row.level,
    agentName: row.agentName,
    message: row.message,
    caseId: row.caseId ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export default router;
