import pg from "pg";
import { env } from "../config/env.js";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.databaseUrl,
});

// pg emits 'error' on the pool when an idle client's connection drops (e.g.
// Postgres restarting or being stopped). Without a listener, Node treats
// that as an unhandled error and crashes the whole process — exactly the
// case /api/health needs to survive gracefully with db:false.
pool.on("error", (err) => {
  console.error("Postgres pool idle client error:", err.message);
});

export async function query(text, params) {
  return pool.query(text, params);
}
