"use client";

import React from "react";
import { CalendarDays, Plus } from "lucide-react";
import {
  formatOtTiersCompact,
  type OtTier,
  type PayrollResult,
} from "../../../lib/attendance-evaluator";
import { normalizeShiftPreset, type ShiftPreset } from "../../../lib/shift-schedules";
import { useModalBehavior } from "@/lib/use-modal-behavior";

export type ExtraDeduction = { id: string; name: string; amount: number };
export type ExtraEarning = { id: string; name: string; amount: number };
export type PayrollRow = PayrollResult & {
  additionalDeductions: ExtraDeduction[];
  additionalDeductionsTotal: number;
  additionalEarnings: ExtraEarning[];
  additionalEarningsTotal: number;
};

const TONE = {
  red: {
    pill: "bg-rose-50 text-rose-700 dark:bg-[#F26B6B]/15 dark:text-[#F7A1A1]",
    dot: "bg-rose-500 dark:bg-[#F26B6B]",
    ring: "ring-rose-300 dark:ring-[#F26B6B]/50",
  },
  amber: {
    pill: "bg-amber-50 text-amber-700 dark:bg-[#F2B544]/15 dark:text-[#F5CB78]",
    dot: "bg-amber-500 dark:bg-[#F2B544]",
    ring: "ring-amber-300 dark:ring-[#F2B544]/50",
  },
  blue: {
    pill: "bg-blue-50 text-blue-700 dark:bg-[#6BA8F2]/15 dark:text-[#98C2F7]",
    dot: "bg-blue-600 dark:bg-[#6BA8F2]",
    ring: "ring-blue-300 dark:ring-[#6BA8F2]/50",
  },
  violet: {
    pill: "bg-violet-50 text-violet-700 dark:bg-[#A78BFA]/15 dark:text-[#C4B3FC]",
    dot: "bg-violet-500 dark:bg-[#A78BFA]",
    ring: "ring-violet-300 dark:ring-[#A78BFA]/50",
  },
  gray: {
    pill: "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-[#B4B4BE]",
    dot: "bg-slate-400 dark:bg-[#8A8A96]",
    ring: "ring-slate-300 dark:ring-white/25",
  },
} as const;

type ToneName = keyof typeof TONE;
type Issue = { label: string; tone: ToneName; outline?: boolean; quiet?: boolean };

function getIssue(item: any): Issue {
  const tag: string = item.statusTag;

  // Holiday always takes top priority and overrides all other statuses/exceptions
  if (
    tag === "Regular Holiday (Worked)" ||
    tag === "Special Holiday (Worked)" ||
    tag === "Holiday (Worked)"
  ) {
    return { label: "Holiday (Worked)", tone: "violet" };
  }
  if (tag === "Regular Holiday") return { label: "Holiday (Paid)", tone: "violet" };
  if (tag === "Special Holiday") return { label: "Holiday (Unpaid)", tone: "violet", outline: true };

  if (tag === "Retro OT") return { label: "Retro OT", tone: "blue" };
  if (tag === "Absent") return { label: "Absent", tone: "red" };
  if (tag === "Rest Day") return { label: "Rest Day", tone: "gray" };
  if (tag === "Rest Day (Worked)") return { label: "Rest Day (Worked)", tone: "violet" };
  if (tag === "🛑 Expo") return { label: "Expo", tone: "violet" };
  if (tag === "🛑 Expo (Sunday)") return { label: "Expo (Sunday)", tone: "violet" };
  if (tag === "Suspended") return { label: "Suspended", tone: "red" };
  if (tag === "Not Yet Hired") return { label: "Not Yet Hired", tone: "gray" };
  if (
    tag === "Approved Leave (Paid)" ||
    tag === "Approved Leave (Unpaid)" ||
    tag === "Half-Day Leave (Paid)" ||
    tag === "Half-Day Leave (Unpaid)"
  ) {
    return { label: tag, tone: "blue" };
  }

  if (item.exceptions.length > 0) {
    const ex: string = item.exceptions[0];
    let label = ex;
    if (ex.includes("Form OT")) label = "OT Mismatch";
    else if (ex.includes("Unapproved Bio OT")) label = "Unfiled OT";
    else if (!item.timeIn) label = "Missing Time-In";
    else if (!item.timeOut) label = "Missing Time-Out";
    else if (!item.lunchOut) label = "Missing Lunch-Out";
    else if (!item.lunchIn) label = "Missing Lunch-In";
    return { label, tone: "amber" };
  }

  if (item.formApprovedOtHours > 0) return { label: "Form OT", tone: "blue" };
  if (item.biometricOtHours > 0) return { label: "Unfiled OT", tone: "amber" };
  if (item.finalLateUt > 0) return { label: "Late/UT", tone: "gray" };

  return { label: "Normal", tone: "gray", quiet: true };
}

