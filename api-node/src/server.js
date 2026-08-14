import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";
import { errorHandler } from "./middleware/errorHandler.js";
import routes from "./routes/index.js";
import { startWorker } from "./services/worker.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "5mb" }));

  app.use("/api", routes);

  app.use(errorHandler);

  return app;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const app = createApp();
  app.listen(env.port, () => {
    logger.info(`api-node listening on http://localhost:${env.port}`);
  });
  if (env.workerEnabled) {
    startWorker();
  }
}
