"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarOff,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  FileText,
  FileWarning,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  User,
  UserX,
  X,
} from "lucide-react";
import {
  DAY_SHORT_LABELS,
  WEEKDAY_ORDER_MON_FIRST,
  formatRestDaysLabel,
  formatShiftShortLabel,
  formatTimeRange12h,
  getPresetDefaults,
  scheduleToWeeklyMap,
  type DayShiftOverrides,
  type ShiftPreset,
} from "@/lib/shift-schedules";
import {
  CHECKLIST_ITEM_DEFS,
  ONBOARDING_DOC_META,
  PPE_ITEM_TYPES,
  formatPhDateTime,
  type EmployeeOnboardingChecklistRecord,
  type OnboardingChecklistItemKey,
  type OnboardingDocKey,
  type OnboardingDocumentRecord,
  type OnboardingSignatureRecord,
  type PpeIssuanceRow,
  type PpeItemType,
} from "@/lib/onboarding-types";
import SelectMenu from "@/components/ui/SelectMenu";
import {
  formatMilestoneCountdown,
  type ProbationMilestoneInfo,
} from "@/lib/employee-milestones";
import {
  DEFAULT_PORTAL_SETTINGS,
  GOV_ID_FIELDS,
  type PortalPayrollSettings,
} from "@/lib/portal-settings";
import type { MemoRecord } from "@/lib/memo-types";
import type { AuditLogRecord } from "@/lib/audit-logger";
import MemoLetterheadModal from "@/components/portal/MemoLetterheadModal";
import OnboardingCertificateModal from "@/components/portal/OnboardingCertificateModal";
import MilestoneActionModal, {
  type MilestoneActionTarget,
} from "@/components/portal/MilestoneActionModal";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

export interface EmployeeProfileData {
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
  absences_month?: { approved: number; unfiled: number; total: number };
  absences_year?: { approved: number; unfiled: number; total: number };
  absence_approved_details?: Array<{
    start_date: string;
    end_date: string;
    days: number;
    reason_category: string;
    is_paid: boolean;
  }>;
  absence_unfiled_details?: Array<{
    date: string;
    pay_period: string;
  }>;
  memo_count?: number;
  unacknowledged_memos?: number;
  latest_offense?: string | null;
}

interface EmployeeProfileDrawerProps {
  emp: EmployeeProfileData | null;
  initialTab?: "overview" | "attendance" | "memos" | "onboarding";
  isSuperAdmin?: boolean;
  portalSettings?: PortalPayrollSettings;
  onClose: () => void;
  onEdit: (emp: EmployeeProfileData) => void;
  onRefresh?: () => Promise<void> | void;
}

