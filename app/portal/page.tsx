"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Megaphone,
  Receipt,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import AnnouncementsManagerModal from "@/components/portal/AnnouncementsManagerModal";
import CompanyFeed from "@/components/portal/CompanyFeed";
import FormattedAnnouncementMessage from "@/components/portal/FormattedAnnouncementMessage";
import OnboardingSignModal from "@/components/portal/OnboardingSignModal";
import SuggestionBoxModal from "@/components/portal/SuggestionBoxModal";
import MilestoneActionModal, {
  type MilestoneActionTarget,
} from "@/components/portal/MilestoneActionModal";
import type { PortalSession } from "@/lib/portal-auth";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";
import {
  type OnboardingSignatureRecord,
  type PendingPpeConfirmation,
} from "@/lib/onboarding-types";
import {
  DEFAULT_PORTAL_SETTINGS,
  type PortalPayrollSettings,
  type ShiftLunchDefaults,
} from "@/lib/portal-settings";
import type { PortalAnnouncement } from "@/lib/announcement-types";
import { formatMilestoneCountdown } from "@/lib/employee-milestones";
import { type ShiftScheduleConfig } from "@/lib/shift-schedules";

interface AbsencePeriodTotals {
  approved: number;
  unfiled: number;
  total: number;
}

interface TeamAbsenceEmployeeBreakdown {
  employee_id: string;
  biometric_id: string;
  employee_name: string;
  department: string | null;
  month: AbsencePeriodTotals;
  year: AbsencePeriodTotals;
  approvedDetails: Array<{
    start_date: string;
    end_date: string;
    days: number;
    reason_category: string;
    is_paid: boolean;
    isCurrentMonth?: boolean;
  }>;
  unfiledDetails: Array<{
    date: string;
    pay_period: string;
    isCurrentMonth: boolean;
  }>;
}

interface PortalMeResponse {
  session: PortalSession;
  stats: {
    pendingOtCount: number;
    pendingAbsenceCount?: number;
    totalMemosCount?: number;
    unacknowledgedMemosCount?: number;
    latestOffense?: string | null;
    approvedOtCount: number;
    rejectedOtCount: number;
    approvedOtHours: number;
    payslipCount?: number;
    employeeCount?: number;
  };
  absenceSummary?: {
    month: AbsencePeriodTotals;
    year: AbsencePeriodTotals;
    monthLabel: string;
    yearLabel: string;
    teamBreakdown?: TeamAbsenceEmployeeBreakdown[];
  };
  schedule?: ShiftScheduleConfig;
  lunchDefaults?: ShiftLunchDefaults;
  missingGovIds?: string[];
  pendingPpeConfirmation?: PendingPpeConfirmation | null;
  onboardingSignatures?: OnboardingSignatureRecord[];
  portalSettings?: PortalPayrollSettings;
  probationMilestones?: Array<{
    employee_id: string;
    biometric_id: string;
    employee_name: string;
    department: string | null;
    daily_rate: number;
    stage: "3m_review" | "6m_regularization";
    label: string;
    dueDate: string;
    daysRemaining: number;
    isOverdue: boolean;
    hireDate: string;
  }>;
  pendingOnboardingEmployees?: Array<{
    employee_id: string;
    biometric_id: string;
    employee_name: string;
    department: string | null;
    pendingItems: string[];
  }>;
  recentOtRequests: Array<{
    id: string;
    biometric_id: string | number;
    employee_name: string;
    department?: string | null;
    overtime_date: string;
    overtime_hours: number;
    overtime_type: string;
    ot_multiplier: number;
    reason: string | null;
    status: "pending" | "approved" | "rejected";
    created_at: string | null;
  }>;
  recentFilings?: Array<{
    id: string;
    kind: "overtime" | "absence";
    date_label: string;
    title: string;
    subtitle: string | null;
    status: "pending" | "approved" | "rejected";
    created_at: string;
  }>;
  recentPayslips?: Array<{
    id: string;
    date_range: string;
    net_pay: number;
    created_at: string;
  }>;
  needsMigration?: boolean;
}

function StatusBadge({ status }: { status: "pending" | "approved" | "rejected" }) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        Approved
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
        <XCircle className="h-3 w-3" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
      <Clock className="h-3 w-3" />
      Pending
    </span>
  );
}

