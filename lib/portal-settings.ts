import { BRANDING } from "@/lib/branding";

export interface ShiftLunchDefaults {
  regular: { lunch_start: string; lunch_end: string };
  morning: { lunch_start: string; lunch_end: string };
  mid: { lunch_start: string; lunch_end: string };
}

export const DEFAULT_SHIFT_LUNCH_DEFAULTS: ShiftLunchDefaults = {
  regular: { lunch_start: "12:00", lunch_end: "12:45" },
  morning: { lunch_start: "12:00", lunch_end: "12:45" },
  mid: { lunch_start: "15:30", lunch_end: "16:15" },
};

export interface PortalPayrollSettings {
  min_wage_daily_rate: number;
  default_sss_contribution: number;
  default_philhealth_contribution: number;
  default_pagibig_contribution: number;
  default_withholding_tax: number;
  bpi_funding_account?: string | null;
  regular_lunch_start: string;
  regular_lunch_end: string;
  morning_lunch_start: string;
  morning_lunch_end: string;
  mid_lunch_start: string;
  mid_lunch_end: string;
  updated_by?: string | null;
  updated_at?: string | null;
}

export const DEFAULT_PORTAL_SETTINGS: PortalPayrollSettings = {
  min_wage_daily_rate: 645,
  default_sss_contribution: 725,
  default_philhealth_contribution: 363,
  default_pagibig_contribution: 200,
  default_withholding_tax: 0,
  bpi_funding_account: BRANDING.defaultFundingAccount,
  regular_lunch_start: "12:00",
  regular_lunch_end: "12:45",
  morning_lunch_start: "12:00",
  morning_lunch_end: "12:45",
  mid_lunch_start: "15:30",
  mid_lunch_end: "16:15",
};

function cleanHhMm(raw: unknown, fallback: string): string {
  const s = String(raw ?? "").trim();
  return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : fallback;
}

export function extractShiftLunchDefaults(
  settings?: Partial<PortalPayrollSettings> | null
): ShiftLunchDefaults {
  return {
    regular: {
      lunch_start: cleanHhMm(
        settings?.regular_lunch_start,
        DEFAULT_SHIFT_LUNCH_DEFAULTS.regular.lunch_start
      ),
      lunch_end: cleanHhMm(
        settings?.regular_lunch_end,
        DEFAULT_SHIFT_LUNCH_DEFAULTS.regular.lunch_end
      ),
    },
    morning: {
      lunch_start: cleanHhMm(
        settings?.morning_lunch_start,
        DEFAULT_SHIFT_LUNCH_DEFAULTS.morning.lunch_start
      ),
      lunch_end: cleanHhMm(
        settings?.morning_lunch_end,
        DEFAULT_SHIFT_LUNCH_DEFAULTS.morning.lunch_end
      ),
    },
    mid: {
      lunch_start: cleanHhMm(
        settings?.mid_lunch_start,
        DEFAULT_SHIFT_LUNCH_DEFAULTS.mid.lunch_start
      ),
      lunch_end: cleanHhMm(
        settings?.mid_lunch_end,
        DEFAULT_SHIFT_LUNCH_DEFAULTS.mid.lunch_end
      ),
    },
  };
}

export const BANK_OPTIONS = [
  "BPI",
  "GoTyme",
  "BDO",
  "UnionBank",
  "Metrobank",
  "LandBank",
  "GCash",
  "Maya",
  "Cash",
  "Other",
] as const;

export function cleanBankName(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  return s.slice(0, 60);
}

export function cleanBankAccountNumber(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const upper = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (upper === "NA" || upper === "NONE" || upper === "CASH") return null;
  // Remove spaces and dashes while preserving leading zeros
  const normalized = s.replace(/[\s-]+/g, "");
  return normalized ? normalized.slice(0, 32) : null;
}

