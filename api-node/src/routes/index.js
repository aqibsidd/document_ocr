import { Router } from "express";
import healthRouter from "./health.js";
import documentsRouter from "./documents.js";
import jobsRouter from "./jobs.js";
import fieldsRouter from "./fields.js";
import searchRouter from "./search.js";

const router = Router();

router.use(healthRouter);
router.use(documentsRouter);
router.use(jobsRouter);
router.use(fieldsRouter);
router.use(searchRouter);

export default router;
