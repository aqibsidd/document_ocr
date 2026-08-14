import { Router } from "express";
import healthRouter from "./health.js";
import documentsRouter from "./documents.js";
import jobsRouter from "./jobs.js";

const router = Router();

router.use(healthRouter);
router.use(documentsRouter);
router.use(jobsRouter);

export default router;
