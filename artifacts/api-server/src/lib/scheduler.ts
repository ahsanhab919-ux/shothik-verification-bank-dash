import cron from "node-cron";
import { runAutoAssign } from "../routes/assignmentRules";
import { logger } from "./logger";

export function startScheduler() {
  cron.schedule(
    "0 9 * * *",
    async () => {
      logger.info("Scheduler: starting daily auto-assign run");
      try {
        const result = await runAutoAssign(logger);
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

  logger.info("Scheduler: daily auto-assign cron registered (09:00 Asia/Dhaka)");
}
