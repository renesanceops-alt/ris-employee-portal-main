"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import RequestsTabs from "@/components/portal/RequestsTabs";
import DateRangeFilter from "@/components/ui/DateRangeFilter";
import SelectMenu from "@/components/ui/SelectMenu";
import { useToast } from "@/components/ui/ToastProvider";
import {
  getDateRangeBounds,
  getManilaTodayDateString,
  isDateInRange,
  isValidDateRangePreset,
  type DateRangePreset,
} from "@/lib/date-ranges";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import {
  OVERTIME_TYPES,
  getMultiplierForOvertimeType,
  type OvertimeRequestStatus,
} from "@/lib/overtime-types";

interface AdminOtItem {
  id: string | null;
  _fallbackKey: string;
  biometric_id: string | number;
  employee_name: string;
  department: string | null;
  overtime_date: string;
  overtime_hours: number;
  overtime_type: string;
  ot_multiplier: number;
  reason: string;
  status: OvertimeRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_note: string | null;
  created_at: string;
}

interface EmployeeOption {
  biometric_id: string;
  name: string;
  department: string | null;
}

interface DraftEdit {
  overtime_hours: number;
  overtime_type: string;
  ot_multiplier: number;
  reviewer_note: string;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function formatDayName(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  return DAY_NAMES[new Date(y, m - 1, d).getDay()];
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const CELL_INPUT =
  "rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:focus:border-blue-500";

const MODAL_INPUT =
  "w-full h-12 sm:h-10 rounded-lg border border-slate-300 bg-white px-3.5 sm:px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-blue-500";

export default function AdminOvertimePage() {
  const router = useRouter();
  const toast = useToast();
  const [requests, setRequests] = useState<AdminOtItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    approvedHours: 0,
  });
  const [needsMigration, setNeedsMigration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters (URL-synced)
  const [statusTab, setStatusTab] = useState<
    "pending" | "approved" | "rejected" | "all"
  >("pending");
  const [dateRangePreset, setDateRangePreset] =
    useState<DateRangePreset>("current_cutoff");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(25);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [todayYmd, setTodayYmd] = useState("");

  // Per-row inline edits & mobile accordion
  const [drafts, setDrafts] = useState<Record<string, DraftEdit>>({});
  const [expandedCardKey, setExpandedCardKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkApproving, setBulkApproving] = useState(false);

  // Manual Log OT Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [manualBioId, setManualBioId] = useState("");
  const [manualDate, setManualDate] = useState("");
  const [manualHours, setManualHours] = useState("2");
  const [manualType, setManualType] = useState(OVERTIME_TYPES[0].value);
  const [manualMultiplier, setManualMultiplier] = useState("1.25");
  const [manualReason, setManualReason] = useState("");
  const [manualAutoApprove, setManualAutoApprove] = useState(true);
  const [manualSaving, setManualSaving] = useState(false);

  useEffect(() => {
    setManualDate((prev) => prev || getTodayDateString());
    setTodayYmd(getManilaTodayDateString());
    const params = new URLSearchParams(window.location.search);
    const t = params.get("tab");
    if (t === "pending" || t === "approved" || t === "rejected" || t === "all") {
      setStatusTab(t);
    }
    const r = params.get("range");
    if (isValidDateRangePreset(r)) {
      setDateRangePreset(r);
    }
    setUrlHydrated(true);
  }, []);

  useEffect(() => {
    if (!urlHydrated) return;
    const params = new URLSearchParams(window.location.search);
    params.set("tab", statusTab);
    if (statusTab === "pending") {
      params.delete("range");
    } else {
      params.set("range", dateRangePreset);
    }
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    );
    setVisibleLimit(25);
  }, [statusTab, dateRangePreset, urlHydrated]);

  const closeAddModal = useCallback(() => {
    if (manualSaving) return;
    const isDirty = Boolean(manualBioId || manualReason.trim());
    if (isDirty && !window.confirm("Discard changes?")) return;
    setShowAddModal(false);
  }, [manualSaving, manualBioId, manualReason]);

