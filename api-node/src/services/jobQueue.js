import { pool } from "../db/pool.js";
import { env } from "../config/env.js";

// Claims the oldest queued job of `type`, skipping rows another worker
// already has locked, and marks it running. Returns null if none pending.
export async function claimNextJob(type) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id FROM jobs
       WHERE type = $1 AND status = 'queued'
       ORDER BY created_at
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [type]
    );
    if (rows.length === 0) {
      await client.query("COMMIT");
      return null;
    }

    const { rows: updated } = await client.query(
      `UPDATE jobs
       SET status = 'running', attempts = attempts + 1, started_at = now()
       WHERE id = $1
       RETURNING *`,
      [rows[0].id]
    );
    await client.query("COMMIT");
    return updated[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function completeJob(jobId) {
  await pool.query(
    `UPDATE jobs SET status = 'succeeded', finished_at = now() WHERE id = $1`,
    [jobId]
  );
}

// Requeues the job for another attempt, or marks it permanently failed once
// JOB_MAX_ATTEMPTS is reached. `job.attempts` already reflects this attempt
// (claimNextJob increments it). Returns the final status ('queued' or
// 'failed') so the caller knows whether to also fail the parent document.
export async function failJob(job, errorMessage) {
  const permanentlyFailed = job.attempts >= env.jobMaxAttempts;
  const status = permanentlyFailed ? "failed" : "queued";
  await pool.query(
    `UPDATE jobs
     SET status = $1, error = $2, finished_at = CASE WHEN $1 = 'failed' THEN now() ELSE NULL END
     WHERE id = $3`,
    [status, errorMessage, job.id]
  );
  return status;
}

export async function createJob(documentId, type) {
  const { rows } = await pool.query(
    `INSERT INTO jobs (document_id, type, status) VALUES ($1, $2, 'queued') RETURNING id`,
    [documentId, type]
  );
  return rows[0].id;
}

export async function listJobs({ documentId } = {}) {
  if (documentId) {
    const { rows } = await pool.query(
      "SELECT * FROM jobs WHERE document_id = $1 ORDER BY created_at",
      [documentId]
    );
    return rows;
  }
  const { rows } = await pool.query(
    "SELECT * FROM jobs ORDER BY created_at DESC LIMIT 200"
  );
  return rows;
}

export async function getJobById(id) {
  const { rows } = await pool.query("SELECT * FROM jobs WHERE id = $1", [id]);
  return rows[0] || null;
}