function Badge({ issue }: { issue: Issue }) {
  const t = TONE[issue.tone];
  if (issue.quiet) {
    return <span className="text-slate-400 dark:text-[#8A8A96]">✓ {issue.label}</span>;
  }
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${t.pill} ${
        issue.outline ? `bg-transparent ring-1 ring-inset ${t.ring}` : ""
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${t.dot}`} />
      {issue.label}
    </span>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return DAYS[new Date(y, m - 1, day).getDay()];
};

const php = (n: number) =>
  "₱" + (n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function PayRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-slate-600 dark:text-[#B4B4BE]">{label}</span>
      <span
        className={`font-mono ${
          strong
            ? "font-semibold text-slate-900 dark:text-[#F4F4F6]"
            : "text-slate-800 dark:text-[#ECECF0]"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

const FIELD =
  "rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-[#25252B] dark:text-[#ECECF0] dark:placeholder:text-[#8A8A96] dark:focus:border-[#6BA8F2] dark:focus:ring-[#6BA8F2]/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function PayslipPanel({
  emp, payroll, dateRange, isSuperAdmin = true, pendingExtras = [],
  onOpen, onAddDeduction, onRemoveDeduction, onAddEarning, onRemoveEarning,
}: {
  emp: any;
  payroll?: PayrollRow;
  dateRange?: string;
  isSuperAdmin?: boolean;
  pendingExtras?: AdjustmentRequestItem[];
  onOpen: () => void;
  onAddDeduction: (name: string, amount: number) => void;
  onRemoveDeduction: (id: string) => void;
  onAddEarning: (name: string, amount: number) => void;
  onRemoveEarning: (id: string) => void;
}) {
  const [dedName, setDedName] = React.useState("");
  const [dedAmount, setDedAmount] = React.useState("");
  const [earnName, setEarnName] = React.useState("");
  const [earnAmount, setEarnAmount] = React.useState("");

  if (!payroll) {
    return <p className="text-sm text-slate-400 dark:text-[#8A8A96]">Payslip is being calculated…</p>;
  }
  
  const sss = payroll.sssContribution / 2;
  const phil = payroll.philhealthContribution / 2;
  const pagibig = payroll.pagibigContribution / 2;
  const tax = payroll.withholdingTax / 2;
  
  const extrasDed = payroll.additionalDeductions || [];
  const extrasDedTotal = payroll.additionalDeductionsTotal || 0;
  
  const extrasEarn = payroll.additionalEarnings || [];
  const extrasEarnTotal = payroll.additionalEarningsTotal || 0;

  const gross = payroll.grossBasicPay + payroll.totalApprovedOtPay + extrasEarnTotal;
  const totalDed = payroll.totalAttendanceDeductionAmount + payroll.totalStatutoryAndTaxDeductions + extrasDedTotal;

  const submitDed = () => {
    if (dedName.trim() !== "" && Number(dedAmount) > 0) {
      onAddDeduction(dedName.trim(), Number(dedAmount));
      setDedName(""); setDedAmount("");
    }
  };

  const submitEarn = () => {
    if (earnName.trim() !== "" && Number(earnAmount) > 0) {
      onAddEarning(earnName.trim(), Number(earnAmount));
      setEarnName(""); setEarnAmount("");
    }
  };

  return (
    <div>
      <h3 className="text-lg font-bold text-slate-900 dark:text-[#F4F4F6]">Payslip</h3>
      <p className="text-sm text-slate-500 dark:text-[#B4B4BE]">{dateRange || "Pay period"}</p>
      <p className="mt-1 text-xs text-slate-400 dark:text-[#8A8A96]">
        {emp.department} · Hourly {php(payroll.hourlyRate)} · Daily {php(payroll.dailyRate || emp.dailyRate)}
      </p>

      <div className="mt-5">
        <p className="mb-1 text-[13px] font-semibold text-slate-600 dark:text-[#B4B4BE]">Earnings</p>
        <PayRow label={`Basic pay (${payroll.totalDays} days)`} value={php(payroll.grossBasicPay)} />
        <PayRow label={`Overtime (${payroll.totalApprovedOtHours}h)`} value={php(payroll.totalApprovedOtPay)} />

        {/* Render Additional Earnings */}
        {extrasEarn.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 truncate text-slate-600 dark:text-[#B4B4BE]">{e.name}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="font-mono text-slate-800 dark:text-[#ECECF0]">{php(e.amount)}</span>
              {isSuperAdmin && (
                <button
                  onClick={() => onRemoveEarning(e.id)}
                  className="rounded px-1.5 text-base leading-none text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#8A8A96] dark:hover:bg-white/10 dark:hover:text-[#F7A1A1]"
                >
                  ×
                </button>
              )}
            </span>
          </div>
        ))}

        {/* Pending Proposed Earnings */}
        {pendingExtras
          .filter((r) => r.field_type === "additional_earning")
          .map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 py-1 text-xs text-amber-700 dark:text-amber-400 bg-amber-50/70 dark:bg-amber-500/10 rounded px-2 my-1">
              <span className="truncate">Pending: {r.proposed_value?.name || r.label}</span>
              <span className="font-mono font-semibold shrink-0">+{php(Number(r.proposed_value?.amount || 0))}</span>
            </div>
          ))}

        {/* Add Earning Inputs */}
        <div className="mt-3 flex gap-2">
          <input
            value={earnName}
            onChange={(e) => setEarnName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitEarn()}
            placeholder="Earning name"
            className={`${FIELD} min-w-0 flex-1`}
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={earnAmount}
            onChange={(e) => setEarnAmount(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitEarn()}
            placeholder="Amount"
            className={`${FIELD} w-24 text-right font-mono`}
          />
          <button
            onClick={submitEarn}
            disabled={!earnName.trim() || Number(earnAmount) <= 0}
            className="rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/20 dark:bg-transparent dark:text-[#ECECF0] dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSuperAdmin ? "Add" : "Request"}
          </button>
        </div>

        <div className="mt-1 border-t border-slate-200 dark:border-white/10 pt-1">
          <PayRow label="Gross pay" value={php(gross)} strong />
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-1 text-[13px] font-semibold text-slate-600 dark:text-[#B4B4BE]">Deductions</p>
        <PayRow label={`Late/UT (${payroll.totalDeductionHours}h)`} value={php(payroll.totalAttendanceDeductionAmount)} />
        <PayRow label="SSS" value={php(sss)} />
        <PayRow label="PhilHealth" value={php(phil)} />
        <PayRow label="Pag-IBIG" value={php(pagibig)} />
        <PayRow label="Tax" value={php(tax)} />

        {/* Render Additional Deductions */}
        {extrasDed.map((d) => (
          <div key={d.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 truncate text-slate-600 dark:text-[#B4B4BE]">{d.name}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="font-mono text-slate-800 dark:text-[#ECECF0]">{php(d.amount)}</span>
              {isSuperAdmin && (
                <button
                  onClick={() => onRemoveDeduction(d.id)}
                  className="rounded px-1.5 text-base leading-none text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#8A8A96] dark:hover:bg-white/10 dark:hover:text-[#F7A1A1]"
                >
                  ×
                </button>
              )}
            </span>
          </div>
        ))}

        {/* Pending Proposed Deductions */}
        {pendingExtras
          .filter((r) => r.field_type === "additional_deduction")
          .map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 py-1 text-xs text-amber-700 dark:text-amber-400 bg-amber-50/70 dark:bg-amber-500/10 rounded px-2 my-1">
              <span className="truncate">Pending: {r.proposed_value?.name || r.label}</span>
              <span className="font-mono font-semibold shrink-0">-{php(Number(r.proposed_value?.amount || 0))}</span>
            </div>
          ))}

        {/* Add Deduction Inputs */}
        <div className="mt-3 flex gap-2">
          <input
            value={dedName}
            onChange={(e) => setDedName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitDed()}
            placeholder="Deduction name"
            className={`${FIELD} min-w-0 flex-1`}
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={dedAmount}
            onChange={(e) => setDedAmount(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitDed()}
            placeholder="Amount"
            className={`${FIELD} w-24 text-right font-mono`}
          />
          <button
            onClick={submitDed}
            disabled={!dedName.trim() || Number(dedAmount) <= 0}
            className="rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/20 dark:bg-transparent dark:text-[#ECECF0] dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSuperAdmin ? "Add" : "Request"}
          </button>
        </div>

        <div className="mt-3 border-t border-slate-200 dark:border-white/10 pt-1">
          <PayRow label="Total deductions" value={php(totalDed)} strong />
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-white/10 dark:bg-white/[0.04]">
        <p className="text-[13px] font-semibold text-slate-500 dark:text-[#B4B4BE]">Net pay</p>
        <p className="mt-1 font-mono text-3xl font-bold text-slate-900 dark:text-[#F4F4F6]">{php(payroll.netPay)}</p>
      </div>

      <button
        onClick={onOpen}
        className="mt-4 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/20 dark:bg-transparent dark:text-[#ECECF0] dark:hover:bg-white/10 cursor-pointer"
      >
        Open printable payslip
      </button>
    </div>
  );
}

export type AdjustmentRequestItem = {
  id: string;
  date_range: string;
  biometric_id: string;
  employee_name: string;
  log_date: string | null;
  field_type:
    | "days_credited"
    | "late_ut"
    | "ot_action"
    | "additional_earning"
    | "additional_deduction";
  current_value: any;
  proposed_value: any;
  label: string | null;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requested_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_note: string | null;
  created_at: string;
};

type Props = {
  emp: any;
  payroll?: PayrollRow;
  dateRange?: string;
  isSuperAdmin?: boolean;
  pendingRequests?: AdjustmentRequestItem[];
  canEditMultiplier?: boolean;
  onAddDeduction: (name: string, amount: number) => void;
  onRemoveDeduction: (id: string) => void;
  onAddEarning: (name: string, amount: number) => void;
  onRemoveEarning: (id: string) => void;
  isResolved: boolean;
  onToggleResolved: () => void;
  onClose: () => void;
  onOpenPayslip: () => void;
  onDaysCredited: (date: string, value: number, currentVal: number) => void;
  onLateUt: (date: string, value: number, currentVal: number) => void;
  onDayShiftChange?: (date: string, preset: ShiftPreset) => void;
  onDayRestDayToggle?: (date: string, nextIsRestDay: boolean | null) => void;
  onDecision: (
    date: string,
    status: any,
    hours: number,
    multiplier: number,
    currentVal: { status: any; hours: number; multiplier: number; tiers?: OtTier[] },
    tiers?: OtTier[]
  ) => void;
};

const TH = "px-3 py-3 text-[12px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#B4B4BE]";
const TD = "px-3 py-3.5";
const FLAT =
  "rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm outline-none transition hover:border-slate-300 hover:bg-slate-100 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/20 dark:hover:border-white/15 dark:hover:bg-white/[0.06] dark:focus:border-[#6BA8F2] dark:focus:bg-[#25252B] dark:focus:ring-[#6BA8F2]/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
const BTN_IDLE =
  "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/20 dark:bg-transparent dark:text-[#ECECF0] dark:hover:bg-white/10";

export default function ReconcileModal({
  emp, payroll, dateRange, isSuperAdmin = true, pendingRequests = [], canEditMultiplier = true, 
  onAddDeduction, onRemoveDeduction, onAddEarning, onRemoveEarning,
  isResolved, onToggleResolved, onClose, onOpenPayslip,
  onDaysCredited, onLateUt, onDayShiftChange, onDayRestDayToggle, onDecision,
}: Props) {
  // Local text drafts so typing numbers is 100% instant with zero lag or doubled digits
  const [localInputs, setLocalInputs] = React.useState<Record<string, string>>({});
  const [restCalendarOpen, setRestCalendarOpen] = React.useState(false);
  const restPopoverRef = React.useRef<HTMLDivElement | null>(null);

  useModalBehavior(true, () => {
    if (restCalendarOpen) {
      setRestCalendarOpen(false);
      return;
    }
    onClose();
  });

  React.useEffect(() => {
    if (!restCalendarOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        restPopoverRef.current &&
        !restPopoverRef.current.contains(e.target as Node)
      ) {
        setRestCalendarOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [restCalendarOpen]);

  const cutoffCalendarDays = React.useMemo(() => {
    const raw = (emp.dailyLogs || [])
      .filter(
        (l: any) =>
          l?.date &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(l.date)) &&
          !(l.isRetroOt || l.statusTag === "Retro OT")
      )
      .sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));

    const seen = new Set<string>();
    const unique: Array<{
      date: string;
      dayNum: number;
      monthShort: string;
      monIndex: number;
      isRestDay: boolean;
      isOverridden: boolean;
    }> = [];
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (const l of raw) {
      const dt = String(l.date).slice(0, 10);
      if (seen.has(dt)) continue;
      seen.add(dt);
      const [y, m, d] = dt.split("-").map(Number);
      const jsDow = new Date(y, m - 1, d).getDay();
      const monIndex = (jsDow + 6) % 7; // Mon=0 .. Sun=6
      const isRestDay =
        l.statusTag === "Rest Day" || l.statusTag === "Rest Day (Worked)";
      unique.push({
        date: dt,
        dayNum: d,
        monthShort: MONTHS[m - 1] || "",
        monIndex,
        isRestDay,
        isOverridden: Boolean(l.isRestDayOverridden),
      });
    }
    return unique;
  }, [emp.dailyLogs]);

  const overriddenRestDaysCount = cutoffCalendarDays.filter(
    (d) => d.isOverridden
  ).length;

  const getLocalVal = (key: string, fallback: number | string) =>
    localInputs[key] !== undefined ? localInputs[key] : String(fallback);

  const setLocalVal = (key: string, val: string) =>
    setLocalInputs((prev) => ({ ...prev, [key]: val }));

  const clearLocalVal = (key: string) =>
    setLocalInputs((prev) => {
      if (prev[key] === undefined) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const empPending = pendingRequests.filter(
    (r) => String(r.biometric_id) === String(emp.biometricId) && r.status === "pending"
  );

  const logs = emp.dailyLogs
    .filter(
      (log: any) =>
        log.otStatus === "pending" || log.otStatus === "approved" || log.otStatus === "rejected" ||
        log.exceptions.length > 0 || log.statusTag === "Absent" ||
        log.statusTag.includes("Holiday") || log.statusTag.includes("Expo") ||
        log.finalLateUt > 0
    )
    .sort((a: any, b: any) => a.date.localeCompare(b.date));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-3">
      <div className="flex h-[96vh] w-[98vw] max-w-[1800px] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#1A1A1E]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-6 py-5">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-[#F4F4F6]">
              {emp.employeeName}{" "}
              <span className="text-base font-normal text-slate-400 dark:text-[#8A8A96]">(#{emp.biometricId})</span>
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-[#B4B4BE]">
              {emp.department} Department
              {isSuperAdmin ? (
                <span className="ml-3 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  SuperAdmin Mode (Direct edits enabled)
                </span>
              ) : (
                <span className="ml-3 text-xs text-amber-600 dark:text-amber-400 font-semibold">
                  Admin Mode (Edits sent for SuperAdmin approval)
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onDayRestDayToggle && cutoffCalendarDays.length > 0 && (
              <div ref={restPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => setRestCalendarOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
                    restCalendarOpen || overriddenRestDaysCount > 0
                      ? "border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/20 dark:bg-transparent dark:text-[#ECECF0] dark:hover:bg-white/10"
                  }`}
                >
                  <CalendarDays className="h-4 w-4" />
                  <span>Edit Rest Days</span>
                  {overriddenRestDaysCount > 0 && (
                    <span className="rounded-full bg-blue-600 px-1.5 py-0.2 text-[11px] font-bold text-white">
                      {overriddenRestDaysCount}
                    </span>
                  )}
                </button>

                {restCalendarOpen && (
                  <div className="absolute right-0 top-full mt-2 z-40 w-[300px] rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-white/15 dark:bg-[#222228]">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          Cutoff Rest Days
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                          Click any date to toggle Rest Day
                        </div>
                      </div>
                      {overriddenRestDaysCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            cutoffCalendarDays
                              .filter((d) => d.isOverridden)
                              .forEach((d) => onDayRestDayToggle(d.date, null));
                          }}
                          className="text-[11px] font-semibold text-amber-600 hover:underline dark:text-amber-400 cursor-pointer"
                        >
                          Reset All
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-slate-400 dark:text-neutral-500 mb-1">
                      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                        <div key={d} className="py-0.5">
                          {d}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1">
                      {Array.from({
                        length: cutoffCalendarDays[0]?.monIndex ?? 0,
                      }).map((_, i) => (
                        <div key={`pad-${i}`} />
                      ))}
                      {cutoffCalendarDays.map((day, idx) => {
                        const showMonth =
                          idx === 0 ||
                          day.monthShort !== cutoffCalendarDays[idx - 1].monthShort;
                        return (
                          <button
                            key={day.date}
                            type="button"
                            onClick={() =>
                              onDayRestDayToggle(day.date, !day.isRestDay)
                            }
                            title={`${day.date} (${day.isRestDay ? "Rest Day" : "Workday"})${day.isOverridden ? " - Overridden" : ""}`}
                            className={`h-10 rounded-lg flex flex-col items-center justify-center leading-none transition cursor-pointer ${
                              day.isRestDay
                                ? "bg-blue-600 text-white hover:bg-blue-700"
                                : "bg-slate-50 text-slate-700 hover:bg-slate-200/80 dark:bg-white/5 dark:text-neutral-200 dark:hover:bg-white/10"
                            } ${
                              day.isOverridden
                                ? "ring-2 ring-amber-400 dark:ring-amber-400"
                                : ""
                            }`}
                          >
                            {showMonth && (
                              <span
                                className={`text-[8px] font-semibold uppercase leading-none mb-0.5 ${
                                  day.isRestDay
                                    ? "text-blue-100"
                                    : "text-slate-400 dark:text-neutral-400"
                                }`}
                              >
                                {day.monthShort}
                              </span>
                            )}
                            <span className="font-mono text-xs font-bold">
                              {day.dayNum}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-[10px] text-slate-500 dark:text-neutral-400">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2.5 w-2.5 rounded-sm bg-blue-600 inline-block" />
                          Rest Day
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2.5 w-2.5 rounded-sm ring-2 ring-amber-400 inline-block" />
                          Edited
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRestCalendarOpen(false)}
                        className="font-semibold text-slate-700 hover:text-slate-900 dark:text-neutral-200 cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            <button
              onClick={onToggleResolved}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                isResolved
                  ? "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-[#34C48B] dark:text-black dark:hover:bg-[#4BD39B]"
                  : "border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-[#34C48B]/50 dark:bg-transparent dark:text-[#5FDBAA] dark:hover:bg-[#34C48B]/15"
              }`}
            >
              {isResolved ? "✓ Resolved (click to undo)" : "Mark as Resolved"}
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-transparent dark:bg-white/10 dark:text-[#ECECF0] dark:hover:bg-white/15 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Body: table on the left, live payslip on the right */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto xl:flex-row xl:overflow-hidden">
          <div className="min-w-0 flex-1 overflow-x-auto px-4 pb-4 xl:overflow-y-auto">
            <table className="w-full whitespace-nowrap border-collapse text-left text-sm text-slate-800 dark:text-[#ECECF0] [font-variant-numeric:tabular-nums]">
              <thead className="sticky top-0 z-10 bg-white dark:bg-[#1A1A1E]">
                <tr className="border-b border-slate-200 dark:border-white/15">
                  <th className={TH}>Date</th>
                  <th className={TH}>Day</th>
                  <th className={TH}>Shift</th>
                  <th className={TH}>Status</th>
                  <th className={TH}>Punches</th>
                  <th className={TH}>Credited</th>
                  <th className={TH}>Late/UT</th>
                  <th className={TH}>Bio OT</th>
                  <th className={TH}>Form OT</th>
                  <th className={`${TH} text-center`}>OT action</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((item: any) => {
                  const issue = getIssue(item);
                  const hasOt =
                    item.biometricOtHours > 0 ||
                    item.formApprovedOtHours > 0 ||
                    item.isRetroOt ||
                    item.statusTag === "Retro OT" ||
                    item.statusTag === "Rest Day (Worked)" ||
                    item.statusTag === "Regular Holiday (Worked)" ||
                    item.statusTag === "Special Holiday (Worked)";
                  const needsReview = issue.tone === "amber";
                  const pendingDays = empPending.find(
                    (r) => r.log_date === item.date && r.field_type === "days_credited"
                  );
                  const pendingLate = empPending.find(
                    (r) => r.log_date === item.date && r.field_type === "late_ut"
                  );
                  const pendingOt = empPending.find(
                    (r) => r.log_date === item.date && r.field_type === "ot_action"
                  );
                  return (
                    <tr key={item.date} className="group border-b border-slate-100 dark:border-white/[0.06] transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.04]">
                      <td className={`${TD} font-mono ${needsReview ? "shadow-[inset_3px_0_0_0_#F59E0B] dark:shadow-[inset_3px_0_0_0_#F2B544]" : ""}`}>
                        {item.date}
                      </td>
                      <td className={`${TD} text-slate-500 dark:text-[#B4B4BE]`}>{dayName(item.date)}</td>
                      <td className="px-1 py-2">
                        {item.isRetroOt || item.statusTag === "Retro OT" ? (
                          <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                            Prior Cutoff
                          </span>
                        ) : onDayShiftChange ? (
                          <select
                            value={normalizeShiftPreset(item.effectiveShiftPreset || emp.shiftPreset || "regular")}
                            onChange={(e) => onDayShiftChange(item.date, normalizeShiftPreset(e.target.value))}
                            title={
                              item.isShiftOverridden
                                ? "Temporary shift override for this day (does not change permanent profile)"
                                : "Scheduled shift (change to override this day)"
                            }
                            className={`rounded-md border px-2 py-1 text-xs font-medium outline-none cursor-pointer transition ${
                              item.isShiftOverridden
                                ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
                                : "border-transparent bg-transparent text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:text-[#B4B4BE] dark:hover:border-white/15 dark:hover:bg-white/[0.06]"
                            }`}
                          >
                            <option className="bg-white text-slate-900 dark:bg-[#25252B] dark:text-[#ECECF0]" value="regular">
                              Regular (9–5)
                            </option>
                            <option className="bg-white text-slate-900 dark:bg-[#25252B] dark:text-[#ECECF0]" value="morning">
                              Morning (8–4)
                            </option>
                            <option className="bg-white text-slate-900 dark:bg-[#25252B] dark:text-[#ECECF0]" value="mid">
                              Mid (12–8)
                            </option>
                            {(emp.shiftPreset === "custom" || item.effectiveShiftPreset === "custom") && (
                              <option className="bg-white text-slate-900 dark:bg-[#25252B] dark:text-[#ECECF0]" value="custom">
                                Custom
                              </option>
                            )}
                          </select>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-[#B4B4BE]">
                            {normalizeShiftPreset(item.effectiveShiftPreset || emp.shiftPreset || "regular")}
                          </span>
                        )}
                      </td>
                      <td className={TD}><Badge issue={issue} /></td>
                      <td className={`${TD} font-mono text-slate-600 dark:text-[#B4B4BE]`}>
                        {item.timeIn || "—"} / {item.lunchOut || "—"} / {item.lunchIn || "—"} / {item.timeOut || "—"}
                      </td>
                      <td className="px-1 py-2">
                        <select
                          value={item.daysCredited}
                          onChange={(e) => onDaysCredited(item.date, Number(e.target.value), item.daysCredited)}
                          className={`${FLAT} cursor-pointer appearance-none text-center font-mono`}
                        >
                          <option className="bg-white dark:bg-[#25252B]" value={1}>1.0</option>
                          <option className="bg-white dark:bg-[#25252B]" value={0.5}>0.5</option>
                          <option className="bg-white dark:bg-[#25252B]" value={0}>0</option>
                        </select>
                        {pendingDays && (
                          <div className="text-[10px] font-mono text-amber-600 dark:text-amber-400 text-center">
                            Req: {pendingDays.proposed_value}
                          </div>
                        )}
                      </td>
                      <td className="px-1 py-2">
                        {(() => {
                          const lateKey = `late_${item.date}`;
                          const commitLate = () => {
                            if (localInputs[lateKey] === undefined) return;
                            const parsed = Math.max(0, Number(localInputs[lateKey]) || 0);
                            clearLocalVal(lateKey);
                            if (parsed !== Number(item.finalLateUt)) {
                              onLateUt(item.date, parsed, item.finalLateUt);
                            }
                          };
                          return (
                            <input
                              type="number"
                              step="0.25"
                              min="0"
                              value={getLocalVal(lateKey, item.finalLateUt)}
                              onChange={(e) => setLocalVal(lateKey, e.target.value)}
                              onBlur={commitLate}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.currentTarget.blur();
                                }
                              }}
                              className={`${FLAT} w-16 text-center font-mono ${
                                item.finalLateUt > 0 ? "font-semibold text-amber-600 dark:text-[#F5CB78]" : "text-slate-400 dark:text-[#8A8A96]"
                              }`}
                            />
                          );
                        })()}
                        {pendingLate && (
                          <div className="text-[10px] font-mono text-amber-600 dark:text-amber-400 text-center">
                            Req: {pendingLate.proposed_value}h
                          </div>
                        )}
                      </td>
                      <td className={`${TD} font-mono ${item.biometricOtHours > 0 ? "font-semibold" : "text-slate-400 dark:text-[#8A8A96]"}`}>
                        {item.biometricOtHours}h
                      </td>
                      <td className={`${TD} font-mono ${item.formApprovedOtHours > 0 ? "font-semibold" : "text-slate-400 dark:text-[#8A8A96]"}`}>
                        <div>{item.formApprovedOtHours}h</div>
                        {Array.isArray(item.otTiers) && item.otTiers.length > 1 && (
                          <div className="text-[10px] font-normal text-blue-600 dark:text-blue-400 leading-tight mt-0.5">
                            {formatOtTiersCompact(item.otTiers)}
                          </div>
                        )}
                      </td>
                      <td className={`${TD} text-center`}>
                        {hasOt ? (
                          (() => {
                            const baseTiers: OtTier[] =
                              Array.isArray(item.otTiers) && item.otTiers.length > 0
                                ? item.otTiers
                                : [
                                    {
                                      hours: Number(item.inputHours) || 0,
                                      multiplier: Number(item.otMultiplier) || 1.25,
                                    },
                                  ];

                            const readLiveTiers = (): OtTier[] =>
                              baseTiers.map((t, idx) => {
                                const hKey = `othrs_${item.date}_${idx}`;
                                const mKey = `otmult_${item.date}_${idx}`;
                                const hrs =
                                  localInputs[hKey] !== undefined
                                    ? Math.max(0, Number(localInputs[hKey]) || 0)
                                    : Number(t.hours) || 0;
                                const mult =
                                  localInputs[mKey] !== undefined
                                    ? Math.max(0, Number(localInputs[mKey]) || 0)
                                    : Number(t.multiplier) || 1.25;
                                return { ...t, hours: hrs, multiplier: mult };
                              });

                            const clearRowLocalKeys = () => {
                              baseTiers.forEach((_t, idx) => {
                                clearLocalVal(`othrs_${item.date}_${idx}`);
                                clearLocalVal(`otmult_${item.date}_${idx}`);
                              });
                            };

                            const currentValObj = {
                              status: item.otStatus,
                              hours: Number(item.inputHours) || 0,
                              multiplier: Number(item.otMultiplier) || 1.25,
                              tiers: baseTiers,
                            };

                            const commitTiers = (
                              nextStatus: any,
                              nextTiers: OtTier[]
                            ) => {
                              const totalHrs = nextTiers.reduce(
                                (s, t) => s + (Number(t.hours) || 0),
                                0
                              );
                              const firstMult =
                                Number(nextTiers[0]?.multiplier) || 1.25;
                              onDecision(
                                item.date,
                                nextStatus,
                                totalHrs,
                                firstMult,
                                currentValObj,
                                nextTiers
                              );
                            };

                            const suggestSecondMultiplier = (firstMult: number) => {
                              if (Math.abs(firstMult - 1.3) < 0.01) return 1.69;
                              if (Math.abs(firstMult - 2.0) < 0.01) return 2.6;
                              if (Math.abs(firstMult - 1.25) < 0.01) return 1.375;
                              return 1.69;
                            };

                            return (
                              <div className="inline-flex flex-col items-center gap-1.5">
                                <div className="inline-flex items-start justify-center gap-2">
                                  <div className="flex flex-col gap-1">
                                    {baseTiers.map((tier, idx) => {
                                      const hKey = `othrs_${item.date}_${idx}`;
                                      const mKey = `otmult_${item.date}_${idx}`;
                                      const commitSingleField = () => {
                                        if (
                                          localInputs[hKey] === undefined &&
                                          localInputs[mKey] === undefined
                                        ) {
                                          return;
                                        }
                                        const live = readLiveTiers();
                                        clearLocalVal(hKey);
                                        clearLocalVal(mKey);
                                        const changed =
                                          live[idx].hours !== (Number(tier.hours) || 0) ||
                                          live[idx].multiplier !== (Number(tier.multiplier) || 1.25);
                                        if (changed) {
                                          commitTiers(item.otStatus, live);
                                        }
                                      };

                                      return (
                                        <div
                                          key={idx}
                                          className="inline-flex items-center gap-1.5"
                                        >
                                          <input
                                            type="number"
                                            step="0.5"
                                            min="0"
                                            value={getLocalVal(hKey, tier.hours)}
                                            onChange={(e) =>
                                              setLocalVal(hKey, e.target.value)
                                            }
                                            onBlur={commitSingleField}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") {
                                                e.currentTarget.blur();
                                              }
                                            }}
                                            className={`${FLAT} w-14 text-center font-mono font-semibold`}
                                          />
                                          <span className="-ml-1 text-slate-400 dark:text-[#8A8A96]">
                                            h
                                          </span>
                                          {canEditMultiplier ? (
                                            <span
                                              className="inline-flex items-center font-mono text-slate-500 dark:text-[#B4B4BE]"
                                              title="OT multiplier"
                                            >
                                              ×
                                              <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                value={getLocalVal(mKey, tier.multiplier)}
                                                onChange={(e) =>
                                                  setLocalVal(mKey, e.target.value)
                                                }
                                                onBlur={commitSingleField}
                                                onKeyDown={(e) => {
                                                  if (e.key === "Enter") {
                                                    e.currentTarget.blur();
                                                  }
                                                }}
                                                className={`${FLAT} w-16 text-center font-mono`}
                                              />
                                            </span>
                                          ) : (
                                            <span
                                              className="font-mono text-slate-500 dark:text-[#B4B4BE]"
                                              title="OT multiplier"
                                            >
                                              ×{Number(tier.multiplier)}
                                            </span>
                                          )}
                                          {canEditMultiplier && baseTiers.length > 1 && (
                                            <button
                                              type="button"
                                              title="Remove OT tier"
                                              onClick={() => {
                                                const live = readLiveTiers().filter(
                                                  (_x, i) => i !== idx
                                                );
                                                clearRowLocalKeys();
                                                commitTiers(item.otStatus, live);
                                              }}
                                              className="text-xs font-bold text-rose-500 hover:text-rose-700 px-1 cursor-pointer"
                                            >
                                              ×
                                            </button>
                                          )}
                                          {canEditMultiplier && idx === baseTiers.length - 1 && (
                                            <button
                                              type="button"
                                              title="Add split OT rate tier"
                                              onClick={() => {
                                                const live = readLiveTiers();
                                                const nextMult = suggestSecondMultiplier(
                                                  Number(live[0]?.multiplier) || 1.25
                                                );
                                                clearRowLocalKeys();
                                                commitTiers(item.otStatus, [
                                                  ...live,
                                                  { hours: 1, multiplier: nextMult },
                                                ]);
                                              }}
                                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/15 dark:hover:text-blue-400 transition cursor-pointer"
                                            >
                                              <Plus className="h-3.5 w-3.5" />
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>

                                  <div className="inline-flex items-center gap-1.5 pt-0.5">
                                    <button
                                      onClick={() => {
                                        const live = readLiveTiers();
                                        clearRowLocalKeys();
                                        commitTiers(
                                          item.otStatus === "approved"
                                            ? "pending"
                                            : "approved",
                                          live
                                        );
                                      }}
                                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                        item.otStatus === "approved"
                                          ? "bg-emerald-600 text-white dark:bg-[#34C48B] dark:text-black"
                                          : BTN_IDLE
                                      }`}
                                    >
                                      Approve
                                    </button>
                                    <button
                                      onClick={() => {
                                        const live = readLiveTiers();
                                        clearRowLocalKeys();
                                        commitTiers(
                                          item.otStatus === "rejected"
                                            ? "pending"
                                            : "rejected",
                                          live
                                        );
                                      }}
                                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                        item.otStatus === "rejected"
                                          ? "border border-rose-300 bg-rose-50 text-rose-700 dark:border-[#F26B6B]/60 dark:bg-[#F26B6B]/20 dark:text-[#F7A1A1]"
                                          : BTN_IDLE
                                      }`}
                                    >
                                      Reject
                                    </button>
                                  </div>
                                </div>
                                {pendingOt && (
                                  <div className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                                    Pending Req: {pendingOt.proposed_value?.status} (
                                    {Array.isArray(pendingOt.proposed_value?.tiers) &&
                                    pendingOt.proposed_value.tiers.length > 0
                                      ? formatOtTiersCompact(
                                          pendingOt.proposed_value.tiers
                                        )
                                      : `${pendingOt.proposed_value?.hours}h × ${pendingOt.proposed_value?.multiplier}`}
                                    )
                                  </div>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          <span className="text-slate-400 dark:text-[#8A8A96]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <aside className="shrink-0 border-t border-slate-200 dark:border-white/10 p-5 xl:w-[340px] xl:overflow-y-auto xl:border-l xl:border-t-0">
            <PayslipPanel 
              emp={emp} 
              payroll={payroll} 
              dateRange={dateRange}
              isSuperAdmin={isSuperAdmin}
              pendingExtras={empPending}
              onOpen={onOpenPayslip} 
              onAddDeduction={onAddDeduction} 
              onRemoveDeduction={onRemoveDeduction} 
              onAddEarning={onAddEarning} 
              onRemoveEarning={onRemoveEarning} 
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
