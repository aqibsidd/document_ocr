import fs from "fs";
import pdfParse from "pdf-parse/lib/pdf-parse.js";

// Extracts raw text from an uploaded file based on its extension
async function extractText(filePath, originalName) {
  const ext = originalName.split(".").pop().toLowerCase();

  if (ext === "pdf") {
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);
    return data.text;
  }

  // default: treat as plain text (.txt, .md, etc.)
  return fs.readFileSync(filePath, "utf-8");
}

export { extractText };