export default function EmployeeProfileDrawer({
  emp,
  initialTab = "overview",
  isSuperAdmin = false,
  portalSettings = DEFAULT_PORTAL_SETTINGS,
  onClose,
  onEdit,
  onRefresh,
}: EmployeeProfileDrawerProps) {
  const toast = useToast();
  const [tab, setTab] = useState<"overview" | "attendance" | "memos" | "onboarding">(initialTab);
  const [empMemos, setEmpMemos] = useState<MemoRecord[]>([]);
  const [loadingMemos, setLoadingMemos] = useState(false);
  const [letterheadMemo, setLetterheadMemo] = useState<MemoRecord | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [showDeactivateBox, setShowDeactivateBox] = useState(false);
  const [deactivateReason, setDeactivateReason] = useState("");
  const [milestoneModalTarget, setMilestoneModalTarget] =
    useState<MilestoneActionTarget | null>(null);

  // Onboarding tab state
  const [loadingOnboarding, setLoadingOnboarding] = useState(false);
  const [onboardingNeedsMigration, setOnboardingNeedsMigration] = useState(false);
  const [onboardingDocs, setOnboardingDocs] = useState<OnboardingDocumentRecord[]>([]);
  const [onboardingChecklist, setOnboardingChecklist] =
    useState<EmployeeOnboardingChecklistRecord | null>(null);
  const [onboardingSignatures, setOnboardingSignatures] = useState<
    OnboardingSignatureRecord[]
  >([]);
  const [savingOnboarding, setSavingOnboarding] = useState(false);
  const [expandedPpeRowId, setExpandedPpeRowId] = useState<string | null>(null);
  const [viewingCertificate, setViewingCertificate] =
    useState<OnboardingSignatureRecord | null>(null);
  const [showAuditHistory, setShowAuditHistory] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);
  const [auditNeedsMigration, setAuditNeedsMigration] = useState(false);

  useEffect(() => {
    setTab(initialTab);
    setEmpMemos([]);
    setOnboardingChecklist(null);
    setOnboardingSignatures([]);
    setExpandedPpeRowId(null);
    setShowDeactivateBox(false);
    setDeactivateReason("");
    setShowAuditHistory(false);
    setAuditLogs([]);
  }, [emp?.id, initialTab]);

  useEffect(() => {
    if (!emp || !showAuditHistory || tab !== "overview") return;
    let cancelled = false;
    setLoadingAuditLogs(true);
    fetch(
      `/api/audit-logs?entity_type=employee&entity_id=${encodeURIComponent(emp.id)}&limit=25`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setAuditNeedsMigration(Boolean(data.needsMigration));
        setAuditLogs(Array.isArray(data.logs) ? data.logs : []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingAuditLogs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    emp,
    showAuditHistory,
    tab,
    emp?.daily_rate,
    emp?.regular_employee,
    emp?.is_active,
    emp?.shift_preset,
  ]);

  useEffect(() => {
    if (!emp || tab !== "onboarding") return;
    let cancelled = false;
    setLoadingOnboarding(true);
    fetch(`/api/onboarding/employee/${emp.id}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setOnboardingNeedsMigration(Boolean(data.needsMigration));
        setOnboardingDocs(data.documents || []);
        setOnboardingChecklist(data.checklist || null);
        setOnboardingSignatures(data.signatures || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingOnboarding(false);
      });
    return () => {
      cancelled = true;
    };
  }, [emp, tab]);

  useEffect(() => {
    if (!emp || tab !== "memos") return;
    let cancelled = false;
    setLoadingMemos(true);
    fetch("/api/memos", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list: MemoRecord[] = Array.isArray(data.memos) ? data.memos : [];
        setEmpMemos(list.filter((m) => m.employee_id === emp.id));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMemos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [emp, tab]);

  useModalBehavior(Boolean(emp), onClose, {
    disabled:
      Boolean(letterheadMemo) ||
      Boolean(viewingCertificate) ||
      Boolean(milestoneModalTarget),
  });

  if (!emp) return null;

  const updateChecklistField = (
    key: OnboardingChecklistItemKey,
    field: "checked" | "note",
    value: boolean | string
  ) => {
    if (!onboardingChecklist) return;
    setOnboardingChecklist({
      ...onboardingChecklist,
      [`${key}_${field}`]: value,
    });
  };

  const addPpeRow = () => {
    if (!onboardingChecklist) return;
    const todayPh = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
    }).format(new Date());
    const nextRow: PpeIssuanceRow = {
      id: `ppe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      item: "Work Uniform",
      description: "",
      size: "",
      date_given: todayPh,
      quantity: 1,
    };
    setOnboardingChecklist({
      ...onboardingChecklist,
      ppe_issuances: [...(onboardingChecklist.ppe_issuances || []), nextRow],
    });
    setExpandedPpeRowId(nextRow.id);
  };

  const updatePpeRow = (
    rowId: string,
    patch: Partial<PpeIssuanceRow>
  ) => {
    if (!onboardingChecklist) return;
    setOnboardingChecklist({
      ...onboardingChecklist,
      ppe_issuances: (onboardingChecklist.ppe_issuances || []).map((row) =>
        row.id === rowId ? { ...row, ...patch } : row
      ),
    });
  };

  const removePpeRow = (rowId: string) => {
    if (!onboardingChecklist) return;
    setOnboardingChecklist({
      ...onboardingChecklist,
      ppe_issuances: (onboardingChecklist.ppe_issuances || []).filter(
        (row) => row.id !== rowId
      ),
    });
    setExpandedPpeRowId((prev) => (prev === rowId ? null : prev));
  };

  const handleSaveChecklist = async (opts?: {
    requestConfirmation?: boolean;
    cancelConfirmation?: boolean;
  }) => {
    if (!onboardingChecklist) return;
    setSavingOnboarding(true);
    try {
      const res = await fetch(`/api/onboarding/employee/${emp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ppe_issuances: onboardingChecklist.ppe_issuances || [],
          shop_orientation_checked: onboardingChecklist.shop_orientation_checked,
          shop_orientation_note: onboardingChecklist.shop_orientation_note,
          employee_info_form_checked:
            onboardingChecklist.employee_info_form_checked,
          employee_info_form_note: onboardingChecklist.employee_info_form_note,
          request_confirmation: opts?.requestConfirmation || false,
          cancel_confirmation: opts?.cancelConfirmation || false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save checklist.");
      setOnboardingChecklist(data.checklist);
      if (opts?.requestConfirmation) {
        toast.success(
          `Sent PPE & Orientation confirmation request to ${emp.employee_name}.`
        );
      } else if (opts?.cancelConfirmation) {
        toast.success("Cancelled pending confirmation request.");
      } else {
        toast.success("Onboarding checklist saved.");
      }
      await onRefresh?.();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save checklist."
      );
    } finally {
      setSavingOnboarding(false);
    }
  };

  const openMilestoneModal = (stage: "3m_review" | "6m_regularization") => {
    setMilestoneModalTarget({
      employee_id: emp.id,
      employee_name: emp.employee_name,
      stage,
      current_daily_rate: emp.daily_rate,
      due_date: emp.probation_milestone?.dueDate,
    });
  };

  const handleSetActive = async (nextActive: boolean) => {
    setLifecycleBusy(true);
    try {
      const res = await fetch(`/api/employees/${emp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_active: nextActive,
          deactivation_reason: nextActive ? null : deactivateReason.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status.");
      setShowDeactivateBox(false);
      setDeactivateReason("");
      toast.success(
        nextActive
          ? `Reactivated ${emp.employee_name}. Portal login restored.`
          : `Deactivated ${emp.employee_name}. Portal login revoked and excluded from payroll.`
      );
      await onRefresh?.();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update status."
      );
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handlePermanentDelete = async () => {
    const confirmed = window.confirm(
      `PERMANENTLY DELETE ${emp.employee_name}?\n\nThis permanently erases their employee record, portal login, memos, absences, and signed onboarding certificates. This cannot be undone.`
    );
    if (!confirmed) return;
    setLifecycleBusy(true);
    try {
      const res = await fetch(`/api/employees/${emp.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete employee.");
      toast.success(`Permanently deleted ${emp.employee_name}.`);
      onClose();
      await onRefresh?.();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete employee."
      );
    } finally {
      setLifecycleBusy(false);
    }
  };

  const schedLabel = formatShiftShortLabel({
    shift_preset: emp.shift_preset || "regular",
    shift_start: emp.shift_start || "09:00",
    shift_end: emp.shift_end || "17:00",
  });
  const weeklyMap = scheduleToWeeklyMap({
    shift_preset: emp.shift_preset || "regular",
    rest_days: emp.rest_days || [0],
    day_shift_overrides: emp.day_shift_overrides || {},
  });
  const lunchRange = formatTimeRange12h(
    emp.lunch_start || "12:00",
    emp.lunch_end || "12:45"
  );

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
        <div className="hidden sm:block flex-1" onClick={onClose} />
        <div className="relative w-full sm:max-w-xl h-full bg-white dark:bg-neutral-900 sm:border-l border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 px-4 sm:px-6 py-4">
            <div className="flex items-start gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="sm:hidden mt-0.5 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-neutral-300 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Back to employee list"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                    {emp.employee_name}
                  </h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      emp.regular_employee === "Yes"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400"
                        : "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-400"
                    }`}
                  >
                    {emp.regular_employee === "Yes" ? "Regular" : "Probationary"}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                  ID #{emp.biometric_id} · @{emp.username || "—"}
                  {emp.department ? ` · ${emp.department}` : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onEdit(emp)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-neutral-800 dark:hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Profile Tabs */}
          <div className="flex border-b border-slate-200 dark:border-white/10 px-4 sm:px-6 gap-1 bg-slate-50/70 dark:bg-neutral-900">
            {(
              [
                { id: "overview", label: "Overview", icon: User, badge: 0 },
                {
                  id: "attendance",
                  label: "Attendance",
                  icon: CalendarOff,
                  badge: emp.absences_year?.unfiled ?? 0,
                },
                {
                  id: "memos",
                  label: `Memos (${emp.memo_count ?? 0})`,
                  icon: FileWarning,
                  badge: emp.unacknowledged_memos ?? 0,
                },
                {
                  id: "onboarding",
                  label: "Onboarding",
                  icon: ClipboardCheck,
                  badge: emp.onboarding_pending?.length ?? 0,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-3 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "text-blue-600 dark:text-blue-400"
                      : "text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  {t.badge > 0 && (
                    <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {t.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {tab === "overview" && (
              <>
                {emp.is_active === false && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 dark:border-rose-500/30 dark:bg-rose-500/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rose-800 dark:text-rose-300">
                        Inactive Employee (Portal Login Disabled)
                      </span>
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={() => handleSetActive(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reactivate</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-rose-700 dark:text-rose-300/90">
                      {emp.deactivated_at
                        ? `Deactivated ${formatPhDateTime(emp.deactivated_at)}`
                        : "Deactivated"}
                      {emp.deactivation_reason
                        ? ` · Reason: ${emp.deactivation_reason}`
                        : ""}
                    </p>
                  </div>
                )}

                {emp.probation_milestone && (
                  <div
                    className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      emp.probation_milestone.isOverdue
                        ? "border-amber-300 bg-amber-50/80 dark:border-amber-500/40 dark:bg-amber-500/10"
                        : "border-blue-200 bg-blue-50/70 dark:border-blue-500/30 dark:bg-blue-500/10"
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {emp.probation_milestone.label} ·{" "}
                          {formatMilestoneCountdown(
                            emp.probation_milestone.daysRemaining
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-neutral-300 mt-0.5">
                          Due {emp.probation_milestone.dueDate} (Hired{" "}
                          {emp.probation_milestone.hireDate})
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={lifecycleBusy}
                      onClick={() =>
                        openMilestoneModal(emp.probation_milestone!.stage)
                      }
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      {emp.probation_milestone.stage === "3m_review"
                        ? "Complete 3-Mo Review"
                        : "Mark as Regular"}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/50">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                      Daily Rate
                    </div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white">
                      ₱{emp.daily_rate.toFixed(2)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      ₱{emp.hourly_rate.toFixed(2)} / hr
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/50">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                      Shift &amp; Rest Day
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {schedLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                      Off: {formatRestDaysLabel(emp.rest_days || [0])}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5 text-xs">
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-500 dark:text-neutral-400">Portal Username</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      @{emp.username || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-500 dark:text-neutral-400">Department</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {emp.department || "Unassigned"}
                    </span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-500 dark:text-neutral-400">Hire Date</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {emp.hire_date || "Not set"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 px-4 py-2.5">
                    <span className="text-slate-500 dark:text-neutral-400 shrink-0">Shift Hours</span>
                    <span className="font-mono text-right text-slate-800 dark:text-neutral-200">
                      {formatTimeRange12h(
                        emp.shift_start || "09:00",
                        emp.shift_end || "17:00"
                      )}{" "}
                      (Lunch {lunchRange})
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2">
                    Weekly Schedule (Mon – Sun)
                  </h3>
                  <div className="rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5 text-xs">
                    {WEEKDAY_ORDER_MON_FIRST.map((dayIdx) => {
                      const val = weeklyMap[dayIdx] ?? "regular";
                      const isRest = val === "rest";
                      const label = isRest
                        ? "Rest Day"
                        : val === "custom"
                          ? `Custom (${formatTimeRange12h(
                              emp.shift_start || "09:00",
                              emp.shift_end || "17:00"
                            )})`
                          : getPresetDefaults(val).shortLabel;
                      return (
                        <div
                          key={dayIdx}
                          className="flex items-center justify-between px-4 py-2"
                        >
                          <span className="font-semibold text-slate-700 dark:text-neutral-300">
                            {DAY_SHORT_LABELS[dayIdx]}
                          </span>
                          <span
                            className={
                              isRest
                                ? "text-slate-400 dark:text-neutral-500 font-medium"
                                : "font-medium text-slate-900 dark:text-white"
                            }
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2">
                    Monthly Statutory Contributions
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    {[
                      { label: "SSS", val: emp.sss_contribution },
                      { label: "PhilHealth", val: emp.philhealth_contribution },
                      { label: "Pag-IBIG", val: emp.pagibig_contribution },
                      { label: "Tax", val: emp.withholding_tax },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 dark:border-white/10 dark:bg-neutral-800/40"
                      >
                        <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                          {s.label}
                        </div>
                        <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                          ₱{Number(s.val || 0).toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Government ID Numbers */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2">
                    Government ID Numbers
                  </h3>
                  <div className="rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5 text-xs">
                    {GOV_ID_FIELDS.map((field) => {
                      const val = emp[field.key];
                      return (
                        <div
                          key={field.key}
                          className="flex items-center justify-between gap-3 px-4 py-2.5"
                        >
                          <span className="text-slate-500 dark:text-neutral-400">
                            {field.label}
                          </span>
                          {val ? (
                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                              {val}
                            </span>
                          ) : (
                            <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300">
                              Missing
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bank / Payout Account */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2">
                    Bank Account
                  </h3>
                  <div className="rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5 text-xs">
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="text-slate-500 dark:text-neutral-400">
                        Bank / Payout Method
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {emp.bank_name || "Not set"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="text-slate-500 dark:text-neutral-400">
                        Account Number
                      </span>
                      {emp.bank_account_number ? (
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {emp.bank_account_number}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-neutral-500">
                          {emp.bank_name?.toLowerCase() === "cash"
                            ? "Cash payout"
                            : "Not set"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Account Lifecycle: Deactivate / Reactivate / SuperAdmin Permanent Delete */}
                <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                    Employee Status
                  </h3>
                  {emp.is_active !== false ? (
                    showDeactivateBox ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 space-y-2.5 dark:border-rose-500/30 dark:bg-rose-500/10">
                        <p className="text-xs text-rose-800 dark:text-rose-200">
                          Deactivating revokes portal login and excludes{" "}
                          <strong>{emp.employee_name}</strong> from Payroll
                          Runner while keeping all memos, payslips, and signed
                          NDA/onboarding records intact.
                        </p>
                        <input
                          type="text"
                          value={deactivateReason}
                          onChange={(e) => setDeactivateReason(e.target.value)}
                          placeholder="Optional reason (e.g. Resigned, End of Contract, AWOL)"
                          className="w-full h-9 rounded-lg border border-rose-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={lifecycleBusy}
                            onClick={() => {
                              setShowDeactivateBox(false);
                              setDeactivateReason("");
                            }}
                            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white/70 dark:text-neutral-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={lifecycleBusy}
                            onClick={() => handleSetActive(false)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            <span>
                              {lifecycleBusy
                                ? "Deactivating…"
                                : "Confirm Deactivate"}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowDeactivateBox(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-neutral-800 dark:text-rose-300 dark:hover:bg-rose-500/15 cursor-pointer"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        <span>Deactivate Employee</span>
                      </button>
                    )
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={() => handleSetActive(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reactivate Employee</span>
                      </button>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          disabled={lifecycleBusy}
                          onClick={handlePermanentDelete}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/40 dark:bg-neutral-800 dark:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Permanently</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Collapsible Immutable Change History */}
                <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowAuditHistory((prev) => !prev)}
                    aria-expanded={showAuditHistory}
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left hover:bg-slate-100/80 dark:border-white/10 dark:bg-neutral-800/50 dark:hover:bg-neutral-800 transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-neutral-200">
                      <History className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Change History</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-400 transition-transform ${
                        showAuditHistory ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showAuditHistory && (
                    <div className="mt-2.5 rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
                      {loadingAuditLogs ? (
                        <div className="p-4 text-center text-xs text-slate-500 dark:text-neutral-400">
                          Loading change history…
                        </div>
                      ) : auditNeedsMigration ? (
                        <div className="p-3.5 text-xs text-amber-800 bg-amber-50/70 dark:text-amber-300 dark:bg-amber-500/10">
                          Run{" "}
                          <code className="font-mono">
                            20261214_security_audit_and_13th_month.sql
                          </code>{" "}
                          in Supabase SQL Editor to enable change history logs.
                        </div>
                      ) : auditLogs.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500 dark:text-neutral-400">
                          No recorded profile or pay rate changes yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-white/5 max-h-64 overflow-y-auto">
                          {auditLogs.map((log) => (
                            <div key={log.id} className="px-3.5 py-2.5 space-y-1">
                              <div className="text-xs font-medium text-slate-800 dark:text-neutral-200">
                                {log.summary}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-neutral-500">
                                <span>
                                  By{" "}
                                  <strong className="font-semibold text-slate-600 dark:text-neutral-300">
                                    {log.actor_name}
                                  </strong>
                                </span>
                                <span className="font-mono">
                                  {formatPhDateTime(log.created_at)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "attendance" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/50">
                    <div className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                      This Month
                    </div>
                    <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white">
                      {emp.absences_month?.total ?? 0}d
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-neutral-400">
                      Approved:{" "}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {emp.absences_month?.approved ?? 0}d
                      </strong>
                      {(emp.absences_month?.unfiled ?? 0) > 0 && (
                        <>
                          {" "}
                          · Unfiled:{" "}
                          <strong className="font-mono text-rose-600 dark:text-rose-400">
                            {emp.absences_month?.unfiled}d
                          </strong>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/50">
                    <div className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                      This Year
                    </div>
                    <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white">
                      {emp.absences_year?.total ?? 0}d
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-neutral-400">
                      Approved:{" "}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {emp.absences_year?.approved ?? 0}d
                      </strong>
                      {(emp.absences_year?.unfiled ?? 0) > 0 && (
                        <>
                          {" "}
                          · Unfiled:{" "}
                          <strong className="font-mono text-rose-600 dark:text-rose-400">
                            {emp.absences_year?.unfiled}d
                          </strong>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-400">
                    Approved Notices of Absence ({emp.absence_approved_details?.length ?? 0})
                  </h3>
                  {!emp.absence_approved_details || emp.absence_approved_details.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-500 dark:border-white/10 dark:bg-neutral-800/40 dark:text-neutral-400">
                      No approved absence filings recorded this year.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-white/5 dark:border-white/10">
                      {emp.absence_approved_details.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-mono font-semibold text-slate-900 dark:text-white">
                              {item.start_date === item.end_date
                                ? item.start_date
                                : `${item.start_date} → ${item.end_date}`}{" "}
                              ({item.days}d)
                            </div>
                            <div className="text-slate-500 dark:text-neutral-400">
                              {item.reason_category}
                            </div>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              item.is_paid
                                ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-400"
                                : "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-400"
                            }`}
                          >
                            {item.is_paid ? "Paid" : "Unpaid"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(emp.absence_unfiled_details?.length ?? 0) > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                      Unfiled Absences on Published Payslips ({emp.absence_unfiled_details?.length})
                    </h3>
                    <div className="divide-y divide-rose-100 rounded-lg border border-rose-200 bg-rose-50/30 dark:divide-rose-500/15 dark:border-rose-500/30 dark:bg-rose-500/5">
                      {emp.absence_unfiled_details?.map((u, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                        >
                          <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                            {u.date}
                          </span>
                          <span className="text-slate-600 dark:text-neutral-400">
                            Payslip: {u.pay_period}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === "memos" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 dark:text-neutral-400">
                    Issued Memos ({empMemos.length})
                  </span>
                  <Link
                    href="/memos/admin"
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Issue Memo</span>
                  </Link>
                </div>

                {loadingMemos ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Loading memos…
                  </div>
                ) : empMemos.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-neutral-800/40 dark:text-neutral-400">
                    No memos issued to {emp.employee_name}.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
                    {empMemos.map((memo) => (
                      <div key={memo.id} className="p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              {memo.offense_level}
                            </div>
                            <div className="text-xs text-slate-700 dark:text-neutral-300 mt-0.5">
                              {memo.title}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              {memo.memo_date}
                              {memo.suspension_start_date
                                ? ` · Suspended ${memo.suspension_start_date}${
                                    memo.suspension_end_date &&
                                    memo.suspension_end_date !== memo.suspension_start_date
                                      ? ` → Return ${memo.suspension_end_date}`
                                      : ""
                                  }`
                                : ""}
                            </div>
                          </div>
                          {memo.acknowledged_at ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 shrink-0 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Ack
                            </span>
                          ) : (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 shrink-0 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                              Pending Ack
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setLetterheadMemo(memo)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                        >
                          <FileText className="h-3 w-3 text-[#8B1111] dark:text-rose-400" />
                          <span>Open Official Letter</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "onboarding" && (
              <div className="space-y-5">
                {onboardingNeedsMigration && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                    Run <code className="font-mono">supabase/migrations/20261201_onboarding_system.sql</code> in Supabase SQL Editor first.
                  </div>
                )}

                {loadingOnboarding ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Loading onboarding records…
                  </div>
                ) : (
                  <>
                    {/* Track 1: Legal Documents (NDA & RIS Handbook) */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                          Legal Documents (Auto Pop-Up on Login)
                        </h3>
                      </div>
                      <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 dark:border-white/10 dark:divide-white/5">
                        {(["nda", "handbook"] as OnboardingDocKey[]).map(
                          (docKey) => {
                            const meta = ONBOARDING_DOC_META[docKey];
                            const activeDoc = onboardingDocs.find(
                              (d) => d.doc_key === docKey
                            );
                            const signed = onboardingSignatures.find(
                              (s) =>
                                s.kind === docKey &&
                                (!activeDoc ||
                                  s.document_version === activeDoc.version)
                            );
                            return (
                              <div
                                key={docKey}
                                className="flex items-center justify-between gap-3 px-4 py-3"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                                    {meta.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                                    {signed
                                      ? `Signed ${formatPhDateTime(signed.signed_at)} (v${signed.document_version || 1})`
                                      : activeDoc
                                        ? `Awaiting employee sign-off (v${activeDoc.version})`
                                        : "Not uploaded yet (upload in Onboarding Docs)"}
                                  </div>
                                </div>
                                <div className="shrink-0">
                                  {signed ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewingCertificate(signed)
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                                    >
                                      <ShieldCheck className="h-3 w-3" />
                                      <span>Certificate</span>
                                    </button>
                                  ) : activeDoc ? (
                                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                                      Pending
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">
                                      —
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          }
                        )}
                      </div>
                    </div>

                    {/* Track 2: Orientation & Intake first, then Compact Expandable PPE & Uniform */}
                    {onboardingChecklist && (
                      <div className="space-y-4">
                        {/* Orientation & Intake */}
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                            Orientation &amp; Intake
                          </h3>
                          <div className="rounded-xl border border-slate-300/80 divide-y divide-slate-200/80 dark:border-white/[0.12] dark:divide-white/10">
                            {CHECKLIST_ITEM_DEFS.filter(
                              (d) =>
                                d.key === "shop_orientation" ||
                                d.key === "employee_info_form"
                            ).map((item) => {
                              const checked = Boolean(
                                onboardingChecklist[
                                  `${item.key}_checked` as keyof EmployeeOnboardingChecklistRecord
                                ]
                              );
                              const note =
                                (onboardingChecklist[
                                  `${item.key}_note` as keyof EmployeeOnboardingChecklistRecord
                                ] as string | null) || "";
                              return (
                                <div key={item.key} className="p-3.5 space-y-2">
                                  <label className="flex items-start gap-2.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) =>
                                        updateChecklistField(
                                          item.key,
                                          "checked",
                                          e.target.checked
                                        )
                                      }
                                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                                          {item.label}
                                        </span>
                                        <span className="text-[10px] text-slate-400">
                                          · {item.section}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                                        {item.description}
                                      </p>
                                    </div>
                                  </label>
                                  <input
                                    type="text"
                                    value={note}
                                    onChange={(e) =>
                                      updateChecklistField(
                                        item.key,
                                        "note",
                                        e.target.value
                                      )
                                    }
                                    placeholder="Optional note..."
                                    className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* PPE & Uniform Issued (Compact Expandable Rows) */}
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                              PPE &amp; Uniform Issued ({(onboardingChecklist.ppe_issuances || []).length})
                            </h3>
                            <div className="flex items-center gap-2">
                              {onboardingChecklist.confirmation_requested_at && (
                                <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300">
                                  Awaiting Confirmation
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={addPpeRow}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Add Item</span>
                              </button>
                            </div>
                          </div>

                          {(onboardingChecklist.ppe_issuances || []).length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 text-center text-xs text-slate-500 dark:border-white/15 dark:bg-white/[0.03] dark:text-neutral-400">
                              No safety shoes or uniforms logged yet. Click{" "}
                              <strong>Add Item</strong> to record an issuance.
                            </div>
                          ) : (
                            <div className="rounded-xl border border-slate-300/80 divide-y divide-slate-200/80 dark:border-white/[0.12] dark:divide-white/10 overflow-hidden">
                              {(onboardingChecklist.ppe_issuances || []).map(
                                (row) => {
                                  const isOpen = expandedPpeRowId === row.id;
                                  const metaSummary = [
                                    `Qty ${row.quantity}`,
                                    row.size ? `Size ${row.size}` : null,
                                    row.date_given || null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ");
                                  return (
                                    <div
                                      key={row.id}
                                      className="bg-white dark:bg-transparent"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedPpeRowId((prev) =>
                                            prev === row.id ? null : row.id
                                          )
                                        }
                                        aria-expanded={isOpen}
                                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] transition cursor-pointer"
                                      >
                                        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                                            {row.item}
                                          </span>
                                          {row.description && (
                                            <span className="text-xs text-slate-600 dark:text-neutral-300 truncate max-w-[180px]">
                                              {row.description}
                                            </span>
                                          )}
                                          <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                                            {metaSummary}
                                          </span>
                                        </div>
                                        <ChevronDown
                                          className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${
                                            isOpen ? "rotate-180" : ""
                                          }`}
                                        />
                                      </button>

                                      {isOpen && (
                                        <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.03] space-y-2">
                                          <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_64px_auto] gap-2 items-end">
                                            <div>
                                              <label className="block text-[10px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                                Item
                                              </label>
                                              <SelectMenu
                                                ariaLabel="PPE item type"
                                                compact
                                                value={row.item}
                                                onChange={(v) =>
                                                  updatePpeRow(row.id, {
                                                    item: v as PpeItemType,
                                                  })
                                                }
                                                options={PPE_ITEM_TYPES.map((t) => ({
                                                  value: t,
                                                  label: t,
                                                }))}
                                              />
                                            </div>
                                            <div>
                                              <label className="block text-[10px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                                Size
                                              </label>
                                              <input
                                                type="text"
                                                value={row.size}
                                                onChange={(e) =>
                                                  updatePpeRow(row.id, {
                                                    size: e.target.value,
                                                  })
                                                }
                                                placeholder="M / 42"
                                                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                                              />
                                            </div>
                                            <div>
                                              <label className="block text-[10px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                                Qty
                                              </label>
                                              <input
                                                type="number"
                                                min={1}
                                                step={1}
                                                value={row.quantity}
                                                onChange={(e) =>
                                                  updatePpeRow(row.id, {
                                                    quantity: Math.max(
                                                      1,
                                                      Number(e.target.value) || 1
                                                    ),
                                                  })
                                                }
                                                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-center text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                                              />
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() => removePpeRow(row.id)}
                                              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-white/10 dark:bg-neutral-800 dark:hover:text-rose-400 cursor-pointer"
                                              title="Remove item"
                                              aria-label="Remove item"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>

                                          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.5fr)_136px] gap-2">
                                            <div>
                                              <label className="block text-[10px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                                Description
                                              </label>
                                              <input
                                                type="text"
                                                value={row.description}
                                                onChange={(e) =>
                                                  updatePpeRow(row.id, {
                                                    description: e.target.value,
                                                  })
                                                }
                                                placeholder={
                                                  row.item === "Safety Footwear"
                                                    ? "e.g. Steel-toe work boots"
                                                    : "e.g. RIS Polo work shirt"
                                                }
                                                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                                              />
                                            </div>
                                            <div>
                                              <label className="block text-[10px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                                Date Given
                                              </label>
                                              <input
                                                type="date"
                                                value={row.date_given}
                                                onChange={(e) =>
                                                  updatePpeRow(row.id, {
                                                    date_given: e.target.value,
                                                  })
                                                }
                                                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                                              />
                                            </div>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                }
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={savingOnboarding}
                            onClick={() => handleSaveChecklist()}
                            className="h-10 sm:h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                          >
                            {savingOnboarding ? "Saving…" : "Save Checklist"}
                          </button>

                          <div className="flex flex-wrap items-center gap-2">
                            {onboardingChecklist.confirmation_requested_at && (
                              <button
                                type="button"
                                disabled={savingOnboarding}
                                onClick={() =>
                                  handleSaveChecklist({
                                    cancelConfirmation: true,
                                  })
                                }
                                className="h-10 sm:h-9 rounded-lg px-2.5 text-xs font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                              >
                                Cancel Request
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={
                                savingOnboarding ||
                                ((onboardingChecklist.ppe_issuances || [])
                                  .length === 0 &&
                                  !onboardingChecklist.shop_orientation_checked)
                              }
                              onClick={() =>
                                handleSaveChecklist({
                                  requestConfirmation: true,
                                })
                              }
                              className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Send for Confirmation</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Signed PPE & Orientation Receipts */}
                    {onboardingSignatures.filter((s) => s.kind === "ppe_receipt")
                      .length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                          Signed PPE &amp; Orientation Receipts
                        </h3>
                        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 dark:border-white/10 dark:divide-white/5">
                          {onboardingSignatures
                            .filter((s) => s.kind === "ppe_receipt")
                            .map((sig) => (
                              <div
                                key={sig.id}
                                className="flex items-center justify-between gap-3 px-4 py-3"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {(sig.items_snapshot || [])
                                      .map((i) => i.label)
                                      .join(", ") || "PPE & Orientation Receipt"}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                                    Signed {formatPhDateTime(sig.signed_at)}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setViewingCertificate(sig)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer shrink-0"
                                >
                                  <FileText className="h-3 w-3 text-[#8B1111] dark:text-rose-400" />
                                  <span>View Receipt</span>
                                </button>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <MemoLetterheadModal
        memo={letterheadMemo}
        onClose={() => setLetterheadMemo(null)}
      />

      <OnboardingCertificateModal
        signature={viewingCertificate}
        onClose={() => setViewingCertificate(null)}
      />

      <MilestoneActionModal
        target={milestoneModalTarget}
        settings={portalSettings}
        onClose={() => setMilestoneModalTarget(null)}
        onSuccess={async () => {
          await onRefresh?.();
        }}
      />
    </>
  );
}
