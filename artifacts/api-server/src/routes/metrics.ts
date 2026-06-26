import { Router, type IRouter } from "express";
import { eq, sql, count } from "drizzle-orm";
import { db, casesTable } from "@workspace/db";
import { GetMetricsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/metrics", async (req, res): Promise<void> => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [
    [totalRow],
    [pendingRow],
    [processingRow],
    [reviewRow],
    [approvedTodayRow],
    [rejectedTodayRow],
    [avgScoreRow],
  ] = await Promise.all([
    db.select({ c: count() }).from(casesTable),
    db.select({ c: count() }).from(casesTable).where(eq(casesTable.status, "pending")),
    db.select({ c: count() }).from(casesTable).where(eq(casesTable.status, "processing")),
    db.select({ c: count() }).from(casesTable).where(eq(casesTable.status, "review")),
    db
      .select({ c: count() })
      .from(casesTable)
      .where(
        sql`${casesTable.status} = 'approved' AND ${casesTable.updatedAt} >= ${today.toISOString()}`
      ),
    db
      .select({ c: count() })
      .from(casesTable)
      .where(
        sql`${casesTable.status} = 'rejected' AND ${casesTable.updatedAt} >= ${today.toISOString()}`
      ),
    db
      .select({ avg: sql<string>`COALESCE(AVG(${casesTable.trustScore}), 0)` })
      .from(casesTable)
      .where(sql`${casesTable.trustScore} > 0`),
  ]);

  const metrics = {
    totalCases: Number(totalRow?.c ?? 0),
    pendingCases: Number(pendingRow?.c ?? 0),
    processingCases: Number(processingRow?.c ?? 0),
    reviewCases: Number(reviewRow?.c ?? 0),
    approvedToday: Number(approvedTodayRow?.c ?? 0),
    rejectedToday: Number(rejectedTodayRow?.c ?? 0),
    averageTrustScore: Math.round(Number(avgScoreRow?.avg ?? 0)),
    agentUptime: 99,
  };

  res.json(GetMetricsResponse.parse(metrics));
});

export default router;
