import {
  ExtractedInvoice,
  ExtractedInvoiceSchema,
  ExtractionInput,
  StepResult,
} from "../types";
import { callClaudeVision, parseJsonResponse } from "../utils/claude-client";
import { claudeConfig } from "../config/claude.config";
import { logger } from "../utils/logger";
import { runAgent } from "./run-agent";
import {
  EXTRACTION_SYSTEM_PROMPT,
  buildExtractionUserMessage,
} from "../prompts/extraction.prompt";

export async function runExtractionAgent(
  input: ExtractionInput
): Promise<StepResult<ExtractedInvoice>> {
  // Image input uses Claude Vision — different call path
  if (input.type === "image" && input.imageBase64 && input.mediaType) {
    return runImageExtraction(input.imageBase64, input.mediaType);
  }

  // Text input uses the standard agent runner
  return runAgent({
    stepName: "Extraction Agent",
    systemPrompt: EXTRACTION_SYSTEM_PROMPT,
    userMessage: buildExtractionUserMessage(input.text ?? ""),
    schema: ExtractedInvoiceSchema,
    maxTokens: claudeConfig.extraction.maxTokens,
    temperature: claudeConfig.extraction.temperature,
    logResult: (data) =>
      `Extracted: ${data.vendorName} — Invoice #${data.invoiceNumber} — ${data.currency} ${data.total}`,
  });
}

async function runImageExtraction(
  imageBase64: string,
  mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"
): Promise<StepResult<ExtractedInvoice>> {
  const stepName = "Extraction Agent";
  const start = Date.now();

  logger.step(stepName, "start");
  logger.info(`  Processing image input (${mediaType})`);

  try {
    const result = await callClaudeVision({
      system: EXTRACTION_SYSTEM_PROMPT,
      textPrompt: "Extract structured invoice data from this invoice image. Think carefully about each field — if something is ambiguous, note it. If something can be computed from other fields, compute it.",
      imageBase64,
      mediaType,
      maxTokens: claudeConfig.extraction.maxTokens,
      temperature: claudeConfig.extraction.temperature,
      stepName,
    });

    const parsed = parseJsonResponse<ExtractedInvoice>(result.content, stepName);
    const validated = ExtractedInvoiceSchema.parse(parsed);
    const latencyMs = Date.now() - start;

    logger.step(stepName, "done", latencyMs);
    logger.info(`  Extracted: ${validated.vendorName} — Invoice #${validated.invoiceNumber} — ${validated.currency} ${validated.total}`);

    return {
      stepName,
      success: true,
      data: validated,
      error: null,
      latencyMs,
      tokenUsage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens },
    };
  } catch (error) {
    const latencyMs = Date.now() - start;
    const message = error instanceof Error ? error.message : String(error);
    logger.step(stepName, "error", latencyMs);
    logger.error(`  ${message}`);
    return { stepName, success: false, data: null, error: message, latencyMs, tokenUsage: { inputTokens: 0, outputTokens: 0 } };
  }
}