export default function PortalHubPage() {
  const toast = useToast();
  const [data, setData] = useState<PortalMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ppeModalOpen, setPpeModalOpen] = useState(false);
  const [milestoneModalTarget, setMilestoneModalTarget] =
    useState<MilestoneActionTarget | null>(null);
  const [announcementsModalOpen, setAnnouncementsModalOpen] = useState(false);
  const [suggestionModalOpen, setSuggestionModalOpen] = useState(false);
  const [announcements, setAnnouncements] = useState<PortalAnnouncement[]>([]);
  const [popupAnnouncement, setPopupAnnouncement] =
    useState<PortalAnnouncement | null>(null);

  const reloadPortalData = async () => {
    try {
      const res = await fetch("/api/portal/me", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // ignore
    }
  };

  useModalBehavior(Boolean(popupAnnouncement), () => {
    if (popupAnnouncement) {
      try {
        localStorage.setItem(
          `ris_seen_popup_${popupAnnouncement.id}_${popupAnnouncement.updated_at}`,
          "1"
        );
      } catch {}
    }
    setPopupAnnouncement(null);
  });
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/portal/me", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/");
          return null;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load portal.");
        return json as PortalMeResponse;
      })
      .then((json) => {
        if (!cancelled && json) setData(json);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load portal.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    fetch("/api/announcements", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((annData) => {
        if (cancelled || !annData) return;
        const list: PortalAnnouncement[] = Array.isArray(annData.announcements)
          ? annData.announcements
          : [];
        setAnnouncements(list);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [router]);

  // Show login pop-up for employees if any active announcement has show_as_popup enabled and hasn't been seen yet
  useEffect(() => {
    if (!data || data.session.role !== "employee") return;
    const unseenPopup = announcements.find((ann) => {
      if (!ann.is_active || !ann.show_as_popup) return false;
      try {
        const key = `ris_seen_popup_${ann.id}_${ann.updated_at}`;
        return !localStorage.getItem(key);
      } catch {
        return true;
      }
    });
    if (unseenPopup) {
      setPopupAnnouncement(unseenPopup);
    }
  }, [data, announcements]);

  const session = data?.session ?? null;
  const isAdmin = session?.role === "admin";
  const stats = data?.stats;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-neutral-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-7 w-7 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          <p className="text-sm text-slate-500 dark:text-neutral-400">
            Loading workspace…
          </p>
        </div>
      </div>
    );
  }

  return (
    <PortalShell
      activeApp="hub"
      session={session}
      defaultRole={isAdmin ? "admin" : "employee"}
      pendingOtCount={stats?.pendingOtCount ?? 0}
      pendingAbsenceCount={stats?.pendingAbsenceCount ?? 0}
      unacknowledgedMemosCount={stats?.unacknowledgedMemosCount ?? 0}
    >
      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      ) : isAdmin ? (
        // ===================================================================
        // ADMIN DASHBOARD VIEW
        // ===================================================================
        <div className="space-y-8">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Admin Dashboard
              </h1>
              <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
                Review overtime requests and run semi-monthly payroll from one workspace.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAnnouncementsModalOpen(true)}
                className="inline-flex h-10 sm:h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-[#16161B] dark:text-neutral-200 dark:hover:bg-neutral-800 transition cursor-pointer"
              >
                <Megaphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Feed Posts</span>
              </button>
              <Link
                href="/analytics"
                className="inline-flex h-10 sm:h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-[#16161B] dark:text-neutral-200 dark:hover:bg-neutral-800 transition"
              >
                <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>Analytics</span>
              </Link>
              <Link
                href="/overtime/admin"
                className="inline-flex h-10 sm:h-9 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition shadow-xs"
              >
                <Clock className="h-4 w-4" />
                <span>Review Overtime</span>
                {(stats?.pendingOtCount ?? 0) > 0 && (
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">
                    {stats?.pendingOtCount}
                  </span>
                )}
              </Link>
              <Link
                href="/payroll/upload"
                className="inline-flex h-10 sm:h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-[#16161B] dark:text-neutral-200 dark:hover:bg-neutral-800 transition"
              >
                <Receipt className="h-4 w-4" />
                <span>Open Payroll</span>
              </Link>
            </div>
          </div>

          {/* One-time migration banner if legacy table lacks new columns */}
          {data?.needsMigration && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-amber-900 dark:text-amber-300">
                  One-time database migration needed
                </p>
                <p className="text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                  Run{" "}
                  <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-mono text-amber-900 dark:bg-black/30 dark:text-amber-200">
                    supabase/migrations/20261119_overtime_portal.sql
                  </code>{" "}
                  in your Supabase SQL Editor to add status tracking and approvals to{" "}
                  <code className="text-xs font-mono">overtime_requests</code>.
                </p>
              </div>
            </div>
          )}

          {/* KPI Strip (Clickable Shortcuts) */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <Link
              href="/overtime/admin"
              className="group rounded-xl border border-slate-300/90 bg-white p-3.5 sm:p-5 shadow-xs hover:border-blue-400 hover:shadow-sm transition dark:border-white/[0.14] dark:bg-[#16161B] dark:hover:border-blue-500/50"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-neutral-400">
                <span className="group-hover:text-blue-600 dark:group-hover:text-blue-400 transition truncate">
                  Pending OT
                </span>
                <Clock className="h-4 w-4 text-slate-400 group-hover:text-blue-500 dark:text-neutral-500 transition shrink-0 hidden sm:block" />
              </div>
              <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                <span className="text-xl sm:text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {stats?.pendingOtCount ?? 0}
                </span>
                <span className="text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 hidden sm:inline">
                  to review
                </span>
              </div>
            </Link>

            <Link
              href="/absences/admin"
              className="group rounded-xl border border-slate-300/90 bg-white p-3.5 sm:p-5 shadow-xs hover:border-blue-400 hover:shadow-sm transition dark:border-white/[0.14] dark:bg-[#16161B] dark:hover:border-blue-500/50"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-neutral-400">
                <span className="group-hover:text-blue-600 dark:group-hover:text-blue-400 transition truncate">
                  Pending Absences
                </span>
                <CalendarOff className="h-4 w-4 text-slate-400 group-hover:text-blue-500 dark:text-neutral-500 transition shrink-0 hidden sm:block" />
              </div>
              <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                <span className="text-xl sm:text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {stats?.pendingAbsenceCount ?? 0}
                </span>
                <span className="text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 hidden sm:inline">
                  to review
                </span>
              </div>
            </Link>

            <Link
              href="/employees/admin"
              className="group rounded-xl border border-slate-300/90 bg-white p-3.5 sm:p-5 shadow-xs hover:border-blue-400 hover:shadow-sm transition dark:border-white/[0.14] dark:bg-[#16161B] dark:hover:border-blue-500/50"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-neutral-400">
                <span className="group-hover:text-blue-600 dark:group-hover:text-blue-400 transition truncate">
                  Active Staff
                </span>
                <Users className="h-4 w-4 text-slate-400 group-hover:text-blue-500 dark:text-neutral-500 transition shrink-0 hidden sm:block" />
              </div>
              <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                <span className="text-xl sm:text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {stats?.employeeCount ?? 0}
                </span>
                <span className="text-[11px] sm:text-xs text-slate-500 dark:text-neutral-400 hidden sm:inline">
                  in directory
                </span>
              </div>
            </Link>
          </div>

          {/* Needs Your Review (Pending Overtime Only) */}
          {(() => {
            const pendingOtItems = (data?.recentOtRequests || []).filter(
              (item) => item.status === "pending"
            );
            return (
          <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Needs Your Review
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Pending overtime filings awaiting admin action.
                </p>
              </div>
              <Link
                href="/overtime/admin"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
              >
                <span>Open queue</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {pendingOtItems.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                  All caught up 🎉
                </p>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  No pending overtime requests right now.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="sm:hidden divide-y divide-slate-100 dark:divide-white/5">
                  {pendingOtItems.map((item) => (
                    <div key={item.id} className="p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {item.employee_name}
                            <span className="ml-1.5 text-xs font-normal font-mono text-slate-400 dark:text-neutral-500">
                              #{item.biometric_id}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                            {item.overtime_date} · {item.overtime_hours}h × {item.ot_multiplier}
                          </div>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      {item.reason && (
                        <p className="text-xs text-slate-500 dark:text-neutral-400 line-clamp-2">
                          {item.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-neutral-800/60 dark:text-neutral-400 border-b border-slate-200 dark:border-white/10">
                      <tr>
                        <th className="px-5 py-3">Employee</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Hours &amp; Rate</th>
                        <th className="px-5 py-3">Reason</th>
                        <th className="px-5 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {pendingOtItems.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02]"
                        >
                          <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                            {item.employee_name}
                            <span className="ml-1.5 text-xs font-normal text-slate-400 dark:text-neutral-500">
                              #{item.biometric_id}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600 dark:text-neutral-300 whitespace-nowrap">
                            {item.overtime_date}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-900 dark:text-neutral-200 whitespace-nowrap">
                            {item.overtime_hours}h × {item.ot_multiplier}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-neutral-400 max-w-xs truncate">
                            {item.reason || "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <StatusBadge status={item.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
            );
          })()}

          {/* Probation & Regularization Milestones (Within 30 Days / Overdue) */}
          {data?.probationMilestones && data.probationMilestones.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Probation &amp; Regularization Milestones
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Probationary staff within 30 days of their 3-month review or 6-month regularization.
                  </p>
                </div>
                <Link
                  href="/employees/admin"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 shrink-0"
                >
                  <span>Directory</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {data.probationMilestones.map((m) => (
                  <div
                    key={m.employee_id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {m.employee_name}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            m.isOverdue
                              ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                              : "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                          }`}
                        >
                          {m.label} · {formatMilestoneCountdown(m.daysRemaining)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-neutral-400">
                        Due <span className="font-mono font-medium">{m.dueDate}</span> · Hired{" "}
                        <span className="font-mono">{m.hireDate}</span>
                        {m.department ? ` · ${m.department}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setMilestoneModalTarget({
                          employee_id: m.employee_id,
                          employee_name: m.employee_name,
                          stage: m.stage,
                          current_daily_rate: m.daily_rate,
                          due_date: m.dueDate,
                        })
                      }
                      className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shrink-0 cursor-pointer"
                    >
                      {m.stage === "3m_review"
                        ? "Complete 3-Mo Review"
                        : "Mark as Regular"}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pending Onboarding Requirements (Legal Docs, Checklist & Missing Gov't IDs) */}
          {data?.pendingOnboardingEmployees &&
            data.pendingOnboardingEmployees.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Pending Onboarding Requirements ({data.pendingOnboardingEmployees.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-neutral-400">
                      Active employees missing legal docs, onboarding items, or government ID numbers.
                    </p>
                  </div>
                  <Link
                    href="/employees/admin"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 shrink-0"
                  >
                    <span>Manage</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/5 max-h-72 overflow-y-auto">
                  {data.pendingOnboardingEmployees.map((item) => (
                    <div
                      key={item.employee_id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.employee_name}
                          <span className="ml-1.5 text-xs font-normal font-mono text-slate-400">
                            #{item.biometric_id}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {item.pendingItems.map((req) => {
                          const isGov = req.startsWith("No ");
                          return (
                            <span
                              key={req}
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                isGov
                                  ? "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300"
                                  : "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                              }`}
                            >
                              {req}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

        </div>
      ) : (
        // ===================================================================
        // EMPLOYEE TIMELINE FEED (Announcements, Reactions, Comments, Suggestions)
        // ===================================================================
        <div className="space-y-5">
          {/* Missing Government IDs Prompt Banner (Links to /profile) */}
          {data?.missingGovIds && data.missingGovIds.length > 0 && (
            <div className="mx-auto max-w-2xl rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-3.5 dark:border-orange-500/30 dark:bg-orange-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText className="h-5 w-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Complete Your Government IDs
                  </div>
                  <p className="text-xs text-slate-600 dark:text-neutral-300 mt-0.5">
                    Missing:{" "}
                    <span className="font-semibold">
                      {data.missingGovIds.join(", ")}
                    </span>
                    . Update them in your profile.
                  </p>
                </div>
              </div>
              <Link
                href="/profile"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3.5 text-xs font-semibold text-white hover:bg-orange-700 transition shrink-0"
              >
                <span>Open Profile</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {/* Pending PPE & Shop Orientation Confirmation Banner */}
          {data?.pendingPpeConfirmation && (
            <div className="mx-auto max-w-2xl rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3.5 dark:border-blue-500/30 dark:bg-blue-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <ClipboardCheck className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Confirm PPE &amp; Shop Orientation Receipt
                  </div>
                  <p className="text-xs text-slate-600 dark:text-neutral-300 mt-0.5">
                    Admin marked{" "}
                    <span className="font-semibold">
                      {data.pendingPpeConfirmation.items
                        .map((i) => i.label)
                        .join(", ")}
                    </span>{" "}
                    as issued/completed. Please review and sign.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPpeModalOpen(true)}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 transition shrink-0 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Review &amp; Sign</span>
              </button>
            </div>
          )}

          <CompanyFeed
            posts={announcements}
            onPostsChange={setAnnouncements}
            greetingName={session?.displayName || "Team Member"}
            onOpenSuggestionBox={() => setSuggestionModalOpen(true)}
          />
        </div>
      )}

      {/* PPE & Orientation Confirmation Modal */}
      {ppeModalOpen && data?.pendingPpeConfirmation && (
        <OnboardingSignModal
          mode="ppe"
          ppe={data.pendingPpeConfirmation}
          employeeName={session?.employee?.name || session?.displayName || ""}
          onClose={() => setPpeModalOpen(false)}
          onSigned={(sig) => {
            setPpeModalOpen(false);
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    pendingPpeConfirmation: null,
                    onboardingSignatures: [
                      sig,
                      ...(prev.onboardingSignatures || []),
                    ],
                  }
                : prev
            );
            toast.success("PPE & Orientation receipt signed and recorded.");
          }}
        />
      )}

      {/* Admin Milestone Action Modal (3-Mo Review & 6-Mo Regularization) */}
      <MilestoneActionModal
        target={milestoneModalTarget}
        settings={data?.portalSettings || DEFAULT_PORTAL_SETTINGS}
        onClose={() => setMilestoneModalTarget(null)}
        onSuccess={reloadPortalData}
      />

      {/* Admin Feed Posts / Announcements Manager */}
      {isAdmin && (
        <AnnouncementsManagerModal
          open={announcementsModalOpen}
          onClose={() => setAnnouncementsModalOpen(false)}
        />
      )}

      {/* Employee Suggestion Box Modal */}
      <SuggestionBoxModal
        open={suggestionModalOpen}
        onClose={() => setSuggestionModalOpen(false)}
        employeeName={session?.employee?.name || session?.displayName}
      />

      {/* Employee Login Announcement Pop-Up Modal */}
      {popupAnnouncement && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              try {
                localStorage.setItem(
                  `ris_seen_popup_${popupAnnouncement.id}_${popupAnnouncement.updated_at}`,
                  "1"
                );
              } catch {}
              setPopupAnnouncement(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4"
        >
          <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Megaphone className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white break-words leading-snug">
                  {popupAnnouncement.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(
                      `ris_seen_popup_${popupAnnouncement.id}_${popupAnnouncement.updated_at}`,
                      "1"
                    );
                  } catch {}
                  setPopupAnnouncement(null);
                }}
                aria-label="Close announcement"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {popupAnnouncement.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={popupAnnouncement.image_url}
                  alt={popupAnnouncement.title}
                  className="w-full max-h-80 rounded-xl border border-slate-200 dark:border-white/10 object-contain bg-slate-50 dark:bg-black/20"
                />
              )}
              {popupAnnouncement.message && (
                <FormattedAnnouncementMessage
                  text={popupAnnouncement.message}
                  className="text-sm text-slate-700 dark:text-neutral-200"
                />
              )}
            </div>
            <div className="flex justify-end border-t border-slate-200 px-5 py-3.5 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(
                      `ris_seen_popup_${popupAnnouncement.id}_${popupAnnouncement.updated_at}`,
                      "1"
                    );
                  } catch {}
                  setPopupAnnouncement(null);
                }}
                className="h-10 sm:h-9 rounded-lg bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}

