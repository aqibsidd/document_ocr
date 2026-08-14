import multer from "multer";
import { env } from "../config/env.js";

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/tiff",
  "image/webp",
];

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      const err = new Error(`Unsupported file type: ${file.mimetype}`);
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

// Wraps multer's callback-style middleware so both MulterError (e.g. the
// file-size cap) and our own fileFilter error land on the shared
// errorHandler as a clean 400, instead of multer's default behavior.
export function uploadSingle(fieldName) {
  const handler = multerUpload.single(fieldName);
  return (req, res, next) => {
    handler(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          err.status = 400;
        }
        return next(err);
      }
      if (!req.file) {
        const missing = new Error(`${fieldName} is required`);
        missing.status = 400;
        return next(missing);
      }
      next();
    });
  };
}
