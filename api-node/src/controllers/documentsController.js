import * as documentService from "../services/documentService.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function uploadDocument(req, res, next) {
  try {
    const { originalname, mimetype, size, buffer } = req.file;
    const result = await documentService.createDocument({
      originalName: originalname,
      mimeType: mimetype,
      sizeBytes: size,
      buffer,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listDocuments(req, res, next) {
  try {
    const { status, docType, limit, offset } = req.query;
    const result = await documentService.listDocuments({ status, docType, limit, offset });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getDocument(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: "document not found" });
    }
    const result = await documentService.getDocumentById(req.params.id);
    if (!result) {
      return res.status(404).json({ error: "document not found" });
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getDocumentText(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: "document not found" });
    }
    const result = await documentService.getDocumentText(req.params.id);
    if (!result) {
      return res.status(404).json({ error: "document not found" });
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getPageImage(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: "document not found" });
    }
    const pageNumber = Number(req.params.n);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      return res.status(400).json({ error: "page number must be a positive integer" });
    }
    const imagePath = await documentService.getPageImagePath(req.params.id, pageNumber);
    if (!imagePath) {
      return res.status(404).json({ error: "page not found" });
    }
    res.sendFile(imagePath);
  } catch (err) {
    next(err);
  }
}

export async function reprocessDocument(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: "document not found" });
    }
    const result = await documentService.reprocessDocument(req.params.id);
    if (!result) {
      return res.status(404).json({ error: "document not found" });
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function deleteDocument(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: "document not found" });
    }
    const deleted = await documentService.deleteDocument(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "document not found" });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
