import { getManilaTodayDateString } from "@/lib/absence-types";

export type DateRangePreset =
  | "all"
  | "current_cutoff"
  | "prev_cutoff"
  | "this_month"
  | "last_3_months"
  | "custom";

export interface DateRangeBounds {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  label: string;
}

export const DATE_RANGE_OPTIONS: Array<{
  id: DateRangePreset;
  label: string;
}> = [
  { id: "all", label: "All Dates" },
  { id: "current_cutoff", label: "Current Cutoff" },
  { id: "prev_cutoff", label: "Previous Cutoff" },
  { id: "this_month", label: "This Month" },
  { id: "last_3_months", label: "Last 3 Months" },
  { id: "custom", label: "Custom" },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addMonths(year: number, month1: number, delta: number): { year: number; month1: number } {
  const d = new Date(Date.UTC(year, month1 - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month1: d.getUTCMonth() + 1 };
}

function lastDayOfMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

function fmtShort(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Computes inclusive YYYY-MM-DD date bounds using semi-monthly cutoffs (13th-27th & 28th-12th).
 * Pass `todayYmd` from a client `useEffect` (e.g. `getManilaTodayDateString()`) to stay
 * compatible with Next.js 16 `cacheComponents` prerendering (no `new Date()` during render).
 */
export function getDateRangeBounds(
  preset: DateRangePreset,
  customFrom?: string,
  customTo?: string,
  todayYmd?: string
): DateRangeBounds {
  if (preset === "all") {
    return { from: "", to: "", label: "All dates" };
  }

  if (preset === "custom") {
    const from = customFrom && /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : "";
    const to = customTo && /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : "";
    const label =
      from && to
        ? `${fmtShort(from)} – ${fmtShort(to)}`
        : from
          ? `From ${fmtShort(from)}`
          : to
            ? `Until ${fmtShort(to)}`
            : "All dates";
    return { from, to, label };
  }

  if (!todayYmd || !/^\d{4}-\d{2}-\d{2}$/.test(todayYmd)) {
    return { from: "", to: "", label: "" };
  }

  const [y, m, d] = todayYmd.split("-").map(Number);

  if (preset === "current_cutoff") {
    let from: string;
    let to: string;
    if (d >= 13 && d <= 27) {
      from = `${y}-${pad2(m)}-13`;
      to = `${y}-${pad2(m)}-27`;
    } else if (d >= 28) {
      const next = addMonths(y, m, 1);
      from = `${y}-${pad2(m)}-28`;
      to = `${next.year}-${pad2(next.month1)}-12`;
    } else {
      const prev = addMonths(y, m, -1);
      from = `${prev.year}-${pad2(prev.month1)}-28`;
      to = `${y}-${pad2(m)}-12`;
    }
    return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
  }

  if (preset === "prev_cutoff") {
    let from: string;
    let to: string;
    if (d >= 13 && d <= 27) {
      const prev = addMonths(y, m, -1);
      from = `${prev.year}-${pad2(prev.month1)}-28`;
      to = `${y}-${pad2(m)}-12`;
    } else if (d >= 28) {
      from = `${y}-${pad2(m)}-13`;
      to = `${y}-${pad2(m)}-27`;
    } else {
      const prev = addMonths(y, m, -1);
      from = `${prev.year}-${pad2(prev.month1)}-13`;
      to = `${prev.year}-${pad2(prev.month1)}-27`;
    }
    return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
  }

  if (preset === "this_month") {
    const from = `${y}-${pad2(m)}-01`;
    const to = `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;
    return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
  }

  // last_3_months
  const start = addMonths(y, m, -2);
  const from = `${start.year}-${pad2(start.month1)}-01`;
  const to = `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;
  return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
}

export { getManilaTodayDateString };

export function isDateInRange(
  dateStr: string | null | undefined,
  bounds: DateRangeBounds
): boolean {
  const clean = String(dateStr || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return true;
  if (bounds.from && clean < bounds.from) return false;
  if (bounds.to && clean > bounds.to) return false;
  return true;
}

export function isValidDateRangePreset(v: string | null): v is DateRangePreset {
  return (
    v === "all" ||
    v === "current_cutoff" ||
    v === "prev_cutoff" ||
    v === "this_month" ||
    v === "last_3_months" ||
    v === "custom"
  );
}
