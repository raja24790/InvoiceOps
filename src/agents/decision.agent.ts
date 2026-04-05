import {
  ExtractedInvoice,
  ValidationResult,
  ClassificationResult,
  DecisionResult,
  DecisionResultSchema,
  StepResult,
} from "../types";
import { claudeConfig } from "../config/claude.config";
import { runAgent } from "./run-agent";
import {
  DECISION_SYSTEM_PROMPT,
  buildDecisionUserMessage,
} from "../prompts/decision.prompt";

export async function runDecisionAgent(
  invoice: ExtractedInvoice,
  validation: ValidationResult,
  classification: ClassificationResult
): Promise<StepResult<DecisionResult>> {
  return runAgent({
    stepName: "Decision Agent",
    systemPrompt: DECISION_SYSTEM_PROMPT,
    userMessage: buildDecisionUserMessage(invoice, validation, classification),
    schema: DecisionResultSchema,
    maxTokens: claudeConfig.decision.maxTokens,
    temperature: claudeConfig.decision.temperature,
    logResult: (data) => {
      const color = data.decision === "APPROVE" ? "\x1b[32m" : data.decision === "REJECT" ? "\x1b[31m" : "\x1b[33m";
      return `Decision: ${color}${data.decision}\x1b[0m — Confidence: ${(data.confidence * 100).toFixed(0)}%`;
    },
  });
}
