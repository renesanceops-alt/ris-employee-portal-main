export type AbsenceDurationType = "whole_day" | "half_day_am" | "half_day_pm";

export type AbsenceReasonCategory =
  | "Personal Illness"
  | "Family Emergency"
  | "Personal Reasons | Vacation"
  | "Others";

export type AbsenceStatus = "pending" | "approved" | "rejected";

export const ABSENCE_DURATION_OPTIONS: Array<{
  value: AbsenceDurationType;
  label: string;
  shortLabel: string;
  days: number;
}> = [
  { value: "whole_day", label: "Whole Day", shortLabel: "Whole Day", days: 1.0 },
  {
    value: "half_day_am",
    label: "Half Day (AM)",
    shortLabel: "Half Day AM",
    days: 0.5,
  },
  {
    value: "half_day_pm",
    label: "Half Day (PM)",
    shortLabel: "Half Day PM",
    days: 0.5,
  },
];

export const ABSENCE_REASON_CATEGORIES: AbsenceReasonCategory[] = [
  "Personal Illness",
  "Family Emergency",
  "Personal Reasons | Vacation",
  "Others",
];

export const LATE_NOTICE_EXEMPT_REASONS: ReadonlySet<string> = new Set([
  "Personal Illness",
  "Family Emergency",
]);

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export interface AbsenceRequestRecord {
  id: string;
  employee_id: string;
  biometric_id: number | null;
  employee_name: string;
  department: string | null;
  start_date: string;
  end_date: string;
  duration_type: AbsenceDurationType;
  total_days: number;
  reason_category: AbsenceReasonCategory;
  reason_details: string | null;
  attachment_url: string | null;
  is_late_notice: boolean;
  policy_acknowledged: boolean;
  status: AbsenceStatus;
  is_paid: boolean;
  admin_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export function getDurationLabel(durationType: string): string {
  const match = ABSENCE_DURATION_OPTIONS.find((o) => o.value === durationType);
  return match ? match.shortLabel : durationType;
}

/**
 * Parse a YYYY-MM-DD date string into a UTC day timestamp (midnight UTC)
 * so calendar day arithmetic never suffers from timezone/DST off-by-one bugs.
 */
function parseDateToUtcMs(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  return Number.isNaN(ms) ? null : ms;
}

export function getManilaTodayDateString(now: Date = new Date()): string {
  // Format today's calendar date in Asia/Manila (UTC+8)
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function computeInclusiveDays(
  startDate: string,
  endDate: string
): number | null {
  const startMs = parseDateToUtcMs(startDate);
  const endMs = parseDateToUtcMs(endDate);
  if (startMs === null || endMs === null || endMs < startMs) return null;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export function computeTotalAbsenceDays(
  startDate: string,
  endDate: string,
  durationType: AbsenceDurationType
): number | null {
  const inclusive = computeInclusiveDays(startDate, endDate);
  if (inclusive === null) return null;
  if (inclusive > 1) return inclusive;
  return durationType === "whole_day" ? 1.0 : 0.5;
}

export function computeIsLateNotice(
  startDate: string,
  reasonCategory: string,
  submissionDateStr?: string
): boolean {
  if (LATE_NOTICE_EXEMPT_REASONS.has(reasonCategory)) {
    return false;
  }
  const todayStr = submissionDateStr || getManilaTodayDateString();
  const startMs = parseDateToUtcMs(startDate);
  const todayMs = parseDateToUtcMs(todayStr);
  if (startMs === null || todayMs === null) return false;
  const diffDays = Math.round((startMs - todayMs) / 86_400_000);
  return diffDays < 3;
}

export function isMedCertRequired(
  reasonCategory: string,
  totalDays: number | null
): boolean {
  return (
    reasonCategory === "Personal Illness" &&
    totalDays !== null &&
    totalDays >= 2
  );
}
