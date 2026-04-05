import {
  ExtractedInvoice,
  ValidationResult,
  ValidationResultSchema,
  BusinessRules,
  StepResult,
} from "../types";
import { claudeConfig } from "../config/claude.config";
import { runAgent } from "./run-agent";
import {
  VALIDATION_SYSTEM_PROMPT,
  buildValidationUserMessage,
} from "../prompts/validation.prompt";

export async function runValidationAgent(
  invoice: ExtractedInvoice,
  rules: BusinessRules
): Promise<StepResult<ValidationResult>> {
  const currentDate = new Date().toISOString().split("T")[0];

  return runAgent({
    stepName: "Validation Agent",
    systemPrompt: VALIDATION_SYSTEM_PROMPT,
    userMessage: buildValidationUserMessage(invoice, rules, currentDate),
    schema: ValidationResultSchema,
    maxTokens: claudeConfig.validation.maxTokens,
    temperature: claudeConfig.validation.temperature,
    logResult: (data) =>
      `Risk Score: ${data.riskScore}/100 — Issues: ${data.issues.length} — Valid: ${data.isValid}`,
  });
}
