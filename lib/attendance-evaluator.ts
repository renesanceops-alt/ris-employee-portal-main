// lib/attendance-evaluator.ts
import type { AttendanceRecord } from "./xls-parser";
import {
  formatShiftShortLabel,
  resolveEmployeeSchedule,
  resolveScheduleForDayOfWeek,
  type DayShiftOverrides,
  type ShiftPreset,
} from "./shift-schedules";
import { extractShiftLunchDefaults } from "./portal-settings";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type OtDecision = "pending" | "approved" | "rejected";

export interface OtTier {
  hours: number;
  multiplier: number;
  overtimeType?: string;
}

export interface DailyLog {
  date: string;
  rawPunches?: string[];
  timeIn: string | null;
  lunchOut: string | null;
  lunchIn: string | null;
  timeOut: string | null;
  daysCredited: number;
  lateMins: number;
  lateDeductionHours: number;
  undertimeMins: number;
  undertimeDeductionHours: number;
  biometricOtHours: number;
  formApprovedOtHours: number;
  payableOtHours: number;
  otMultiplier: number;
  otTiers?: OtTier[];
  otStatus: OtDecision;
  dailyOtPay: number;
  exceptions: string[];
  statusTag?: string;
  shiftPreset?: ShiftPreset;
  approvedAbsence?: {
    isPaid: boolean;
    dayWeight: number;
    reasonCategory: string;
  };
  isSuspended?: boolean;
  isBeforeHireDate?: boolean;
  isRetroOt?: boolean;
}

export interface EmployeeSummary {
  biometricId: string | number;
  employeeName: string;
  department: string;
  restDays: number[];
  shiftLabel: string;
  shiftPreset?: ShiftPreset;
  shiftStart?: string;
  shiftEnd?: string;
  lunchStart?: string;
  lunchEnd?: string;
  dayShiftOverrides?: DayShiftOverrides;
  isRegularEmployee: boolean;
  isOtExempt?: boolean;
  hourlyRate: number;
  dailyRate: number;
  isMatchedInSupabase: boolean;
  totalDays: number;
  totalLateMins: number;
  totalLateDeductionHours: number;
  totalUndertimeMins: number;
  totalUndertimeDeductionHours: number;
  totalBiometricOtHours: number;
  totalApprovedOtHours: number;
  totalApprovedOtPay: number;
  sssContribution: number;
  philhealthContribution: number;
  pagibigContribution: number;
  withholdingTax: number;
  dailyLogs: DailyLog[];
}

