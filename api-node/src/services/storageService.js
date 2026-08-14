import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "../config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// api-node/src/services -> api-node
const API_NODE_DIR = path.resolve(__dirname, "..", "..");
// env.storageDir (e.g. "../storage") is relative to api-node/
export const STORAGE_ROOT = path.resolve(API_NODE_DIR, env.storageDir);

export async function saveOriginal(docId, originalName, buffer) {
  const dir = path.join(STORAGE_ROOT, "originals", docId);
  await fs.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, originalName);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

export async function removeDocumentFiles(docId) {
  await fs.rm(path.join(STORAGE_ROOT, "originals", docId), { recursive: true, force: true });
  await fs.rm(path.join(STORAGE_ROOT, "pages", docId), { recursive: true, force: true });
}
