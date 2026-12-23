import { round2 } from "@/lib/attendance-evaluator";

export interface ThirteenthMonthCutoffItem {
  dateRange: string;
  basicPay: number;
  lateUt: number;
  netBasic: number;
}

export interface ThirteenthMonthBreakdownLog {
  kind: "13th_month_breakdown";
  year: number;
  priorBasicEarned: number;
  priorBasicNote: string | null;
  portalGrossBasic: number;
  portalLateUtDeductions: number;
  portalNetBasicEarned: number;
  portalCutoffs: ThirteenthMonthCutoffItem[];
  totalNetBasicEarned: number;
  baseThirteenthMonth: number;
  adjustmentAmount: number;
  adjustmentNote: string | null;
  netPayout: number;
}

export interface ThirteenthMonthEmployeeRow {
  employeeId: string;
  biometricId: string;
  employeeName: string;
  department: string | null;
  hireDate: string | null;
  isActive: boolean;
  isRegular: boolean;
  dailyRate: number;
  hourlyRate: number;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  priorBasicEarned: number;
  priorBasicNote: string | null;
  portalGrossBasic: number;
  portalLateUtDeductions: number;
  portalNetBasicEarned: number;
  portalCutoffs: ThirteenthMonthCutoffItem[];
  totalNetBasicEarned: number;
  baseThirteenthMonth: number;
  adjustmentAmount: number;
  adjustmentNote: string | null;
  netPayout: number;
  publishedSlipId: string | null;
  publishedNetPay: number | null;
  publishedAt: string | null;
}

export function getThirteenthMonthDateRangeLabel(year: number): string {
  return `13th-Month Pay ${year}`;
}

export function isThirteenthMonthPayslip(
  slip: Record<string, unknown> | null | undefined
): boolean {
  if (!slip) return false;
  const range = String(slip.date_range || "").toLowerCase();
  if (range.includes("13th")) return true;
  if (Array.isArray(slip.daily_logs)) {
    return slip.daily_logs.some(
      (l) =>
        Boolean(l) &&
        typeof l === "object" &&
        (l as Record<string, unknown>).kind === "13th_month_breakdown"
    );
  }
  return false;
}

export function extractPayslipYear(
  slip: Record<string, unknown> | null | undefined
): number | null {
  if (!slip) return null;
  const range = String(slip.date_range || "");
  const rangeMatches = range.match(/\b(20\d{2})\b/g);
  if (rangeMatches && rangeMatches.length > 0) {
    return Number(rangeMatches[rangeMatches.length - 1]);
  }

  if (Array.isArray(slip.daily_logs)) {
    for (let i = slip.daily_logs.length - 1; i >= 0; i--) {
      const log = slip.daily_logs[i] as Record<string, unknown> | undefined;
      const dt = String(log?.date || "");
      const m = dt.match(/^(20\d{2})-\d{2}-\d{2}/);
      if (m) return Number(m[1]);
    }
  }

  const created = String(slip.created_at || "");
  const cm = created.match(/^(20\d{2})-/);
  if (cm) return Number(cm[1]);
  return null;
}

export function extractThirteenthMonthBreakdown(
  slip: Record<string, unknown>
): ThirteenthMonthBreakdownLog {
  const logs = Array.isArray(slip.daily_logs) ? slip.daily_logs : [];
  const found = logs.find(
    (l) =>
      Boolean(l) &&
      typeof l === "object" &&
      (l as Record<string, unknown>).kind === "13th_month_breakdown"
  ) as Partial<ThirteenthMonthBreakdownLog> | undefined;

  const year =
    Number(found?.year) || extractPayslipYear(slip) || 2026;
  const base13th = round2(
    Number(found?.baseThirteenthMonth ?? slip.basic_pay ?? 0)
  );
  const addEarn = Array.isArray(slip.additional_earnings)
    ? slip.additional_earnings.reduce(
        (s: number, e: Record<string, unknown>) => s + Number(e?.amount || 0),
        0
      )
    : 0;
  const addDed = Array.isArray(slip.additional_deductions)
    ? slip.additional_deductions.reduce(
        (s: number, d: Record<string, unknown>) => s + Number(d?.amount || 0),
        0
      )
    : 0;
  const fallbackAdj = round2(addEarn - addDed);
  const adjustmentAmount = round2(
    found?.adjustmentAmount !== undefined
      ? Number(found.adjustmentAmount)
      : fallbackAdj
  );
  const totalNetBasicEarned = round2(
    Number(found?.totalNetBasicEarned ?? base13th * 12)
  );
  const priorBasicEarned = round2(Number(found?.priorBasicEarned ?? 0));
  const portalNetBasicEarned = round2(
    found?.portalNetBasicEarned !== undefined
      ? Number(found.portalNetBasicEarned)
      : Math.max(0, totalNetBasicEarned - priorBasicEarned)
  );
  const portalLateUtDeductions = round2(
    Number(found?.portalLateUtDeductions ?? 0)
  );
  const portalGrossBasic = round2(
    found?.portalGrossBasic !== undefined
      ? Number(found.portalGrossBasic)
      : portalNetBasicEarned + portalLateUtDeductions
  );

  return {
    kind: "13th_month_breakdown",
    year,
    priorBasicEarned,
    priorBasicNote: found?.priorBasicNote ? String(found.priorBasicNote) : null,
    portalGrossBasic,
    portalLateUtDeductions,
    portalNetBasicEarned,
    portalCutoffs: Array.isArray(found?.portalCutoffs)
      ? found.portalCutoffs
      : [],
    totalNetBasicEarned,
    baseThirteenthMonth: base13th,
    adjustmentAmount,
    adjustmentNote: found?.adjustmentNote ? String(found.adjustmentNote) : null,
    netPayout: round2(Number(found?.netPayout ?? slip.net_pay ?? base13th)),
  };
}