export interface PayrollResult {
  biometricId: string | number;
  employeeName: string;
  hourlyRate: number;
  dailyRate: number;
  grossBasicPay: number;
  totalApprovedOtPay: number;
  totalAttendanceDeductionAmount: number;
  totalDeductionHours: number;
  totalStatutoryAndTaxDeductions: number;
  netPay: number;
  totalDays: number;
  sssContribution: number;
  philhealthContribution: number;
  pagibigContribution: number;
  withholdingTax: number;
  totalApprovedOtHours: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Splits a single >8h Holiday/Rest Day First-8h OT filing into:
 * - First 8h @ 1.30x + excess @ 1.69x (Rest Day / Special Holiday)
 * - First 8h @ 2.00x + excess @ 2.60x (Regular Holiday)
 * All other OT types/multipliers stay as a single tier.
 */
export function splitSingleOtEntry(
  hours: number,
  multiplier: number,
  overtimeType?: string
): OtTier[] {
  const cleanHours = round2(Math.max(0, Number(hours) || 0));
  if (cleanHours <= 0) return [];
  const mult = Number(multiplier) || 1.25;
  const typeNorm = String(overtimeType || "").trim().toLowerCase();

  if (cleanHours > 8) {
    const isSpecialFirst8 =
      Math.abs(mult - 1.3) < 0.001 ||
      typeNorm === "rest day / special holiday";
    if (isSpecialFirst8) {
      return [
        {
          hours: 8,
          multiplier: 1.3,
          overtimeType: "Rest Day / Special Holiday",
        },
        {
          hours: round2(cleanHours - 8),
          multiplier: 1.69,
          overtimeType: "Rest Day / Special Holiday OT",
        },
      ];
    }

    const isRegularHolidayFirst8 =
      Math.abs(mult - 2.0) < 0.001 || typeNorm === "regular holiday";
    if (isRegularHolidayFirst8) {
      return [
        {
          hours: 8,
          multiplier: 2.0,
          overtimeType: "Regular Holiday",
        },
        {
          hours: round2(cleanHours - 8),
          multiplier: 2.6,
          overtimeType: "Regular Holiday OT",
        },
      ];
    }
  }

  return [
    {
      hours: cleanHours,
      multiplier: mult,
      overtimeType: overtimeType || undefined,
    },
  ];
}

/**
 * Combines OT tiers with identical multipliers and drops 0-hour rows.
 */
export function mergeOtTiers(rawTiers: OtTier[]): OtTier[] {
  const merged: OtTier[] = [];
  for (const t of rawTiers) {
    const hrs = round2(Math.max(0, Number(t.hours) || 0));
    if (hrs <= 0) continue;
    const mult = Number(t.multiplier) || 1.25;
    const existing = merged.find((m) => Math.abs(m.multiplier - mult) < 0.0005);
    if (existing) {
      existing.hours = round2(existing.hours + hrs);
    } else {
      merged.push({
        hours: hrs,
        multiplier: mult,
        overtimeType: t.overtimeType,
      });
    }
  }
  return merged;
}

export function calculateOtTiersPay(
  tiers: OtTier[],
  hourlyRate: number
): { totalHours: number; totalPay: number; primaryMultiplier: number } {
  const clean = tiers.filter((t) => Number(t.hours) > 0);
  if (clean.length === 0) {
    return { totalHours: 0, totalPay: 0, primaryMultiplier: 1.25 };
  }
  const totalHours = round2(
    clean.reduce((sum, t) => sum + Number(t.hours || 0), 0)
  );
  const totalPay = round2(
    clean.reduce(
      (sum, t) =>
        sum + round2(Number(t.hours || 0) * hourlyRate * (Number(t.multiplier) || 1.25)),
      0
    )
  );
  return {
    totalHours,
    totalPay,
    primaryMultiplier: Number(clean[0].multiplier) || 1.25,
  };
}

export function formatOtTiersCompact(tiers?: OtTier[]): string {
  if (!Array.isArray(tiers) || tiers.length === 0) return "";
  return tiers
    .filter((t) => Number(t.hours) > 0)
    .map((t) => `${Number(t.hours)}h×${Number(t.multiplier)}`)
    .join(" + ");
}

/**
 * Resolves the canonical human-readable status label for a daily log,
 * matching Step 2 (ReconcileModal) so Employee & Admin payslips always stay in sync.
 */
export function getLogStatusLabel(item: {
  statusTag?: string | null;
  exceptions?: string[];
  timeIn?: string | null;
  lunchOut?: string | null;
  lunchIn?: string | null;
  timeOut?: string | null;
  formApprovedOtHours?: number;
  biometricOtHours?: number;
  finalLateUt?: number;
  lateDeductionHours?: number;
  undertimeDeductionHours?: number;
}): string {
  const tag = String(item?.statusTag || "").trim();

  if (
    tag === "Regular Holiday (Worked)" ||
    tag === "Special Holiday (Worked)" ||
    tag === "Holiday (Worked)"
  ) {
    return "Holiday (Worked)";
  }
  if (tag === "Regular Holiday" || tag === "Holiday (Paid)") return "Holiday (Paid)";
  if (tag === "Special Holiday" || tag === "Holiday (Unpaid)") return "Holiday (Unpaid)";

  if (tag === "Retro OT") return "Retro OT";
  if (tag === "Absent") return "Absent";
  if (tag === "Rest Day") return "Rest Day";
  if (tag === "Rest Day (Worked)") return "Rest Day (Worked)";
  if (tag === "🛑 Expo" || tag === "Expo") return "Expo";
  if (tag === "🛑 Expo (Sunday)" || tag === "Expo (Sunday)") return "Expo (Sunday)";
  if (tag === "Suspended") return "Suspended";
  if (tag === "Not Yet Hired") return "Not Yet Hired";
  if (
    tag === "Approved Leave (Paid)" ||
    tag === "Approved Leave (Unpaid)" ||
    tag === "Half-Day Leave (Paid)" ||
    tag === "Half-Day Leave (Unpaid)"
  ) {
    return tag;
  }

  const exceptions = Array.isArray(item?.exceptions) ? item.exceptions : [];
  if (exceptions.length > 0) {
    const ex = String(exceptions[0] || "");
    if (ex.includes("Form OT")) return "OT Mismatch";
    if (ex.includes("Unapproved Bio OT")) return "Unfiled OT";
    if (!item.timeIn) return "Missing Time-In";
    if (!item.timeOut) return "Missing Time-Out";
    if (!item.lunchOut) return "Missing Lunch-Out";
    if (!item.lunchIn) return "Missing Lunch-In";
    return ex;
  }

  if (Number(item?.formApprovedOtHours || 0) > 0) return "Form OT";
  if (Number(item?.biometricOtHours || 0) > 0) return "Unfiled OT";

  const lateUt = Number(
    item?.finalLateUt ??
      (Number(item?.lateDeductionHours || 0) + Number(item?.undertimeDeductionHours || 0))
  );
  if (lateUt > 0) return "Late/UT";

  return tag || "Normal";
}

const OT_EXEMPT_BIOMETRIC_IDS = new Set(["103"]);
const OT_EXEMPT_NAMES = new Set(["dianne dolor"]);

export function isOtExemptEmployee(
  biometricId: unknown,
  employeeName: unknown,
  dbEmp?: Record<string, unknown> | null,
): boolean {
  if (dbEmp?.ot_exempt === true || String(dbEmp?.ot_exempt).toLowerCase() === "true") {
    return true;
  }
  const idClean = String(biometricId ?? "")
    .trim()
    .replace(/\.0+$/, "")
    .replace(/^0+(?=\d)/, "")
    .toLowerCase();
  if (OT_EXEMPT_BIOMETRIC_IDS.has(idClean)) return true;
  const nameClean = String(employeeName ?? "").trim().toLowerCase();
  if (OT_EXEMPT_NAMES.has(nameClean)) return true;
  return false;
}

function normalizeDate(input: unknown): string {
  if (input == null) return "";
  if (input instanceof Date) {
    if (isNaN(input.getTime())) return "";
    return input.toISOString().slice(0, 10);
  }
  if (typeof input === "number") {
    const excelEpoch = Date.UTC(1899, 11, 30);
    return new Date(excelEpoch + input * 86400000).toISOString().slice(0, 10);
  }
  const s = String(input).trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 20000 && n < 80000) {
      const excelEpoch = Date.UTC(1899, 11, 30);
      return new Date(excelEpoch + n * 86400000).toISOString().slice(0, 10);
    }
  }
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return s;
}

