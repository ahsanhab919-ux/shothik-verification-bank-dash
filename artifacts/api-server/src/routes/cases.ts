import { Router, type IRouter } from "express";
import { eq, and, sql, count } from "drizzle-orm";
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

const BD_BOUNDS = { latMin: 20.59, latMax: 26.64, lngMin: 88.01, lngMax: 92.68 };

function computeGpsLayerScore(lat: number, lng: number, accuracy: number | null) {
  const inBangladesh =
    lat >= BD_BOUNDS.latMin && lat <= BD_BOUNDS.latMax &&
    lng >= BD_BOUNDS.lngMin && lng <= BD_BOUNDS.lngMax;

  if (!inBangladesh) {
    return {
      status: "fail" as const,
      score: 0,
      details: { inBangladesh: false, lat, lng, accuracyMeters: accuracy },
    };
  }

  const acc = accuracy ?? 999;
  if (acc <= 50) return { status: "pass" as const, score: 92, details: { inBangladesh: true, lat, lng, accuracyMeters: acc } };
  if (acc <= 150) return { status: "pass" as const, score: 74, details: { inBangladesh: true, lat, lng, accuracyMeters: acc } };
  return { status: "review" as const, score: 50, details: { inBangladesh: true, lat, lng, accuracyMeters: acc, note: "Low accuracy — manual review recommended" } };
}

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

  const { applicantName, nidNumber, claimedAddress, loanAmount, gpsLat, gpsLng, gpsAccuracy, premisesPhotoUrl } = parsed.data;

  const layerScores: Record<string, unknown> = {};
  const agentNotes: unknown[] = [];
  let trustScore = 0;

  if (gpsLat != null && gpsLng != null) {
    const gpsScore = computeGpsLayerScore(gpsLat, gpsLng, gpsAccuracy ?? null);
    layerScores.gps = gpsScore;
    trustScore = Math.max(trustScore, gpsScore.score);
    agentNotes.push({
      agent: "GPS_VERIFIER",
      timestamp: new Date().toISOString(),
      severity: gpsScore.status === "fail" ? "error" : gpsScore.status === "review" ? "warning" : "info",
      message: gpsScore.status === "pass"
        ? `GPS fix confirmed inside Bangladesh (accuracy: ${gpsAccuracy ?? "?"}m)`
        : gpsScore.status === "review"
        ? `GPS in Bangladesh but low accuracy (${gpsAccuracy ?? "?"}m) — manual review recommended`
        : "GPS coordinates fall outside Bangladesh boundary — flagged for review",
    });
  } else {
    agentNotes.push({
      agent: "GPS_VERIFIER",
      timestamp: new Date().toISOString(),
      severity: "warning",
      message: "No GPS data provided — applicant declined location permission or submitted from desktop",
    });
  }

  if (premisesPhotoUrl) {
    agentNotes.push({
      agent: "PHOTO_VERIFIER",
      timestamp: new Date().toISOString(),
      severity: "info",
      message: "Premises photo submitted — pending officer visual inspection",
    });
  }

  const [row] = await db
    .insert(casesTable)
    .values({
      applicantName,
      nidNumber,
      claimedAddress,
      loanAmount,
      status: "pending",
      trustScore,
      layerScores,
      fallbacks: [],
      agentNotes,
      gpsLat: gpsLat ?? null,
      gpsLng: gpsLng ?? null,
      gpsAccuracy: gpsAccuracy ?? null,
      premisesPhotoUrl: premisesPhotoUrl ?? null,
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
    gpsLat: row.gpsLat ?? null,
    gpsLng: row.gpsLng ?? null,
    gpsAccuracy: row.gpsAccuracy ?? null,
    premisesPhotoUrl: row.premisesPhotoUrl ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export default router;
