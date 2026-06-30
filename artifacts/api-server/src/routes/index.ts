import { Router, type IRouter } from "express";
import healthRouter from "./health";
import casesRouter from "./cases";
import sessionsRouter from "./sessions";
import metricsRouter from "./metrics";
import agentsRouter from "./agents";
import logsRouter from "./logs";
import assignmentRulesRouter from "./assignmentRules";
import appealsRouter from "./appeals";
import notificationsRouter from "./notifications";
import analyticsRouter from "./analytics";
import passkeyRouter from "./passkey";
import storageRouter from "./storage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(assignmentRulesRouter);
router.use(appealsRouter);
router.use(casesRouter);
router.use(sessionsRouter);
router.use(metricsRouter);
router.use(agentsRouter);
router.use(logsRouter);
router.use(notificationsRouter);
router.use(analyticsRouter);
router.use(passkeyRouter);
router.use(storageRouter);

export default router;
