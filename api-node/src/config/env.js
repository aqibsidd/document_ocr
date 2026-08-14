import "dotenv/config";

const REQUIRED = ["DATABASE_URL", "OCR_SERVICE_URL"];

const missing = REQUIRED.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(
    `Missing required environment variable(s): ${missing.join(", ")}. ` +
      "Copy the repo-root .env.example to .env (and into api-node/) and set them."
  );
  process.exit(1);
}

export const env = {
  port: Number(process.env.PORT) || 5051,
  databaseUrl: process.env.DATABASE_URL,
  ocrServiceUrl: process.env.OCR_SERVICE_URL,
  storageDir: process.env.STORAGE_DIR || "../storage",
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || 25,
  workerEnabled: process.env.WORKER_ENABLED !== "false",
  workerPollMs: Number(process.env.WORKER_POLL_MS) || 2000,
  jobMaxAttempts: Number(process.env.JOB_MAX_ATTEMPTS) || 3,
  retrieveTopK: Number(process.env.RETRIEVE_TOP_K) || 6,
};
