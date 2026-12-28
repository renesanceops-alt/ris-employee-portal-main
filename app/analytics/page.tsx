"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarOff,
  Clock,
  Download,
  FileWarning,
  Receipt,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import SelectMenu from "@/components/ui/SelectMenu";

type DateRangeMode = "30d" | "90d" | "year" | "all" | "custom";
type IntervalMode = "monthly" | "weekly";

interface SeriesPoint {
  key?: string;
  label: string;
  value: number;
}

interface StackedAbsencePoint {
  key: string;
  label: string;
  absent: number;
  suspended: number;
}

interface CutoffPayrollPoint {
  dateRange: string;
  sortDate: string;
  netPay: number;
  basicPay: number;
  otPay: number;
  deductions: number;
  employeeCount: number;
}

interface AnalyticsRawDataset {
  todayIso: string;
  departments: string[];
  employees: Array<{
    id: string;
    bio: string;
    name: string;
    department: string;
    isActive: boolean;
  }>;
  payslips: Array<{
    dateRange: string;
    sortDate: string;
    department: string;
    basicPay: number;
    otPay: number;
    deductions: number;
    netPay: number;
  }>;
  overtimes: Array<{
    bio: string;
    name: string;
    department: string;
    date: string;
    hours: number;
    type: string;
  }>;
  absences: Array<{
    empKey: string;
    name: string;
    department: string;
    date: string;
    days: number;
    reason: string;
  }>;
  awolAbsences?: Array<{
    empKey: string;
    name: string;
    department: string;
    date: string;
    days: number;
  }>;
  suspensions?: Array<{
    empKey: string;
    name: string;
    department: string;
    date: string;
    days: number;
  }>;
  lates?: Array<{
    empKey: string;
    name: string;
    department: string;
    date: string;
    lateMins: number;
  }>;
  memos: Array<{
    department: string;
    date: string;
    category: string;
    acknowledged: boolean;
  }>;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtPeso(n: number): string {
  return `₱${Number(n || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function fmtPesoExact(n: number): string {
  return `₱${Number(n || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function shortCutoffLabel(range: string): string {
  const clean = range.replace(/,\s*\d{4}/g, "").trim();
  return clean.length > 14 ? `${clean.slice(0, 13)}…` : clean;
}

/** Format YYYY-MM as "Oct '26" so it's never confused with the 26th day of the month */
function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  const mon = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
  return `${mon} '${String(y).slice(-2)}`;
}

/** Return the Monday ISO date (YYYY-MM-DD) for any YYYY-MM-DD date */
function getWeekStartIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  return new Date(dt.getTime() + diffToMon * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function formatWeekLabel(mondayIso: string): string {
  const [y, m, d] = mondayIso.split("-").map(Number);
  if (!y || !m || !d) return mondayIso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function getBucketKey(iso: string, interval: IntervalMode): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Unknown";
  return interval === "weekly" ? getWeekStartIso(iso) : iso.slice(0, 7);
}

function formatBucketLabel(key: string, interval: IntervalMode): string {
  return interval === "weekly" ? formatWeekLabel(key) : formatMonthLabel(key);
}

function getDateBounds(
  range: DateRangeMode,
  todayIso: string,
  customFrom: string,
  customTo: string
): { start: string | null; end: string | null } {
  if (range === "all") return { start: null, end: null };
  if (range === "custom") {
    return {
      start: /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : null,
      end: /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : null,
    };
  }
  const [y, m, d] = todayIso.split("-").map(Number);
  const baseMs = Date.UTC(y, m - 1, d);
  if (range === "year") return { start: `${y}-01-01`, end: null };
  const daysBack = range === "30d" ? 30 : 90;
  return {
    start: new Date(baseMs - daysBack * 86_400_000).toISOString().slice(0, 10),
    end: null,
  };
}

function VerticalBarChart({
  data,
  colorClass = "fill-blue-500 dark:fill-blue-400",
  formatValue,
  emptyText = "No data in this period.",
}: {
  data: Array<{ label: string; value: number; tooltip?: string }>;
  colorClass?: string;
  formatValue: (v: number) => string;
  emptyText?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-xs text-slate-400 dark:text-neutral-500">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const width = 560;
  const height = 210;
  const padTop = 26;
  const padBottom = 34;
  const padX = 14;
  const chartH = height - padTop - padBottom;
  const slotW = (width - padX * 2) / data.length;
  const barW = Math.min(36, Math.max(10, slotW * 0.58));

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
      >
        {[0, 0.5, 1].map((pct) => {
          const y = padTop + chartH * (1 - pct);
          return (
            <line
              key={pct}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              className="stroke-slate-200 dark:stroke-white/10"
              strokeDasharray={pct === 0 ? undefined : "3 3"}
              strokeWidth={1}
            />
          );
        })}

        {data.map((item, idx) => {
          const barH = Math.max(2, (item.value / maxVal) * chartH);
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = padTop + chartH - barH;
          const isHover = hovered === idx;
          return (
            <g
              key={`${item.label}-${idx}`}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={5}
                className={`${colorClass} transition-opacity ${
                  hovered !== null && !isHover ? "opacity-45" : "opacity-100"
                }`}
              />
              {isHover && (
                <text
                  x={x + barW / 2}
                  y={Math.max(12, y - 6)}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-white text-[11px] font-bold font-mono"
                >
                  {formatValue(item.value)}
                </text>
              )}
              <text
                x={x + barW / 2}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-neutral-400 text-[10px] font-medium"
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
      {hovered !== null && data[hovered] && (
        <div className="mt-1 text-center text-[11px] font-medium text-slate-600 dark:text-neutral-300">
          {data[hovered].tooltip ||
            `${data[hovered].label}: ${formatValue(data[hovered].value)}`}
        </div>
      )}
    </div>
  );
}

function StackedAbsenceChart({
  data,
  emptyText = "No absences or suspensions in this period.",
}: {
  data: StackedAbsencePoint[];
  emptyText?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-xs text-slate-400 dark:text-neutral-500">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.absent + d.suspended), 1);
  const width = 560;
  const height = 210;
  const padTop = 26;
  const padBottom = 34;
  const padX = 14;
  const chartH = height - padTop - padBottom;
  const slotW = (width - padX * 2) / data.length;
  const barW = Math.min(36, Math.max(10, slotW * 0.58));

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
      >
        {[0, 0.5, 1].map((pct) => {
          const y = padTop + chartH * (1 - pct);
          return (
            <line
              key={pct}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              className="stroke-slate-200 dark:stroke-white/10"
              strokeDasharray={pct === 0 ? undefined : "3 3"}
              strokeWidth={1}
            />
          );
        })}

        {data.map((item, idx) => {
          const total = round2(item.absent + item.suspended);
          const absH = (item.absent / maxVal) * chartH;
          const suspH = (item.suspended / maxVal) * chartH;
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const absY = padTop + chartH - absH;
          const suspY = absY - suspH;
          const topY = item.suspended > 0 ? suspY : absY;
          const isHover = hovered === idx;

          return (
            <g
              key={`${item.key}-${idx}`}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className={`cursor-pointer transition-opacity ${
                hovered !== null && !isHover ? "opacity-45" : "opacity-100"
              }`}
            >
              {item.absent > 0 && (
                <rect
                  x={x}
                  y={absY}
                  width={barW}
                  height={Math.max(2, absH)}
                  rx={item.suspended > 0 ? 0 : 4}
                  className="fill-amber-500 dark:fill-amber-400"
                />
              )}
              {item.suspended > 0 && (
                <rect
                  x={x}
                  y={suspY}
                  width={barW}
                  height={Math.max(2, suspH)}
                  rx={4}
                  className="fill-rose-500 dark:fill-rose-400"
                />
              )}
              {isHover && (
                <text
                  x={x + barW / 2}
                  y={Math.max(12, topY - 6)}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-white text-[11px] font-bold font-mono"
                >
                  {total}d
                </text>
              )}
              <text
                x={x + barW / 2}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-neutral-400 text-[10px] font-medium"
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
      {hovered !== null && data[hovered] && (
        <div className="mt-1 text-center text-[11px] font-medium text-slate-600 dark:text-neutral-300">
          {data[hovered].label}:{" "}
          <span className="text-amber-600 dark:text-amber-400 font-semibold">
            Absent {data[hovered].absent}d
          </span>{" "}
          ·{" "}
          <span className="text-rose-600 dark:text-rose-400 font-semibold">
            Suspended {data[hovered].suspended}d
          </span>{" "}
          · Total {round2(data[hovered].absent + data[hovered].suspended)}d
        </div>
      )}
    </div>
  );
}

function AreaTrendChart({
  data,
  strokeClass = "stroke-indigo-600 dark:stroke-indigo-400",
  fillClass = "fill-indigo-500/15 dark:fill-indigo-400/20",
  dotClass = "fill-indigo-600 dark:fill-indigo-400",
  formatValue,
  emptyText = "No data in this period.",
}: {
  data: SeriesPoint[];
  strokeClass?: string;
  fillClass?: string;
  dotClass?: string;
  formatValue: (v: number) => string;
  emptyText?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-xs text-slate-400 dark:text-neutral-500">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const width = 560;
  const height = 210;
  const padTop = 26;
  const padBottom = 34;
  const padX = 24;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;

  const points = data.map((d, idx) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (idx / (data.length - 1)) * chartW;
    const y = padTop + chartH - (d.value / maxVal) * chartH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${padTop + chartH} L ${points[0].x} ${padTop + chartH} Z`
      : "";

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
      >
        {[0, 0.5, 1].map((pct) => {
          const y = padTop + chartH * (1 - pct);
          return (
            <line
              key={pct}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              className="stroke-slate-200 dark:stroke-white/10"
              strokeDasharray={pct === 0 ? undefined : "3 3"}
              strokeWidth={1}
            />
          );
        })}

        {areaPath && <path d={areaPath} className={fillClass} />}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            className={strokeClass}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((pt, idx) => {
          const isHover = hovered === idx;
          return (
            <g
              key={`${pt.label}-${idx}`}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHover ? 6 : 4}
                className={dotClass}
              />
              {isHover && (
                <text
                  x={pt.x}
                  y={Math.max(12, pt.y - 10)}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-white text-[11px] font-bold font-mono"
                >
                  {formatValue(pt.value)}
                </text>
              )}
              <text
                x={pt.x}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-neutral-400 text-[10px] font-medium"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function HorizontalBreakdown({
  items,
  barColorClass = "bg-blue-500 dark:bg-blue-400",
  formatValue,
  emptyText = "No records yet.",
}: {
  items: SeriesPoint[];
  barColorClass?: string;
  formatValue: (v: number) => string;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-slate-400 dark:text-neutral-500">
        {emptyText}
      </p>
    );
  }
  const maxVal = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700 dark:text-neutral-200 truncate">
                {item.label}
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                {formatValue(item.value)}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-neutral-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${barColorClass} transition-all`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function computeAnalyticsView(
  raw: AnalyticsRawDataset,
  range: DateRangeMode,
  interval: IntervalMode,
  departmentFilter: string,
  customFrom: string,
  customTo: string
) {
  const { start: rangeStart, end: rangeEnd } = getDateBounds(
    range,
    raw.todayIso,
    customFrom,
    customTo
  );

  const inRange = (d: string): boolean => {
    if (!d) return !rangeStart && !rangeEnd;
    if (rangeStart && d < rangeStart) return false;
    if (rangeEnd && d > rangeEnd) return false;
    return true;
  };

  const matchesDept = (deptRaw: string): boolean => {
    if (departmentFilter === "all") return true;
    return deptRaw.trim().toLowerCase() === departmentFilter.toLowerCase();
  };

  const activeEmps = raw.employees.filter(
    (e) => e.isActive && matchesDept(e.department)
  );
  const headcount = Math.max(activeEmps.length, 1);

  // 1. Payroll
  const slips = raw.payslips.filter(
    (s) => matchesDept(s.department) && inRange(s.sortDate)
  );

  const cutoffMap = new Map<string, CutoffPayrollPoint>();
  const payrollByDeptMap = new Map<string, number>();
  let totalNetPay = 0;
  let totalBasicPay = 0;
  let totalOtPay = 0;

  for (const s of slips) {
    totalNetPay += s.netPay;
    totalBasicPay += s.basicPay;
    totalOtPay += s.otPay;

    const entry = cutoffMap.get(s.dateRange) || {
      dateRange: s.dateRange,
      sortDate: s.sortDate,
      netPay: 0,
      basicPay: 0,
      otPay: 0,
      deductions: 0,
      employeeCount: 0,
    };
    if (s.sortDate > entry.sortDate) entry.sortDate = s.sortDate;
    entry.netPay = round2(entry.netPay + s.netPay);
    entry.basicPay = round2(entry.basicPay + s.basicPay);
    entry.otPay = round2(entry.otPay + s.otPay);
    entry.deductions = round2(entry.deductions + s.deductions);
    entry.employeeCount += 1;
    cutoffMap.set(s.dateRange, entry);

    payrollByDeptMap.set(
      s.department,
      round2((payrollByDeptMap.get(s.department) || 0) + s.netPay)
    );
  }

  const payrollByCutoff = Array.from(cutoffMap.values())
    .sort((a, b) => a.sortDate.localeCompare(b.sortDate))
    .slice(-12);
  const payrollByDepartment = Array.from(payrollByDeptMap.entries())
    .map(([label, value]) => ({ label, value: round2(value) }))
    .sort((a, b) => b.value - a.value);

  const avgPayrollPerCutoff =
    payrollByCutoff.length > 0
      ? round2(totalNetPay / payrollByCutoff.length)
      : 0;
  const avgNetPerPayslip =
    slips.length > 0 ? round2(totalNetPay / slips.length) : 0;
  const otSharePct =
    totalBasicPay + totalOtPay > 0
      ? round2((totalOtPay / (totalBasicPay + totalOtPay)) * 100)
      : 0;

  // 2. Overtime
  const ots = raw.overtimes.filter(
    (o) => matchesDept(o.department) && inRange(o.date)
  );

  const otByBucketMap = new Map<string, number>();
  const otByTypeMap = new Map<string, number>();
  const otByEmpMap = new Map<
    string,
    { name: string; hours: number; count: number }
  >();
  let totalOtHours = 0;

  for (const o of ots) {
    totalOtHours += o.hours;
    const key = getBucketKey(o.date, interval);
    otByBucketMap.set(key, round2((otByBucketMap.get(key) || 0) + o.hours));
    otByTypeMap.set(o.type, round2((otByTypeMap.get(o.type) || 0) + o.hours));
    const empEntry = otByEmpMap.get(o.bio) || {
      name: o.name,
      hours: 0,
      count: 0,
    };
    empEntry.hours = round2(empEntry.hours + o.hours);
    empEntry.count += 1;
    otByEmpMap.set(o.bio, empEntry);
  }

  const otByPeriod = Array.from(otByBucketMap.entries())
    .filter(([k]) => k !== "Unknown")
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([key, value]) => ({
      key,
      label: formatBucketLabel(key, interval),
      value: round2(value),
    }));
  const otByType = Array.from(otByTypeMap.entries())
    .map(([label, value]) => ({ label, value: round2(value) }))
    .sort((a, b) => b.value - a.value);
  const topOtEmployees = Array.from(otByEmpMap.values())
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 8);

  // 3. Absences + Suspended Days (differentiated!)
  const abs = raw.absences.filter(
    (a) => matchesDept(a.department) && inRange(a.date)
  );
  const susps = (raw.suspensions || []).filter(
    (s) => matchesDept(s.department) && inRange(s.date)
  );

  const absBucketMap = new Map<string, { absent: number; suspended: number }>();
  const absByReasonMap = new Map<string, number>();
  const absByWeekday = [0, 0, 0, 0, 0, 0, 0];
  const absByEmpMap = new Map<
    string,
    { name: string; absent: number; suspended: number; total: number }
  >();
  let totalAbsentDays = 0;
  let totalSuspendedDays = 0;

  for (const a of abs) {
    totalAbsentDays += a.days;
    const key = getBucketKey(a.date, interval);
    const cur = absBucketMap.get(key) || { absent: 0, suspended: 0 };
    cur.absent = round2(cur.absent + a.days);
    absBucketMap.set(key, cur);

    absByReasonMap.set(
      a.reason,
      round2((absByReasonMap.get(a.reason) || 0) + a.days)
    );
    if (/^\d{4}-\d{2}-\d{2}$/.test(a.date)) {
      const [y, m, day] = a.date.split("-").map(Number);
      const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
      absByWeekday[dow] = round2(absByWeekday[dow] + a.days);
    }
    const empEntry = absByEmpMap.get(a.empKey) || {
      name: a.name,
      absent: 0,
      suspended: 0,
      total: 0,
    };
    empEntry.absent = round2(empEntry.absent + a.days);
    empEntry.total = round2(empEntry.absent + empEntry.suspended);
    absByEmpMap.set(a.empKey, empEntry);
  }

  for (const s of susps) {
    totalSuspendedDays += s.days;
    const key = getBucketKey(s.date, interval);
    const cur = absBucketMap.get(key) || { absent: 0, suspended: 0 };
    cur.suspended = round2(cur.suspended + s.days);
    absBucketMap.set(key, cur);

    absByReasonMap.set(
      "Suspended (Disciplinary)",
      round2((absByReasonMap.get("Suspended (Disciplinary)") || 0) + s.days)
    );
    if (/^\d{4}-\d{2}-\d{2}$/.test(s.date)) {
      const [y, m, day] = s.date.split("-").map(Number);
      const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
      absByWeekday[dow] = round2(absByWeekday[dow] + s.days);
    }
    const empEntry = absByEmpMap.get(s.empKey) || {
      name: s.name,
      absent: 0,
      suspended: 0,
      total: 0,
    };
    empEntry.suspended = round2(empEntry.suspended + s.days);
    empEntry.total = round2(empEntry.absent + empEntry.suspended);
    absByEmpMap.set(s.empKey, empEntry);
  }

  const absencesByPeriod: StackedAbsencePoint[] = Array.from(
    absBucketMap.entries()
  )
    .filter(([k]) => k !== "Unknown")
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([key, v]) => ({
      key,
      label: formatBucketLabel(key, interval),
      absent: round2(v.absent),
      suspended: round2(v.suspended),
    }));

  const absencesByReason = Array.from(absByReasonMap.entries())
    .map(([label, value]) => ({ label, value: round2(value) }))
    .sort((a, b) => b.value - a.value);
  const absencesByWeekdayArr = WEEKDAY_NAMES.map((label, idx) => ({
    label,
    value: round2(absByWeekday[idx]),
  }));
  const topAbsentEmployees = Array.from(absByEmpMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  // 4. Memos
  const memos = raw.memos.filter(
    (m) => matchesDept(m.department) && inRange(m.date)
  );

  const memosByBucketMap = new Map<string, number>();
  const memosByCategoryMap = new Map<string, number>();
  let acknowledgedMemos = 0;

  for (const m of memos) {
    if (m.acknowledged) acknowledgedMemos += 1;
    const key = getBucketKey(m.date, interval);
    memosByBucketMap.set(key, (memosByBucketMap.get(key) || 0) + 1);
    memosByCategoryMap.set(
      m.category,
      (memosByCategoryMap.get(m.category) || 0) + 1
    );
  }

  const memosByPeriod = Array.from(memosByBucketMap.entries())
    .filter(([k]) => k !== "Unknown")
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([key, value]) => ({
      key,
      label: formatBucketLabel(key, interval),
      value,
    }));
  const memosByCategory = Array.from(memosByCategoryMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const totalMemos = memos.length;

  // 5. Per-Employee Attendance Scorecard (Approved + AWOL + Suspensions + Lates)
  const awolInRange = (raw.awolAbsences || []).filter(
    (a) => matchesDept(a.department) && inRange(a.date)
  );
  const latesInRange = (raw.lates || []).filter(
    (l) => matchesDept(l.department) && inRange(l.date)
  );

  // Calculate months covered by the active filter range (minimum 1 month)
  let monthsInRange = 1;
  if (range === "30d") {
    monthsInRange = 1;
  } else if (range === "90d") {
    monthsInRange = 3;
  } else if (rangeStart && rangeEnd) {
    const [sy, sm, sd] = rangeStart.split("-").map(Number);
    const [ey, em, ed] = rangeEnd.split("-").map(Number);
    const diffDays = Math.max(
      1,
      (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000 + 1
    );
    monthsInRange = Math.max(1, round2(diffDays / 30.4375));
  } else {
    const allDates = [
      ...slips.map((s) => s.sortDate),
      ...absences.map((a) => a.date),
      ...awolInRange.map((a) => a.date),
      ...suspensions.map((s) => s.date),
      ...latesInRange.map((l) => l.date),
    ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    if (allDates.length >= 2) {
      allDates.sort();
      const [sy, sm, sd] = allDates[0].split("-").map(Number);
      const [ey, em, ed] = allDates[allDates.length - 1].split("-").map(Number);
      const diffDays = Math.max(
        1,
        (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000 + 1
      );
      monthsInRange = Math.max(1, round2(diffDays / 30.4375));
    }
  }

  interface EmployeeScorecardRow {
    empKey: string;
    name: string;
    department: string;
    approvedDays: number;
    awolDays: number;
    suspendedDays: number;
    totalDaysAway: number;
    avgAbsencesPerMonth: number;
    lateCount: number;
    lateMins: number;
    avgLatesPerMonth: number;
  }

  const scorecardMap = new Map<string, EmployeeScorecardRow>();
  for (const emp of activeEmps) {
    const key = emp.id || emp.bio;
    if (!key) continue;
    scorecardMap.set(key, {
      empKey: key,
      name: emp.name,
      department: emp.department || "Unassigned",
      approvedDays: 0,
      awolDays: 0,
      suspendedDays: 0,
      totalDaysAway: 0,
      avgAbsencesPerMonth: 0,
      lateCount: 0,
      lateMins: 0,
      avgLatesPerMonth: 0,
    });
  }

  const getOrCreateScorecard = (
    empKey: string,
    name: string,
    dept: string
  ): EmployeeScorecardRow => {
    const existing = scorecardMap.get(empKey);
    if (existing) return existing;
    const created: EmployeeScorecardRow = {
      empKey,
      name,
      department: dept || "Unassigned",
      approvedDays: 0,
      awolDays: 0,
      suspendedDays: 0,
      totalDaysAway: 0,
      avgAbsencesPerMonth: 0,
      lateCount: 0,
      lateMins: 0,
      avgLatesPerMonth: 0,
    };
    scorecardMap.set(empKey, created);
    return created;
  };

  for (const a of absences) {
    const row = getOrCreateScorecard(a.empKey, a.name, a.department);
    row.approvedDays = round2(row.approvedDays + a.days);
  }
  for (const a of awolInRange) {
    const row = getOrCreateScorecard(a.empKey, a.name, a.department);
    row.awolDays = round2(row.awolDays + a.days);
  }
  for (const s of suspensions) {
    const row = getOrCreateScorecard(s.empKey, s.name, s.department);
    row.suspendedDays = round2(row.suspendedDays + s.days);
  }
  for (const l of latesInRange) {
    const row = getOrCreateScorecard(l.empKey, l.name, l.department);
    row.lateCount += 1;
    row.lateMins += l.lateMins;
  }

  let totalAwolDays = 0;
  let totalLateCount = 0;
  let totalLateMins = 0;

  const employeeScorecard = Array.from(scorecardMap.values()).map((row) => {
    const totalAway = round2(
      row.approvedDays + row.awolDays + row.suspendedDays
    );
    totalAwolDays += row.awolDays;
    totalLateCount += row.lateCount;
    totalLateMins += row.lateMins;
    return {
      ...row,
      totalDaysAway: totalAway,
      avgAbsencesPerMonth: round2(totalAway / monthsInRange),
      avgLatesPerMonth: round2(row.lateCount / monthsInRange),
    };
  });

  const combinedTotalDaysAway = round2(
    totalAbsentDays + totalAwolDays + totalSuspendedDays
  );

  return {
    departments: raw.departments,
    kpis: {
      activeHeadcount: activeEmps.length,
      totalNetPay: round2(totalNetPay),
      avgPayrollPerCutoff,
      avgNetPerPayslip,
      totalOtPay: round2(totalOtPay),
      otSharePct,
      totalOtHours: round2(totalOtHours),
      avgOtHoursPerEmployee: round2(totalOtHours / headcount),
      totalAbsentDays: round2(totalAbsentDays),
      totalAwolDays: round2(totalAwolDays),
      totalSuspendedDays: round2(totalSuspendedDays),
      totalDaysAway: combinedTotalDaysAway,
      avgDaysAwayPerEmployee: round2(combinedTotalDaysAway / headcount),
      avgAbsencesPerMonth: round2(combinedTotalDaysAway / monthsInRange),
      avgAbsencesPerEmpPerMonth: round2(
        combinedTotalDaysAway / headcount / monthsInRange
      ),
      totalLateCount,
      totalLateMins,
      avgLatesPerMonth: round2(totalLateCount / monthsInRange),
      avgLatesPerEmpPerMonth: round2(
        totalLateCount / headcount / monthsInRange
      ),
      monthsInRange,
      totalMemos,
      acknowledgedMemos,
      pendingMemos: totalMemos - acknowledgedMemos,
      memoAckRatePct:
        totalMemos > 0 ? round2((acknowledgedMemos / totalMemos) * 100) : 100,
    },
    payroll: { byCutoff: payrollByCutoff, byDepartment: payrollByDepartment },
    overtime: {
      byPeriod: otByPeriod,
      byType: otByType,
      topEmployees: topOtEmployees,
    },
    absences: {
      byPeriod: absencesByPeriod,
      byReason: absencesByReason,
      byWeekday: absencesByWeekdayArr,
      topEmployees: topAbsentEmployees,
    },
    memos: { byPeriod: memosByPeriod, byCategory: memosByCategory },
    employeeScorecard,
  };
}

export default function AdminAnalyticsPage() {
  const router = useRouter();
  const [range, setRange] = useState<DateRangeMode>("90d");
  const [interval, setInterval] = useState<IntervalMode>("monthly");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [department, setDepartment] = useState("all");
  const [scorecardSearch, setScorecardSearch] = useState("");
  const [scorecardSort, setScorecardSort] = useState<
    "absences" | "lates" | "name"
  >("absences");
  const [rawData, setRawData] = useState<AnalyticsRawDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/analytics", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (res.status === 403) {
        router.replace("/portal");
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load analytics.");
      const dataset = json as AnalyticsRawDataset;
      setRawData(dataset);
      setCustomTo((prev) => prev || dataset.todayIso);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const data = useMemo(
    () =>
      rawData
        ? computeAnalyticsView(
            rawData,
            range,
            interval,
            department,
            customFrom,
            customTo
          )
        : null,
    [rawData, range, interval, department, customFrom, customTo]
  );

  const kpis = data?.kpis;

  const filteredScorecard = useMemo(() => {
    if (!data) return [];
    const q = scorecardSearch.trim().toLowerCase();
    const list = data.employeeScorecard.filter((row) => {
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.department.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (scorecardSort === "lates") {
        return (
          b.lateCount - a.lateCount ||
          b.lateMins - a.lateMins ||
          a.name.localeCompare(b.name)
        );
      }
      if (scorecardSort === "name") {
        return a.name.localeCompare(b.name);
      }
      return (
        b.totalDaysAway - a.totalDaysAway ||
        b.lateCount - a.lateCount ||
        a.name.localeCompare(b.name)
      );
    });
  }, [data, scorecardSearch, scorecardSort]);

  const handleExportScorecardCsv = () => {
    if (filteredScorecard.length === 0) return;
    const esc = (v: string | number) => {
      const s = String(v ?? "");
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [
      [
        "Employee Name",
        "Department",
        "Total Days Away",
        "Approved Absences (d)",
        "AWOL / Unfiled (d)",
        "Suspended (d)",
        "Avg Absences / Month",
        "Total Lates (days)",
        "Total Late Minutes",
        "Avg Lates / Month",
      ],
      ...filteredScorecard.map((r) => [
        r.name,
        r.department,
        r.totalDaysAway,
        r.approvedDays,
        r.awolDays,
        r.suspendedDays,
        r.avgAbsencesPerMonth,
        r.lateCount,
        r.lateMins,
        r.avgLatesPerMonth,
      ]),
    ];
    const csv = "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-scorecard-${rawData?.todayIso || "export"}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
  const intervalLabel = interval === "weekly" ? "Weekly" : "Monthly";

  return (
    <PortalShell activeApp="analytics" defaultRole="admin" fullWidth>
      <div className="space-y-6">
        {/* Header & Filters */}
        <div className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Company Analytics
                </h1>
              </div>
              <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
                Trends, averages, and breakdowns across payroll, overtime, absences, suspensions, and memos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Date Range Selector */}
              <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-neutral-900">
                {(
                  [
                    { id: "30d", label: "30 Days" },
                    { id: "90d", label: "90 Days" },
                    { id: "year", label: "This Year" },
                    { id: "all", label: "All Time" },
                    { id: "custom", label: "Custom" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRange(opt.id)}
                    className={`h-8 rounded-md px-2.5 sm:px-3 text-xs font-semibold transition cursor-pointer ${
                      range === opt.id
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Weekly / Monthly Interval Switcher */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-neutral-900">
                {(
                  [
                    { id: "weekly", label: "Weekly" },
                    { id: "monthly", label: "Monthly" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInterval(opt.id)}
                    className={`h-8 rounded-md px-2.5 text-xs font-semibold transition cursor-pointer ${
                      interval === opt.id
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                        : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="w-44">
                <SelectMenu
                  ariaLabel="Filter analytics by department"
                  compact
                  value={department}
                  onChange={setDepartment}
                  options={[
                    { value: "all", label: "All Departments" },
                    ...(data?.departments || []).map((d) => ({
                      value: d,
                      label: d,
                    })),
                  ]}
                />
              </div>

              <button
                type="button"
                onClick={loadAnalytics}
                disabled={loading}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-300 cursor-pointer"
                title="Refresh analytics"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {range === "custom" && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-900">
              <span className="text-xs font-semibold text-slate-600 dark:text-neutral-300">
                Custom Range:
              </span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-mono text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-mono text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
              />
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900">
            Computing company trends…
          </div>
        ) : data && kpis ? (
          <>
            {/* Top KPI & Averages Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-neutral-400">
                  <span>Avg Payroll / Cutoff</span>
                  <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {fmtPeso(kpis.avgPayrollPerCutoff)}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-neutral-400">
                  Total Net:{" "}
                  <strong className="font-mono text-slate-800 dark:text-neutral-200">
                    {fmtPeso(kpis.totalNetPay)}
                  </strong>{" "}
                  · Avg/Slip:{" "}
                  <strong className="font-mono">
                    {fmtPeso(kpis.avgNetPerPayslip)}
                  </strong>
                </div>
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-neutral-400">
                  <span>Approved Overtime</span>
                  <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                    {kpis.totalOtHours}h
                  </span>
                  <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    ({kpis.otSharePct}% of pay)
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-neutral-400">
                  Avg{" "}
                  <strong className="font-mono text-slate-800 dark:text-neutral-200">
                    {kpis.avgOtHoursPerEmployee}h
                  </strong>{" "}
                  / employee · OT Pay:{" "}
                  <strong className="font-mono">{fmtPeso(kpis.totalOtPay)}</strong>
                </div>
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-neutral-400">
                  <span>Absences &amp; Suspensions</span>
                  <CalendarOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                    {kpis.totalDaysAway}d
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                    (Avg {kpis.avgDaysAwayPerEmployee}d / staff)
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-neutral-400">
                  Absent:{" "}
                  <strong className="font-mono text-amber-700 dark:text-amber-400">
                    {kpis.totalAbsentDays}d
                  </strong>{" "}
                  · Suspended:{" "}
                  <strong className="font-mono text-rose-600 dark:text-rose-400">
                    {kpis.totalSuspendedDays}d
                  </strong>
                </div>
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-neutral-400">
                  <span>Memos Issued</span>
                  <FileWarning className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                    {kpis.totalMemos}
                  </span>
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {kpis.memoAckRatePct}% acknowledged
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-neutral-400">
                  <strong className="font-mono text-slate-800 dark:text-neutral-200">
                    {kpis.pendingMemos}
                  </strong>{" "}
                  pending acknowledgment
                </div>
              </div>
            </div>

            {/* Section 1: Payroll Trends */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="mb-3">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Net Payroll Trend by Cutoff
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Hover any bar to inspect exact payout, OT share, and staff count.
                  </p>
                </div>
                <VerticalBarChart
                  data={data.payroll.byCutoff.map((c) => ({
                    label: shortCutoffLabel(c.dateRange),
                    value: c.netPay,
                    tooltip: `${c.dateRange}: Net ${fmtPesoExact(c.netPay)} (OT: ${fmtPesoExact(c.otPay)} · ${c.employeeCount} staff)`,
                  }))}
                  colorClass="fill-emerald-500 dark:fill-emerald-400"
                  formatValue={fmtPeso}
                  emptyText="No published payroll cutoffs in this period."
                />
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="mb-4">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Payroll Spend by Department
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Based on each employee&apos;s profile department
                  </p>
                </div>
                <HorizontalBreakdown
                  items={data.payroll.byDepartment}
                  barColorClass="bg-emerald-500 dark:bg-emerald-400"
                  formatValue={fmtPeso}
                />
              </div>
            </div>

            {/* Section 2: Overtime Trends */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="mb-3">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {intervalLabel} Approved Overtime Hours
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Tracks overtime spikes ({interval === "weekly" ? "week starting date" : "month & year"})
                  </p>
                </div>
                <AreaTrendChart
                  data={data.overtime.byPeriod}
                  formatValue={(v) => `${v}h`}
                  emptyText="No approved overtime filings in this period."
                />
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B] space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                    OT Breakdown by Type
                  </h2>
                  <HorizontalBreakdown
                    items={data.overtime.byType}
                    barColorClass="bg-indigo-500 dark:bg-indigo-400"
                    formatValue={(v) => `${v}h`}
                  />
                </div>
                {data.overtime.topEmployees.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-white/10">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2.5">
                      Top Overtime Contributors
                    </h3>
                    <div className="space-y-1.5">
                      {data.overtime.topEmployees.map((emp) => (
                        <div
                          key={emp.name}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-700 dark:text-neutral-200 truncate">
                            {emp.name}
                          </span>
                          <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
                            {emp.hours}h{" "}
                            <span className="text-[11px] font-normal text-slate-500 dark:text-neutral-400">
                              ({emp.count} {emp.count === 1 ? "filing" : "filings"})
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Section 3: Absences & Suspensions Trends */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B] space-y-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {intervalLabel} Absences &amp; Suspensions
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-neutral-400">
                        Differentiates approved absences from disciplinary suspension days
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-neutral-200">
                        <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 dark:bg-amber-400" />
                        Absent
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-neutral-200">
                        <span className="h-2.5 w-2.5 rounded-xs bg-rose-500 dark:bg-rose-400" />
                        Suspended
                      </span>
                    </div>
                  </div>
                  <StackedAbsenceChart data={data.absences.byPeriod} />
                </div>

                {/* Top Absents & Suspensions Per Employee */}
                <div className="pt-4 border-t border-slate-100 dark:border-white/10">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-3">
                    Top Absents &amp; Suspensions per Employee
                  </h3>
                  {data.absences.topEmployees.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-neutral-500 py-2">
                      No absences or suspensions recorded in this period.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {data.absences.topEmployees.map((emp) => (
                        <div
                          key={emp.name}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-white/10 dark:bg-neutral-800/50"
                        >
                          <span className="font-semibold text-slate-800 dark:text-neutral-100 truncate">
                            {emp.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px]">
                            {emp.absent > 0 && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                {emp.absent}d abs
                              </span>
                            )}
                            {emp.suspended > 0 && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                {emp.suspended}d susp
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B] space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                    Breakdown by Reason
                  </h2>
                  <HorizontalBreakdown
                    items={data.absences.byReason}
                    barColorClass="bg-amber-500 dark:bg-amber-400"
                    formatValue={(v) => `${v}d`}
                  />
                </div>
                <div className="pt-4 border-t border-slate-100 dark:border-white/10">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2.5">
                    Day-of-Week Pattern
                  </h3>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {data.absences.byWeekday.map((w) => {
                      const maxW = Math.max(
                        ...data.absences.byWeekday.map((x) => x.value),
                        1
                      );
                      const pct = Math.round((w.value / maxW) * 100);
                      return (
                        <div key={w.label} className="space-y-1">
                          <div className="h-14 flex items-end justify-center">
                            <div
                              className="w-4 rounded-t bg-amber-500/80 dark:bg-amber-400/80"
                              style={{ height: `${Math.max(6, pct)}%` }}
                              title={`${w.label}: ${w.value}d`}
                            />
                          </div>
                          <div className="text-[10px] font-semibold text-slate-500 dark:text-neutral-400">
                            {w.label}
                          </div>
                          <div className="text-[10px] font-mono text-slate-700 dark:text-neutral-200">
                            {w.value}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Memos & Discipline Trends */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="mb-3">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {intervalLabel} Memos Issued
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Disciplinary notices, suspensions, and policy memos over time
                  </p>
                </div>
                <VerticalBarChart
                  data={data.memos.byPeriod}
                  colorClass="fill-rose-500 dark:fill-rose-400"
                  formatValue={(v) => `${v}`}
                  emptyText="No memos issued in this period."
                />
              </div>

              <div className="rounded-xl border border-slate-300/80 bg-white p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B]">
                <div className="mb-4">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Top Memo Categories
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Most frequent policy rules &amp; topics
                  </p>
                </div>
                <HorizontalBreakdown
                  items={data.memos.byCategory}
                  barColorClass="bg-rose-500 dark:bg-rose-400"
                  formatValue={(v) => `${v}`}
                />
              </div>
            </div>

            {/* Section 5: Per-Employee Attendance Scorecard (Absences, AWOL, Suspensions & Lates) */}
            <div className="rounded-xl border border-slate-300/80 bg-white shadow-xs dark:border-white/[0.12] dark:bg-[#16161B] overflow-hidden">
              <div className="p-5 border-b border-slate-100 dark:border-white/10 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Employee Attendance Scorecard
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                      Per-employee totals and monthly averages for Approved Absences, AWOL, Suspensions, and Lates ({kpis.monthsInRange} mo window).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportScorecardCsv}
                    disabled={filteredScorecard.length === 0}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 transition cursor-pointer shrink-0"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Export CSV</span>
                  </button>
                </div>

                {/* Monthly Averages Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-900/60">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400">
                      Avg Absences / Month (Team)
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-2">
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                        {kpis.avgAbsencesPerMonth}d
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-neutral-400">
                        ({kpis.avgAbsencesPerEmpPerMonth}d / staff)
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-900/60">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400">
                      Avg Lates / Month (Team)
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-2">
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                        {kpis.avgLatesPerMonth}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-neutral-400">
                        ({kpis.avgLatesPerEmpPerMonth} / staff · {kpis.totalLateMins} mins total)
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-900/60">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400">
                      Total Days Away Breakdown
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        {kpis.totalAbsentDays}d Approved
                      </span>
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                        {kpis.totalAwolDays}d AWOL
                      </span>
                      <span className="rounded bg-purple-100 px-1.5 py-0.5 font-semibold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                        {kpis.totalSuspendedDays}d Susp
                      </span>
                    </div>
                  </div>
                </div>

                {/* Search + Sort Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1 sm:max-w-xs">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={scorecardSearch}
                      onChange={(e) => setScorecardSearch(e.target.value)}
                      placeholder="Filter employee or department..."
                      className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
                    />
                  </div>
                  <div className="inline-flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-800 self-start">
                    {(
                      [
                        { id: "absences", label: "Most Absences" },
                        { id: "lates", label: "Most Lates" },
                        { id: "name", label: "Name A–Z" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScorecardSort(opt.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                          scorecardSort === opt.id
                            ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                            : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredScorecard.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-neutral-400">
                  No employees match this filter.
                </div>
              ) : (
                <>
                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-white/5">
                    {filteredScorecard.map((row) => (
                      <div key={row.empKey} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {row.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                              {row.department}
                            </div>
                          </div>
                          <div className="text-right font-mono text-xs">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {row.totalDaysAway}d away
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-neutral-400">
                              {row.avgAbsencesPerMonth}d / mo
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                          {row.approvedDays > 0 && (
                            <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                              {row.approvedDays}d Appr
                            </span>
                          )}
                          {row.awolDays > 0 && (
                            <span className="rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                              {row.awolDays}d AWOL
                            </span>
                          )}
                          {row.suspendedDays > 0 && (
                            <span className="rounded bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300">
                              {row.suspendedDays}d Susp
                            </span>
                          )}
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-neutral-800 dark:text-neutral-200">
                            {row.lateCount} late{row.lateCount === 1 ? "" : "s"} · {row.lateMins}m ({row.avgLatesPerMonth}/mo)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-800/70 dark:text-neutral-400 dark:border-white/10">
                        <tr>
                          <th className="px-5 py-3">Employee</th>
                          <th className="px-4 py-3">Total Absences</th>
                          <th className="px-4 py-3">Breakdown</th>
                          <th className="px-4 py-3 text-right">Avg Abs / Mo</th>
                          <th className="px-4 py-3 text-right">Total Lates</th>
                          <th className="px-5 py-3 text-right">Avg Lates / Mo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                        {filteredScorecard.map((row) => (
                          <tr
                            key={row.empKey}
                            className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02]"
                          >
                            <td className="px-5 py-3">
                              <div className="font-semibold text-sm text-slate-900 dark:text-white">
                                {row.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                {row.department}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-sm font-bold text-slate-900 dark:text-white">
                              {row.totalDaysAway}d
                            </td>
                            <td className="px-4 py-3">
                              {row.totalDaysAway === 0 ? (
                                <span className="text-slate-400 dark:text-neutral-500">
                                  Clean
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1 font-mono text-[11px]">
                                  {row.approvedDays > 0 && (
                                    <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                                      {row.approvedDays}d Appr
                                    </span>
                                  )}
                                  {row.awolDays > 0 && (
                                    <span className="rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                                      {row.awolDays}d AWOL
                                    </span>
                                  )}
                                  {row.suspendedDays > 0 && (
                                    <span className="rounded bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300">
                                      {row.suspendedDays}d Susp
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-neutral-200">
                              {row.avgAbsencesPerMonth}d
                            </td>
                            <td className="px-4 py-3 text-right font-mono">
                              {row.lateCount === 0 ? (
                                <span className="text-slate-400 dark:text-neutral-500">
                                  0
                                </span>
                              ) : (
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {row.lateCount} late{row.lateCount === 1 ? "" : "s"}{" "}
                                  <span className="text-slate-500 dark:text-neutral-400 font-normal">
                                    · {row.lateMins}m
                                  </span>
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3 text-right font-mono text-slate-700 dark:text-neutral-200">
                              {row.avgLatesPerMonth}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    </PortalShell>
  );
}
