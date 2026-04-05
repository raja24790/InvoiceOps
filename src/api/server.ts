import { loadEnv } from "../utils/env";
loadEnv();

import * as fs from "fs";
import * as path from "path";
import express from "express";
import multer from "multer";
import pdfParse from "pdf-parse";
import { processInvoice } from "../pipeline/orchestrator";
import { ExtractionInput } from "../types";
import { logger } from "../utils/logger";

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ─── Static UI ─────────────────────────────────────────────────────────────────

app.use(express.static(path.join(__dirname, "public")));

// ─── Example invoices ──────────────────────────────────────────────────────────

app.get("/api/examples/:name", async (req, res) => {
  const name = req.params.name;
  if (!/^[\w.-]+\.txt$/.test(name)) {
    res.status(400).json({ error: "Invalid example name" });
    return;
  }
  const filePath = path.join(__dirname, "../../examples", name);
  try {
    const content = await fs.promises.readFile(filePath, "utf-8");
    res.type("text/plain").send(content);
  } catch {
    res.status(404).json({ error: "Example not found" });
  }
});

// ─── Process invoice (JSON text or file upload) ────────────────────────────────

app.post("/api/process-invoice", upload.single("invoice"), async (req, res) => {
  try {
    let input: ExtractionInput;

    if (req.file) {
      const file = req.file;
      const ext = path.extname(file.originalname).toLowerCase();
      const mime = file.mimetype;

      logger.info(`Received file: ${file.originalname} (${mime}, ${file.size} bytes)`);

      if (ext === ".txt" || ext === ".text" || mime === "text/plain") {
        input = { type: "text", text: file.buffer.toString("utf-8") };

      } else if (ext === ".pdf" || mime === "application/pdf") {
        const pdfData = await pdfParse(file.buffer);
        if (!pdfData.text || pdfData.text.trim().length === 0) {
          // Scanned PDF with no text — treat as image (first page)
          // For now, send the raw text extraction attempt
          res.status(400).json({ error: "PDF appears to be scanned/image-only with no extractable text. Please upload an image instead." });
          return;
        }
        logger.info(`  Extracted ${pdfData.text.length} chars from PDF (${pdfData.numpages} pages)`);
        input = { type: "text", text: pdfData.text };

      } else if (
        ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mime) ||
        [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)
      ) {
        const mediaType = (
          mime === "image/png" ? "image/png" :
          mime === "image/webp" ? "image/webp" :
          mime === "image/gif" ? "image/gif" :
          "image/jpeg"
        ) as "image/png" | "image/jpeg" | "image/webp" | "image/gif";

        input = {
          type: "image",
          imageBase64: file.buffer.toString("base64"),
          mediaType,
        };

      } else {
        res.status(400).json({ error: `Unsupported file type: ${mime || ext}. Use PNG, JPG, PDF, or TXT.` });
        return;
      }

    } else if (req.body?.invoiceText) {
      const text = req.body.invoiceText;
      if (typeof text !== "string" || text.trim().length === 0) {
        res.status(400).json({ error: "invoiceText must be a non-empty string" });
        return;
      }
      input = { type: "text", text: text.trim() };

    } else {
      res.status(400).json({ error: "Provide a file upload (field: 'invoice') or JSON body with 'invoiceText'" });
      return;
    }

    // Custom business rules can be passed in the JSON body alongside invoiceText
    const customRules = req.body?.rules;
    const result = await processInvoice(input, customRules);
    res.json(result);

  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error("Pipeline failed", { error: message });
    res.status(500).json({ error: "Pipeline failed", message });
  }
});

// ─── Health ────────────────────────────────────────────────────────────────────

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ─── Start ─────────────────────────────────────────────────────────────────────

if (!process.env.ANTHROPIC_API_KEY) {
  logger.error("ANTHROPIC_API_KEY is not set. Run: cp .env.example .env and add your key.");
  process.exit(1);
}

const PORT = parseInt(process.env.PORT ?? "3000", 10);

app.listen(PORT, () => {
  logger.info(`InvoiceOps API running on http://localhost:${PORT}`);
  logger.info(`  POST /api/process-invoice  — Process invoice (file upload or JSON)`);
  logger.info(`  GET  /                     — Dashboard UI`);
  logger.info(`  GET  /api/examples/:name   — Load example invoice`);
  logger.info(`  GET  /health               — Health check`);
});
