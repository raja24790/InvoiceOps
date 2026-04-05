import { randomUUID } from "crypto";
import {
  PipelineResult,
  BusinessRules,
  ExtractionInput,
  ValidationResult,
  ClassificationResult,
  StepResult,
} from "../types";
import { runExtractionAgent } from "../agents/extraction.agent";
import { runValidationAgent } from "../agents/validation.agent";
import { runClassificationAgent } from "../agents/classification.agent";
import { runDecisionAgent } from "../agents/decision.agent";
import { defaultBusinessRules } from "../config/business-rules";
import { logger } from "../utils/logger";

const DEGRADED_VALIDATION: ValidationResult = {
  isValid: false,
  issues: [{ field: "pipeline", severity: "warning", message: "Validation agent failed — treating as high risk", reasoning: "Pipeline degradation" }],
  riskScore: 75,
  flags: ["validation-failed"],
  mathVerification: {
    lineItemsMatchSubtotal: false,
    taxCalculationCorrect: false,
    totalMatchesSubtotalPlusTax: false,
    discrepancies: ["Validation could not be performed"],
  },
  duplicateCheck: { isDuplicate: false, similarInvoices: [], reasoning: "Could not be performed" },
  reasoning: ["Validation agent failed — all checks defaulted to cautious state"],
};

const DEGRADED_CLASSIFICATION: ClassificationResult = {
  expenseCategory: "Unknown",
  costCenter: "CC-UNKNOWN",
  department: "Unknown",
  glAccountCode: "9999",
  approver: "CFO",
  approvalTier: "Escalated (classification failed)",
  priority: "high",
  reasoning: ["Classification agent failed — escalating to CFO for manual review"],
};

function emptyStep<T>(stepName: string, error: string): StepResult<T> {
  return {
    stepName,
    success: false,
    data: null,
    error,
    latencyMs: 0,
    tokenUsage: { inputTokens: 0, outputTokens: 0 },
  };
}

export async function processInvoice(
  input: string | ExtractionInput,
  rules: BusinessRules = defaultBusinessRules
): Promise<PipelineResult> {
  const pipelineStart = Date.now();
  const pipelineId = randomUUID();

  logger.info(`\n${"═".repeat(70)}`);
  logger.info(`Pipeline ${pipelineId} started`);
  logger.info(`${"═".repeat(70)}`);

  const extractionInput: ExtractionInput =
    typeof input === "string" ? { type: "text", text: input } : input;

  // ── Step 1: Extraction (must run first) ──────────────────────────────────────

  const extraction = await runExtractionAgent(extractionInput);

  if (!extraction.success || !extraction.data) {
    logger.warn("Extraction failed — pipeline returning degraded result");
    return {
      id: pipelineId,
      timestamp: new Date().toISOString(),
      extraction,
      validation: emptyStep("Validation Agent", "Skipped: extraction failed"),
      classification: emptyStep("Classification Agent", "Skipped: extraction failed"),
      decision: emptyStep("Decision Agent", "Skipped: extraction failed"),
      totalLatencyMs: Date.now() - pipelineStart,
      totalTokens: extraction.tokenUsage,
    };
  }

  // ── Steps 2 & 3: Validation + Classification (run in parallel) ───────────────
  //
  // Validation and Classification both depend on extraction but NOT on each other.
  // Classification receives a minimal validation stub during parallel execution,
  // and we adjust priority after validation completes.

  const [validation, classification] = await Promise.all([
    runValidationAgent(extraction.data, rules),
    runClassificationAgent(extraction.data, DEGRADED_VALIDATION, rules),
  ]);

  const effectiveValidation: ValidationResult =
    validation.success && validation.data ? validation.data : DEGRADED_VALIDATION;

  let effectiveClassification: ClassificationResult =
    classification.success && classification.data ? classification.data : DEGRADED_CLASSIFICATION;

  // Post-parallel priority adjustment: if validation passed clean, downgrade
  // the priority that was set assuming worst-case validation
  if (effectiveValidation.isValid && effectiveValidation.riskScore <= 20 && effectiveClassification.priority === "high") {
    effectiveClassification = { ...effectiveClassification, priority: "normal" };
  }

  // ── Step 4: Decision (needs all prior outputs) ───────────────────────────────

  const decision = await runDecisionAgent(
    extraction.data,
    effectiveValidation,
    effectiveClassification
  );

  const totalLatencyMs = Date.now() - pipelineStart;

  const totalTokens = {
    inputTokens:
      extraction.tokenUsage.inputTokens +
      validation.tokenUsage.inputTokens +
      classification.tokenUsage.inputTokens +
      decision.tokenUsage.inputTokens,
    outputTokens:
      extraction.tokenUsage.outputTokens +
      validation.tokenUsage.outputTokens +
      classification.tokenUsage.outputTokens +
      decision.tokenUsage.outputTokens,
  };

  logger.info(`\n${"─".repeat(70)}`);
  logger.info(`Pipeline complete in ${totalLatencyMs}ms — Total tokens: ${totalTokens.inputTokens + totalTokens.outputTokens}`);
  if (decision.data) {
    const decisionColor =
      decision.data.decision === "APPROVE"
        ? "\x1b[32m"
        : decision.data.decision === "REJECT"
          ? "\x1b[31m"
          : "\x1b[33m";
    logger.info(`Final Decision: ${decisionColor}${decision.data.decision}\x1b[0m (${(decision.data.confidence * 100).toFixed(0)}% confidence)`);
  }
  logger.info(`${"─".repeat(70)}\n`);

  // Build the classification result with post-parallel adjustments applied
  const adjustedClassification: StepResult<ClassificationResult> = classification.success
    ? { ...classification, data: effectiveClassification }
    : classification;

  return {
    id: pipelineId,
    timestamp: new Date().toISOString(),
    extraction,
    validation,
    classification: adjustedClassification,
    decision,
    totalLatencyMs,
    totalTokens,
  };
}
