import { Router } from "express";
import * as askController from "../controllers/askController.js";

const router = Router();

router.post("/documents/:id/ask", askController.askDocument);
router.post("/ask", askController.askCorpus);

export default router;
