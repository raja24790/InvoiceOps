# InvoiceOps

A production-grade multi-step AI agent pipeline that processes unstructured invoices through 4 chained Claude reasoning agents: extraction, validation, classification, and approval decision.

## What Claude is actually doing

This is not a thin wrapper over a single API call. InvoiceOps runs **four separate Claude agents in sequence**, each performing genuine reasoning:

1. **Extraction Agent** — Parses raw, messy invoice text (or images via Claude Vision) into structured data. Handles OCR artifacts, email noise, varied date formats, missing fields, abbreviations, and multi-language invoices. Self-assesses confidence and documents ambiguities.

2. **Validation Agent** — Performs line-by-line mathematical verification, showing its work: *"$1,000 + $350 + $250 = $1,600. Stated subtotal: $1,600 ✓"*. Checks for duplicate invoices against history, validates vendor approval status with fuzzy matching, verifies date logic, checks budget limits, and computes a weighted risk score. Pre-computed deterministic checks serve as cross-validation — Claude does the reasoning, code does the arithmetic.

3. **Classification Agent** — Analyzes line item descriptions to determine expense category (not just vendor name), maps to GL account code, cost center, department, and routes to the correct approver based on configurable amount thresholds. Determines priority from due date urgency and validation status.

4. **Decision Agent** — Synthesizes ALL prior outputs with explicit chain-of-thought reasoning: *"Given vendor is approved (Step 2), amount $4,500 is under $5,000 threshold (Step 3), but there's a math discrepancy flagged in validation — recommending FLAG_FOR_REVIEW with 72% confidence."* Produces APPROVE / FLAG_FOR_REVIEW / REJECT with confidence score and actionable next steps.

Each agent builds on the outputs of all prior agents, creating an expanding context of evidence that enables increasingly sophisticated judgment.

## Setup

```bash
npm install
cp .env.example .env
# Add your Anthropic API key to .env
```

## Run

### Dashboard UI (recommended for demo)

```bash
npm run api
```

Open http://localhost:3000 — drag-and-drop invoices (PNG, JPG, PDF, TXT), paste text, or load example invoices with one click.

### CLI Demo (processes all 5 example invoices)

```bash
npm run demo
```

### CLI with custom text

```bash
npx tsx demo.ts "INVOICE\nFrom: Acme Corp\nInvoice #: 12345\n..."
```

### API (file upload or JSON)

```bash
# Text input
curl -X POST http://localhost:3000/api/process-invoice \
  -H "Content-Type: application/json" \
  -d '{"invoiceText": "INVOICE\nFrom: Acme Corp\nInvoice #12345\nTotal: $1,500"}'

# File upload (image, PDF, or text)
curl -X POST http://localhost:3000/api/process-invoice \
  -F "invoice=@invoice.png"
```

## Input Formats

| Format | How it's processed |
|--------|-------------------|
| **Text** (paste or .txt) | Sent directly to Extraction Agent |
| **Image** (.png, .jpg, .webp) | Sent to Claude Vision API for visual extraction |
| **PDF** (.pdf) | Text extracted via pdf-parse, then sent to Extraction Agent |

## Example Output

```
┌─ STEP 1: EXTRACTION
│  Vendor:     Acme Corp
│  Invoice #:  ACM-88910
│  Total:      USD 1,760.00
│  Confidence: 95%
└─ 4.5s

┌─ STEP 2: VALIDATION
│  Valid:      true
│  Risk Score: 0/100
│  Math:       $1,000 + $350 + $250 = $1,600 ✓ Subtotal, Tax ✓, Total ✓
│  Duplicate:  No
│  Vendor:     Approved ✓
└─ 11s

┌─ STEP 3: CLASSIFICATION
│  Category:   Software & Licenses
│  Department: Engineering
│  Approver:   Department Manager (up to $5,000)
│  Priority:   normal
└─ 5s

┌─ STEP 4: DECISION
│  Decision:   APPROVE (97% confidence)
│  Summary:    Clean invoice, all checks pass, approved vendor, under threshold
│  Reasoning:
│    • Extraction quality: Excellent (95% confidence, no ambiguities)
│    • Validation: Risk 0/100, all math verified, no duplicate
│    • Classification: Appropriate routing to Department Manager
│    • Decision: APPROVE — all criteria clearly met
└─ 7s

Total: 27s | Tokens: 8,265
```

## Architecture

```
                    ┌──────────┐
                    │  Input   │
                    │ txt/img/ │
                    │   pdf    │
                    └────┬─────┘
                         │
  ┌──────────┐    ┌──────┴─────┐    ┌──────────────┐    ┌──────────┐
  │ Extract  │───▶│  Validate  │───▶│  Classify    │───▶│  Decide  │
  │ (Claude) │    │  (Claude)  │    │  (Claude)    │    │ (Claude) │
  └──────────┘    └────────────┘    └──────────────┘    └──────────┘
    temp=0           temp=0            temp=0             temp=0.2
    Vision API       Show-your-work    Line item          Chain-of-thought
    for images       math reasoning    analysis           synthesis
```

- Each agent is a separate module with its own prompt template (with few-shot examples), Zod-validated output schema, and error handling
- Pipeline orchestrator chains them sequentially, passing outputs forward
- Full audit trail: latency, token usage, reasoning at every step
- Graceful degradation: validation failure → continue with conservative defaults, classification failure → escalate to CFO, only extraction failure halts the pipeline
- Retry with exponential backoff (3 attempts, 1s/2s/4s delays)
- Configurable business rules loaded from config (vendors, budgets, thresholds, categories)

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full system design and [docs/PROMPT-CHAIN.md](docs/PROMPT-CHAIN.md) for prompt engineering documentation.

## Test Invoices

| File | Scenario | Issues Tested | Expected Decision |
|------|----------|--------------|------------------|
| `invoice-simple.txt` | Clean, standard format | None — baseline | APPROVE |
| `invoice-complex.txt` | 20 line items, $35k total | Budget warnings, CEO+CFO approval tier | FLAG_FOR_REVIEW |
| `invoice-messy.txt` | Email forward, casual tone | Math error ($8,800 vs $8,500), missing fields, ambiguous invoice # | FLAG_FOR_REVIEW |
| `invoice-international.txt` | German/English, EUR, 19% VAT | Unapproved vendor, tax rate mismatch vs expected 10% | FLAG_FOR_REVIEW |
| `invoice-duplicate.txt` | Same invoice # as recent history | Exact duplicate detection (TS-2024-0891) | REJECT |

## Project Structure

```
src/
  agents/          4 agent modules (extraction, validation, classification, decision)
  prompts/         4 prompt templates with few-shot examples and edge case handling
  pipeline/        Orchestrator that chains agents with graceful degradation
  config/          Configurable business rules + Claude model configuration
  types/           Zod schemas and TypeScript types for all pipeline stages
  api/
    server.ts      Express server — file upload, JSON input, example loading
    public/        Dashboard UI (drag-and-drop, pipeline visualization)
  utils/
    claude-client  Anthropic SDK wrapper with retry, vision support, JSON parsing
    logger         Structured logging with levels and timestamps
    env            .env file loader (zero dependencies)
examples/          5 realistic test invoices covering different failure modes
docs/              Architecture and prompt chain documentation
```

## Tech Stack

- **TypeScript** (strict mode, zero `any`)
- **@anthropic-ai/sdk** — Claude API (text + vision)
- **Express + Multer** — REST API with file upload
- **pdf-parse** — PDF text extraction
- **Zod** — Runtime output validation on every Claude response
- **Claude Sonnet 4** — All 4 agents
