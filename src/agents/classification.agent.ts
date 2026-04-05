import {
  ExtractedInvoice,
  ValidationResult,
  ClassificationResult,
  ClassificationResultSchema,
  BusinessRules,
  StepResult,
} from "../types";
import { claudeConfig } from "../config/claude.config";
import { runAgent } from "./run-agent";
import {
  CLASSIFICATION_SYSTEM_PROMPT,
  buildClassificationUserMessage,
} from "../prompts/classification.prompt";

export async function runClassificationAgent(
  invoice: ExtractedInvoice,
  validation: ValidationResult,
  rules: BusinessRules
): Promise<StepResult<ClassificationResult>> {
  const currentDate = new Date().toISOString().split("T")[0];

  return runAgent({
    stepName: "Classification Agent",
    systemPrompt: CLASSIFICATION_SYSTEM_PROMPT,
    userMessage: buildClassificationUserMessage(invoice, validation, rules, currentDate),
    schema: ClassificationResultSchema,
    maxTokens: claudeConfig.classification.maxTokens,
    temperature: claudeConfig.classification.temperature,
    logResult: (data) =>
      `Category: ${data.expenseCategory} — Dept: ${data.department} — Approver: ${data.approver}`,
  });
}
