import cron from "node-cron";
import { runAutoAssign } from "../routes/assignmentRules";
import { pruneExpiredChallenges } from "./challengeStore";
import { logger } from "./logger";

export function startScheduler() {
  cron.schedule(
    "0 9 * * *",
    async () => {
      logger.info("Scheduler: starting daily auto-assign run");
      try {
        const result = await runAutoAssign(logger, { triggeredBy: "scheduler" });
        logger.info(
          { assigned: result.assigned, skipped: result.skipped },
          "Scheduler: daily auto-assign complete"
        );
      } catch (err) {
        logger.error({ err }, "Scheduler: daily auto-assign failed");
      }
    },
    { timezone: "Asia/Dhaka" }
  );

  cron.schedule("0 * * * *", async () => {
    logger.info("Scheduler: pruning expired passkey challenges");
    try {
      await pruneExpiredChallenges();
      logger.info("Scheduler: expired passkey challenges pruned");
    } catch (err) {
      logger.error({ err }, "Scheduler: challenge pruning failed");
    }
  });

  logger.info("Scheduler: daily auto-assign cron registered (09:00 Asia/Dhaka)");
  logger.info("Scheduler: hourly challenge pruning cron registered");
}
