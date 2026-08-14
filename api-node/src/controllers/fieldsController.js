import * as documentService from "../services/documentService.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function updateField(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: "document not found" });
    }

    const { editedValue, isVerified } = req.body || {};
    if (editedValue === undefined && isVerified === undefined) {
      return res.status(400).json({ error: "editedValue or isVerified is required" });
    }

    const field = await documentService.updateField(req.params.id, req.params.key, {
      editedValue,
      isVerified,
    });
    if (!field) {
      return res.status(404).json({ error: "field not found" });
    }
    res.json({ field });
  } catch (err) {
    next(err);
  }
}
