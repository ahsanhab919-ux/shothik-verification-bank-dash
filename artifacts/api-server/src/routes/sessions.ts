import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, sessionsTable } from "@workspace/db";
import { randomBytes } from "crypto";
import {
  CreateSessionBody,
  UpdateSessionBody,
  CreateSessionResponse,
  GetSessionResponse,
  UpdateSessionResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const token = randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

  const [row] = await db
    .insert(sessionsTable)
    .values({
      token,
      caseId: parsed.data.caseId ?? null,
      currentStep: 0,
      stepData: {},
      expiresAt,
    })
    .returning();

  req.log.info({ sessionId: row.id }, "Session created");
  res.status(201).json(CreateSessionResponse.parse(serializeSession(row)));
});

router.get("/sessions/:token", async (req, res): Promise<void> => {
  const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;

  const [row] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.token, token));

  if (!row) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  if (row.expiresAt < new Date()) {
    res.status(404).json({ error: "Session expired" });
    return;
  }

  res.json(GetSessionResponse.parse(serializeSession(row)));
});

router.patch("/sessions/:token", async (req, res): Promise<void> => {
  const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;

  const parsed = UpdateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [existing] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.token, token));

  if (!existing) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.currentStep != null) updates.currentStep = parsed.data.currentStep;
  if (parsed.data.stepData != null) {
    updates.stepData = { ...(existing.stepData as object), ...parsed.data.stepData };
  }
  if ("caseId" in parsed.data) updates.caseId = parsed.data.caseId ?? null;

  const [row] = await db
    .update(sessionsTable)
    .set(updates)
    .where(eq(sessionsTable.token, token))
    .returning();

  res.json(UpdateSessionResponse.parse(serializeSession(row)));
});

function serializeSession(row: typeof sessionsTable.$inferSelect) {
  return {
    id: row.id,
    token: row.token,
    caseId: row.caseId ?? null,
    currentStep: row.currentStep,
    stepData: (row.stepData as Record<string, unknown>) ?? {},
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export default router;
