export interface ProbationMilestoneInfo {
  stage: "3m_review" | "6m_regularization";
  label: string;
  dueDate: string; // YYYY-MM-DD
  daysRemaining: number; // negative = overdue, 0 = today, positive = upcoming
  isOverdue: boolean;
  hireDate: string;
  threeMonthDate: string;
  sixMonthDate: string;
}

/** Adds exact calendar months to a YYYY-MM-DD date string without timezone drift */
export function addCalendarMonths(ymd: string, months: number): string {
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const targetMonthTotal = monthIdx + months;
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);
  const mm = String(targetMonth + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

/** Days from fromYmd to toYmd (positive if toYmd is in the future) */
export function diffCalendarDays(fromYmd: string, toYmd: string): number {
  const a = fromYmd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const b = toYmd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!a || !b) return 9999;
  const utcA = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const utcB = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Computes whether a probationary active employee is within `leadDays` (default 30)
 * of their 3-Month Probation Review or 6-Month Regularization milestone.
 */
export function computeProbationMilestone(
  emp: {
    hire_date?: string | null;
    regular_employee?: string | boolean | null;
    is_active?: boolean | null;
    probation_3m_reviewed_at?: string | null;
  },
  todayYmd: string,
  leadDays = 30
): ProbationMilestoneInfo | null {
  if (emp.is_active === false) return null;
  const isRegular =
    emp.regular_employee === true ||
    String(emp.regular_employee || "").toLowerCase() === "yes" ||
    String(emp.regular_employee || "").toLowerCase() === "true";
  if (isRegular) return null;

  const hireDate = emp.hire_date ? String(emp.hire_date).slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hireDate)) return null;

  const threeMonthDate = addCalendarMonths(hireDate, 3);
  const sixMonthDate = addCalendarMonths(hireDate, 6);
  const daysToSix = diffCalendarDays(todayYmd, sixMonthDate);
  const daysToThree = diffCalendarDays(todayYmd, threeMonthDate);

  // 6-Month Regularization takes priority once within leadDays
  if (daysToSix <= leadDays) {
    return {
      stage: "6m_regularization",
      label: "6-Month Regularization",
      dueDate: sixMonthDate,
      daysRemaining: daysToSix,
      isOverdue: daysToSix < 0,
      hireDate,
      threeMonthDate,
      sixMonthDate,
    };
  }

  // 3-Month Probation Review (cleared once probation_3m_reviewed_at is stamped)
  if (!emp.probation_3m_reviewed_at && daysToThree <= leadDays) {
    return {
      stage: "3m_review",
      label: "3-Month Probation Review",
      dueDate: threeMonthDate,
      daysRemaining: daysToThree,
      isOverdue: daysToThree < 0,
      hireDate,
      threeMonthDate,
      sixMonthDate,
    };
  }

  return null;
}

export function formatMilestoneCountdown(daysRemaining: number): string {
  if (daysRemaining === 0) return "Due today";
  if (daysRemaining > 0) return `In ${daysRemaining}d`;
  return `${Math.abs(daysRemaining)}d overdue`;
}
