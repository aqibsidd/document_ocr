import { Router } from "express";
import * as jobsController from "../controllers/jobsController.js";

const router = Router();

router.get("/jobs", jobsController.listJobs);
router.get("/jobs/:id", jobsController.getJob);

export default router;
