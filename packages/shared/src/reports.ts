import { z } from "zod";

export const REPORT_FORMATS = ["json", "csv", "pdf"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_NAMES = [
  "client_campaign",
  "vendor_performance",
  "funnel",
  "revenue",
  "exceptions",
  "audit",
  "reconciliation",
] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

/**
 * CSV / formula injection (OWASP): text that starts with = + - @, a tab or a carriage return would run as a
 * formula when the file is opened in a spreadsheet. Such text gets a leading apostrophe so it shows as text.
 * Numbers are left as they are.
 */
export const csvSafe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

/** A table on a screen saved as a file: the browser reports it first, so the export log has every export. */
export const tableExportInput = z
  .object({
    table: z.string().trim().regex(/^[a-z0-9-]{1,80}$/, "Use the table's short name"),
    rows: z.number().int().min(1).max(100_000),
    search: z.string().trim().max(200).default(""),
  })
  .strict();
export type TableExportInput = z.input<typeof tableExportInput>;

export const funnelReportQuery = z.object({
  from: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional(),
  to: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional(),
  source: z.string().trim().max(40).optional(),
  format: z.enum(REPORT_FORMATS).default("json"),
});

export const revenueReportQuery = z.object({
  from: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional(),
  to: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional(),
  format: z.enum(REPORT_FORMATS).default("json"),
});

export const vendorPerformanceQuery = z.object({
  vendorId: z.string().trim().max(40).optional(),
  format: z.enum(REPORT_FORMATS).default("json"),
});

export const exceptionsReportQuery = z.object({
  format: z.enum(REPORT_FORMATS).default("json"),
});

export const clientCampaignReportQuery = z.object({
  format: z.enum(REPORT_FORMATS).default("json"),
});
