"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellRing,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  Plus,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import SelectMenu from "@/components/ui/SelectMenu";
import { useToast } from "@/components/ui/ToastProvider";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import EmployeeProfileDrawer from "./EmployeeProfileDrawer";
import OnboardingDocsModal from "./OnboardingDocsModal";
import PayrollDefaultsModal from "./PayrollDefaultsModal";
import {
  BANK_OPTIONS,
  DEFAULT_PORTAL_SETTINGS,
  type PortalPayrollSettings,
} from "@/lib/portal-settings";
import {
  DAY_SHORT_LABELS,
  SHIFT_PRESETS,
  WEEKDAY_ORDER_MON_FIRST,
  createDefaultWeeklyMap,
  normalizeShiftPreset,
  scheduleToWeeklyMap,
  weeklyMapToSchedulePayload,
  type DayShiftOverrides,
  type ShiftPreset,
  type WeeklyDayShift,
  type WeeklyScheduleMap,
} from "@/lib/shift-schedules";
import {
  formatMilestoneCountdown,
  type ProbationMilestoneInfo,
} from "@/lib/employee-milestones";

interface AbsenceTotals {
  approved: number;
  unfiled: number;
  total: number;
}

interface ApprovedAbsenceDetail {
  start_date: string;
  end_date: string;
  days: number;
  reason_category: string;
  is_paid: boolean;
}

interface UnfiledAbsenceDetail {
  date: string;
  pay_period: string;
}

interface EmployeeDirectoryRow {
  id: string;
  biometric_id: number;
  employee_name: string;
  username: string;
  department: string | null;
  hire_date: string | null;
  regular_employee: "Yes" | "No";
  is_active?: boolean;
  deactivated_at?: string | null;
  deactivation_reason?: string | null;
  probation_3m_reviewed_at?: string | null;
  probation_milestone?: ProbationMilestoneInfo | null;
  sss_number?: string | null;
  philhealth_number?: string | null;
  tin_number?: string | null;
  pagibig_number?: string | null;
  bank_name?: string | null;
  bank_account_number?: string | null;
  missing_gov_ids?: string[];
  onboarding_pending?: string[];
  daily_rate: number;
  hourly_rate: number;
  sss_contribution: number;
  philhealth_contribution: number;
  pagibig_contribution: number;
  withholding_tax: number;
  shift_preset?: ShiftPreset;
  shift_start?: string;
  shift_end?: string;
  lunch_start?: string;
  lunch_end?: string;
  rest_days?: number[];
  day_shift_overrides?: DayShiftOverrides;
  absences_month?: AbsenceTotals;
  absences_year?: AbsenceTotals;
  absence_approved_details?: ApprovedAbsenceDetail[];
  absence_unfiled_details?: UnfiledAbsenceDetail[];
  memo_count?: number;
  unacknowledged_memos?: number;
  latest_offense?: string | null;
}

const INPUT_CLASS =
  "w-full h-12 sm:h-10 rounded-lg border border-slate-300 bg-white px-3.5 sm:px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-blue-500 transition";

const DEPARTMENTS = ["Production", "Housekeeping", "Maintenance"] as const;

const MISSING_REQUIREMENT_OPTIONS = [
  { id: "sss", label: "SSS Number", group: "Gov IDs" },
  { id: "philhealth", label: "PhilHealth Number", group: "Gov IDs" },
  { id: "pagibig", label: "Pag-IBIG Number", group: "Gov IDs" },
  { id: "tin", label: "TIN Number", group: "Gov IDs" },
  { id: "bank", label: "Bank Account Number", group: "Payroll" },
  { id: "nda", label: "NDA Signature", group: "Onboarding" },
  { id: "handbook", label: "RIS Handbook Signature", group: "Onboarding" },
  { id: "info_form", label: "Employee Info Form", group: "Onboarding" },
  { id: "orientation", label: "Orientation", group: "Onboarding" },
  { id: "ppe", label: "PPE Confirmation", group: "Onboarding" },
] as const;

function employeeIsMissingReq(emp: EmployeeDirectoryRow, reqId: string): boolean {
  const pending = (emp.onboarding_pending || []).map((s) => s.toLowerCase());
  switch (reqId) {
    case "sss":
      return !(emp.sss_number || "").trim();
    case "philhealth":
      return !(emp.philhealth_number || "").trim();
    case "pagibig":
      return !(emp.pagibig_number || "").trim();
    case "tin":
      return !(emp.tin_number || "").trim();
    case "bank":
      return !(emp.bank_account_number || "").trim();
    case "nda":
      return pending.some((p) => p.includes("nda"));
    case "handbook":
      return pending.some((p) => p.includes("handbook"));
    case "info_form":
      return pending.some((p) => p.includes("info form"));
    case "orientation":
      return pending.some((p) => p.includes("orientation"));
    case "ppe":
      return pending.some((p) => p.includes("ppe"));
    default:
      return false;
  }
}

function generateUsernameFromName(fullName: string): string {
  const parts = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return `${parts[0][0]}${parts[parts.length - 1]}`;
}

const WEEKLY_DAY_OPTIONS: Array<{ value: WeeklyDayShift; label: string }> = [
  ...SHIFT_PRESETS.map((p) => ({
    value: p.id as WeeklyDayShift,
    label: p.shortLabel,
  })),
  { value: "rest", label: "Rest Day" },
];

