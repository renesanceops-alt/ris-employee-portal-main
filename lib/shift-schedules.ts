import type { ShiftLunchDefaults } from "@/lib/portal-settings";

export type ShiftPreset = "regular" | "morning" | "mid" | "custom";
export type StandardShiftPreset = Exclude<ShiftPreset, "custom">;
export type WeeklyDayShift = ShiftPreset | "rest";
/** Maps weekday index (0=Sun .. 6=Sat) to that day's shift or "rest" */
export type WeeklyScheduleMap = Record<number, WeeklyDayShift>;
/** Maps weekday index string ("0"=Sun .. "6"=Sat) to a standard shift preset */
export type DayShiftOverrides = Record<string, StandardShiftPreset>;

export interface ShiftScheduleConfig {
  shift_preset: ShiftPreset;
  shift_start: string; // "HH:MM" 24h
  shift_end: string; // "HH:MM" 24h
  lunch_start: string; // "HH:MM" 24h
  lunch_end: string; // "HH:MM" 24h
  rest_days: number[]; // 0=Sun .. 6=Sat
  day_shift_overrides: DayShiftOverrides;
}

export const SHIFT_PRESETS: Array<{
  id: ShiftPreset;
  label: string;
  shortLabel: string;
  compactLabel: string;
  description: string;
  shift_start: string;
  shift_end: string;
  lunch_start: string;
  lunch_end: string;
}> = [
  {
    id: "regular",
    label: "Regular Shift (9:00 AM – 5:00 PM)",
    shortLabel: "Regular (9AM–5PM)",
    compactLabel: "Regular (9–5)",
    description: "9:00 AM – 5:00 PM · Lunch 12:00 – 12:45 PM",
    shift_start: "09:00",
    shift_end: "17:00",
    lunch_start: "12:00",
    lunch_end: "12:45",
  },
  {
    id: "morning",
    label: "Morning Shift (8:00 AM – 4:00 PM)",
    shortLabel: "Morning (8AM–4PM)",
    compactLabel: "Morning (8–4)",
    description: "8:00 AM – 4:00 PM · Lunch 12:00 – 12:45 PM",
    shift_start: "08:00",
    shift_end: "16:00",
    lunch_start: "12:00",
    lunch_end: "12:45",
  },
  {
    id: "mid",
    label: "Mid Shift (12:00 PM – 8:00 PM)",
    shortLabel: "Mid (12PM–8PM)",
    compactLabel: "Mid (12–8)",
    description: "12:00 PM – 8:00 PM · Lunch 3:30 – 4:15 PM",
    shift_start: "12:00",
    shift_end: "20:00",
    lunch_start: "15:30",
    lunch_end: "16:15",
  },
  {
    id: "custom",
    label: "Custom Set",
    shortLabel: "Custom",
    compactLabel: "Custom",
    description: "Specify custom Shift Start, Shift End, Lunch Start & Lunch End",
    shift_start: "09:00",
    shift_end: "17:00",
    lunch_start: "12:00",
    lunch_end: "12:45",
  },
];

export const STANDARD_SHIFT_PRESETS = SHIFT_PRESETS.filter(
  (p): p is (typeof SHIFT_PRESETS)[number] & { id: StandardShiftPreset } =>
    p.id !== "custom"
);

export const DAY_SHORT_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

/** Monday-first weekday indices matching JS Date.getDay() (1=Mon .. 6=Sat, 0=Sun) */
export const WEEKDAY_ORDER_MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

/** Normalizes any shift preset string (including legacy "late" -> "mid") */
export function normalizeShiftPreset(
  raw: unknown,
  fallback: ShiftPreset = "regular"
): ShiftPreset {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "regular") return "regular";
  if (s === "morning") return "morning";
  if (s === "mid" || s === "late") return "mid";
  if (s === "custom") return "custom";
  return fallback;
}

export function normalizeStandardShiftPreset(
  raw: unknown
): StandardShiftPreset | null {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "regular") return "regular";
  if (s === "morning") return "morning";
  if (s === "mid" || s === "late") return "mid";
  return null;
}

export function getPresetDefaults(
  preset: ShiftPreset | string,
  lunchDefaults?: ShiftLunchDefaults | null
) {
  const normalized = normalizeShiftPreset(preset);
  const base = SHIFT_PRESETS.find((p) => p.id === normalized) || SHIFT_PRESETS[0];
  if (!lunchDefaults || normalized === "custom") return base;
  const customLunch = lunchDefaults[normalized];
  if (!customLunch) return base;
  return {
    ...base,
    lunch_start: customLunch.lunch_start || base.lunch_start,
    lunch_end: customLunch.lunch_end || base.lunch_end,
  };
}

