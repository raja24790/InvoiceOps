import {
  BusinessRules,
  ExtractedInvoice,
  ValidationResult,
} from "../types";

export const CLASSIFICATION_SYSTEM_PROMPT = `You are a financial operations classifier. Categorize invoices into expense categories, assign cost centers/GL codes, route to approvers, and set priority.

## Logic
- **Category**: Analyze line item descriptions. Classify by dominant spend (highest amount), not vendor name.
- **Department/Cost Center/GL**: Map from category using provided lookup tables.
- **Approver**: First threshold tier where maxAmount >= invoice total.
- **Priority**: urgent (due ≤3d or overdue), high (due ≤7d or has validation errors), normal (due ≤30d), low (due >30d). Missing due date → normal unless validation errors → high.

## Few-Shot Examples

Software: "Annual SaaS License $5,000 + Implementation $2,000 + Training $500" → Software & Licenses (67% of spend). Total $7,500 → VP Finance tier.

Mixed: "AWS Hosting $8,000 + Dell Monitors $3,000" → Cloud Infrastructure (73% dominant).

## Output Format
Respond with ONLY a valid JSON object — no text before or after, no markdown fences.

Schema:
{
  "expenseCategory": string,
  "costCenter": string,
  "department": string,
  "glAccountCode": string,
  "approver": string,
  "approvalTier": string,
  "priority": "low" | "normal" | "high" | "urgent",
  "reasoning": string[]
}`;

export function buildClassificationUserMessage(
  invoice: ExtractedInvoice,
  validation: ValidationResult,
  rules: BusinessRules,
  currentDate: string
): string {
  return `Classify this invoice. Analyze line items for category. Map to cost center, GL, and approver.

<invoice>
Vendor: ${invoice.vendorName}
Total: ${invoice.currency} ${invoice.total}
Due: ${invoice.dueDate ?? "not specified"}
Line items: ${invoice.lineItems.map(i => `${i.description} $${i.amount}`).join(", ")}
</invoice>

<validation>
Risk: ${validation.riskScore}/100, Issues: ${validation.issues.length}, Valid: ${validation.isValid}
</validation>

<config>
Categories: ${JSON.stringify(rules.expenseCategories)}
Cost centers: ${JSON.stringify(rules.costCenters)}
GL accounts: ${JSON.stringify(rules.glAccounts)}
Thresholds: ${rules.approvalThresholds.map(t => `≤$${t.maxAmount === Infinity ? "∞" : t.maxAmount}→${t.approver}`).join(", ")}
</config>

<current_date>${currentDate}</current_date>`;
}