export function normalizePortalSettings(
  raw?: Record<string, unknown> | null
): PortalPayrollSettings {
  if (!raw) return { ...DEFAULT_PORTAL_SETTINGS };
  return {
    min_wage_daily_rate:
      raw.min_wage_daily_rate != null
        ? Number(raw.min_wage_daily_rate)
        : DEFAULT_PORTAL_SETTINGS.min_wage_daily_rate,
    default_sss_contribution:
      raw.default_sss_contribution != null
        ? Number(raw.default_sss_contribution)
        : DEFAULT_PORTAL_SETTINGS.default_sss_contribution,
    default_philhealth_contribution:
      raw.default_philhealth_contribution != null
        ? Number(raw.default_philhealth_contribution)
        : DEFAULT_PORTAL_SETTINGS.default_philhealth_contribution,
    default_pagibig_contribution:
      raw.default_pagibig_contribution != null
        ? Number(raw.default_pagibig_contribution)
        : DEFAULT_PORTAL_SETTINGS.default_pagibig_contribution,
    default_withholding_tax:
      raw.default_withholding_tax != null
        ? Number(raw.default_withholding_tax)
        : DEFAULT_PORTAL_SETTINGS.default_withholding_tax,
    bpi_funding_account:
      cleanBankAccountNumber(raw.bpi_funding_account) ??
      DEFAULT_PORTAL_SETTINGS.bpi_funding_account ??
      null,
    regular_lunch_start: cleanHhMm(
      raw.regular_lunch_start,
      DEFAULT_PORTAL_SETTINGS.regular_lunch_start
    ),
    regular_lunch_end: cleanHhMm(
      raw.regular_lunch_end,
      DEFAULT_PORTAL_SETTINGS.regular_lunch_end
    ),
    morning_lunch_start: cleanHhMm(
      raw.morning_lunch_start,
      DEFAULT_PORTAL_SETTINGS.morning_lunch_start
    ),
    morning_lunch_end: cleanHhMm(
      raw.morning_lunch_end,
      DEFAULT_PORTAL_SETTINGS.morning_lunch_end
    ),
    mid_lunch_start: cleanHhMm(
      raw.mid_lunch_start,
      DEFAULT_PORTAL_SETTINGS.mid_lunch_start
    ),
    mid_lunch_end: cleanHhMm(
      raw.mid_lunch_end,
      DEFAULT_PORTAL_SETTINGS.mid_lunch_end
    ),
    updated_by: raw.updated_by ? String(raw.updated_by) : null,
    updated_at: raw.updated_at ? String(raw.updated_at) : null,
  };
}

export interface GovIdNumbers {
  sss_number?: string | null;
  philhealth_number?: string | null;
  tin_number?: string | null;
  pagibig_number?: string | null;
}

export const GOV_ID_FIELDS: Array<{
  key: keyof GovIdNumbers;
  label: string;
  shortLabel: string;
  placeholder: string;
}> = [
  {
    key: "sss_number",
    label: "SSS Number",
    shortLabel: "SSS",
    placeholder: "e.g. 34-9432014-4",
  },
  {
    key: "philhealth_number",
    label: "PhilHealth Number",
    shortLabel: "PhilHealth",
    placeholder: "e.g. 08-026720580-2",
  },
  {
    key: "tin_number",
    label: "TIN Number",
    shortLabel: "TIN",
    placeholder: "e.g. 379-080-974-000",
  },
  {
    key: "pagibig_number",
    label: "Pag-IBIG Number",
    shortLabel: "Pag-IBIG",
    placeholder: "e.g. 1212-7358-4261",
  },
];

export function cleanGovIdValue(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const upper = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (upper === "NA" || upper === "NONE" || upper === "N/A") return null;
  return s;
}

/** Returns short labels of missing Government IDs: ["SSS", "PhilHealth", "TIN", "Pag-IBIG"] */
export function getMissingGovIds(emp?: GovIdNumbers | null): string[] {
  const missing: string[] = [];
  if (!cleanGovIdValue(emp?.sss_number)) missing.push("SSS");
  if (!cleanGovIdValue(emp?.philhealth_number)) missing.push("PhilHealth");
  if (!cleanGovIdValue(emp?.tin_number)) missing.push("TIN");
  if (!cleanGovIdValue(emp?.pagibig_number)) missing.push("Pag-IBIG");
  return missing;
}