export function normalizeRestDays(
  raw: unknown,
  fallbackDept?: string | null
): number[] {
  if (Array.isArray(raw)) {
    const nums = raw
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    return Array.from(new Set(nums)).sort((a, b) => a - b);
  }
  const dept = String(fallbackDept || "").trim().toLowerCase();
  if (dept === "maint1" || dept === "prod2") return [3]; // Wed
  return [0]; // Sun
}

export function normalizeDayShiftOverrides(raw: unknown): DayShiftOverrides {
  const out: DayShiftOverrides = {};
  if (!raw) return out;
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const dayNum = Number(k);
    if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) continue;
    const preset = normalizeStandardShiftPreset(v);
    if (preset) {
      out[String(dayNum)] = preset;
    }
  }
  return out;
}

export function resolveEmployeeSchedule(
  emp?: Record<string, unknown> | null,
  fallbackDept?: string | null,
  lunchDefaults?: ShiftLunchDefaults | null
): ShiftScheduleConfig {
  const dept = String(emp?.department ?? emp?.dept ?? fallbackDept ?? "")
    .trim()
    .toLowerCase();

  const rawPreset = String(emp?.shift_preset || "").toLowerCase().trim();
  let preset: ShiftPreset = "regular";
  if (
    rawPreset === "regular" ||
    rawPreset === "morning" ||
    rawPreset === "mid" ||
    rawPreset === "late" ||
    rawPreset === "custom"
  ) {
    preset = normalizeShiftPreset(rawPreset);
  } else if (dept === "hk" || dept === "maint2") {
    preset = "morning";
  } else if (dept === "maint1") {
    preset = "mid";
  }

  const defaults = getPresetDefaults(preset, lunchDefaults);
  const validTime = (v: unknown, fb: string) => {
    const s = String(v || "").trim();
    return /^\d{1,2}:\d{2}/.test(s) ? s.slice(0, 5) : fb;
  };

  return {
    shift_preset: preset,
    shift_start:
      preset === "custom"
        ? validTime(emp?.shift_start, defaults.shift_start)
        : defaults.shift_start,
    shift_end:
      preset === "custom"
        ? validTime(emp?.shift_end, defaults.shift_end)
        : defaults.shift_end,
    lunch_start:
      preset === "custom"
        ? validTime(emp?.lunch_start, defaults.lunch_start)
        : defaults.lunch_start,
    lunch_end:
      preset === "custom"
        ? validTime(emp?.lunch_end, defaults.lunch_end)
        : defaults.lunch_end,
    rest_days: normalizeRestDays(emp?.rest_days, dept),
    day_shift_overrides: normalizeDayShiftOverrides(emp?.day_shift_overrides),
  };
}

/**
 * Resolves the effective schedule for a specific weekday (0=Sun..6=Sat),
 * applying any permanent per-day shift override configured on the employee.
 */
export function resolveScheduleForDayOfWeek(
  baseSchedule: ShiftScheduleConfig,
  dayOfWeek: number,
  lunchDefaults?: ShiftLunchDefaults | null
): ShiftScheduleConfig {
  const overridePreset = baseSchedule.day_shift_overrides?.[String(dayOfWeek)];
  if (!overridePreset) return baseSchedule;
  const def = getPresetDefaults(overridePreset, lunchDefaults);
  return {
    ...baseSchedule,
    shift_preset: overridePreset,
    shift_start: def.shift_start,
    shift_end: def.shift_end,
    lunch_start: def.lunch_start,
    lunch_end: def.lunch_end,
  };
}

export function formatRestDaysLabel(restDays: number[]): string {
  if (!restDays || restDays.length === 0) return "None";
  return restDays
    .map((d) => DAY_SHORT_LABELS[d] ?? "")
    .filter(Boolean)
    .join(", ");
}

export function formatShiftShortLabel(
  sched: Pick<ShiftScheduleConfig, "shift_preset" | "shift_start" | "shift_end">
): string {
  const preset = normalizeShiftPreset(sched.shift_preset);
  if (preset === "regular") return "Regular (9AM–5PM)";
  if (preset === "morning") return "Morning (8AM–4PM)";
  if (preset === "mid") return "Mid (12PM–8PM)";
  return `Custom (${sched.shift_start}–${sched.shift_end})`;
}

