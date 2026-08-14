import * as searchService from "../services/searchService.js";

const VALID_MODES = ["hybrid", "keyword", "semantic"];

export async function search(req, res, next) {
  try {
    const q = (req.query.q || "").trim();
    const mode = VALID_MODES.includes(req.query.mode) ? req.query.mode : "hybrid";

    if (!q) {
      return res.json({ results: [] });
    }

    const results = await searchService.search(q, mode);
    res.json({ results });
  } catch (err) {
    next(err);
  }
}
