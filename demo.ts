import { loadEnv } from "./src/utils/env";
loadEnv();

import * as fs from "fs";
import * as path from "path";
import { processInvoice } from "./src/pipeline/orchestrator";
import { logger } from "./src/utils/logger";
import { PipelineResult } from "./src/types";

const EXAMPLES_DIR = path.join(__dirname, "examples");

function formatResult(result: PipelineResult): string {
  const lines: string[] = [];
  const divider = "━".repeat(70);

  lines.push(divider);
  lines.push(`Pipeline ID: ${result.id}`);
  lines.push(`Timestamp:   ${result.timestamp}`);
  lines.push(divider);

  // Step 1: Extraction
  lines.push("\n┌─ STEP 1: EXTRACTION");
  if (result.extraction.data) {
    const e = result.extraction.data;
    lines.push(`│  Vendor:     ${e.vendorName}`);
    lines.push(`│  Invoice #:  ${e.invoiceNumber}`);
    lines.push(`│  Date:       ${e.invoiceDate}`);
    lines.push(`│  Due:        ${e.dueDate ?? "N/A"}`);
    lines.push(`│  Items:      ${e.lineItems.length}`);
    lines.push(`│  Subtotal:   ${e.currency} ${e.subtotal.toFixed(2)}`);
    lines.push(`│  Tax:        ${e.currency} ${(e.taxAmount ?? 0).toFixed(2)}`);
    lines.push(`│  Total:      ${e.currency} ${e.total.toFixed(2)}`);
    lines.push(`│  Confidence: ${(e.extractionConfidence * 100).toFixed(0)}%`);
    if (e.ambiguities.length > 0) {
      lines.push(`│  Ambiguities:`);
      e.ambiguities.forEach((a) => lines.push(`│    - ${a}`));
    }
  } else {
    lines.push(`│  ERROR: ${result.extraction.error}`);
  }
  lines.push(`└─ ${result.extraction.latencyMs}ms\n`);

  // Step 2: Validation
  lines.push("┌─ STEP 2: VALIDATION");
  if (result.validation.data) {
    const v = result.validation.data;
    lines.push(`│  Valid:      ${v.isValid}`);
    lines.push(`│  Risk Score: ${v.riskScore}/100`);
    lines.push(`│  Math OK:    items→subtotal: ${v.mathVerification.lineItemsMatchSubtotal}, tax: ${v.mathVerification.taxCalculationCorrect}, total: ${v.mathVerification.totalMatchesSubtotalPlusTax}`);
    lines.push(`│  Duplicate:  ${v.duplicateCheck.isDuplicate ? "YES — " + v.duplicateCheck.reasoning : "No"}`);
    if (v.issues.length > 0) {
      lines.push(`│  Issues (${v.issues.length}):`);
      v.issues.forEach((i) => lines.push(`│    [${i.severity.toUpperCase()}] ${i.field}: ${i.message}`));
    }
    if (v.reasoning.length > 0) {
      lines.push(`│  Reasoning:`);
      v.reasoning.forEach((r) => lines.push(`│    • ${r}`));
    }
  } else {
    lines.push(`│  ERROR: ${result.validation.error}`);
  }
  lines.push(`└─ ${result.validation.latencyMs}ms\n`);

  // Step 3: Classification
  lines.push("┌─ STEP 3: CLASSIFICATION");
  if (result.classification.data) {
    const c = result.classification.data;
    lines.push(`│  Category:   ${c.expenseCategory}`);
    lines.push(`│  Department: ${c.department}`);
    lines.push(`│  Cost Center:${c.costCenter}`);
    lines.push(`│  GL Account: ${c.glAccountCode}`);
    lines.push(`│  Approver:   ${c.approver} (${c.approvalTier})`);
    lines.push(`│  Priority:   ${c.priority}`);
  } else {
    lines.push(`│  ERROR: ${result.classification.error}`);
  }
  lines.push(`└─ ${result.classification.latencyMs}ms\n`);

  // Step 4: Decision
  lines.push("┌─ STEP 4: DECISION");
  if (result.decision.data) {
    const d = result.decision.data;
    const decisionColor =
      d.decision === "APPROVE"
        ? "\x1b[32m"
        : d.decision === "REJECT"
          ? "\x1b[31m"
          : "\x1b[33m";
    lines.push(`│  Decision:   ${decisionColor}${d.decision}\x1b[0m`);
    lines.push(`│  Confidence: ${(d.confidence * 100).toFixed(0)}%`);
    lines.push(`│  Summary:    ${d.summary}`);
    if (d.reasoning.length > 0) {
      lines.push(`│  Reasoning:`);
      d.reasoning.forEach((r) => lines.push(`│    • ${r}`));
    }
    if (d.nextActions.length > 0) {
      lines.push(`│  Next Actions:`);
      d.nextActions.forEach((a) => lines.push(`│    → ${a}`));
    }
  } else {
    lines.push(`│  ERROR: ${result.decision.error}`);
  }
  lines.push(`└─ ${result.decision.latencyMs}ms\n`);

  // Summary
  lines.push(divider);
  lines.push(`Total Time:   ${result.totalLatencyMs}ms`);
  lines.push(`Total Tokens: ${result.totalTokens.inputTokens + result.totalTokens.outputTokens} (in: ${result.totalTokens.inputTokens}, out: ${result.totalTokens.outputTokens})`);
  lines.push(divider);

  return lines.join("\n");
}

async function main(): Promise<void> {
  // If text passed as CLI argument, process that
  const cliText = process.argv.slice(2).join(" ").trim();

  if (cliText) {
    logger.info("Processing CLI input...");
    const result = await processInvoice(cliText);
    console.log("\n" + formatResult(result));
    return;
  }

  // Otherwise, process all example invoices
  const files = fs.readdirSync(EXAMPLES_DIR).filter((f) => f.endsWith(".txt")).sort();

  if (files.length === 0) {
    logger.error("No example invoices found in examples/");
    process.exit(1);
  }

  logger.info(`\nFound ${files.length} example invoices. Processing each through the full pipeline...\n`);

  for (const file of files) {
    console.log(`\n\x1b[1m\x1b[36m${"▓".repeat(70)}\x1b[0m`);
    console.log(`\x1b[1m\x1b[36m  Processing: ${file}\x1b[0m`);
    console.log(`\x1b[1m\x1b[36m${"▓".repeat(70)}\x1b[0m\n`);

    const text = fs.readFileSync(path.join(EXAMPLES_DIR, file), "utf-8");
    const result = await processInvoice(text);
    console.log("\n" + formatResult(result));
  }

  logger.info("\nAll invoices processed.");
}

main().catch((err) => {
  logger.error("Demo failed", { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
