import { z } from "zod";

// ── Line Item ──────────────────────────────────────────────────────────────────

export const LineItemSchema = z.object({
  description: z.string(),
  quantity: z.number().nullable(),
  unitPrice: z.number().nullable(),
  amount: z.number(),
});

export type LineItem = z.infer<typeof LineItemSchema>;

// ── Extracted Invoice ──────────────────────────────────────────────────────────

export const ExtractedInvoiceSchema = z.object({
  vendorName: z.string(),
  vendorAddress: z.string().nullable(),
  invoiceNumber: z.string(),
  invoiceDate: z.string(),
  dueDate: z.string().nullable(),
  lineItems: z.array(LineItemSchema),
  subtotal: z.number(),
  taxRate: z.number().nullable(),
  taxAmount: z.number().nullable(),
  total: z.number(),
  currency: z.string(),
  paymentTerms: z.string().nullable(),
  notes: z.string().nullable(),
  extractionConfidence: z.number().min(0).max(1),
  ambiguities: z.array(z.string()),
});

export type ExtractedInvoice = z.infer<typeof ExtractedInvoiceSchema>;

// ── Validation ─────────────────────────────────────────────────────────────────

export const ValidationIssueSchema = z.object({
  field: z.string(),
  severity: z.enum(["error", "warning", "info"]),
  message: z.string(),
  reasoning: z.string(),
});

export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

export const ValidationResultSchema = z.object({
  isValid: z.boolean(),
  issues: z.array(ValidationIssueSchema),
  riskScore: z.number().min(0).max(100),
  flags: z.array(z.string()),
  mathVerification: z.object({
    lineItemsMatchSubtotal: z.boolean(),
    taxCalculationCorrect: z.boolean(),
    totalMatchesSubtotalPlusTax: z.boolean(),
    discrepancies: z.array(z.string()),
  }),
  duplicateCheck: z.object({
    isDuplicate: z.boolean(),
    similarInvoices: z.array(z.string()),
    reasoning: z.string(),
  }),
  reasoning: z.array(z.string()),
});

export type ValidationResult = z.infer<typeof ValidationResultSchema>;

// ── Classification ─────────────────────────────────────────────────────────────

export const ClassificationResultSchema = z.object({
  expenseCategory: z.string(),
  costCenter: z.string(),
  department: z.string(),
  glAccountCode: z.string(),
  approver: z.string(),
  approvalTier: z.string(),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  reasoning: z.array(z.string()),
});

export type ClassificationResult = z.infer<typeof ClassificationResultSchema>;

// ── Decision ───────────────────────────────────────────────────────────────────

export const DecisionResultSchema = z.object({
  decision: z.enum(["APPROVE", "FLAG_FOR_REVIEW", "REJECT"]),
  confidence: z.number().min(0).max(1),
  reasoning: z.array(z.string()),
  nextActions: z.array(z.string()),
  summary: z.string(),
});

export type DecisionResult = z.infer<typeof DecisionResultSchema>;

// ── Pipeline ───────────────────────────────────────────────────────────────────

export interface StepResult<T> {
  stepName: string;
  success: boolean;
  data: T | null;
  error: string | null;
  latencyMs: number;
  tokenUsage: { inputTokens: number; outputTokens: number };
}

export interface PipelineResult {
  id: string;
  timestamp: string;
  extraction: StepResult<ExtractedInvoice>;
  validation: StepResult<ValidationResult>;
  classification: StepResult<ClassificationResult>;
  decision: StepResult<DecisionResult>;
  totalLatencyMs: number;
  totalTokens: { inputTokens: number; outputTokens: number };
}

// ── Extraction Input ──────────────────────────────────────────────────────────

export interface ExtractionInput {
  type: "text" | "image";
  text?: string;
  imageBase64?: string;
  mediaType?: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
}

// ── Business Rules Config ──────────────────────────────────────────────────────

export interface BusinessRules {
  approvalThresholds: { maxAmount: number; approver: string }[];
  approvedVendors: string[];
  budgetLimits: Record<string, number>;
  expenseCategories: string[];
  costCenters: Record<string, string>;
  glAccounts: Record<string, string>;
  duplicateWindowDays: number;
  maxInvoiceAgeDays: number;
  taxRateExpected: number;
  recentInvoices: { vendorName: string; invoiceNumber: string; total: number; date: string }[];
}
