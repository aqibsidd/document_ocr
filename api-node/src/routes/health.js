import { Router } from "express";
import { pool } from "../db/pool.js";
import { getHealth as getOcrHealth } from "../services/ocrClient.js";

const router = Router();

router.get("/health", async (req, res) => {
  let db = false;
  try {
    await pool.query("SELECT 1");
    db = true;
  } catch {
    db = false;
  }

  const ocrHealth = await getOcrHealth();

  res.json({
    ok: true,
    db,
    ocrService: ocrHealth.reachable,
    ollama: ocrHealth.ollamaReachable === true,
  });
});

export default router;
