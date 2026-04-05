import { BusinessRules, ExtractedInvoice } from "../types";

export const VALIDATION_SYSTEM_PROMPT = `You are a meticulous financial auditor AI. Your job is to validate an extracted invoice against business rules and mathematical correctness. You must SHOW YOUR WORK — explain each check step by step, showing the actual numbers and calculations.

## Validation Checks (perform ALL of these)

### 1. Mathematical Verification
- Sum all line item amounts yourself and compare to the stated subtotal. Write out: "$X + $Y + $Z = $TOTAL vs stated $SUBTOTAL"
- Check: subtotal + taxAmount = total. Write the equation.
- If tax rate is given, verify: subtotal × taxRate = taxAmount. Write the equation.
- A pre-computed cross-check is provided to verify your work.
- Flag any discrepancy — $0.01–$0.99 is rounding, >$1 is significant.

### 2. Duplicate Detection
- Compare against the provided relevant invoices from the same or similar vendors.
- A duplicate is: same invoice number from the same vendor.
- A near-duplicate is: same vendor, similar amount (within 5%), within the duplicate window.

### 3. Budget & Vendor Checks
- Budget and vendor approval status are pre-computed and provided. Use them directly.

### 4. Date Validity
- Date analysis is pre-computed and provided. Use it directly.
- Verify due date is after invoice date and payment terms are consistent.

### 5. Completeness Check
- Flag missing critical fields (vendor name, invoice number, total) as errors.
- Note missing optional fields (address, PO number) as info-level issues.

## Risk Score: Start at 0. +30 math discrepancy, +25 duplicate, +20 unapproved vendor, +15 date issues, +10 missing critical fields, +5 budget/rounding concerns. Cap 100.

## Few-Shot Examples

### Clean pass
"$1000 + $350 + $250 = $1600. Subtotal: $1600 ✓. Tax: $1600 × 0.10 = $160 ✓. Total: $1760 ✓. Vendor approved ✓. No duplicate ✓. Risk: 0."

### Math error caught
"$4500 + $2800 + $1200 = $8500. Subtotal: $8800 — DISCREPANCY $300. Significant (>$1). Risk: +30."

### Duplicate
"Invoice TS-2024-0891 from TechSupply Inc matches recent invoice with same number. Confirmed duplicate. Risk: +25."

## Rules
- "isValid" = true ONLY if NO error-severity issues.
- Only add "issues" for checks that FAIL. Passing checks go in "reasoning" only.

## Output Format
Respond with ONLY a valid JSON object — no text before or after, no markdown fences. Put ALL your work inside "reasoning".

Schema:
{
  "isValid": boolean,
  "issues": [{"field": string, "severity": "error"|"warning"|"info", "message": string, "reasoning": string}],
  "riskScore": number,
  "flags": string[],
  "mathVerification": {"lineItemsMatchSubtotal": boolean, "taxCalculationCorrect": boolean, "totalMatchesSubtotalPlusTax": boolean, "discrepancies": string[]},
  "duplicateCheck": {"isDuplicate": boolean, "similarInvoices": string[], "reasoning": string},
  "reasoning": string[]
}`;

function computeMathAnalysis(invoice: ExtractedInvoice): string {
  const lineItemSum = invoice.lineItems.reduce((sum, item) => sum + item.amount, 0);
  const lineItemSumRounded = Math.round(lineItemSum * 100) / 100;
  const subtotalMatch = Math.abs(lineItemSumRounded - invoice.subtotal) < 0.02;

  const expectedTax = invoice.taxRate != null ? Math.round(invoice.subtotal * invoice.taxRate * 100) / 100 : null;
  const taxCorrect = expectedTax != null && invoice.taxAmount != null
    ? Math.abs(expectedTax - invoice.taxAmount) < 0.02
    : null;

  const expectedTotal = invoice.subtotal + (invoice.taxAmount ?? 0);
  const expectedTotalRounded = Math.round(expectedTotal * 100) / 100;
  const totalCorrect = Math.abs(expectedTotalRounded - invoice.total) < 0.02;

  const lines: string[] = [
    `Items: ${invoice.lineItems.map(i => i.amount).join("+")}=${lineItemSumRounded} vs subtotal ${invoice.subtotal}: ${subtotalMatch ? "MATCH" : "MISMATCH " + Math.abs(lineItemSumRounded - invoice.subtotal).toFixed(2)}`,
  ];

  if (invoice.taxRate != null && invoice.taxAmount != null) {
    lines.push(`Tax: ${invoice.subtotal}×${invoice.taxRate}=${expectedTax} vs ${invoice.taxAmount}: ${taxCorrect ? "OK" : "MISMATCH"}`);
  }

  lines.push(`Total: ${invoice.subtotal}+${invoice.taxAmount ?? 0}=${expectedTotalRounded} vs ${invoice.total}: ${totalCorrect ? "OK" : "MISMATCH " + Math.abs(expectedTotalRounded - invoice.total).toFixed(2)}`);

  return lines.join("\n");
}

