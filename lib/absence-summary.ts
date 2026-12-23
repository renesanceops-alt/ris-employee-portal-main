import { getManilaTodayDateString } from "@/lib/absence-types";
import { isThirteenthMonthPayslip } from "@/lib/thirteenth-month";

export interface AbsencePeriodCounts {
  approved: number;
  unfiled: number;
  total: number;
}

export interface ApprovedAbsenceDetailItem {
  start_date: string;
  end_date: string;
  days: number;
  reason_category: string;
  is_paid: boolean;
}

export interface UnfiledAbsenceDetailItem {
  date: string;
  pay_period: string;
}

export interface EmployeeAbsenceSummary {
  month: AbsencePeriodCounts;
  year: AbsencePeriodCounts;
  monthLabel: string;
  yearLabel: string;
  approvedDetails: ApprovedAbsenceDetailItem[];
  unfiledDetails: UnfiledAbsenceDetailItem[];
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function expandDateRange(startDate: string, endDate: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return [];
  const endStr = /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : startDate;
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endStr.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return [];

  const dates: string[] = [];
  const maxSpan = 366;
  for (let ms = startMs, i = 0; ms <= endMs && i < maxSpan; ms += 86_400_000, i++) {
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${d}`);
  }
  return dates;
}

export function getCurrentPeriodKeys(now: Date = new Date()): {
  yearPrefix: string;
  monthPrefix: string;
  monthLabel: string;
  yearLabel: string;
} {
  const today = getManilaTodayDateString(now); // YYYY-MM-DD
  const yearPrefix = today.slice(0, 4);
  const monthPrefix = today.slice(0, 7);
  const [y, m] = today.split("-").map(Number);
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    yearPrefix,
    monthPrefix,
    monthLabel,
    yearLabel: yearPrefix,
  };
}

/**
 * Computes Monthly & Yearly Absence Totals for a single employee:
 * - Approved Absences: from `absence_requests` where status === 'approved'
 *   (multi-day requests are split accurately across month/year boundaries).
 * - Unfiled / AWOL Absences: unique dates in published `payslips.daily_logs`
 *   where `statusTag === "Absent"` AND NOT already covered by an approved absence request
 *   or a disciplinary suspension.
 * - Rest Days / Day Offs, Holidays, Expo, Suspension dates, and dates before `hireDate`
 *   are NEVER counted as absences.
 */
export function computeEmployeeAbsenceSummary(
  absenceRows: Record<string, unknown>[],
  payslipRows: Record<string, unknown>[],
  suspensionRows: Record<string, unknown>[] = [],
  hireDate: string | null = null,
  now: Date = new Date()
): EmployeeAbsenceSummary {
  const { yearPrefix, monthPrefix, monthLabel, yearLabel } =
    getCurrentPeriodKeys(now);
  const validHireDate =
    hireDate && /^\d{4}-\d{2}-\d{2}/.test(hireDate)
      ? hireDate.slice(0, 10)
      : null;

  // Collect all disciplinary suspension dates so they are never counted as regular absences or AWOL
  // suspension_end_date stores Return-to-Work Date (exclusive when > suspension_start_date)
  const suspendedDates = new Set<string>();
  for (const sRow of suspensionRows) {
    const startRaw = String(sRow.suspension_start_date || "").slice(0, 10);
    const returnRaw = String(sRow.suspension_end_date || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) {
      let lastSuspended = startRaw;
      if (/^\d{4}-\d{2}-\d{2}$/.test(returnRaw) && returnRaw > startRaw) {
        const [ry, rm, rd] = returnRaw.split("-").map(Number);
        lastSuspended = new Date(Date.UTC(ry, rm - 1, rd) - 86_400_000)
          .toISOString()
          .slice(0, 10);
      }
      for (const dt of expandDateRange(startRaw, lastSuspended)) {
        suspendedDates.add(dt);
      }
    }
  }

  // Map date -> approved days credited (1.0 or 0.5)
  const approvedDateDays = new Map<string, number>();
  const approvedDetails: ApprovedAbsenceDetailItem[] = [];

  for (const row of absenceRows) {
    if (String(row.status || "").toLowerCase() !== "approved") continue;
    const start = String(row.start_date || "").slice(0, 10);
    const end = String(row.end_date || start).slice(0, 10);
    const durationType = String(row.duration_type || "whole_day");
    const dates = expandDateRange(start, end);

    let countedAnyDate = false;
    if (dates.length === 1) {
      if (suspendedDates.has(dates[0])) continue;
      if (validHireDate && dates[0] < validHireDate) continue;
      const weight =
        durationType === "half_day_am" || durationType === "half_day_pm"
          ? 0.5
          : Number(row.total_days) || 1.0;
      const existing = approvedDateDays.get(dates[0]) || 0;
      approvedDateDays.set(dates[0], Math.min(1.0, round1(existing + weight)));
      countedAnyDate = true;
    } else {
      for (const dt of dates) {
        if (suspendedDates.has(dt)) continue;
        if (validHireDate && dt < validHireDate) continue;
        approvedDateDays.set(dt, 1.0);
        countedAnyDate = true;
      }
    }

    if (
      countedAnyDate &&
      (start.startsWith(yearPrefix) || end.startsWith(yearPrefix))
    ) {
      approvedDetails.push({
        start_date: start,
        end_date: end,
        days: Number(row.total_days) || dates.length || 1,
        reason_category: String(row.reason_category || "Approved Absence"),
        is_paid: Boolean(row.is_paid),
      });
    }
  }

  let approvedMonth = 0;
  let approvedYear = 0;
  approvedDateDays.forEach((days, dt) => {
    if (dt.startsWith(yearPrefix)) approvedYear += days;
    if (dt.startsWith(monthPrefix)) approvedMonth += days;
  });

  // Collect unique unfiled Absent dates from published payslips (excluding Rest Days, Holidays, Expo, Suspensions, pre-hire dates, & approved dates)
  const unfiledDatesYear = new Set<string>();
  const unfiledDatesMonth = new Set<string>();
  const unfiledDateToPeriod = new Map<string, string>();

  for (const slip of payslipRows) {
    if (isThirteenthMonthPayslip(slip)) continue;
    const payPeriod = String(slip.date_range || "Published Payslip");
    const logs = Array.isArray(slip.daily_logs)
      ? (slip.daily_logs as Record<string, unknown>[])
      : [];
    for (const log of logs) {
      const statusTag = String(log.statusTag || "").trim().toLowerCase();
      if (statusTag !== "absent") continue;

      const dt = String(log.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
      // Do not count dates before employee's hire date, or covered by an approved Notice of Absence or a Suspension
      if (validHireDate && dt < validHireDate) continue;
      if (approvedDateDays.has(dt) || suspendedDates.has(dt)) continue;

      if (dt.startsWith(yearPrefix)) {
        unfiledDatesYear.add(dt);
        if (!unfiledDateToPeriod.has(dt)) {
          unfiledDateToPeriod.set(dt, payPeriod);
        }
      }
      if (dt.startsWith(monthPrefix)) unfiledDatesMonth.add(dt);
    }
  }

  const mApproved = round1(approvedMonth);
  const mUnfiled = unfiledDatesMonth.size;
  const yApproved = round1(approvedYear);
  const yUnfiled = unfiledDatesYear.size;

  approvedDetails.sort((a, b) => b.start_date.localeCompare(a.start_date));
  const unfiledDetails: UnfiledAbsenceDetailItem[] = Array.from(
    unfiledDateToPeriod.entries()
  )
    .map(([date, pay_period]) => ({ date, pay_period }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    month: {
      approved: mApproved,
      unfiled: mUnfiled,
      total: round1(mApproved + mUnfiled),
    },
    year: {
      approved: yApproved,
      unfiled: yUnfiled,
      total: round1(yApproved + yUnfiled),
    },
    monthLabel,
    yearLabel,
    approvedDetails,
    unfiledDetails,
  };
}
