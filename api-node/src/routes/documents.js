import { Router } from "express";
import { uploadSingle } from "../middleware/upload.js";
import * as documentsController from "../controllers/documentsController.js";

const router = Router();

router.post("/documents", uploadSingle("file"), documentsController.uploadDocument);
router.get("/documents", documentsController.listDocuments);
router.get("/documents/:id", documentsController.getDocument);

export default router;