export function formatTime12h(hhmm: string): string {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const min = m[2];
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${period}`;
}

export function formatTimeRange12h(start: string, end: string): string {
  const s = formatTime12h(start);
  const e = formatTime12h(end);
  const sPeriod = s.slice(-2);
  const ePeriod = e.slice(-2);
  if (sPeriod === ePeriod && (sPeriod === "AM" || sPeriod === "PM")) {
    return `${s.slice(0, -3)}–${e}`;
  }
  return `${s}–${e}`;
}

export function getDayOverridesList(
  overrides?: DayShiftOverrides | null,
  lunchDefaults?: ShiftLunchDefaults | null
): Array<{
  day: number;
  dayLabel: string;
  preset: StandardShiftPreset;
  shortLabel: string;
  lunchRange: string;
}> {
  const normalized = normalizeDayShiftOverrides(overrides);
  const monFirstIdx = (d: number) => (d === 0 ? 7 : d);
  return Object.entries(normalized)
    .map(([k, preset]) => {
      const day = Number(k);
      const def = getPresetDefaults(preset, lunchDefaults);
      return {
        day,
        dayLabel: DAY_SHORT_LABELS[day] ?? k,
        preset,
        shortLabel: def.shortLabel,
        lunchRange: formatTimeRange12h(def.lunch_start, def.lunch_end),
      };
    })
    .sort((a, b) => monFirstIdx(a.day) - monFirstIdx(b.day));
}

/**
 * Converts a resolved ShiftScheduleConfig into a 7-day Mon..Sun WeeklyScheduleMap.
 */
export function scheduleToWeeklyMap(
  sched: Pick<
    ShiftScheduleConfig,
    "shift_preset" | "rest_days" | "day_shift_overrides"
  >
): WeeklyScheduleMap {
  const basePreset = normalizeShiftPreset(sched.shift_preset);
  const restSet = new Set(sched.rest_days || [0]);
  const overrides = normalizeDayShiftOverrides(sched.day_shift_overrides);
  const map: WeeklyScheduleMap = {
    0: "rest",
    1: basePreset,
    2: basePreset,
    3: basePreset,
    4: basePreset,
    5: basePreset,
    6: basePreset,
  };
  for (const d of WEEKDAY_ORDER_MON_FIRST) {
    if (restSet.has(d)) {
      map[d] = "rest";
    } else if (overrides[String(d)]) {
      map[d] = overrides[String(d)];
    } else {
      map[d] = basePreset;
    }
  }
  return map;
}

/**
 * Converts a 7-day WeeklyScheduleMap + custom time fields into the exact
 * database fields (shift_preset, shift_start/end, lunch_start/end, rest_days, day_shift_overrides).
 */
export function weeklyMapToSchedulePayload(
  weekly: WeeklyScheduleMap,
  customTimes: {
    shift_start: string;
    shift_end: string;
    lunch_start: string;
    lunch_end: string;
  }
): ShiftScheduleConfig {
  const restDays: number[] = [];
  const workingDays: Array<{ day: number; shift: ShiftPreset }> = [];

  for (let d = 0; d <= 6; d++) {
    const val = weekly[d] ?? "regular";
    if (val === "rest") {
      restDays.push(d);
    } else {
      workingDays.push({ day: d, shift: normalizeShiftPreset(val) });
    }
  }

  const hasCustom = workingDays.some((w) => w.shift === "custom");
  let primaryPreset: ShiftPreset = "regular";

  if (hasCustom) {
    primaryPreset = "custom";
  } else if (workingDays.length > 0) {
    const counts = new Map<ShiftPreset, number>();
    for (const w of workingDays) {
      counts.set(w.shift, (counts.get(w.shift) || 0) + 1);
    }
    let best: ShiftPreset = workingDays[0].shift;
    let bestCount = -1;
    for (const [preset, count] of counts.entries()) {
      if (count > bestCount) {
        best = preset;
        bestCount = count;
      }
    }
    primaryPreset = best;
  }

  const overrides: DayShiftOverrides = {};
  for (const w of workingDays) {
    if (w.shift !== primaryPreset && w.shift !== "custom") {
      overrides[String(w.day)] = w.shift;
    }
  }

  const def = getPresetDefaults(primaryPreset);
  return {
    shift_preset: primaryPreset,
    shift_start:
      primaryPreset === "custom"
        ? customTimes.shift_start || def.shift_start
        : def.shift_start,
    shift_end:
      primaryPreset === "custom"
        ? customTimes.shift_end || def.shift_end
        : def.shift_end,
    lunch_start:
      primaryPreset === "custom"
        ? customTimes.lunch_start || def.lunch_start
        : def.lunch_start,
    lunch_end:
      primaryPreset === "custom"
        ? customTimes.lunch_end || def.lunch_end
        : def.lunch_end,
    rest_days: restDays,
    day_shift_overrides: overrides,
  };
}

/**
 * Default Mon-Sat Regular (9AM-5PM), Sun Rest Day weekly map.
 */
export function createDefaultWeeklyMap(
  workdayShift: ShiftPreset = "regular",
  restDays: number[] = [0]
): WeeklyScheduleMap {
  const restSet = new Set(restDays);
  const map: WeeklyScheduleMap = {
    0: "rest",
    1: workdayShift,
    2: workdayShift,
    3: workdayShift,
    4: workdayShift,
    5: workdayShift,
    6: workdayShift,
  };
  for (let d = 0; d <= 6; d++) {
    map[d] = restSet.has(d) ? "rest" : workdayShift;
  }
  return map;
}