function toMins(input: unknown): number {
  if (input == null) return 0;
  if (input instanceof Date) {
    if (isNaN(input.getTime())) return 0;
    return input.getHours() * 60 + input.getMinutes();
  }
  const s = String(input).trim();
  if (!s) return 0;
  const ampm = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i.exec(s);
  if (ampm) {
    let h = parseInt(ampm[1], 10);
    const m = parseInt(ampm[2], 10);
    const ap = ampm[3].toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return h * 60 + m;
  }
  const hm = /^(\d{1,2}):(\d{2})/.exec(s);
  if (hm) return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10);
  const n = Number(s);
  if (!isNaN(n) && n >= 0 && n < 1) return Math.round(n * 1440);
  return 0;
}

function asTimeString(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    const h = String(v.getHours()).padStart(2, "0");
    const m = String(v.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }
  const s = String(v).trim();
  return s || null;
}

function getBracketDeductionHours(mins: number): number {
  if (!mins || mins <= 0) return 0;
  
  // Boss's Rule: Bracket System
  if (mins >= 1 && mins <= 15) return 1;   // 1-15 mins = 1 hr deduction
  if (mins >= 16 && mins <= 60) return 2;  // 16-60 mins = 2 hrs deduction
  if (mins >= 61 && mins <= 239) return 4; // 61-239 mins = 4 hrs deduction
  if (mins >= 240) return 8;               // 240+ mins = 8 hrs deduction (Full Day)
  
  return 0;
}

/**
 * Dynamically buckets raw biometric punches into Time In, Lunch Out, Lunch In, and Time Out
 * using the employee's actual shift & lunch schedule (fixes Mid Shift 15:30-16:15 lunch & Custom shifts).
 */
function resolvePunchesForSchedule(
  rawPunches: string[] | undefined,
  shiftStart: number,
  shiftEnd: number,
  lunchStart: number,
  lunchEnd: number,
  fallback: {
    timeIn: string | null;
    lunchOut: string | null;
    lunchIn: string | null;
    timeOut: string | null;
  }
): {
  timeIn: string | null;
  lunchOut: string | null;
  lunchIn: string | null;
  timeOut: string | null;
} {
  if (!Array.isArray(rawPunches) || rawPunches.length === 0) {
    return fallback;
  }

  const sorted = Array.from(new Set(rawPunches)).sort(
    (a, b) => toMins(a) - toMins(b)
  );
  if (sorted.length === 0) {
    return { timeIn: null, lunchOut: null, lunchIn: null, timeOut: null };
  }

  // 1. Time IN: closest punch to shiftStart that occurs before lunchStart - 30m
  const preLunchPunches = sorted.filter((t) => toMins(t) < lunchStart - 30);
  const timeIn =
    preLunchPunches.length > 0
      ? preLunchPunches.reduce((prev, curr) =>
          Math.abs(toMins(curr) - shiftStart) <
          Math.abs(toMins(prev) - shiftStart)
            ? curr
            : prev
        )
      : sorted[0];

  // 2. Time OUT: last punch at/after shiftEnd - 15m, else last punch after lunchEnd + 30m (excluding timeIn)
  let timeOut: string | null = null;
  const endPunches = sorted.filter((t) => toMins(t) >= shiftEnd - 15);
  if (endPunches.length > 0) {
    const candidate = endPunches[endPunches.length - 1];
    if (candidate !== timeIn) timeOut = candidate;
  } else {
    const postLunchPunches = sorted.filter(
      (t) => t !== timeIn && toMins(t) > lunchEnd + 30
    );
    if (postLunchPunches.length > 0) {
      timeOut = postLunchPunches[postLunchPunches.length - 1];
    }
  }

  // 3. Lunch Out & Lunch In: remaining punches within [lunchStart - 60m, lunchEnd + 60m]
  let lunchOut: string | null = null;
  let lunchIn: string | null = null;

  const lunchWindowPunches = sorted.filter(
    (t) =>
      t !== timeIn &&
      t !== timeOut &&
      toMins(t) >= lunchStart - 60 &&
      toMins(t) <= lunchEnd + 60
  );

  if (lunchWindowPunches.length >= 2) {
    lunchOut = lunchWindowPunches[0];
    lunchIn = lunchWindowPunches[lunchWindowPunches.length - 1];
  } else if (lunchWindowPunches.length === 1) {
    const m = toMins(lunchWindowPunches[0]);
    if (Math.abs(m - lunchStart) <= Math.abs(m - lunchEnd)) {
      lunchOut = lunchWindowPunches[0];
    } else {
      lunchIn = lunchWindowPunches[0];
    }
  }

  return { timeIn, lunchOut, lunchIn, timeOut };
}

