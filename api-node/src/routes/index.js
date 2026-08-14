import { Router } from "express";
import healthRouter from "./health.js";
import documentsRouter from "./documents.js";

const router = Router();

router.use(healthRouter);
router.use(documentsRouter);

export default router;
