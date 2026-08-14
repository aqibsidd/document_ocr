import { Router } from "express";
import * as fieldsController from "../controllers/fieldsController.js";

const router = Router();

router.patch("/documents/:id/fields/:key", fieldsController.updateField);

export default router;
