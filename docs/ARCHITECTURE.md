# InvoiceOps Architecture

## System Overview

InvoiceOps is a 4-stage sequential AI agent pipeline that processes unstructured invoice input (text, images, PDFs) into a structured, validated, classified decision with full audit trail.

```
┌──────────────────────────────────────────────────────────────────────┐
│                         INPUT LAYER                                  │
│                                                                      │
│   Dashboard UI          CLI (demo.ts)         REST API               │
│   (drag & drop)         (batch processing)    (POST /api/...)        │
│   PNG/JPG/PDF/TXT       TXT files             JSON or file upload    │
│        │                     │                      │                │
│        └─────────────────────┼──────────────────────┘                │
│                              ▼                                       │
│                     ┌─────────────────┐                              │
│                     │  File Processor │                              │
│                     │  .txt → text    │                              │
│                     │  .pdf → extract │                              │
│                     │  .img → base64  │                              │
│                     └────────┬────────┘                              │
└──────────────────────────────┼────────────────────────────────────────┘
                               │
┌──────────────────────────────┼────────────────────────────────────────┐
│                     AGENT PIPELINE                                    │
│                              │                                       │
│  ┌───────────────────────────▼───────────────────────────────────┐   │
│  │  STEP 1: Extraction Agent                          temp=0    │   │
│  │  Input:  Raw text OR image (via Claude Vision API)           │   │
│  │  Output: ExtractedInvoice (typed, Zod-validated)             │   │
│  │  Key:    Confidence scoring + ambiguity tracking             │   │
│  └───────────────────────────┬───────────────────────────────────┘   │
│                              │                                       │
│  ┌───────────────────────────▼───────────────────────────────────┐   │
│  │  STEP 2: Validation Agent                          temp=0    │   │
│  │  Input:  ExtractedInvoice + BusinessRules + PrecomputedChecks │   │
│  │  Output: ValidationResult (issues, risk score, math proofs)  │   │
│  │  Key:    Shows work ("$X + $Y = $Z vs stated $W")           │   │
│  └───────────────────────────┬───────────────────────────────────┘   │
│                              │                                       │
│  ┌───────────────────────────▼───────────────────────────────────┐   │
│  │  STEP 3: Classification Agent                      temp=0    │   │
│  │  Input:  ExtractedInvoice + ValidationResult + BusinessRules │   │
│  │  Output: ClassificationResult (category, routing, priority)  │   │
│  │  Key:    Line-item analysis for category, not vendor name    │   │
│  └───────────────────────────┬───────────────────────────────────┘   │
│                              │                                       │
│  ┌───────────────────────────▼───────────────────────────────────┐   │
│  │  STEP 4: Decision Agent                            temp=0.2  │   │
│  │  Input:  Summarized outputs from ALL prior steps             │   │
│  │  Output: DecisionResult (APPROVE/FLAG/REJECT + reasoning)    │   │
│  │  Key:    Chain-of-thought synthesis weighing all evidence     │   │
│  └───────────────────────────┬───────────────────────────────────┘   │
│                              │                                       │
└──────────────────────────────┼────────────────────────────────────────┘
                               │
┌──────────────────────────────▼────────────────────────────────────────┐
│                        OUTPUT                                         │
│                                                                       │
│  PipelineResult {                                                     │
│    id, timestamp,                                                     │
│    extraction:      StepResult<ExtractedInvoice>,                     │
│    validation:      StepResult<ValidationResult>,                     │
│    classification:  StepResult<ClassificationResult>,                 │
│    decision:        StepResult<DecisionResult>,                       │
│    totalLatencyMs,  totalTokens                                       │
│  }                                                                    │
│                                                                       │
│  Full audit trail: every step's input, output, latency, tokens        │
└───────────────────────────────────────────────────────────────────────┘
```

## Data Flow Between Agents

```
Raw Input ─► [Extraction] ─► ExtractedInvoice ──┬──► [Validation] ──► ValidationResult ──┐
                                                 │                                        │
                                                 ├────────────────────────────────────────┤
                                                 │                                        │
                                                 └──► [Classification] ◄──────────────────┘
                                                              │
                                                              ▼
                                                   ClassificationResult
                                                              │
                 ┌────────────────────────────────────────────┘
                 ▼
           [Decision] ◄── Summaries from all 3 prior steps
                 │
                 ▼
           APPROVE / FLAG_FOR_REVIEW / REJECT
```

## Input Processing

| Format | Processing |
|--------|-----------|
| Text (.txt, paste) | Direct to Extraction Agent |
| Image (.png, .jpg, .webp) | Base64-encoded → Claude Vision API in Extraction Agent |
| PDF (.pdf) | Text extracted via pdf-parse → Extraction Agent |

## Pre-computed Validation Checks

A key architectural decision: deterministic checks (arithmetic, dates, budget comparisons) are computed in TypeScript and passed to the Validation Agent as cross-checks rather than asking Claude to do the math.

**Why:** LLMs are unreliable at arithmetic. In testing, Claude said "March 25 is after April 1" and produced a false positive that cascaded into a REJECT on a clean invoice. The fix: code computes, Claude interprets. Claude still shows its work and does the reasoning — the pre-computed values serve as guardrails.

```
TypeScript computes:                    Claude receives as cross-check:
lineItems.reduce(sum)  ────────────►   "Line items sum: 1000+350+250 = 1600"
subtotal * taxRate     ────────────►   "Tax: 1600 × 0.10 = 160 vs stated 160: CORRECT"
Date arithmetic        ────────────►   "Invoice date: 7 days ago (within 90-day limit: YES)"
```

## Error Handling Strategy

**Graceful degradation** — if a non-critical step fails, the pipeline continues with safe defaults:

| Step | If it fails... | Degraded behavior |
|------|---------------|-------------------|
| Extraction | Pipeline halts | Can't continue without data |
| Validation | Continue | riskScore=75, all flags cautious |
| Classification | Continue | Escalate to CFO, priority=high |
| Decision | Return 3/4 | Steps 1-3 still provide value |

Each agent has its own try/catch. The Claude client has retry with exponential backoff (3 attempts, 1s → 2s → 4s). All errors are captured in `StepResult.error` for audit.

## Design Decisions

**Sequential, not parallel:** Each agent's output feeds into the next. The decision agent needs all three prior outputs to synthesize. True data dependencies prevent parallelization.

**Separate prompt files:** Prompt engineering is a first-class concern. Each prompt template is independently reviewable and tunable. System prompts include few-shot examples, edge case handling, and output schema definitions.

**Zod validation on Claude output:** Claude's JSON is reliable but not guaranteed. Zod schemas act as runtime contracts — malformed output is caught immediately rather than propagating downstream.

**Configurable business rules:** Approval thresholds, vendor lists, budget limits, and expense categories are loaded from config. No hardcoded business logic in prompts — rules can be swapped per environment or per-request.

**Temperature 0 for extraction/validation, 0.2 for decision:** Deterministic steps need reproducible precision. The decision agent benefits from slight reasoning diversity when weighing multiple competing factors.

**Pre-computed cross-checks:** Code does arithmetic, Claude does reasoning. This is a production pattern for financial systems — you never trust an LLM with math that affects money.
