import { Router, type IRouter } from "express";
import { eq, and, sql, count } from "drizzle-orm";
import { db, casesTable, AgentNotesArraySchema } from "@workspace/db";
import {
  CreateCaseBody,
  UpdateCaseBody,
  ListCasesResponse,
  GetCaseResponse,
  UpdateCaseResponse,
  CreateCaseResponse,
} from "@workspace/api-zod";
import { createNotification } from "../lib/notifier";
import { OpenLocationCode } from "open-location-code";
import geoip from "geoip-lite";

const olc = new OpenLocationCode();

const router: IRouter = Router();

const BD_BOUNDS = { latMin: 20.59, latMax: 26.64, lngMin: 88.01, lngMax: 92.68 };

async function reverseGeocode(lat: number, lng: number): Promise<{ district: string | null; division: string | null }> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=10&accept-language=en`;
    const resp = await fetch(url, {
      headers: { "User-Agent": "Shothik-Verification/1.0 (contact@shothik.app)" },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return { district: null, division: null };
    const data = await resp.json() as { address?: Record<string, string> };
    const addr = data.address ?? {};
    const district = addr.county ?? addr.district ?? addr.state_district ?? null;
    const division = addr.state ?? null;
    return { district, division };
  } catch {
    return { district: null, division: null };
  }
}

function normalizePlace(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+district\s*$/i, "")
    .replace(/\s+zila\s*$/i, "")
    .replace(/\s+sadar\s*$/i, "")
    .replace(/[^a-z0-9\u0980-\u09ff ]/g, "")
    .trim();
}

function districtMatchScore(claimedAddress: string, geocodedDistrict: string | null): {
  matched: boolean | null;
  claimedTokens: string[];
  geocodedDistrict: string | null;
} {
  if (!geocodedDistrict) return { matched: null, claimedTokens: [], geocodedDistrict: null };

  const geocodedNorm = normalizePlace(geocodedDistrict);
  const claimedTokens = claimedAddress
    .split(",")
    .map((p) => normalizePlace(p.trim()))
    .filter(Boolean);

  const matched = claimedTokens.some(
    (token) => token.includes(geocodedNorm) || geocodedNorm.includes(token)
  );

  return { matched, claimedTokens, geocodedDistrict };
}

async function computeGpsLayerScore(lat: number, lng: number, accuracy: number | null, claimedAddress: string) {
  const inBangladesh =
    lat >= BD_BOUNDS.latMin && lat <= BD_BOUNDS.latMax &&
    lng >= BD_BOUNDS.lngMin && lng <= BD_BOUNDS.lngMax;

  if (!inBangladesh) {
    return {
      status: "fail" as const,
      score: 0,
      details: { inBangladesh: false, lat, lng, accuracyMeters: accuracy, districtMatch: null },
    };
  }

  const acc = accuracy ?? 999;
  let baseScore = acc <= 50 ? 92 : acc <= 150 ? 74 : 50;
  let baseStatus: "pass" | "review" = acc <= 150 ? "pass" : "review";

  const geo = await reverseGeocode(lat, lng);
  const { matched, claimedTokens, geocodedDistrict } = districtMatchScore(claimedAddress, geo.district);

  let finalScore = baseScore;
  let finalStatus = baseStatus;
  let districtNote: string | undefined;

  if (matched === true) {
    finalScore = Math.min(95, baseScore + 8);
    districtNote = `GPS district "${geo.district}" matches claimed address`;
  } else if (matched === false) {
    finalScore = Math.max(0, baseScore - 25);
    finalStatus = "review";
    districtNote = `GPS district "${geo.district}" does NOT match claimed address tokens [${claimedTokens.join(", ")}] — manual review required`;
  }

  const plusCode = olc.encode(lat, lng, 11);

  return {
    status: finalStatus,
    score: finalScore,
    details: {
      inBangladesh: true,
      lat,
      lng,
      accuracyMeters: acc,
      plusCode,
      geocodedDistrict,
      geocodedDivision: geo.division,
      districtMatch: matched,
      ...(districtNote ? { districtNote } : {}),
      ...(acc > 150 ? { note: "Low GPS accuracy — manual review recommended" } : {}),
    },
  };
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
    const gpsScore = await computeGpsLayerScore(gpsLat, gpsLng, gpsAccuracy ?? null, claimedAddress);
    layerScores.gps = gpsScore;
    trustScore = Math.max(trustScore, gpsScore.score);
    const details = gpsScore.details as Record<string, unknown>;
    const districtNote = typeof details.districtNote === "string" ? ` ${details.districtNote}` : "";
    agentNotes.push({
      agent: "GPS_VERIFIER",
      timestamp: new Date().toISOString(),
      severity: gpsScore.status === "fail" ? "error" : gpsScore.status === "review" ? "warning" : "info",
      message: gpsScore.status === "pass"
        ? `GPS confirmed inside Bangladesh (accuracy: ${gpsAccuracy ?? "?"}m).${districtNote}`
        : gpsScore.status === "review"
        ? `GPS in Bangladesh but flagged for review (accuracy: ${gpsAccuracy ?? "?"}m).${districtNote}`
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

  // IP geolocation cross-check
  const rawIp = (req.headers["x-forwarded-for"] as string | undefined)
    ?.split(",")[0]?.trim() ?? (req.ip ?? "");
  const ipGeo = geoip.lookup(rawIp);
  if (ipGeo) {
    const ipCountry = ipGeo.country;
    const ipCity = ipGeo.city || ipGeo.region || "(unknown city)";
    if (gpsLat != null && gpsLng != null) {
      const inBD = ipCountry === "BD";
      const gpsInBD = (layerScores.gps as { details?: { inBangladesh?: boolean } } | undefined)?.details?.inBangladesh ?? false;
      const ipMatches = inBD === gpsInBD;
      layerScores.ipGeo = {
        score: ipMatches ? 80 : 30,
        status: ipMatches ? "pass" : "review",
        details: {
          ipCountry,
          ipCity,
          match: ipMatches,
          note: inBD
            ? `Submitting IP appears to be in Bangladesh (${ipCity}) — consistent with GPS`
            : `Submitting IP resolves to ${ipCountry} (${ipCity}) — does not match Bangladesh GPS claim`,
        },
      };
      if (!inBD && gpsInBD) {
        agentNotes.push({
          agent: "IP_GEO_CHECKER",
          timestamp: new Date().toISOString(),
          severity: "warning",
          message: `IP geolocation mismatch: submission came from ${ipCountry} (${ipCity}) but GPS claims Bangladesh — possible VPN or proxy use`,
        });
      }
    }
  }

  const notesValidation = AgentNotesArraySchema.safeParse(agentNotes);
  if (!notesValidation.success) {
    req.log.error({ error: notesValidation.error.message }, "Invalid agentNotes before insert");
    res.status(500).json({ error: `Invalid agentNotes: ${notesValidation.error.message}` });
    return;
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
      agentNotes: notesValidation.data,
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
  if (parsed.data.agentNotes != null) {
    const notesValidation = AgentNotesArraySchema.safeParse(parsed.data.agentNotes);
    if (!notesValidation.success) {
      res.status(400).json({ error: `Invalid agentNotes: ${notesValidation.error.message}` });
      return;
    }
    updates.agentNotes = notesValidation.data;
  }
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
