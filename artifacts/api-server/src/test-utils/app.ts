import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "../routes/index.js";
import pino from "pino";

export function buildApp(): Express {
  const app: Express = express();
  const logger = pino({ level: "silent" });

  app.use(
    pinoHttp({
      logger,
    }),
  );
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api", router);

  return app;
}