/**
 * Pure single-day punch + attendance evaluator for a given shift schedule.
 * Used both during initial upload evaluation and live when switching a day's shift override
 * in the Payroll Runner (so mixed Regular + Mid shifts in the same week re-resolve immediately).
 */
export function evaluateDailyPunchesWithSchedule(params: {
  rawPunches?: string[];
  fallback: {
    timeIn: string | null;
    lunchOut: string | null;
    lunchIn: string | null;
    timeOut: string | null;
  };
  schedule: {
    shift_start: string;
    shift_end: string;
    lunch_start: string;
    lunch_end: string;
  };
  isOtExempt: boolean;
  formApprovedOtHours: number;
  formApprovedOtTiers?: OtTier[];
  otMultiplier: number;
  hourlyRate: number;
}) {
  const shiftStart = toMins(params.schedule.shift_start) || 9 * 60;
  const shiftEnd = toMins(params.schedule.shift_end) || 17 * 60;
  const lunchStart = toMins(params.schedule.lunch_start) || 12 * 60;
  const lunchEnd = toMins(params.schedule.lunch_end) || 12 * 60 + 45;

  const resolvedPunches = resolvePunchesForSchedule(
    params.rawPunches,
    shiftStart,
    shiftEnd,
    lunchStart,
    lunchEnd,
    params.fallback
  );

  let daysCredited = 1.0;
  let lateMins = 0;
  let undertimeMins = 0;
  let biometricOtHours = 0;
  const exceptions: string[] = [];

  const tIn = toMins(resolvedPunches.timeIn);
  const lOut = toMins(resolvedPunches.lunchOut);
  const lIn = toMins(resolvedPunches.lunchIn);
  const tOut = toMins(resolvedPunches.timeOut);

  if (!resolvedPunches.timeOut) {
    if (resolvedPunches.lunchOut) {
      daysCredited = 0.5;
      exceptions.push("Missing Time-Out (Left after Lunch)");
    } else {
      daysCredited = 0;
      exceptions.push("Missing Time-Out & Lunch-Out");
    }
  } else if (!resolvedPunches.lunchOut || !resolvedPunches.lunchIn) {
    exceptions.push("Missing Lunch Punch");
  }

  if (daysCredited > 0) {
    if (resolvedPunches.timeIn && tIn > shiftStart) lateMins += tIn - shiftStart;
    if (resolvedPunches.lunchIn && lIn > lunchEnd) lateMins += lIn - lunchEnd;

    if (resolvedPunches.lunchOut && lOut < lunchStart)
      undertimeMins += lunchStart - lOut;
    if (resolvedPunches.timeOut && tOut < shiftEnd && daysCredited === 1.0)
      undertimeMins += shiftEnd - tOut;

    if (!params.isOtExempt && daysCredited === 1.0) {
      const leftShiftEarly = Boolean(resolvedPunches.timeOut && tOut < shiftEnd);
      let preShiftOtHours = 0;
      let postShiftOtHours = 0;

      if (!leftShiftEarly && resolvedPunches.timeIn && tIn > 0 && tIn < shiftStart) {
        const earlyMins = shiftStart - tIn;
        if (earlyMins >= 56) {
          preShiftOtHours = Math.floor((earlyMins - 56) / 60) + 1;
        }
      }

      if (resolvedPunches.timeOut && tOut > shiftEnd) {
        const postMins = tOut - shiftEnd;
        if (postMins >= 56) {
          postShiftOtHours = Math.floor((postMins - 56) / 60) + 1;
        }
      }

      biometricOtHours = preShiftOtHours + postShiftOtHours;
    }
  }

  let otStatus: OtDecision = "pending";
  let payableOtHours = 0;

  if (params.isOtExempt) {
    otStatus = "rejected";
    payableOtHours = 0;
  } else if (params.formApprovedOtHours > 0) {
    otStatus = "approved";
    payableOtHours = params.formApprovedOtHours;
    if (biometricOtHours < params.formApprovedOtHours) {
      exceptions.push(
        `Form OT (${params.formApprovedOtHours}h) > Bio OT (${biometricOtHours}h)`
      );
    }
  } else if (biometricOtHours > 0) {
    otStatus = "pending";
    payableOtHours = 0;
    exceptions.push(`Unapproved Bio OT (${biometricOtHours}h)`);
  }

  const activeTiers: OtTier[] =
    Array.isArray(params.formApprovedOtTiers) &&
    params.formApprovedOtTiers.length > 0
      ? params.formApprovedOtTiers
      : payableOtHours > 0
        ? [{ hours: payableOtHours, multiplier: params.otMultiplier }]
        : [];
  const dailyOtPay =
    otStatus === "approved"
      ? calculateOtTiersPay(activeTiers, params.hourlyRate).totalPay
      : 0;
  const lateDeductionHours = getBracketDeductionHours(lateMins);
  const undertimeDeductionHours = getBracketDeductionHours(undertimeMins);

  return {
    timeIn: asTimeString(resolvedPunches.timeIn),
    lunchOut: asTimeString(resolvedPunches.lunchOut),
    lunchIn: asTimeString(resolvedPunches.lunchIn),
    timeOut: asTimeString(resolvedPunches.timeOut),
    daysCredited,
    lateMins,
    lateDeductionHours,
    undertimeMins,
    undertimeDeductionHours,
    biometricOtHours,
    otStatus,
    payableOtHours,
    dailyOtPay,
    exceptions,
  };
}