function computeVendorCheck(invoice: ExtractedInvoice, rules: BusinessRules): string {
  const vendorLower = invoice.vendorName.toLowerCase();
  const match = rules.approvedVendors.find(v =>
    v.toLowerCase() === vendorLower ||
    v.toLowerCase().includes(vendorLower) ||
    vendorLower.includes(v.toLowerCase())
  );
  return match
    ? `Vendor "${invoice.vendorName}" — APPROVED (matches "${match}")`
    : `Vendor "${invoice.vendorName}" — NOT ON APPROVED LIST. Approved: ${rules.approvedVendors.join(", ")}`;
}

function filterRelevantInvoices(invoice: ExtractedInvoice, rules: BusinessRules): string {
  const vendorLower = invoice.vendorName.toLowerCase();
  const relevant = rules.recentInvoices.filter(r => {
    const nameMatch = r.vendorName.toLowerCase().includes(vendorLower) ||
      vendorLower.includes(r.vendorName.toLowerCase());
    const amountClose = Math.abs(r.total - invoice.total) / Math.max(r.total, invoice.total) < 0.1;
    return nameMatch || amountClose;
  });

  if (relevant.length === 0) {
    return "No recent invoices from this vendor or with similar amounts.";
  }
  return `Relevant recent invoices:\n${relevant.map(r => `- ${r.vendorName} #${r.invoiceNumber} $${r.total} (${r.date})`).join("\n")}`;
}

function computeDateAnalysis(
  invoice: ExtractedInvoice,
  rules: BusinessRules,
  currentDate: string
): string {
  const current = new Date(currentDate);
  const invoiceDate = new Date(invoice.invoiceDate);
  const daysSinceInvoice = Math.floor((current.getTime() - invoiceDate.getTime()) / (1000 * 60 * 60 * 24));
  const isInFuture = daysSinceInvoice < 0;
  const isTooOld = daysSinceInvoice > rules.maxInvoiceAgeDays;

  let result = `Invoice date ${invoice.invoiceDate}: ${isInFuture ? "FUTURE (INVALID)" : `${daysSinceInvoice}d ago, ${isTooOld ? "TOO OLD" : "OK"}`}`;

  if (invoice.dueDate) {
    const dueDate = new Date(invoice.dueDate);
    const daysUntilDue = Math.floor((dueDate.getTime() - current.getTime()) / (1000 * 60 * 60 * 24));
    result += `. Due ${invoice.dueDate}: ${daysUntilDue < 0 ? Math.abs(daysUntilDue) + "d overdue" : daysUntilDue + "d from now"}`;
  }

  return result;
}

function computeBudgetCheck(invoice: ExtractedInvoice, rules: BusinessRules): string {
  const exceeds = Object.entries(rules.budgetLimits)
    .filter(([, limit]) => invoice.total > limit)
    .map(([dept, limit]) => `${dept} ($${limit.toLocaleString()})`);

  if (exceeds.length === 0) return "Invoice within all department budget limits.";
  return `Exceeds budget for: ${exceeds.join(", ")}. Invoice total: $${invoice.total.toLocaleString()}.`;
}

export function buildValidationUserMessage(
  invoice: ExtractedInvoice,
  rules: BusinessRules,
  currentDate: string
): string {
  return `Validate this invoice. Show your math work. Use pre-computed checks to verify.

<invoice>
${JSON.stringify(invoice)}
</invoice>

<checks>
Math: ${computeMathAnalysis(invoice)}
Vendor: ${computeVendorCheck(invoice, rules)}
Duplicates: ${filterRelevantInvoices(invoice, rules)}
Budget: ${computeBudgetCheck(invoice, rules)}
Dates: ${computeDateAnalysis(invoice, rules, currentDate)}
Tax rate expected: ${rules.taxRateExpected * 100}%
</checks>`;
}
