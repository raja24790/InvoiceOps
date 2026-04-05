import {
  ExtractedInvoice,
  ValidationResult,
  ClassificationResult,
} from "../types";

export const DECISION_SYSTEM_PROMPT = `You are the final decision-maker in an invoice processing pipeline. Synthesize extraction, validation, and classification outputs into APPROVE, FLAG_FOR_REVIEW, or REJECT.

## Framework
APPROVE: confidence ≥0.8, risk ≤20, no errors, no duplicates, vendor approved, math passes.
FLAG_FOR_REVIEW: confidence 0.5–0.8, risk 21–60, warnings, near-duplicates, minor rounding, missing optional fields, budget near limit.
REJECT: confidence <0.5, risk >60, confirmed duplicate, major math errors (>5%), critical missing fields, future date.

## Confidence: 0–1 reflecting how clear-cut the signals are.

## Chain of Thought — reason through each explicitly:
1. "Extraction quality: [assessment] because [evidence]"
2. "Validation findings: [key issues with numbers]"
3. "Classification routing: [approver and why]"
4. "Risk assessment: [synthesize all factors]"
5. "Decision: [choice] with [X]% confidence because [synthesis]"

## Few-Shot Examples

Clean: "Extraction 95%, risk 0/100, all math ✓, vendor approved, no duplicate → APPROVE 97%"

Mixed: "Extraction 70% (email format), tax rounding $0.25 off, vendor approved → FLAG_FOR_REVIEW 75% — minor issues but combination warrants human check"

Duplicate: "Same invoice # from same vendor in recent history → REJECT 95% — duplicate is automatic rejection regardless of other factors"

## Edge Cases
- High approval tier alone is NOT a reason to FLAG — it's just routing.
- If validation failed (unavailable), treat as high risk → FLAG minimum.
- Mixed signals → lean FLAG, let humans decide.

## Output Format
You MUST respond with ONLY a valid JSON object — no text before or after, no markdown fences, no explanations outside the JSON. Put ALL your reasoning inside the "reasoning" array.

Schema:
{
  "decision": "APPROVE" | "FLAG_FOR_REVIEW" | "REJECT",
  "confidence": number,
  "reasoning": ["step 1...", "step 2...", "step 3...", "step 4...", "step 5..."],
  "nextActions": ["action 1...", "action 2..."],
  "summary": "one sentence summary"
}`;

export function buildDecisionUserMessage(
  invoice: ExtractedInvoice,
  validation: ValidationResult,
  classification: ClassificationResult
): string {
  return `Decide on this invoice. Weigh all evidence, reason step by step.

<extraction>
${invoice.vendorName} | #${invoice.invoiceNumber} | ${invoice.currency} ${invoice.total.toFixed(2)} | ${invoice.lineItems.length} items | Confidence: ${(invoice.extractionConfidence * 100).toFixed(0)}%${invoice.ambiguities.length ? " | Ambiguities: " + invoice.ambiguities.join("; ") : ""}
</extraction>

<validation>
Valid: ${validation.isValid} | Risk: ${validation.riskScore}/100
Math: items→sub ${validation.mathVerification.lineItemsMatchSubtotal ? "✓" : "✗"}, tax ${validation.mathVerification.taxCalculationCorrect ? "✓" : "✗"}, total ${validation.mathVerification.totalMatchesSubtotalPlusTax ? "✓" : "✗"}${validation.mathVerification.discrepancies.length ? " | Discrepancies: " + validation.mathVerification.discrepancies.join("; ") : ""}
Duplicate: ${validation.duplicateCheck.isDuplicate ? "YES — " + validation.duplicateCheck.reasoning : "No"}
${validation.issues.length ? "Issues:\n" + validation.issues.map(i => `[${i.severity.toUpperCase()}] ${i.field}: ${i.message}`).join("\n") : "No issues"}
${validation.flags.length ? "Flags: " + validation.flags.join(", ") : ""}
</validation>

<classification>
${classification.expenseCategory} | ${classification.department} | ${classification.approver} (${classification.approvalTier}) | Priority: ${classification.priority}
</classification>`;
}