// ---------------------------------------------------------------------------
// Main evaluator
// ---------------------------------------------------------------------------
export async function evaluateAttendanceWithSupabase(
  records: AttendanceRecord[],
): Promise<EmployeeSummary[]> {
  
  // 1. Fetch data securely from the Next.js API route
  const response = await fetch('/api/payroll-data');
  if (!response.ok) {
    throw new Error("Failed to fetch payroll data from server");
  }

  const {
    employees: dbEmployees,
    otRequests: dbOtRequests,
    approvedAbsences: dbApprovedAbsences,
    suspensions: dbSuspensions,
    publishedPayslips: dbPublishedPayslips,
    portalSettings: dbPortalSettings,
  } = await response.json();
  const lunchDefaults = extractShiftLunchDefaults(dbPortalSettings);
  console.log("🔍 OT REQUESTS FROM SUPABASE:", dbOtRequests);

  function expandDateSpan(startRaw: unknown, endRaw: unknown): string[] {
    const start = normalizeDate(startRaw);
    const end = normalizeDate(endRaw) || start;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
    const [sy, sm, sd] = start.split("-").map(Number);
    const [ey, em, ed] = (end || start).split("-").map(Number);
    const startMs = Date.UTC(sy, sm - 1, sd);
    const endMs = Date.UTC(ey, em - 1, ed);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      return [start];
    }
    const out: string[] = [];
    for (let ms = startMs, i = 0; ms <= endMs && i < 366; ms += 86400000, i++) {
      out.push(new Date(ms).toISOString().slice(0, 10));
    }
    return out;
  }

  // 2. Robust ID matching helpers
  function getBiometricIdFromDbRow(emp: any): unknown {
    return (
      emp.biometric_id ??
      emp.biometric_ID ??
      emp["biometric_id"] ??
      emp["biometric_ID"] ??
      emp.Biometric_ID ??
      emp.id
    );
  }

  function normalizeId(v: unknown): string {
    if (v == null) return "";
    let s = String(v).trim();
    if (!s) return "";
    if (/^\d+\.0+$/.test(s)) s = s.split(".")[0]; 
    s = s.replace(/^0+(?=\d)/, "");                
    return s.toLowerCase();
  }

  // 3. Build Maps for fast lookup
  const employeeMap = new Map<string, any>();
  const employeeByName = new Map<string, any>();
  const bioIdByUuid = new Map<string, string>();
  
  dbEmployees?.forEach((emp: any) => {
    const rawId = getBiometricIdFromDbRow(emp);
    const idKey = normalizeId(rawId);
    if (idKey) {
      employeeMap.set(idKey, emp);
      if (emp?.id) bioIdByUuid.set(String(emp.id), idKey);
    }
    
    // Look for standard name columns in the DB for the fallback map
    const dbName = emp?.employee_name || emp?.name || emp?.full_name || emp?.Name;
    if (dbName) {
      const nameKey = String(dbName).trim().toLowerCase();
      employeeByName.set(nameKey, emp);
    }
  });

  // Approved Absences lookup map: `${bioId}_${YYYY-MM-DD}` -> { isPaid, dayWeight, reasonCategory }
  const approvedAbsenceMap = new Map<
    string,
    { isPaid: boolean; dayWeight: number; reasonCategory: string }
  >();
  (dbApprovedAbsences || []).forEach((abs: any) => {
    const status = String(abs?.status || "approved").toLowerCase().trim();
    if (status !== "approved") return;
    const bioKey =
      normalizeId(abs?.biometric_id) ||
      bioIdByUuid.get(String(abs?.employee_id || "")) ||
      "";
    if (!bioKey) return;
    const dates = expandDateSpan(abs?.start_date, abs?.end_date);
    const dur = String(abs?.duration_type || "whole_day");
    const dayWeight =
      dates.length === 1 && (dur === "half_day_am" || dur === "half_day_pm")
        ? 0.5
        : 1.0;
    const isPaid = Boolean(abs?.is_paid);
    const reasonCategory = String(abs?.reason_category || "Approved Leave");
    dates.forEach((dt) => {
      approvedAbsenceMap.set(`${bioKey}_${dt}`, {
        isPaid,
        dayWeight,
        reasonCategory,
      });
    });
  });

  // Disciplinary Suspensions lookup set: `${bioId}_${YYYY-MM-DD}`
  // suspension_end_date stores the Return-to-Work Date (exclusive when > suspension_start_date)
  const suspensionSet = new Set<string>();
  (dbSuspensions || []).forEach((memo: any) => {
    const startStr = normalizeDate(memo?.suspension_start_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr)) return;
    const bioKey =
      normalizeId(memo?.biometric_id) ||
      bioIdByUuid.get(String(memo?.employee_id || "")) ||
      "";
    if (!bioKey) return;
    const returnStr = normalizeDate(memo?.suspension_end_date);
    let lastSuspendedStr = startStr;
    if (/^\d{4}-\d{2}-\d{2}$/.test(returnStr) && returnStr > startStr) {
      const [ry, rm, rd] = returnStr.split("-").map(Number);
      lastSuspendedStr = new Date(Date.UTC(ry, rm - 1, rd) - 86400000)
        .toISOString()
        .slice(0, 10);
    }
    const dates = expandDateSpan(startStr, lastSuspendedStr);
    dates.forEach((dt) => {
      suspensionSet.add(`${bioKey}_${dt}`);
    });
  });

  const otMap = new Map<string, OtTier[]>();
  dbOtRequests?.forEach((ot: any) => {
    // Only auto-credit APPROVED overtime requests (or legacy CSV rows without a status field)
    const status = ot.status ? String(ot.status).toLowerCase().trim() : "approved";
    if (status !== "approved") return;

    const normDate = normalizeDate(ot.overtime_date);
    const key = `${normalizeId(ot.biometric_id)}_${normDate}`;
    const existing = otMap.get(key) || [];
    const split = splitSingleOtEntry(
      Number(ot.overtime_hours) || 0,
      Number(ot.ot_multiplier) || 1.25,
      ot.overtime_type ? String(ot.overtime_type) : undefined
    );
    otMap.set(key, mergeOtTiers([...existing, ...split]));
  });

  const summaries = new Map<string, EmployeeSummary>();

  for (const record of records) {
    const bioIdStr = String(record.employeeId).trim();
    const normRecordDate = normalizeDate(record.date);
    
    // 4. Lookup employee by Normalized ID or by Name
    const dbEmp = 
      employeeMap.get(normalizeId(record.employeeId)) ||
      employeeByName.get(String(record.employeeName ?? "").trim().toLowerCase());

    // Exclude inactive or unlisted biometric IDs not in the active employee directory
    if (dbEmployees && dbEmployees.length > 0 && (!dbEmp || dbEmp.is_active === false)) {
      continue;
    }

    // --- FIXED VARIABLES ---
    const dbName = dbEmp?.employee_name || dbEmp?.name || dbEmp?.full_name || dbEmp?.Name;
    const employeeName = dbName || record.employeeName || "Unknown";
    const department = record.department;
    
    const rawReg = dbEmp?.regular_employee;
    const isRegularEmployee = rawReg === true || String(rawReg).toLowerCase() === "yes" || String(rawReg).toLowerCase() === "true";
    // -----------------------

    const hasDbDaily =
      dbEmp?.daily_rate != null && Number(dbEmp.daily_rate) > 0;
    const hasDbHourly =
      dbEmp?.hourly_rate != null && Number(dbEmp.hourly_rate) > 0;
    const dailyRate = hasDbDaily
      ? round2(Number(dbEmp.daily_rate))
      : hasDbHourly
        ? round2(Number(dbEmp.hourly_rate) * 8)
        : 610;
    const hourlyRate = hasDbHourly
      ? round2(Number(dbEmp.hourly_rate))
      : round2(dailyRate / 8);
    const sssContribution = round2(Number(dbEmp?.sss_contribution) || 0);
    const philhealthContribution = round2(Number(dbEmp?.philhealth_contribution) || 0);
    const pagibigContribution = round2(Number(dbEmp?.pagibig_contribution) || 0);
    const withholdingTax = round2(Number(dbEmp?.withholding_tax) || 0);
    const isOtExempt = isOtExemptEmployee(record.employeeId, employeeName, dbEmp);
    const empSchedule = resolveEmployeeSchedule(dbEmp, department, lunchDefaults);

    if (!summaries.has(bioIdStr)) {
      summaries.set(bioIdStr, {
        biometricId: record.employeeId,
        employeeName,
        department: (dbEmp?.department ? String(dbEmp.department) : department),
        restDays: empSchedule.rest_days,
        shiftLabel: formatShiftShortLabel(empSchedule),
        shiftPreset: empSchedule.shift_preset,
        shiftStart: empSchedule.shift_start,
        shiftEnd: empSchedule.shift_end,
        lunchStart: empSchedule.lunch_start,
        lunchEnd: empSchedule.lunch_end,
        dayShiftOverrides: empSchedule.day_shift_overrides,
        isRegularEmployee,
        isOtExempt,
        hourlyRate,
        dailyRate,
        isMatchedInSupabase: Boolean(dbEmp),
        totalDays: 0,
        totalLateMins: 0,
        totalLateDeductionHours: 0,
        totalUndertimeMins: 0,
        totalUndertimeDeductionHours: 0,
        totalBiometricOtHours: 0,
        totalApprovedOtHours: 0,
        totalApprovedOtPay: 0,
        sssContribution,
        philhealthContribution,
        pagibigContribution,
        withholdingTax,
        dailyLogs: [],
      });
    }
    const summary = summaries.get(bioIdStr)!;

    const otKey = `${normalizeId(record.employeeId)}_${normRecordDate}`;
    const approvedAbsence = approvedAbsenceMap.get(otKey);
    const isSuspended = suspensionSet.has(otKey);
    const empHireDate = dbEmp?.hire_date
      ? normalizeDate(dbEmp.hire_date)
      : "";
    const isBeforeHireDate = Boolean(
      empHireDate && normRecordDate && normRecordDate < empHireDate
    );
    const approvedOtTiers = isOtExempt ? [] : (otMap.get(otKey) || []);
    const approvedOtCalc = calculateOtTiersPay(approvedOtTiers, hourlyRate);
    const formApprovedOtHours = approvedOtCalc.totalHours;
    const otMultiplier = approvedOtCalc.primaryMultiplier;

    const dateMatch = normRecordDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const recordDayOfWeek = dateMatch
      ? new Date(
          Number(dateMatch[1]),
          Number(dateMatch[2]) - 1,
          Number(dateMatch[3])
        ).getDay()
      : -1;
    const daySchedule =
      recordDayOfWeek >= 0
        ? resolveScheduleForDayOfWeek(empSchedule, recordDayOfWeek, lunchDefaults)
        : empSchedule;

    const evaluated = evaluateDailyPunchesWithSchedule({
      rawPunches: record.rawPunches,
      fallback: {
        timeIn: record.timeIn,
        lunchOut: record.lunchOut,
        lunchIn: record.lunchIn,
        timeOut: record.timeOut,
      },
      schedule: daySchedule,
      isOtExempt,
      formApprovedOtHours,
      formApprovedOtTiers: approvedOtTiers,
      otMultiplier,
      hourlyRate,
    });

    summary.totalDays += evaluated.daysCredited;
    summary.totalLateMins += evaluated.lateMins;
    summary.totalLateDeductionHours += evaluated.lateDeductionHours;
    summary.totalUndertimeMins += evaluated.undertimeMins;
    summary.totalUndertimeDeductionHours += evaluated.undertimeDeductionHours;
    summary.totalBiometricOtHours += evaluated.biometricOtHours;
    summary.totalApprovedOtHours += evaluated.payableOtHours;
    summary.totalApprovedOtPay = round2(summary.totalApprovedOtPay + evaluated.dailyOtPay);

    summary.dailyLogs.push({
      date: normRecordDate,
      rawPunches: Array.isArray(record.rawPunches) ? [...record.rawPunches] : undefined,
      timeIn: evaluated.timeIn,
      lunchOut: evaluated.lunchOut,
      lunchIn: evaluated.lunchIn,
      timeOut: evaluated.timeOut,
      daysCredited: evaluated.daysCredited,
      lateMins: evaluated.lateMins,
      lateDeductionHours: evaluated.lateDeductionHours,
      undertimeMins: evaluated.undertimeMins,
      undertimeDeductionHours: evaluated.undertimeDeductionHours,
      biometricOtHours: evaluated.biometricOtHours,
      formApprovedOtHours,
      payableOtHours: evaluated.payableOtHours,
      otMultiplier,
      otTiers: approvedOtTiers.length > 0 ? approvedOtTiers : undefined,
      otStatus: evaluated.otStatus,
      dailyOtPay: evaluated.dailyOtPay,
      exceptions: evaluated.exceptions,
      shiftPreset: daySchedule.shift_preset,
      approvedAbsence,
      isSuspended,
      isBeforeHireDate,
    });
  }

  // Build past biometric OT lookup from published payslips so Retro OT rows can show past Bio OT
  const pastBioOtMap = new Map<string, number>();
  ((dbPublishedPayslips || []) as any[]).forEach((slip) => {
    if (String(slip?.date_range || "").toLowerCase().includes("13th")) return;
    const bioKey = normalizeId(slip?.employee_id);
    if (!bioKey || !Array.isArray(slip?.daily_logs)) return;
    slip.daily_logs.forEach((l: any) => {
      const dt = normalizeDate(l?.date);
      if (!dt) return;
      const bioOt = Number(l?.biometricOtHours || 0);
      if (bioOt > 0) {
        pastBioOtMap.set(`${bioKey}_${dt}`, bioOt);
      }
    });
  });

  // Determine earliest date in the uploaded Excel file so unpaid approved OTs from earlier dates carry over as Retro OT
  let minRecordDate = "";
  for (const r of records) {
    const nd = normalizeDate(r.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(nd)) {
      if (!minRecordDate || nd < minRecordDate) minRecordDate = nd;
    }
  }

  // Group unpaid approved Retro OTs (strictly before minRecordDate & paid_in_period is null) by bioId -> date
  const retroOtByEmp = new Map<string, Map<string, OtTier[]>>();
  if (minRecordDate) {
    (dbOtRequests || []).forEach((ot: any) => {
      const status = ot.status ? String(ot.status).toLowerCase().trim() : "approved";
      if (status !== "approved") return;
      if (ot.paid_in_period) return; // Already paid in a previous published payroll
      const normDate = normalizeDate(ot.overtime_date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(normDate) || normDate >= minRecordDate) return;
      const bioKey = normalizeId(ot.biometric_id);
      if (!bioKey) return;
      if (!retroOtByEmp.has(bioKey)) retroOtByEmp.set(bioKey, new Map());
      const dateMap = retroOtByEmp.get(bioKey)!;
      const existing = dateMap.get(normDate) || [];
      const split = splitSingleOtEntry(
        Number(ot.overtime_hours) || 0,
        Number(ot.ot_multiplier) || 1.25,
        ot.overtime_type ? String(ot.overtime_type) : undefined
      );
      dateMap.set(normDate, mergeOtTiers([...existing, ...split]));
    });
  }

  // Inject Retro OT rows into each matching employee's summary and sort dailyLogs chronologically
  summaries.forEach((summary) => {
    const bioKey = normalizeId(summary.biometricId);
    const retroDates = summary.isOtExempt ? undefined : retroOtByEmp.get(bioKey);
    if (retroDates && retroDates.size > 0) {
      retroDates.forEach((tiers, normDate) => {
        const calc = calculateOtTiersPay(tiers, summary.hourlyRate);
        if (calc.totalHours <= 0) return;
        const pastBioOt = pastBioOtMap.get(`${bioKey}_${normDate}`) ?? 0;
        const dailyOtPay = calc.totalPay;
        const exceptions: string[] = [];
        if (pastBioOt > 0 && pastBioOt < calc.totalHours) {
          exceptions.push(`Form OT (${calc.totalHours}h) > Bio OT (${pastBioOt}h)`);
        }

        summary.totalApprovedOtHours = round2(summary.totalApprovedOtHours + calc.totalHours);
        summary.totalApprovedOtPay = round2(summary.totalApprovedOtPay + dailyOtPay);
        summary.totalBiometricOtHours = round2(summary.totalBiometricOtHours + pastBioOt);

        summary.dailyLogs.push({
          date: normDate,
          timeIn: null,
          lunchOut: null,
          lunchIn: null,
          timeOut: null,
          daysCredited: 0,
          lateMins: 0,
          lateDeductionHours: 0,
          undertimeMins: 0,
          undertimeDeductionHours: 0,
          biometricOtHours: pastBioOt,
          formApprovedOtHours: calc.totalHours,
          payableOtHours: calc.totalHours,
          otMultiplier: calc.primaryMultiplier,
          otTiers: tiers,
          otStatus: "approved",
          dailyOtPay,
          exceptions,
          statusTag: "Retro OT",
          isRetroOt: true,
        });
      });
      summary.dailyLogs.sort((a, b) => a.date.localeCompare(b.date));
    }
  });

  return Array.from(summaries.values());
}