  useModalBehavior(showAddModal, closeAddModal, { disabled: manualSaving });

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/overtime", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load requests.");

      if (data.role !== "admin") {
        router.replace("/overtime");
        return;
      }

      const list: AdminOtItem[] = data.requests || [];
      setRequests(list);
      setEmployees(data.employees || []);
      setCounts(
        data.counts || {
          all: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          approvedHours: 0,
        }
      );
      setNeedsMigration(Boolean(data.needsMigration));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load requests.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getDraft = (item: AdminOtItem): DraftEdit => {
    return (
      drafts[item._fallbackKey] || {
        overtime_hours: item.overtime_hours,
        overtime_type: item.overtime_type || OVERTIME_TYPES[0].value,
        ot_multiplier: item.ot_multiplier || 1.25,
        reviewer_note: item.reviewer_note || "",
      }
    );
  };

  const updateDraft = (item: AdminOtItem, patch: Partial<DraftEdit>) => {
    const current = getDraft(item);
    setDrafts((prev) => ({
      ...prev,
      [item._fallbackKey]: { ...current, ...patch },
    }));
  };

  const handleReviewAction = async (
    item: AdminOtItem,
    nextStatus: OvertimeRequestStatus
  ) => {
    if (!item.id) {
      toast.error(
        "This legacy row has no ID yet. Please run supabase/migrations/20261119_overtime_portal.sql first."
      );
      return;
    }

    const draft = getDraft(item);
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/overtime/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          overtime_hours: Number(draft.overtime_hours),
          overtime_type: draft.overtime_type,
          ot_multiplier: Number(draft.ot_multiplier),
          reviewer_note: draft.reviewer_note,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[item._fallbackKey];
        return next;
      });
      toast.success(
        nextStatus === "approved"
          ? `Approved ${draft.overtime_hours}h OT for ${item.employee_name}.`
          : nextStatus === "rejected"
            ? `Rejected OT request for ${item.employee_name}.`
            : `Updated OT request for ${item.employee_name}.`
      );
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: AdminOtItem) => {
    if (!item.id) return;
    if (
      !window.confirm(
        `Delete overtime request for ${item.employee_name} on ${item.overtime_date}?`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/overtime/${item.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      toast.success("Overtime request deleted.");
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  };

  const dateBounds = useMemo(
    () => getDateRangeBounds(dateRangePreset, customFrom, customTo, todayYmd),
    [dateRangePreset, customFrom, customTo, todayYmd]
  );

  const visibleRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((item) => {
      if (statusTab !== "all" && item.status !== statusTab) return false;
      // Pending always shows ALL pending items regardless of date so nothing gets missed
      if (statusTab !== "pending" && !isDateInRange(item.overtime_date, dateBounds)) {
        return false;
      }
      if (!q) return true;
      return (
        item.employee_name.toLowerCase().includes(q) ||
        String(item.biometric_id).toLowerCase().includes(q) ||
        (item.department || "").toLowerCase().includes(q) ||
        (item.reason || "").toLowerCase().includes(q) ||
        (item.overtime_type || "").toLowerCase().includes(q)
      );
    });
  }, [requests, statusTab, dateBounds, searchQuery]);

  const displayedRequests = useMemo(
    () => visibleRequests.slice(0, visibleLimit),
    [visibleRequests, visibleLimit]
  );

  const handleBulkApprovePending = async () => {
    const targets = visibleRequests.filter(
      (r) => r.status === "pending" && Boolean(r.id)
    );
    if (targets.length === 0) return;
    if (
      !window.confirm(
        `Approve all ${targets.length} visible pending overtime request(s)? Approved hours will immediately sync to Payroll Reconciliation.`
      )
    ) {
      return;
    }

    setBulkApproving(true);
    try {
      await Promise.all(
        targets.map((item) => {
          const draft = getDraft(item);
          return fetch(`/api/overtime/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: "approved",
              overtime_hours: Number(draft.overtime_hours),
              overtime_type: draft.overtime_type,
              ot_multiplier: Number(draft.ot_multiplier),
              reviewer_note: draft.reviewer_note,
            }),
          });
        })
      );
      toast.success(`Approved ${targets.length} overtime request(s).`);
      await loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Bulk approval encountered an error."
      );
    } finally {
      setBulkApproving(false);
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBioId) return;
    setManualSaving(true);
    try {
      const selectedEmp = employees.find((e) => e.biometric_id === manualBioId);
      const res = await fetch("/api/overtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          biometric_id: manualBioId,
          employee_name: selectedEmp?.name,
          overtime_date: manualDate,
          overtime_hours: Number(manualHours),
          overtime_type: manualType,
          ot_multiplier: Number(manualMultiplier),
          reason: manualReason.trim() || "Logged by HR/Admin",
          auto_approve: manualAutoApprove,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log overtime.");
      setShowAddModal(false);
      setManualReason("");
      setManualBioId("");
      toast.success(`Logged ${manualHours}h OT for ${selectedEmp?.name || "employee"}.`);
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to log overtime.");
    } finally {
      setManualSaving(false);
    }
  };

  return (
    <PortalShell
      activeApp="overtime"
      defaultRole="admin"
      pendingOtCount={loading ? undefined : counts.pending}
      fullWidth
    >
      <div className="space-y-6">
        <RequestsTabs role="admin" active="overtime" />
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Overtime Approvals
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              Review filings, confirm OT multipliers, and sync approved hours directly into Payroll.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Log Overtime</span>
            </button>

            <Link
              href="/payroll/upload"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 transition"
            >
              <span>Payroll Runner</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Migration Alert */}
        {needsMigration && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-300">
                Database migration required to edit legacy rows
              </p>
              <p className="text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                Run{" "}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-mono text-amber-900 dark:bg-black/30 dark:text-amber-200">
                  supabase/migrations/20261119_overtime_portal.sql
                </code>{" "}
                in Supabase SQL Editor to add <code className="font-mono text-xs">id</code> and{" "}
                <code className="font-mono text-xs">status</code> columns.
              </p>
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-800">
            {(
              [
                { id: "pending", label: `Pending (${counts.pending})` },
                { id: "approved", label: `Approved (${counts.approved})` },
                { id: "rejected", label: `Rejected (${counts.rejected})` },
                { id: "all", label: `All (${counts.all})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  statusTab === tab.id
                    ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusTab !== "pending" && (
              <DateRangeFilter
                preset={dateRangePreset}
                onPresetChange={setDateRangePreset}
                customFrom={customFrom}
                customTo={customTo}
                onCustomFromChange={setCustomFrom}
                onCustomToChange={setCustomTo}
              />
            )}

            <div className="relative flex-1 sm:flex-none sm:w-56">
              <Search className="h-4 w-4 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employee, ID, reason..."
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500"
              />
            </div>

            {statusTab === "pending" && visibleRequests.length > 0 && (
              <button
                type="button"
                onClick={handleBulkApprovePending}
                disabled={bulkApproving}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-600 dark:hover:text-white transition cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4" />
                <span>
                  {bulkApproving
                    ? "Approving…"
                    : `Approve All (${visibleRequests.length})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Scannable Data Table */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900">
          {loading ? (
            <div className="p-14 text-center text-sm text-slate-500 dark:text-neutral-400">
              Loading overtime queue…
            </div>
          ) : visibleRequests.length === 0 ? (
            <div className="p-14 text-center space-y-2">
              <Clock className="h-7 w-7 text-slate-300 dark:text-neutral-600 mx-auto" />
              {statusTab === "pending" && !searchQuery ? (
                <>
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    All caught up 🎉
                  </p>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    No pending overtime requests waiting for your review.
                  </p>
                  {counts.all > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatusTab("all")}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                      <span>View history ({dateBounds.label}) →</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-slate-700 dark:text-neutral-200">
                    No matching requests
                  </p>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Try expanding the date range or clearing your search filter.
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Collapsible Accordion Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-white/5">
                {displayedRequests.map((item) => {
                  const draft = getDraft(item);
                  const day = formatDayName(item.overtime_date);
                  const isBusy = busyId === item.id;
                  const isExpanded = expandedCardKey === item._fallbackKey;
                  const isDirty =
                    Number(draft.overtime_hours) !==
                      Number(item.overtime_hours) ||
                    draft.overtime_type !== item.overtime_type ||
                    Number(draft.ot_multiplier) !==
                      Number(item.ot_multiplier) ||
                    (draft.reviewer_note || "") !==
                      (item.reviewer_note || "");

                  return (
                    <div key={item._fallbackKey} className="transition-colors">
                      {/* Collapsed / Tappable Accordion Header */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCardKey((prev) =>
                            prev === item._fallbackKey
                              ? null
                              : item._fallbackKey
                          )
                        }
                        aria-expanded={isExpanded}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {item.employee_name}
                            <span className="ml-1.5 text-xs font-normal font-mono text-slate-400 dark:text-neutral-500">
                              #{item.biometric_id}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                            <span>
                              {item.overtime_date}
                              {day ? ` (${day})` : ""}
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-slate-700 dark:text-neutral-200">
                              {draft.overtime_hours}h × {draft.ot_multiplier}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.status === "approved" && (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                              Approved
                            </span>
                          )}
                          {item.status === "pending" && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                              Pending
                            </span>
                          )}
                          {item.status === "rejected" && (
                            <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
                              Rejected
                            </span>
                          )}
                          <ChevronDown
                            className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                              isExpanded ? "rotate-180 text-blue-600 dark:text-blue-400" : ""
                            }`}
                          />
                        </div>
                      </button>

                      {/* Expanded Body */}
                      {isExpanded && (
                        <div className="px-4 pb-4 pt-1 space-y-3 border-t border-slate-100 dark:border-white/5 bg-slate-50/40 dark:bg-white/[0.01]">
                          {/* Reason (only shown if provided) */}
                          {item.reason && (
                            <p className="text-xs text-slate-600 dark:text-neutral-300 bg-white dark:bg-neutral-800/60 border border-slate-200/80 dark:border-white/10 rounded-lg px-3 py-2">
                              {item.reason}
                            </p>
                          )}

                          {/* Stacked Inputs: Hours & Multiplier */}
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                Hours
                              </label>
                              <input
                                type="number"
                                step="0.5"
                                min="0.5"
                                max="24"
                                value={draft.overtime_hours}
                                onChange={(e) =>
                                  updateDraft(item, {
                                    overtime_hours: Number(e.target.value),
                                  })
                                }
                                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                                Rate Multiplier (×)
                              </label>
                              <input
                                type="number"
                                step="0.05"
                                min="0.5"
                                max="5"
                                value={draft.ot_multiplier}
                                onChange={(e) =>
                                  updateDraft(item, {
                                    ot_multiplier: Number(e.target.value),
                                  })
                                }
                                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                              />
                            </div>
                          </div>

                          {/* OT Type */}
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                              OT Type
                            </label>
                            <SelectMenu
                              ariaLabel="OT Type"
                              value={draft.overtime_type}
                              onChange={(nextType) => {
                                updateDraft(item, {
                                  overtime_type: nextType,
                                  ot_multiplier:
                                    getMultiplierForOvertimeType(nextType),
                                });
                              }}
                              options={[
                                ...(!OVERTIME_TYPES.some(
                                  (o) => o.value === draft.overtime_type
                                ) && draft.overtime_type
                                  ? [
                                      {
                                        value: draft.overtime_type,
                                        label: draft.overtime_type,
                                      },
                                    ]
                                  : []),
                                ...OVERTIME_TYPES.map((opt) => ({
                                  value: opt.value,
                                  label: opt.label,
                                })),
                              ]}
                            />
                          </div>

                          {/* HR Note */}
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                              HR Note
                            </label>
                            <input
                              type="text"
                              value={draft.reviewer_note}
                              onChange={(e) =>
                                updateDraft(item, {
                                  reviewer_note: e.target.value,
                                })
                              }
                              placeholder="Optional reviewer note..."
                              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                            />
                          </div>

                          {/* Action Buttons */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {(item.status !== "approved" || isDirty) && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewAction(item, "approved")
                                }
                                disabled={isBusy}
                                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer disabled:opacity-50"
                              >
                                <Check className="h-4 w-4" />
                                <span>
                                  {item.status === "approved"
                                    ? "Save Changes"
                                    : "Approve"}
                                </span>
                              </button>
                            )}

                            {item.status !== "rejected" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewAction(item, "rejected")
                                }
                                disabled={isBusy}
                                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 transition cursor-pointer disabled:opacity-50"
                              >
                                <X className="h-4 w-4" />
                                <span>Reject</span>
                              </button>
                            )}

                            {item.status !== "pending" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewAction(item, "pending")
                                }
                                disabled={isBusy}
                                className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-400 cursor-pointer"
                                title="Reset to Pending"
                              >
                                <RotateCcw className="h-4 w-4" />
                              </button>
                            )}

                            {item.id && (
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                disabled={isBusy}
                                className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-500 cursor-pointer"
                                title="Delete record"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-800/70 dark:text-neutral-400 dark:border-white/10">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Hours</th>
                    <th className="px-4 py-3">OT Type &amp; Rate</th>
                    <th className="px-4 py-3">HR Note</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {displayedRequests.map((item) => {
                    const draft = getDraft(item);
                    const day = formatDayName(item.overtime_date);
                    const isBusy = busyId === item.id;
                    const isDirty =
                      Number(draft.overtime_hours) !==
                        Number(item.overtime_hours) ||
                      draft.overtime_type !== item.overtime_type ||
                      Number(draft.ot_multiplier) !==
                        Number(item.ot_multiplier) ||
                      (draft.reviewer_note || "") !==
                        (item.reviewer_note || "");

                    return (
                      <tr
                        key={item._fallbackKey}
                        className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition"
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white">
                            {item.employee_name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400 font-mono">
                            #{item.biometric_id}
                            {item.department ? ` · ${item.department}` : ""}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap font-mono text-slate-700 dark:text-neutral-200">
                          <div>{item.overtime_date}</div>
                          <div className="text-[11px] font-sans text-slate-400 dark:text-neutral-500">
                            {day || "—"}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 max-w-[240px]">
                          <p className="text-xs text-slate-600 dark:text-neutral-300 line-clamp-2">
                            {item.reason || (
                              <span className="text-slate-400 dark:text-neutral-500">
                                —
                              </span>
                            )}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max="24"
                            value={draft.overtime_hours}
                            onChange={(e) =>
                              updateDraft(item, {
                                overtime_hours: Number(e.target.value),
                              })
                            }
                            className={`${CELL_INPUT} w-16 font-mono text-center font-semibold`}
                          />
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <div className="w-[170px]">
                              <SelectMenu
                                compact
                                ariaLabel="OT Type"
                                value={draft.overtime_type}
                                onChange={(nextType) => {
                                  updateDraft(item, {
                                    overtime_type: nextType,
                                    ot_multiplier:
                                      getMultiplierForOvertimeType(nextType),
                                  });
                                }}
                                className={`${CELL_INPUT} w-full`}
                                menuClassName="min-w-[260px]"
                                options={[
                                  ...(!OVERTIME_TYPES.some(
                                    (o) => o.value === draft.overtime_type
                                  ) && draft.overtime_type
                                    ? [
                                        {
                                          value: draft.overtime_type,
                                          label: draft.overtime_type,
                                        },
                                      ]
                                    : []),
                                  ...OVERTIME_TYPES.map((opt) => ({
                                    value: opt.value,
                                    label: opt.shortLabel,
                                    description: opt.label,
                                  })),
                                ]}
                              />
                            </div>
                            <span className="text-slate-400 dark:text-neutral-500">
                              ×
                            </span>
                            <input
                              type="number"
                              step="0.05"
                              min="0.5"
                              max="5"
                              value={draft.ot_multiplier}
                              onChange={(e) =>
                                updateDraft(item, {
                                  ot_multiplier: Number(e.target.value),
                                })
                              }
                              className={`${CELL_INPUT} w-16 font-mono text-center font-semibold`}
                              title="OT Pay Multiplier"
                            />
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <input
                            type="text"
                            value={draft.reviewer_note}
                            onChange={(e) =>
                              updateDraft(item, {
                                reviewer_note: e.target.value,
                              })
                            }
                            placeholder="Optional note"
                            className={`${CELL_INPUT} w-36`}
                          />
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {item.status === "approved" && (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                              Approved
                            </span>
                          )}
                          {item.status === "pending" && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                              Pending
                            </span>
                          )}
                          {item.status === "rejected" && (
                            <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
                              Rejected
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {(item.status !== "approved" || isDirty) && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewAction(item, "approved")
                                }
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>
                                  {item.status === "approved"
                                    ? "Save Changes"
                                    : "Approve"}
                                </span>
                              </button>
                            )}

                            {item.status !== "rejected" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewAction(item, "rejected")
                                }
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition cursor-pointer disabled:opacity-50"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                            )}

                            {item.status !== "pending" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewAction(item, "pending")
                                }
                                disabled={isBusy}
                                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-400 dark:hover:text-white transition cursor-pointer"
                                title="Reset to Pending"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {item.id && (
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                disabled={isBusy}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-neutral-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition cursor-pointer"
                                title="Delete record"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {visibleRequests.length > displayedRequests.length && (
              <div className="border-t border-slate-100 dark:border-white/5 px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 25)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                >
                  Show more ({visibleRequests.length - displayedRequests.length} remaining)
                </button>
              </div>
            )}
            </>
          )}
        </div>
      </div>

      {/* Modal: Log Overtime for Employee */}
      {showAddModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAddModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3 mb-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Log Overtime for Employee
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Add an overtime entry directly on behalf of an employee.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleManualAdd} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Employee *
                </label>
                <SelectMenu
                  searchable
                  searchPlaceholder="Search employee…"
                  placeholder="Select employee…"
                  value={manualBioId}
                  onChange={setManualBioId}
                  options={employees.map((emp) => ({
                    value: emp.biometric_id,
                    label: `${emp.name} (#${emp.biometric_id}${emp.department ? ` · ${emp.department}` : ""})`,
                  }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Date of Overtime *
                  </label>
                  <input
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    required
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Total Hours *
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    max="24"
                    step="0.5"
                    value={manualHours}
                    onChange={(e) => setManualHours(e.target.value)}
                    required
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Overtime Type *
                  </label>
                  <SelectMenu
                    ariaLabel="Overtime type"
                    value={manualType}
                    onChange={(v) => {
                      setManualType(v);
                      setManualMultiplier(String(getMultiplierForOvertimeType(v)));
                    }}
                    options={OVERTIME_TYPES.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Multiplier *
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.5"
                    max="5"
                    value={manualMultiplier}
                    onChange={(e) => setManualMultiplier(e.target.value)}
                    required
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Reason *
                </label>
                <textarea
                  rows={2}
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="Reason for overtime…"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 resize-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manualAutoApprove}
                  onChange={(e) => setManualAutoApprove(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Approve immediately (syncs to Payroll right away)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualSaving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 cursor-pointer disabled:opacity-50"
                >
                  {manualSaving ? "Saving…" : "Save Overtime"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PortalShell>
  );
}

