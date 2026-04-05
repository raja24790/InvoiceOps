# InvoiceOps Prompt Chain Documentation

Every prompt in the pipeline, its design rationale, how outputs chain into inputs, edge cases handled, and token usage considerations.

## Chain Overview

```
Raw Text/Image ──[Prompt 1]──▶ ExtractedInvoice ──[Prompt 2]──▶ ValidationResult
                                     │                                │
                                     └──────────[Prompt 3]────────────┤
                                                                      │
                                     All 3 outputs ──[Prompt 4]──▶ DecisionResult
```

---

## Prompt 1: Extraction Agent

### System Prompt (key sections)

**Role:** "Expert accounts-payable document analyst with 15 years of experience"

**8 Extraction Rules:**
1. Extract ALL line items individually
2. Null for missing quantity/unit price, but always extract amount
3. Compute tax rate from amount/subtotal if not stated
4. Compute subtotal from line items if not stated
5. Infer currency from symbols ($=USD, €=EUR, £=GBP, ¥=JPY)
6. Normalize all dates to ISO 8601
7. Self-assess confidence (0-1) based on input quality
8. Document ambiguities explicitly

**Few-Shot Examples (3):**

*Example 1 — Clean invoice:* Shows straightforward extraction with 0.95 confidence.

*Example 2 — Messy email:* "hey attached is the inv, vendor: bobs shop, inv 98765, total is about 2k" → Demonstrates handling informal language, missing fields, null dates, 0.5 confidence.

*Example 3 — Conflicting amounts:* "Subtotal: $8,800, Tax: $880, Total: $8,500" → Shows how to handle mathematical inconsistencies: extract as stated, note the discrepancy, lower confidence.

**Edge Cases Handled:**
- Email forwarding headers (ignored as noise)
- Amounts that conflict (extract stated values, note in ambiguities)
- Fields appearing multiple times with different values
- Non-English invoices (translate and extract)
- OCR artifacts and garbled text

### Why this prompt design

The extraction agent needs to be maximally tolerant of input variation while maintaining output consistency. The confidence score and ambiguities array are critical — they feed downstream agents' risk assessment. Without them, the decision agent would treat a perfectly-parsed clean invoice the same as a barely-legible OCR scan.

Few-shot examples were chosen to cover the three most common real-world scenarios: clean data, informal/messy data, and contradictory data. Each example shows not just what to extract, but how to reason about uncertainty.

### Image Support

When processing images (PNG, JPG, etc.), the same system prompt is used but the user message switches from text-in-XML-tags to Claude Vision's image input format. The prompt instruction changes to "Extract structured invoice data from this invoice image."

### Output → Next Steps

`ExtractedInvoice` feeds into:
- Validation Agent (Step 2) — for math verification and business rule checks
- Classification Agent (Step 3) — for expense categorization
- Decision Agent (Step 4) — for final confidence assessment

---

## Prompt 2: Validation Agent

### System Prompt (key sections)

**Role:** "Meticulous financial auditor AI"

**Core instruction:** "SHOW YOUR WORK — explain each check step by step, showing the actual numbers and calculations"

**6 Validation Categories:**

1. **Mathematical Verification** — Claude performs its own calculations ("$X + $Y + $Z = $TOTAL vs stated $SUBTOTAL") with pre-computed cross-checks as guardrails
2. **Duplicate Detection** — Compare vendor+invoice number+amount against recent history
3. **Budget Limit Check** — Pre-computed analysis provided; Claude interprets and flags
4. **Vendor Approval** — Fuzzy matching against approved list with shown logic
5. **Date Validity** — Pre-computed date analysis (authoritative for date arithmetic)
6. **Completeness** — Critical vs optional missing fields

**Risk Score Algorithm (deterministic formula):**
```
+30 math discrepancies (>$1)
+25 duplicate/near-duplicate
+20 unapproved vendor
+15 date issues
+10 missing critical fields
+5  budget concerns or rounding
Cap at 100
```

**Few-Shot Examples (3):**

*Example 1 — All checks pass:* Shows line-by-line math with ✓ marks, risk score 0.

*Example 2 — Math discrepancy:* "$4500 + $2800 + $1200 = $8500. Stated subtotal: $8800 — DISCREPANCY of $300. This is significant (>$1)." Shows how to flag and score.

*Example 3 — Duplicate detected:* Shows exact matching logic against recent invoices.

### Why pre-computed cross-checks

LLMs are unreliable at arithmetic. We learned this the hard way — Claude initially said "March 25 is after April 1" and produced a false positive that cascaded into a REJECT decision on a clean invoice.

The solution: **code computes, Claude interprets.** Deterministic checks (date math, line item sums, budget percentages) are pre-computed in TypeScript and passed as `<precomputed_cross_checks>`. Claude still shows its own work ("$1000 + $350 + $250 = $1600"), but the cross-check catches errors. This is a production pattern — you don't trust LLMs with math in a financial system.

Claude still does the *reasoning*: deciding severity, fuzzy-matching vendor names, interpreting what a discrepancy means. The evaluative judgment remains with Claude; the arithmetic does not.

### Output → Next Steps

`ValidationResult` feeds into:
- Classification Agent (Step 3) — validation issues affect priority
- Decision Agent (Step 4) — risk score and issues are primary decision signals

---

## Prompt 3: Classification Agent

### System Prompt (key sections)

**Role:** "Financial operations classifier with deep knowledge of corporate accounting taxonomy"