// ---------------------------------------------------------------------------
// Payroll calculation
// ---------------------------------------------------------------------------
export function calculatePayrollMoneyFromSupabase(
  summaries: EmployeeSummary[],
): PayrollResult[] {
  return summaries.map((s) => {
    const grossBasicPay = round2(s.totalDays * s.dailyRate);
    const totalApprovedOtPay = round2(s.totalApprovedOtPay);
    const totalDeductionHours =
      s.totalLateDeductionHours + s.totalUndertimeDeductionHours;
    const totalAttendanceDeductionAmount = round2(totalDeductionHours * s.hourlyRate);
    // Divide statutory contributions by 2 for semi-monthly cutoff
    const sss = round2((s.sssContribution || 0) / 2);
    const philhealth = round2((s.philhealthContribution || 0) / 2);
    const pagibig = round2((s.pagibigContribution || 0) / 2);
    const tax = round2((s.withholdingTax || 0) / 2);

    const totalStatutoryAndTaxDeductions = round2(sss + philhealth + pagibig + tax);

    const netPay = round2(
      grossBasicPay +
        totalApprovedOtPay -
        totalAttendanceDeductionAmount -
        totalStatutoryAndTaxDeductions,
    );

    return {
      biometricId: s.biometricId,
      employeeName: s.employeeName,
      hourlyRate: round2(s.hourlyRate),
      dailyRate: round2(s.dailyRate),
      grossBasicPay,
      totalApprovedOtPay,
      totalAttendanceDeductionAmount,
      totalDeductionHours,
      totalStatutoryAndTaxDeductions,
      netPay,
      totalDays: s.totalDays,
      sssContribution: round2(s.sssContribution),
      philhealthContribution: round2(s.philhealthContribution),
      pagibigContribution: round2(s.pagibigContribution),
      withholdingTax: round2(s.withholdingTax),
      totalApprovedOtHours: s.totalApprovedOtHours,
    };
  });
}