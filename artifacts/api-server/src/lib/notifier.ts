import { db, notificationsTable } from "@workspace/db";

export async function createNotification(data: {
  officer: string;
  type: string;
  title: string;
  body: string;
  caseId?: number;
}) {
  await db.insert(notificationsTable).values({
    officer: data.officer,
    type: data.type,
    title: data.title,
    body: data.body,
    caseId: data.caseId ?? null,
  });
}

export async function createNotificationsForOfficers(
  officers: string[],
  data: { type: string; title: string; body: string; caseId?: number }
) {
  if (officers.length === 0) return;
  await db.insert(notificationsTable).values(
    officers.map((officer) => ({
      officer,
      type: data.type,
      title: data.title,
      body: data.body,
      caseId: data.caseId ?? null,
    }))
  );
}