**Classification Logic:**
- Expense category: Analyze line items, classify by dominant spend (highest amount), not vendor name
- Department/Cost Center: Map from category via provided lookup tables
- GL Account: Map from category via provided lookup tables
- Approver: First threshold tier that covers the invoice total
- Priority: urgent (<3 days/overdue), high (<7 days or validation errors), normal (<30 days), low (>30 days)

**Few-Shot Examples (3):**

*Example 1 — Software:* "Dominant spend is 'Annual SaaS License' ($5,000 of $7,500 = 67%). Best fit: Software & Licenses."

*Example 2 — Mixed categories:* "Cloud Infrastructure ($8,000) vs Hardware ($3,000). Dominant: Cloud at 73%."

*Example 3 — Priority logic:* Shows date-based urgency + validation-error override.

### Why line-item analysis matters

A naive classifier would categorize by vendor name — "CloudServe Pro → Cloud Infrastructure." But the same vendor might sell both cloud services and hardware. Line-item analysis catches this: if 70% of the spend is GPU compute and 30% is cables, it's Cloud Infrastructure, not Hardware.

### Output → Next Steps

`ClassificationResult` feeds into:
- Decision Agent (Step 4) — approver and priority context

---

## Prompt 4: Decision Agent

### System Prompt (key sections)

**Role:** "Final decision-maker in an invoice processing pipeline"

**Temperature:** 0.2 (slightly higher than other agents — allows reasoning variation while staying grounded)

**Decision Framework (explicit criteria):**
- APPROVE: confidence ≥ 0.8, risk ≤ 20, no errors, no duplicates, math passes, vendor approved
- FLAG_FOR_REVIEW: confidence 0.5–0.8, risk 21–60, warnings, near-duplicates, minor rounding
- REJECT: confidence < 0.5, risk > 60, confirmed duplicate, major math errors, critical missing fields

**Mandatory Chain-of-Thought (5 steps):**
1. Extraction quality assessment with evidence
2. Validation findings with specific numbers
3. Classification routing context
4. Risk assessment synthesizing all factors
5. Decision with confidence and synthesis

**Few-Shot Examples (3):**

*Example 1 — Clean approve:* Shows all-green signals → APPROVE 97%.

*Example 2 — Mixed signals → FLAG:* "Individually minor issues, but the combination of moderate extraction confidence and math discrepancy justifies human verification." Shows weighing multiple factors.

*Example 3 — Clear reject:* "Confirmed duplicate is an automatic rejection regardless of other factors — paying the same invoice twice is a critical control failure." Shows override logic.

**Key Edge Case:** "High approval tier alone (CFO, CEO) is NOT a reason to FLAG — it's just routing. Only flag if something is actually wrong."

### Why chain-of-thought matters here

The decision prompt is where all the pipeline value crystallizes. Without explicit reasoning, you get "APPROVE" or "REJECT" with no audit trail. With it, you get: "Given vendor is approved (Step 2), amount $4,500 is under threshold (Step 3), but there's a math discrepancy — recommending FLAG_FOR_REVIEW with 72% confidence."

This reasoning is not decorative. In a real AP department, the person reviewing a flagged invoice needs to know *why* it was flagged. "FLAGGED" is useless. "Flagged because the stated subtotal ($8,800) doesn't match the line item sum ($8,500) — $300 discrepancy" is actionable.

### Why temperature 0.2

Extraction and validation need deterministic precision — temperature 0 minimizes variation. The decision agent benefits from slight reasoning diversity when weighing multiple factors, but stays low enough to avoid hallucinated concerns. At 0.5+, we saw the agent sometimes invent problems that didn't exist in the data.

---

## How Outputs Chain Into Inputs

Each agent's user message is dynamically constructed from prior outputs:

```
Step 1 → ExtractedInvoice
              ↓ (JSON)
Step 2 receives: ExtractedInvoice + BusinessRules + PrecomputedChecks
              ↓
Step 2 → ValidationResult
              ↓
Step 3 receives: ExtractedInvoice + ValidationResult + BusinessRules
              ↓
Step 3 → ClassificationResult
              ↓
Step 4 receives: Key metrics from ALL 3 prior steps (not raw JSON — summarized for focus)
              ↓
Step 4 → DecisionResult
```

The decision agent deliberately receives *summarized* prior outputs rather than raw JSON. This focuses Claude's attention on decision-relevant signals rather than getting lost parsing nested objects.

---

## Token Usage

| Agent | Typical Input | Typical Output | Max Tokens | Temperature |
|-------|--------------|---------------|-----------|-------------|
| Extraction | 800–1,500 | 400–800 | 4,096 | 0 |
| Validation | 1,500–2,500 | 600–1,200 | 4,096 | 0 |
| Classification | 1,000–1,800 | 200–400 | 2,048 | 0 |
| Decision | 800–1,500 | 300–600 | 2,048 | 0.2 |
| **Total** | **4,100–7,300** | **1,500–3,000** | — | — |

**Per invoice cost (Claude Sonnet):** ~$0.03–0.06
**1,000 invoices/month:** ~$30–60

### Token Optimization Strategies

1. **XML-tagged structured input** reduces tokens vs unstructured dumps
2. **Selective data passing** — decision agent gets summaries, not full nested JSON
3. **Bounded output schemas** prevent runaway generation
4. **Lower max_tokens for classification/decision** — shorter outputs, capped waste
5. **Pre-computed checks** reduce prompt length (code computes, Claude interprets)
