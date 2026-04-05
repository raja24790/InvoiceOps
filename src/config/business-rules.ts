import { BusinessRules } from "../types";

/**
 * Default business rules for demo and development.
 * In production, these would be loaded from a database or passed per-request
 * via the API's optional `rules` field. The pipeline accepts custom rules:
 *
 *   processInvoice(input, customRules)
 *
 * This default config provides realistic sample data so the pipeline
 * works out of the box without external dependencies.
 */
export const defaultBusinessRules: BusinessRules = {
  approvalThresholds: [
    { maxAmount: 1000, approver: "Team Lead" },
    { maxAmount: 5000, approver: "Department Manager" },
    { maxAmount: 25000, approver: "VP Finance" },
    { maxAmount: 100000, approver: "CFO" },
    { maxAmount: Infinity, approver: "CEO + CFO" },
  ],

  approvedVendors: [
    "Acme Corp",
    "TechSupply Inc",
    "CloudServe Pro",
    "Office Depot",
    "Global Logistics Ltd",
    "Digital Services GmbH",
    "Sakura Tech Co., Ltd.",
    "Premier Consulting Group",
    "DataFlow Systems",
    "Bright Office Supplies",
  ],

  budgetLimits: {
    "Engineering": 50000,
    "Marketing": 30000,
    "Operations": 40000,
    "Sales": 25000,
    "IT": 45000,
    "HR": 15000,
    "Finance": 20000,
  },

  expenseCategories: [
    "Software & Licenses",
    "Cloud Infrastructure",
    "Office Supplies",
    "Professional Services",
    "Hardware & Equipment",
    "Marketing & Advertising",
    "Travel & Entertainment",
    "Shipping & Logistics",
    "Utilities",
    "Maintenance & Repairs",
    "Training & Development",
    "Telecommunications",
  ],

  costCenters: {
    "Software & Licenses": "CC-ENG-100",
    "Cloud Infrastructure": "CC-ENG-101",
    "Office Supplies": "CC-OPS-200",
    "Professional Services": "CC-FIN-300",
    "Hardware & Equipment": "CC-IT-400",
    "Marketing & Advertising": "CC-MKT-500",
    "Travel & Entertainment": "CC-OPS-201",
    "Shipping & Logistics": "CC-OPS-202",
    "Utilities": "CC-OPS-203",
    "Maintenance & Repairs": "CC-OPS-204",
    "Training & Development": "CC-HR-600",
    "Telecommunications": "CC-IT-401",
  },

  glAccounts: {
    "Software & Licenses": "6100",
    "Cloud Infrastructure": "6110",
    "Office Supplies": "6200",
    "Professional Services": "6300",
    "Hardware & Equipment": "1500",
    "Marketing & Advertising": "6400",
    "Travel & Entertainment": "6500",
    "Shipping & Logistics": "6600",
    "Utilities": "6700",
    "Maintenance & Repairs": "6800",
    "Training & Development": "6900",
    "Telecommunications": "6150",
  },

  duplicateWindowDays: 30,
  maxInvoiceAgeDays: 90,
  taxRateExpected: 0.10,

  recentInvoices: [
    {
      vendorName: "TechSupply Inc",
      invoiceNumber: "TS-2024-0891",
      total: 4250.00,
      date: "2026-03-15",
    },
    {
      vendorName: "CloudServe Pro",
      invoiceNumber: "CSP-10042",
      total: 12500.00,
      date: "2026-03-20",
    },
    {
      vendorName: "Acme Corp",
      invoiceNumber: "ACM-88721",
      total: 890.00,
      date: "2026-03-01",
    },
    {
      vendorName: "Office Depot",
      invoiceNumber: "OD-2024-33120",
      total: 342.50,
      date: "2026-02-28",
    },
    {
      vendorName: "TechSupply Inc",
      invoiceNumber: "TS-2024-0887",
      total: 4100.00,
      date: "2026-03-10",
    },
  ],
};
