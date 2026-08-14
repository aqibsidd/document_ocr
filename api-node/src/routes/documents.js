import { Router } from "express";
import { uploadSingle } from "../middleware/upload.js";
import * as documentsController from "../controllers/documentsController.js";

const router = Router();

router.post("/documents", uploadSingle("file"), documentsController.uploadDocument);
router.get("/documents", documentsController.listDocuments);
router.get("/documents/:id", documentsController.getDocument);
router.get("/documents/:id/text", documentsController.getDocumentText);
router.get("/documents/:id/pages/:n/image", documentsController.getPageImage);
router.post("/documents/:id/reprocess", documentsController.reprocessDocument);
router.delete("/documents/:id", documentsController.deleteDocument);

export default router;
