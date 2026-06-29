import { Router, type IRouter } from "express";
import { sql, count } from "drizzle-orm";
import { db, casesTable } from "@workspace/db";

const router: IRouter = Router();

router.get("/analytics", async (req, res): Promise<void> => {
  const [dailyRows, workloadRows, rateRow] = await Promise.all([
    db.execute<{
      date: string;
      status: string;
      cnt: string;
    }>(sql`
      SELECT
        DATE(created_at AT TIME ZONE 'Asia/Dhaka')::text AS date,
        status,
        COUNT(*)::text AS cnt
      FROM cases
      WHERE created_at >= NOW() - INTERVAL '30 days'
      GROUP BY 1, 2
      ORDER BY 1 ASC
    `),

    db.execute<{
      officer: string;
      total: string;
      pending: string;
      approved: string;
      rejected: string;
      review: string;
    }>(sql`
      SELECT
        assigned_officer AS officer,
        COUNT(*)::text AS total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END)::text AS pending,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END)::text AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END)::text AS rejected,
        SUM(CASE WHEN status = 'review' THEN 1 ELSE 0 END)::text AS review
      FROM cases
      WHERE assigned_officer IS NOT NULL
      GROUP BY assigned_officer
      ORDER BY total DESC
    `),

    db.execute<{ approval_rate: string }>(sql`
      SELECT
        ROUND(
          100.0 * SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END)
          / NULLIF(SUM(CASE WHEN status IN ('approved','rejected') THEN 1 ELSE 0 END), 0),
          1
        )::text AS approval_rate
      FROM cases
    `),
  ]);

  const dateMap = new Map<string, Record<string, number>>();
  for (const row of dailyRows.rows) {
    if (!dateMap.has(row.date)) {
      dateMap.set(row.date, { approved: 0, rejected: 0, review: 0, pending: 0, processing: 0 });
    }
    const entry = dateMap.get(row.date)!;
    entry[row.status] = parseInt(row.cnt, 10);
  }

  const dailyStats = Array.from(dateMap.entries()).map(([date, counts]) => ({
    date,
    ...counts,
  }));

  const officerWorkload = workloadRows.rows.map((r) => ({
    officer: r.officer,
    total: parseInt(r.total, 10),
    pending: parseInt(r.pending, 10),
    approved: parseInt(r.approved, 10),
    rejected: parseInt(r.rejected, 10),
    review: parseInt(r.review, 10),
  }));

  const approvalRate = parseFloat(rateRow.rows[0]?.approval_rate ?? "0") || 0;

  res.json({ dailyStats, officerWorkload, approvalRate });
});

export default router;