function WeeklyScheduleEditor({
  weekly,
  onChangeWeekly,
  customStart,
  customEnd,
  customLunchStart,
  customLunchEnd,
  onChangeCustom,
}: {
  weekly: WeeklyScheduleMap;
  onChangeWeekly: (next: WeeklyScheduleMap) => void;
  customStart: string;
  customEnd: string;
  customLunchStart: string;
  customLunchEnd: string;
  onChangeCustom: (
    field: "shift_start" | "shift_end" | "lunch_start" | "lunch_end",
    value: string
  ) => void;
}) {
  const hasCustom = WEEKDAY_ORDER_MON_FIRST.some((d) => weekly[d] === "custom");

  const applyToWorkdays = (preset: ShiftPreset) => {
    const hasAnyWorkday = WEEKDAY_ORDER_MON_FIRST.some((d) => weekly[d] !== "rest");
    const next: WeeklyScheduleMap = { ...weekly };
    for (const d of WEEKDAY_ORDER_MON_FIRST) {
      if (hasAnyWorkday) {
        if (next[d] !== "rest") next[d] = preset;
      } else {
        // If every day was rest, apply to Mon-Sat and keep Sun as rest
        next[d] = d === 0 ? "rest" : preset;
      }
    }
    onChangeWeekly(next);
  };

  return (
    <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
          Weekly Schedule (Mon – Sun)
        </p>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-slate-400 dark:text-neutral-500 mr-0.5">
            Fill workdays:
          </span>
          {(["regular", "morning", "mid", "custom"] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyToWorkdays(preset)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 hover:border-slate-300 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 transition cursor-pointer"
            >
              {preset === "regular"
                ? "Regular"
                : preset === "morning"
                  ? "Morning"
                  : preset === "mid"
                    ? "Mid"
                    : "Custom"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {WEEKDAY_ORDER_MON_FIRST.map((dayIdx) => {
          const val = weekly[dayIdx] ?? "regular";
          const isRest = val === "rest";
          return (
            <div
              key={dayIdx}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                isRest
                  ? "border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-neutral-800/40"
                  : "border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900/60"
              }`}
            >
              <span
                className={`w-9 shrink-0 text-xs font-semibold ${
                  isRest
                    ? "text-slate-400 dark:text-neutral-500"
                    : "text-slate-700 dark:text-neutral-200"
                }`}
              >
                {DAY_SHORT_LABELS[dayIdx]}
              </span>
              <div className="flex-1 min-w-0">
                <SelectMenu
                  ariaLabel={`${DAY_SHORT_LABELS[dayIdx]} shift`}
                  compact
                  value={val}
                  onChange={(v) =>
                    onChangeWeekly({ ...weekly, [dayIdx]: v as WeeklyDayShift })
                  }
                  options={WEEKLY_DAY_OPTIONS}
                />
              </div>
            </div>
          );
        })}
      </div>

      {hasCustom && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-500/30 dark:bg-blue-500/10">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-neutral-300 mb-1">
              Custom Start *
            </label>
            <input
              type="time"
              value={customStart}
              onChange={(e) => onChangeCustom("shift_start", e.target.value)}
              required
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-neutral-300 mb-1">
              Custom End *
            </label>
            <input
              type="time"
              value={customEnd}
              onChange={(e) => onChangeCustom("shift_end", e.target.value)}
              required
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-neutral-300 mb-1">
              Lunch Start *
            </label>
            <input
              type="time"
              value={customLunchStart}
              onChange={(e) => onChangeCustom("lunch_start", e.target.value)}
              required
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-neutral-300 mb-1">
              Lunch End *
            </label>
            <input
              type="time"
              value={customLunchEnd}
              onChange={(e) => onChangeCustom("lunch_end", e.target.value)}
              required
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminEmployeesPage() {
  const router = useRouter();
  const toast = useToast();
  const [employees, setEmployees] = useState<EmployeeDirectoryRow[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [portalSettings, setPortalSettings] = useState<PortalPayrollSettings>(
    DEFAULT_PORTAL_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "Regular" | "Probation" | "PendingOnboarding" | "Inactive"
  >("ALL");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [shiftFilter, setShiftFilter] = useState<string>("ALL");
  const [missingReqFilters, setMissingReqFilters] = useState<string[]>([]);
  const [missingReqMenuOpen, setMissingReqMenuOpen] = useState(false);
  const missingReqMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!missingReqMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        missingReqMenuRef.current &&
        !missingReqMenuRef.current.contains(e.target as Node)
      ) {
        setMissingReqMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [missingReqMenuOpen]);

  const toggleMissingReqFilter = (reqId: string) => {
    setMissingReqFilters((prev) =>
      prev.includes(reqId) ? prev.filter((x) => x !== reqId) : [...prev, reqId]
    );
  };
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [drawerInitialTab, setDrawerInitialTab] = useState<
    "overview" | "attendance" | "memos" | "onboarding"
  >("overview");
  const [showOnboardingDocsModal, setShowOnboardingDocsModal] = useState(false);
  const [showPayrollDefaultsModal, setShowPayrollDefaultsModal] = useState(false);
  const [remindingPending, setRemindingPending] = useState(false);

  // Add New Employee Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState("");
  const [biometricId, setBiometricId] = useState("");
  const [username, setUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [department, setDepartment] = useState("Production");
  const [hireDate, setHireDate] = useState("");
  const [regularEmployee, setRegularEmployee] = useState<"No" | "Yes">("No");
  const [dailyRate, setDailyRate] = useState("610");
  const [sss, setSss] = useState("0");
  const [philhealth, setPhilhealth] = useState("0");
  const [pagibig, setPagibig] = useState("0");
  const [tax, setTax] = useState("0");
  const [sssNumber, setSssNumber] = useState("");
  const [philhealthNumber, setPhilhealthNumber] = useState("");
  const [tinNumber, setTinNumber] = useState("");
  const [pagibigNumber, setPagibigNumber] = useState("");
  const [bankName, setBankName] = useState("Cash");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleMap>(() =>
    createDefaultWeeklyMap("regular", [0])
  );
  const [shiftStart, setShiftStart] = useState("09:00");
  const [shiftEnd, setShiftEnd] = useState("17:00");
  const [lunchStart, setLunchStart] = useState("12:00");
  const [lunchEnd, setLunchEnd] = useState("12:45");
  const [savingAdd, setSavingAdd] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Quick Edit Modal
  const [editing, setEditing] = useState<EmployeeDirectoryRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editBioId, setEditBioId] = useState("");
  const [editDept, setEditDept] = useState("");
  const [editHireDate, setEditHireDate] = useState("");
  const [editRegular, setEditRegular] = useState<"No" | "Yes">("No");
  const [editDailyRate, setEditDailyRate] = useState("");
  const [editSss, setEditSss] = useState("0");
  const [editPhilhealth, setEditPhilhealth] = useState("0");
  const [editPagibig, setEditPagibig] = useState("0");
  const [editTax, setEditTax] = useState("0");
  const [editSssNumber, setEditSssNumber] = useState("");
  const [editPhilhealthNumber, setEditPhilhealthNumber] = useState("");
  const [editTinNumber, setEditTinNumber] = useState("");
  const [editPagibigNumber, setEditPagibigNumber] = useState("");
  const [editBankName, setEditBankName] = useState("BPI");
  const [editBankAccountNumber, setEditBankAccountNumber] = useState("");
  const [editWeeklySchedule, setEditWeeklySchedule] = useState<WeeklyScheduleMap>(
    () => createDefaultWeeklyMap("regular", [0])
  );
  const [editShiftStart, setEditShiftStart] = useState("09:00");
  const [editShiftEnd, setEditShiftEnd] = useState("17:00");
  const [editLunchStart, setEditLunchStart] = useState("12:00");
  const [editLunchEnd, setEditLunchEnd] = useState("12:45");
  const [editNewPassword, setEditNewPassword] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const selectedProfile = useMemo(
    () => employees.find((e) => e.id === selectedProfileId) || null,
    [employees, selectedProfileId]
  );

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.is_active !== false),
    [employees]
  );
  const inactiveCount = employees.length - activeEmployees.length;
  const regularCount = useMemo(
    () => activeEmployees.filter((e) => e.regular_employee === "Yes").length,
    [activeEmployees]
  );
  const probationCount = activeEmployees.length - regularCount;
  const pendingOnboardingCount = useMemo(
    () =>
      activeEmployees.filter((e) => (e.onboarding_pending?.length ?? 0) > 0)
        .length,
    [activeEmployees]
  );

  const departmentFilterOptions = useMemo(() => {
    const known = new Set<string>(DEPARTMENTS);
    employees.forEach((e) => {
      const d = (e.department || "").trim();
      if (d) known.add(d);
    });
    return [
      { value: "ALL", label: "All Departments" },
      ...Array.from(known)
        .sort((a, b) => a.localeCompare(b))
        .map((d) => ({ value: d, label: d })),
    ];
  }, [employees]);

  const closeAddModal = useCallback(() => {
    if (savingAdd) return;
    if (fullName.trim() && !window.confirm("Discard new employee form?")) return;
    setShowAddModal(false);
  }, [savingAdd, fullName]);

  const closeEditModal = useCallback(() => {
    if (savingEdit) return;
    setEditing(null);
  }, [savingEdit]);

  useModalBehavior(showAddModal, closeAddModal, { disabled: savingAdd });
  useModalBehavior(Boolean(editing), closeEditModal, { disabled: savingEdit });

  const loadEmployees = useCallback(async () => {
    try {
      const res = await fetch("/api/employees", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (res.status === 403) {
        router.replace("/portal");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load employees.");
      setEmployees(data.employees || []);
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      if (data.portalSettings) setPortalSettings(data.portalSettings);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load employees.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((e) => {
      const isActive = e.is_active !== false;
      if (statusFilter === "Inactive") {
        if (isActive) return false;
      } else {
        if (!isActive) return false;
        if (statusFilter === "Regular" && e.regular_employee !== "Yes") return false;
        if (statusFilter === "Probation" && e.regular_employee === "Yes") return false;
        if (
          statusFilter === "PendingOnboarding" &&
          (e.onboarding_pending?.length ?? 0) === 0
        ) {
          return false;
        }
      }
      if (
        deptFilter !== "ALL" &&
        (e.department || "").trim().toLowerCase() !== deptFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        shiftFilter !== "ALL" &&
        normalizeShiftPreset(e.shift_preset) !== shiftFilter
      ) {
        return false;
      }
      if (
        missingReqFilters.length > 0 &&
        !missingReqFilters.some((reqId) => employeeIsMissingReq(e, reqId))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        e.employee_name.toLowerCase().includes(q) ||
        String(e.biometric_id).includes(q) ||
        e.username.toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, statusFilter, deptFilter, shiftFilter, missingReqFilters]);

  const computedHourlyAdd = useMemo(() => {
    const d = Number(dailyRate);
    if (!Number.isFinite(d) || d <= 0) return "0.00";
    return (Math.round(((d / 8) + Number.EPSILON) * 100) / 100).toFixed(2);
  }, [dailyRate]);

  const computedHourlyEdit = useMemo(() => {
    const d = Number(editDailyRate);
    if (!Number.isFinite(d) || d <= 0) return "0.00";
    return (Math.round(((d / 8) + Number.EPSILON) * 100) / 100).toFixed(2);
  }, [editDailyRate]);

  const resetAddForm = () => {
    setFullName("");
    setBiometricId("");
    setUsername("");
    setUsernameEdited(false);
    setPassword("");
    setShowPassword(false);
    setDepartment("Production");
    setHireDate("");
    setRegularEmployee("No");
    setDailyRate("610");
    setSss("0");
    setPhilhealth("0");
    setPagibig("0");
    setTax("0");
    setSssNumber("");
    setPhilhealthNumber("");
    setTinNumber("");
    setPagibigNumber("");
    setBankName("Cash");
    setBankAccountNumber("");
    setWeeklySchedule(createDefaultWeeklyMap("regular", [0]));
    setShiftStart("09:00");
    setShiftEnd("17:00");
    setLunchStart("12:00");
    setLunchEnd("12:45");
    setAddError(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdd(true);
    setAddError(null);
    try {
      const schedPayload = weeklyMapToSchedulePayload(weeklySchedule, {
        shift_start: shiftStart,
        shift_end: shiftEnd,
        lunch_start: lunchStart,
        lunch_end: lunchEnd,
      });
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_name: fullName.trim(),
          biometric_id: Number(biometricId),
          username: username.trim().toLowerCase(),
          password,
          department: department.trim() || null,
          hire_date: hireDate || null,
          regular_employee: regularEmployee,
          daily_rate: Number(dailyRate),
          sss_contribution: Number(sss || 0),
          philhealth_contribution: Number(philhealth || 0),
          pagibig_contribution: Number(pagibig || 0),
          withholding_tax: Number(tax || 0),
          sss_number: sssNumber.trim() || null,
          philhealth_number: philhealthNumber.trim() || null,
          tin_number: tinNumber.trim() || null,
          pagibig_number: pagibigNumber.trim() || null,
          bank_name: bankName.trim() || null,
          bank_account_number:
            bankName === "Cash" ? null : bankAccountNumber.trim() || null,
          ...schedPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to onboard employee.");

      setShowAddModal(false);
      toast.success(`Added ${fullName.trim()} to employee directory.`);
      resetAddForm();
      await loadEmployees();
    } catch (err: unknown) {
      setAddError(
        err instanceof Error ? err.message : "Failed to onboard employee."
      );
    } finally {
      setSavingAdd(false);
    }
  };

  const openEditModal = (emp: EmployeeDirectoryRow) => {
    setEditing(emp);
    setEditName(emp.employee_name);
    setEditBioId(String(emp.biometric_id));
    setEditDept(emp.department || "");
    setEditHireDate(emp.hire_date || "");
    setEditRegular(emp.regular_employee);
    setEditDailyRate(String(emp.daily_rate));
    setEditSss(String(emp.sss_contribution));
    setEditPhilhealth(String(emp.philhealth_contribution));
    setEditPagibig(String(emp.pagibig_contribution));
    setEditTax(String(emp.withholding_tax));
    setEditSssNumber(emp.sss_number || "");
    setEditPhilhealthNumber(emp.philhealth_number || "");
    setEditTinNumber(emp.tin_number || "");
    setEditPagibigNumber(emp.pagibig_number || "");
    setEditBankName(emp.bank_name || (emp.bank_account_number ? "BPI" : "Cash"));
    setEditBankAccountNumber(emp.bank_account_number || "");
    setEditWeeklySchedule(
      scheduleToWeeklyMap({
        shift_preset: emp.shift_preset || "regular",
        rest_days: emp.rest_days || [0],
        day_shift_overrides: emp.day_shift_overrides || {},
      })
    );
    setEditShiftStart(emp.shift_start || "09:00");
    setEditShiftEnd(emp.shift_end || "17:00");
    setEditLunchStart(emp.lunch_start || "12:00");
    setEditLunchEnd(emp.lunch_end || "12:45");
    setEditNewPassword("");
    setEditError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const schedPayload = weeklyMapToSchedulePayload(editWeeklySchedule, {
        shift_start: editShiftStart,
        shift_end: editShiftEnd,
        lunch_start: editLunchStart,
        lunch_end: editLunchEnd,
      });
      const res = await fetch(`/api/employees/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_name: editName.trim(),
          biometric_id: Number(editBioId),
          department: editDept.trim() || null,
          hire_date: editHireDate || null,
          regular_employee: editRegular,
          daily_rate: Number(editDailyRate),
          sss_contribution: Number(editSss || 0),
          philhealth_contribution: Number(editPhilhealth || 0),
          pagibig_contribution: Number(editPagibig || 0),
          withholding_tax: Number(editTax || 0),
          sss_number: editSssNumber.trim() || null,
          philhealth_number: editPhilhealthNumber.trim() || null,
          tin_number: editTinNumber.trim() || null,
          pagibig_number: editPagibigNumber.trim() || null,
          bank_name: editBankName.trim() || null,
          bank_account_number:
            editBankName === "Cash"
              ? null
              : editBankAccountNumber.trim() || null,
          ...schedPayload,
          new_password: editNewPassword.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update employee.");

      setEditing(null);
      toast.success(`Saved profile for ${editName.trim()}.`);
      await loadEmployees();
    } catch (err: unknown) {
      setEditError(
        err instanceof Error ? err.message : "Failed to update employee."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemindAllPendingSignatures = async () => {
    if (remindingPending) return;
    setRemindingPending(true);
    try {
      const res = await fetch("/api/cron/signature-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send reminders.");
      if (Number(data.employeesReminded || 0) === 0) {
        toast.info("No employees have pending signatures.");
      } else {
        toast.success(
          `Sent signature reminders to ${data.employeesReminded} employee${data.employeesReminded === 1 ? "" : "s"}.`
        );
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send reminders.");
    } finally {
      setRemindingPending(false);
    }
  };

  const handleExportEmployeeList = () => {
    if (filteredEmployees.length === 0) {
      toast.error("No employees to export.");
      return;
    }

    const csvEscape = (val: string) => {
      const s = String(val ?? "");
      if (/[",\r\n]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const sorted = [...filteredEmployees].sort((a, b) =>
      a.employee_name.localeCompare(b.employee_name)
    );

    const rows = [
      ["Employee Name", "Department"],
      ...sorted.map((emp) => [emp.employee_name, emp.department || ""]),
    ];

    const csv = "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const today = new Date().toISOString().slice(0, 10);
    const a = document.createElement("a");
    a.href = url;
    a.download = `employee-list-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sorted.length} employee${sorted.length === 1 ? "" : "s"}.`);
  };

  return (
    <PortalShell activeApp="employees" defaultRole="admin" fullWidth>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Employees &amp; Onboarding
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              Onboard new hires with instant portal logins and manage employee rates &amp; details.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRemindAllPendingSignatures}
              disabled={loading || remindingPending}
              className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs sm:text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-45 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 transition cursor-pointer"
              title="Send a reminder to all employees with unsigned Memos, NDA/Handbook, or PPE receipts"
            >
              <BellRing className="h-4 w-4" />
              <span>{remindingPending ? "Sending…" : "Remind Pending"}</span>
            </button>
            <button
              type="button"
              onClick={handleExportEmployeeList}
              disabled={loading || filteredEmployees.length === 0}
              className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-white/15 dark:bg-[#16161B] dark:text-neutral-200 dark:hover:bg-neutral-800 transition cursor-pointer"
              title="Download CSV (Column A: Employee Name, Column B: Department)"
            >
              <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Export List</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPayrollDefaultsModal(true)}
              className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#16161B] dark:text-neutral-200 dark:hover:bg-neutral-800 transition cursor-pointer"
            >
              <SlidersHorizontal className="h-4 w-4 text-slate-500 dark:text-neutral-400" />
              <span>Payroll Defaults</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOnboardingDocsModal(true)}
              className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#16161B] dark:text-neutral-200 dark:hover:bg-neutral-800 transition cursor-pointer"
            >
              <FileCheck2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Onboarding Docs</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetAddForm();
                setShowAddModal(true);
              }}
              className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Employee</span>
            </button>
          </div>
        </div>

        {/* Search, Department/Shift Filters & Status Chips */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, ID, username..."
                  className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                <div className="sm:w-44">
                  <SelectMenu
                    ariaLabel="Filter by department"
                    compact
                    value={deptFilter}
                    onChange={setDeptFilter}
                    options={departmentFilterOptions}
                  />
                </div>
                <div className="sm:w-44">
                  <SelectMenu
                    ariaLabel="Filter by shift"
                    compact
                    value={shiftFilter}
                    onChange={setShiftFilter}
                    options={[
                      { value: "ALL", label: "All Shifts" },
                      ...SHIFT_PRESETS.map((p) => ({
                        value: p.id,
                        label: p.shortLabel,
                      })),
                    ]}
                  />
                </div>
                <div className="relative col-span-2 sm:col-span-1" ref={missingReqMenuRef}>
                  <button
                    type="button"
                    onClick={() => setMissingReqMenuOpen((prev) => !prev)}
                    className={`inline-flex h-9 w-full sm:w-auto items-center justify-between gap-2 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer ${
                      missingReqFilters.length > 0
                        ? "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-300"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Filter className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {missingReqFilters.length > 0
                          ? `Missing Req (${missingReqFilters.length})`
                          : "Missing Requirements"}
                      </span>
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  </button>

                  {missingReqMenuOpen && (
                    <div className="absolute left-0 sm:left-auto sm:right-0 z-30 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-white/15 dark:bg-neutral-900 space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-white/10">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                          Filter Missing Items
                        </span>
                        {missingReqFilters.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMissingReqFilters([])}
                            className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                          >
                            Clear all
                          </button>
                        )}
                      </div>
                      <div className="max-h-64 overflow-y-auto space-y-1 pr-0.5">
                        {MISSING_REQUIREMENT_OPTIONS.map((opt) => {
                          const checked = missingReqFilters.includes(opt.id);
                          return (
                            <label
                              key={opt.id}
                              className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs cursor-pointer transition ${
                                checked
                                  ? "bg-amber-50 text-amber-900 font-semibold dark:bg-amber-500/15 dark:text-amber-200"
                                  : "text-slate-700 hover:bg-slate-50 dark:text-neutral-300 dark:hover:bg-white/5"
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleMissingReqFilter(opt.id)}
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                                />
                                <span>{opt.label}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-neutral-500">
                                {opt.group}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-neutral-400 shrink-0">
              <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>
                Showing <strong className="font-mono text-slate-900 dark:text-white">{filteredEmployees.length}</strong> of{" "}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {statusFilter === "Inactive" ? inactiveCount : activeEmployees.length}
                </strong>{" "}
                {statusFilter === "Inactive" ? "inactive" : "active"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "ALL", label: `Active (${activeEmployees.length})` },
                { id: "Regular", label: `Regular (${regularCount})` },
                { id: "Probation", label: `Probation (${probationCount})` },
                {
                  id: "PendingOnboarding",
                  label: `Pending Onboarding (${pendingOnboardingCount})`,
                },
                { id: "Inactive", label: `Inactive (${inactiveCount})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  statusFilter === chip.id
                    ? chip.id === "Inactive"
                      ? "bg-slate-800 text-white dark:bg-white dark:text-slate-900"
                      : "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {missingReqFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-white/10">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mr-0.5">
                Missing:
              </span>
              {missingReqFilters.map((reqId) => {
                const label =
                  MISSING_REQUIREMENT_OPTIONS.find((o) => o.id === reqId)?.label ||
                  reqId;
                return (
                  <button
                    key={reqId}
                    type="button"
                    onClick={() => toggleMissingReqFilter(reqId)}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                  >
                    <span>{label}</span>
                    <X className="h-3 w-3" />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setMissingReqFilters([])}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-neutral-400 dark:hover:text-white ml-1 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Clean Single-Row Employee List (Click any employee to open Profile Panel) */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
          {loading ? (
            <div className="p-14 text-center text-sm text-slate-500 dark:text-neutral-400">
              Loading employee directory…
            </div>
          ) : filteredEmployees.length === 0 ? (
            <div className="p-14 text-center text-sm text-slate-500 dark:text-neutral-400">
              No employees match your search.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {filteredEmployees.map((emp) => {
                const unackedMemos = emp.unacknowledged_memos ?? 0;
                const unfiledAbsences = emp.absences_year?.unfiled ?? 0;
                const missingGovIds = emp.missing_gov_ids || [];
                const pendingOnboarding = emp.onboarding_pending || [];
                const nonGovOnboardingCount = pendingOnboarding.filter(
                  (item) => !item.startsWith("No ")
                ).length;
                const milestone = emp.probation_milestone;
                const isSelected = selectedProfileId === emp.id;
                const initial = (emp.employee_name || "?").trim().charAt(0).toUpperCase();

                const hasBadges = Boolean(
                  milestone ||
                    missingGovIds.length > 0 ||
                    nonGovOnboardingCount > 0 ||
                    unackedMemos > 0 ||
                    unfiledAbsences > 0
                );

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setDrawerInitialTab(
                        statusFilter === "PendingOnboarding"
                          ? "onboarding"
                          : "overview"
                      );
                      setSelectedProfileId(emp.id);
                    }}
                    className={`w-full text-left px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 transition cursor-pointer ${
                      isSelected
                        ? "bg-blue-50/70 dark:bg-blue-500/10"
                        : "hover:bg-slate-50/90 dark:hover:bg-white/[0.03]"
                    }`}
                  >
                    {/* Line 1: Full Employee Name Priority */}
                    <div className="flex items-center justify-between gap-2 min-w-0 w-full sm:w-auto">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-8 w-8 rounded-full bg-slate-100 dark:bg-neutral-800 border border-slate-200 dark:border-white/10 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-neutral-200 shrink-0">
                          {initial}
                        </div>
                        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-sm text-slate-900 dark:text-white leading-snug">
                            {emp.employee_name}
                          </span>
                          <span className="font-mono text-xs text-slate-400 dark:text-neutral-500 shrink-0">
                            #{emp.biometric_id}
                          </span>
                          {emp.is_active === false && (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300 shrink-0">
                              Inactive
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0 sm:hidden" />
                    </div>

                    {/* Line 2 on mobile / Right side on desktop: Badges */}
                    <div
                      className={`${
                        hasBadges ? "flex" : "hidden sm:flex"
                      } flex-wrap items-center sm:justify-end gap-1.5 pl-11 sm:pl-0 shrink-0`}
                    >
                      {milestone && (
                        <span
                          title={`${milestone.label} (${milestone.dueDate})`}
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            milestone.isOverdue
                              ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                              : "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                          }`}
                        >
                          {milestone.stage === "6m_regularization"
                            ? "Regularization"
                            : "3-Mo Review"}{" "}
                          · {formatMilestoneCountdown(milestone.daysRemaining)}
                        </span>
                      )}
                      {missingGovIds.map((idLabel) => (
                        <span
                          key={idLabel}
                          title={`Missing ${idLabel} Number`}
                          className="hidden sm:inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300"
                        >
                          No {idLabel}
                        </span>
                      ))}
                      {missingGovIds.length > 0 && (
                        <span
                          title={`Missing: ${missingGovIds.join(", ")}`}
                          className="sm:hidden inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300"
                        >
                          {missingGovIds.length} Gov ID
                        </span>
                      )}
                      {nonGovOnboardingCount > 0 && (
                        <span
                          title={`Pending onboarding: ${pendingOnboarding.join(", ")}`}
                          className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                        >
                          {nonGovOnboardingCount} onboarding
                        </span>
                      )}
                      {unackedMemos > 0 && (
                        <span
                          title={`${unackedMemos} unacknowledged memo(s)`}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          <span>{unackedMemos}</span>
                        </span>
                      )}
                      {unfiledAbsences > 0 && (
                        <span
                          title={`${unfiledAbsences}d unfiled absence(s) this year`}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          <span className="font-mono">{unfiledAbsences}d</span>
                        </span>
                      )}
                      <ChevronRight className="hidden sm:block h-4 w-4 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Slide-in Employee Profile Panel */}
      <EmployeeProfileDrawer
        emp={selectedProfile}
        initialTab={drawerInitialTab}
        isSuperAdmin={isSuperAdmin}
        portalSettings={portalSettings}
        onClose={() => setSelectedProfileId(null)}
        onEdit={(emp) => openEditModal(emp)}
        onRefresh={loadEmployees}
      />

      {/* Modal: Add New Employee */}
      {showAddModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAddModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3 mb-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Onboard New Employee
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Creates their RIS Portal login and adds them to the directory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {addError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {addError}
              </div>
            )}

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFullName(val);
                    if (!usernameEdited) {
                      setUsername(generateUsernameFromName(val));
                    }
                  }}
                  placeholder="e.g. Juan Dela Cruz"
                  required
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Biometric ID <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={biometricId}
                    onChange={(e) => setBiometricId(e.target.value)}
                    placeholder="e.g. 125"
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Portal Username <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsernameEdited(true);
                      setUsername(e.target.value.toLowerCase());
                    }}
                    placeholder="e.g. jcruz"
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Initial Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      minLength={6}
                      required
                      className={`${INPUT_CLASS} font-mono pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Department
                  </label>
                  <SelectMenu
                    ariaLabel="Department"
                    placeholder="Select department…"
                    value={department}
                    onChange={setDepartment}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...DEPARTMENTS.map((d) => ({ value: d, label: d })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Hire Date
                  </label>
                  <input
                    type="date"
                    value={hireDate}
                    onChange={(e) => setHireDate(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Employment Status
                  </label>
                  <SelectMenu
                    ariaLabel="Employment status"
                    value={regularEmployee}
                    onChange={(v) => setRegularEmployee(v as "No" | "Yes")}
                    options={[
                      { value: "No", label: "Probationary" },
                      { value: "Yes", label: "Regular" },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Daily Rate (₱) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={dailyRate}
                    onChange={(e) => setDailyRate(e.target.value)}
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Hourly Rate (Auto: Daily ÷ 8)
                  </label>
                  <div className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 flex items-center font-mono text-sm font-semibold text-slate-700 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
                    ₱{computedHourlyAdd} / hr
                  </div>
                </div>
              </div>

              <WeeklyScheduleEditor
                weekly={weeklySchedule}
                onChangeWeekly={setWeeklySchedule}
                customStart={shiftStart}
                customEnd={shiftEnd}
                customLunchStart={lunchStart}
                customLunchEnd={lunchEnd}
                onChangeCustom={(field, val) => {
                  if (field === "shift_start") setShiftStart(val);
                  else if (field === "shift_end") setShiftEnd(val);
                  else if (field === "lunch_start") setLunchStart(val);
                  else setLunchEnd(val);
                }}
              />

              <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                <p className="text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-2">
                  Monthly Gov&apos;t Contributions (Optional)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      SSS
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sss}
                      onChange={(e) => setSss(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      PhilHealth
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={philhealth}
                      onChange={(e) => setPhilhealth(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Pag-IBIG
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={pagibig}
                      onChange={(e) => setPagibig(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Withholding Tax
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={tax}
                      onChange={(e) => setTax(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                <p className="text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-2">
                  Government ID Numbers (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      SSS Number
                    </label>
                    <input
                      type="text"
                      value={sssNumber}
                      onChange={(e) => setSssNumber(e.target.value)}
                      placeholder="e.g. 34-9432014-4"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      PhilHealth Number
                    </label>
                    <input
                      type="text"
                      value={philhealthNumber}
                      onChange={(e) => setPhilhealthNumber(e.target.value)}
                      placeholder="e.g. 08-026720580-2"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      TIN Number
                    </label>
                    <input
                      type="text"
                      value={tinNumber}
                      onChange={(e) => setTinNumber(e.target.value)}
                      placeholder="e.g. 379-080-974-000"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Pag-IBIG Number
                    </label>
                    <input
                      type="text"
                      value={pagibigNumber}
                      onChange={(e) => setPagibigNumber(e.target.value)}
                      placeholder="e.g. 1212-7358-4261"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                <p className="text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-2">
                  Bank Account (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Bank / Payout Method
                    </label>
                    <SelectMenu
                      ariaLabel="Bank / Payout Method"
                      value={bankName}
                      onChange={(val) => {
                        setBankName(val);
                        if (val === "Cash") setBankAccountNumber("");
                      }}
                      options={BANK_OPTIONS.map((b) => ({
                        value: b,
                        label: b,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={bankName === "Cash"}
                      value={bankAccountNumber}
                      onChange={(e) =>
                        setBankAccountNumber(e.target.value.replace(/[\s-]+/g, ""))
                      }
                      placeholder={
                        bankName === "Cash"
                          ? "Not needed for Cash"
                          : bankName === "BPI"
                            ? "10-digit BPI account"
                            : "Account number"
                      }
                      className={`${INPUT_CLASS} font-mono disabled:opacity-50`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdd}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 cursor-pointer disabled:opacity-50"
                >
                  {savingAdd ? "Creating…" : "Create Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Quick Edit Employee */}
      {editing && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditModal();
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3 mb-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Edit Employee
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                  Username: {editing.username || "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Biometric ID
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editBioId}
                    onChange={(e) => setEditBioId(e.target.value)}
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Department
                  </label>
                  <SelectMenu
                    ariaLabel="Department"
                    placeholder="Unassigned"
                    value={editDept}
                    onChange={setEditDept}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...DEPARTMENTS.map((d) => ({ value: d, label: d })),
                      ...(editDept &&
                      !(DEPARTMENTS as readonly string[]).includes(editDept)
                        ? [{ value: editDept, label: editDept }]
                        : []),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Employment Status
                  </label>
                  <SelectMenu
                    ariaLabel="Employment status"
                    value={editRegular}
                    onChange={(v) => setEditRegular(v as "No" | "Yes")}
                    options={[
                      { value: "No", label: "Probationary" },
                      { value: "Yes", label: "Regular" },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Hire Date
                  </label>
                  <input
                    type="date"
                    value={editHireDate}
                    onChange={(e) => setEditHireDate(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Daily Rate (₱)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editDailyRate}
                    onChange={(e) => setEditDailyRate(e.target.value)}
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Hourly Rate (Auto)
                  </label>
                  <div className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 flex items-center font-mono text-sm font-semibold text-slate-700 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
                    ₱{computedHourlyEdit} / hr
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    SSS
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editSss}
                    onChange={(e) => setEditSss(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    PhilHealth
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editPhilhealth}
                    onChange={(e) => setEditPhilhealth(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Pag-IBIG
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editPagibig}
                    onChange={(e) => setEditPagibig(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Withholding Tax
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editTax}
                    onChange={(e) => setEditTax(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                <p className="text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-2">
                  Government ID Numbers
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      SSS Number
                    </label>
                    <input
                      type="text"
                      value={editSssNumber}
                      onChange={(e) => setEditSssNumber(e.target.value)}
                      placeholder="e.g. 34-9432014-4"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      PhilHealth Number
                    </label>
                    <input
                      type="text"
                      value={editPhilhealthNumber}
                      onChange={(e) => setEditPhilhealthNumber(e.target.value)}
                      placeholder="e.g. 08-026720580-2"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      TIN Number
                    </label>
                    <input
                      type="text"
                      value={editTinNumber}
                      onChange={(e) => setEditTinNumber(e.target.value)}
                      placeholder="e.g. 379-080-974-000"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Pag-IBIG Number
                    </label>
                    <input
                      type="text"
                      value={editPagibigNumber}
                      onChange={(e) => setEditPagibigNumber(e.target.value)}
                      placeholder="e.g. 1212-7358-4261"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                <p className="text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-2">
                  Bank Account
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Bank / Payout Method
                    </label>
                    <SelectMenu
                      ariaLabel="Edit Bank / Payout Method"
                      value={editBankName}
                      onChange={(val) => {
                        setEditBankName(val);
                        if (val === "Cash") setEditBankAccountNumber("");
                      }}
                      options={BANK_OPTIONS.map((b) => ({
                        value: b,
                        label: b,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={editBankName === "Cash"}
                      value={editBankAccountNumber}
                      onChange={(e) =>
                        setEditBankAccountNumber(
                          e.target.value.replace(/[\s-]+/g, "")
                        )
                      }
                      placeholder={
                        editBankName === "Cash"
                          ? "Not needed for Cash"
                          : editBankName === "BPI"
                            ? "10-digit BPI account"
                            : "Account number"
                      }
                      className={`${INPUT_CLASS} font-mono disabled:opacity-50`}
                    />
                  </div>
                </div>
              </div>

              <WeeklyScheduleEditor
                weekly={editWeeklySchedule}
                onChangeWeekly={setEditWeeklySchedule}
                customStart={editShiftStart}
                customEnd={editShiftEnd}
                customLunchStart={editLunchStart}
                customLunchEnd={editLunchEnd}
                onChangeCustom={(field, val) => {
                  if (field === "shift_start") setEditShiftStart(val);
                  else if (field === "shift_end") setEditShiftEnd(val);
                  else if (field === "lunch_start") setEditLunchStart(val);
                  else setEditLunchEnd(val);
                }}
              />

              <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Reset Portal Password{" "}
                  <span className="font-normal text-slate-400">
                    (leave blank to keep current password)
                  </span>
                </label>
                <input
                  type="password"
                  value={editNewPassword}
                  onChange={(e) => setEditNewPassword(e.target.value)}
                  placeholder="Enter new password (min 6 chars)"
                  minLength={6}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OnboardingDocsModal
        open={showOnboardingDocsModal}
        onClose={() => setShowOnboardingDocsModal(false)}
      />

      <PayrollDefaultsModal
        open={showPayrollDefaultsModal}
        onClose={() => setShowPayrollDefaultsModal(false)}
        onSaved={(next) => setPortalSettings(next)}
      />
    </PortalShell>
  );
}
