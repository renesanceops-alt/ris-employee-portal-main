"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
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
  ABSENCE_DURATION_OPTIONS,
  ABSENCE_REASON_CATEGORIES,
  getDurationLabel,
  type AbsenceDurationType,
  type AbsenceReasonCategory,
  type AbsenceRequestRecord,
  type AbsenceStatus,
} from "@/lib/absence-types";

interface EmployeeOption {
  id: string;
  biometric_id: string;
  name: string;
  department: string | null;
}

const MODAL_INPUT =
  "w-full h-12 sm:h-10 rounded-lg border border-slate-300 bg-white px-3.5 sm:px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-blue-500";

interface AttachmentPreview {
  url: string;
  isPdf: boolean;
  fileName: string;
}

export default function AdminAbsencesPage() {
  const router = useRouter();
  const toast = useToast();
  const [requests, setRequests] = useState<AbsenceRequestRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    lateNotice: 0,
  });
  const [needsMigration, setNeedsMigration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters (URL-synced)
  const [statusTab, setStatusTab] = useState<"pending" | "approved" | "rejected" | "all">(
    "pending"
  );
  const [dateRangePreset, setDateRangePreset] =
    useState<DateRangePreset>("current_cutoff");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [lateOnly, setLateOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(25);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [todayYmd, setTodayYmd] = useState("");

  // Review Drawer State
  const [selected, setSelected] = useState<AbsenceRequestRecord | null>(null);
  const [isPaidToggle, setIsPaidToggle] = useState(false);
  const [adminNotes, setAdminNotes] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState(false);

  // Attachment Preview State
  const [attachmentPreview, setAttachmentPreview] =
    useState<AttachmentPreview | null>(null);
  const [loadingAttachment, setLoadingAttachment] = useState(false);

  // Manual Log Absence Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [manualEmpId, setManualEmpId] = useState("");
  const [manualStartDate, setManualStartDate] = useState("");
  const [manualEndDate, setManualEndDate] = useState("");
  const [manualDuration, setManualDuration] =
    useState<AbsenceDurationType>("whole_day");
  const [manualCategory, setManualCategory] =
    useState<AbsenceReasonCategory>("Personal Illness");
  const [manualDetails, setManualDetails] = useState("");
  const [manualAutoApprove, setManualAutoApprove] = useState(true);
  const [manualIsPaid, setManualIsPaid] = useState(false);
  const [manualFile, setManualFile] = useState<File | null>(null);
  const [manualSaving, setManualSaving] = useState(false);

  useEffect(() => {
    const today = getManilaTodayDateString();
    setTodayYmd(today);
    setManualStartDate((prev) => prev || today);
    setManualEndDate((prev) => prev || today);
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

  useModalBehavior(Boolean(selected), () => setSelected(null), {
    disabled: savingAction,
  });

  const closeAddModal = useCallback(() => {
    if (manualSaving) return;
    const isDirty = Boolean(manualEmpId || manualDetails.trim() || manualFile);
    if (isDirty && !window.confirm("Discard changes?")) return;
    setShowAddModal(false);
  }, [manualSaving, manualEmpId, manualDetails, manualFile]);

  useModalBehavior(showAddModal, closeAddModal, { disabled: manualSaving });

  const loadAbsences = useCallback(async () => {
    try {
      const res = await fetch("/api/absences", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load absences.");

      if (data.role !== "admin") {
        router.replace("/absences");
        return;
      }

      const list: AbsenceRequestRecord[] = data.requests || [];
      setRequests(list);
      if (Array.isArray(data.employees)) setEmployees(data.employees);
      setCounts(
        data.counts || {
          all: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          lateNotice: 0,
        }
      );
      setNeedsMigration(Boolean(data.needsMigration));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load absences.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadAbsences();
  }, [loadAbsences]);

  const openDrawer = useCallback(async (item: AbsenceRequestRecord) => {
    setSelected(item);
    setIsPaidToggle(item.is_paid);
    setAdminNotes(item.admin_notes || "");
    setActionError(null);
    setAttachmentPreview(null);

    if (item.attachment_url) {
      setLoadingAttachment(true);
      try {
        const res = await fetch(`/api/absences/${item.id}/attachment`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (res.ok && data.url) {
          setAttachmentPreview(data);
        }
      } catch {
        // Non-blocking
      } finally {
        setLoadingAttachment(false);
      }
    }
  }, []);

  const handleDecision = async (nextStatus: AbsenceStatus) => {
    if (!selected) return;
    setActionError(null);

    if (nextStatus === "rejected" && adminNotes.trim().length < 3) {
      setActionError("Please enter a reason for rejection in Admin Notes.");
      return;
    }

    setSavingAction(true);
    try {
      const res = await fetch(`/api/absences/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          is_paid: nextStatus === "approved" ? isPaidToggle : false,
          admin_notes: adminNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");

      toast.success(
        nextStatus === "approved"
          ? `Approved absence for ${selected.employee_name}.`
          : nextStatus === "rejected"
            ? `Rejected absence for ${selected.employee_name}.`
            : `Updated absence for ${selected.employee_name}.`
      );
      setSelected(null);
      await loadAbsences();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setSavingAction(false);
    }
  };

  const handleDelete = async (item: AbsenceRequestRecord) => {
    if (
      !window.confirm(
        `Delete absence request for ${item.employee_name} (${item.start_date})?`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/absences/${item.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      if (selected?.id === item.id) setSelected(null);
      toast.success("Absence request deleted.");
      await loadAbsences();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualEmpId) return;
    setManualSaving(true);
    try {
      const selectedEmp = employees.find((emp) => emp.id === manualEmpId);
      const formData = new FormData();
      formData.append("employee_id", manualEmpId);
      formData.append("start_date", manualStartDate);
      formData.append("end_date", manualEndDate || manualStartDate);
      formData.append(
        "duration_type",
        manualStartDate !== manualEndDate ? "whole_day" : manualDuration
      );
      formData.append("reason_category", manualCategory);
      formData.append("reason_details", manualDetails.trim());
      formData.append("auto_approve", String(manualAutoApprove));
      formData.append("is_paid", String(manualAutoApprove && manualIsPaid));
      if (manualFile) {
        formData.append("attachment", manualFile);
      }

      const res = await fetch("/api/absences", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log absence.");

      setShowAddModal(false);
      setManualEmpId("");
      setManualDetails("");
      setManualFile(null);
      setManualIsPaid(false);
      toast.success(
        `Logged ${manualAutoApprove ? "approved " : ""}absence for ${selectedEmp?.name || "employee"}.`
      );
      await loadAbsences();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to log absence.");
    } finally {
      setManualSaving(false);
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
      if (statusTab !== "pending" && !isDateInRange(item.start_date, dateBounds)) {
        return false;
      }
      if (lateOnly && !item.is_late_notice) return false;
      if (!q) return true;
      return (
        item.employee_name.toLowerCase().includes(q) ||
        String(item.biometric_id ?? "").includes(q) ||
        (item.department || "").toLowerCase().includes(q) ||
        item.reason_category.toLowerCase().includes(q) ||
        (item.reason_details || "").toLowerCase().includes(q)
      );
    });
  }, [requests, statusTab, dateBounds, lateOnly, searchQuery]);

  const displayedRequests = useMemo(
    () => visibleRequests.slice(0, visibleLimit),
    [visibleRequests, visibleLimit]
  );

  return (
    <PortalShell
      activeApp="absences"
      defaultRole="admin"
      pendingAbsenceCount={loading ? undefined : counts.pending}
      fullWidth
    >
      <div className="space-y-6">
        <RequestsTabs role="admin" active="absences" />
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Absence Approvals
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              Review employee absence notices, verify medical certificates, and mark paid or unpaid leave.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition shadow-xs cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Log Absence</span>
          </button>
        </div>

        {needsMigration && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-300">
                One-time database migration required
              </p>
              <p className="text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                Run{" "}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-mono text-amber-900 dark:bg-black/30 dark:text-amber-200">
                  supabase/migrations/20261120_absences_and_employees.sql
                </code>{" "}
                in your Supabase SQL Editor.
              </p>
            </div>
          </div>
        )}

        {/* Filter Toolbar */}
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

            <button
              type="button"
              onClick={() => setLateOnly((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer ${
                lateOnly
                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Late Notice{counts.lateNotice > 0 ? ` (${counts.lateNotice})` : ""}</span>
            </button>

            <div className="relative flex-1 sm:flex-none sm:w-56">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employee, reason..."
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Queue: Mobile Cards + Desktop Table */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
          {loading ? (
            <div className="p-14 text-center text-sm text-slate-500 dark:text-neutral-400">
              Loading absence requests…
            </div>
          ) : visibleRequests.length === 0 ? (
            <div className="p-14 text-center space-y-2">
              <Clock className="h-7 w-7 text-slate-300 dark:text-neutral-600 mx-auto" />
              {statusTab === "pending" && !searchQuery && !lateOnly ? (
                <>
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    All caught up 🎉
                  </p>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    No pending absence notices waiting for review.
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
                    No matching absence requests
                  </p>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Try expanding the date range or clearing your search filter.
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-white/5">
                {displayedRequests.map((item) => {
                  const dateRange =
                    item.start_date === item.end_date
                      ? item.start_date
                      : `${item.start_date} → ${item.end_date}`;
                  return (
                    <div key={item.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-sm text-slate-900 dark:text-white">
                            {item.employee_name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-neutral-400 font-mono">
                            #{item.biometric_id ?? "—"}
                            {item.department ? ` · ${item.department}` : ""}
                          </div>
                        </div>
                        <div className="flex flex-wrap justify-end gap-1">
                          {item.is_late_notice && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                              Late Notice
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                              item.status === "approved"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400"
                                : item.status === "rejected"
                                  ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400"
                                  : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400"
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-700 dark:text-neutral-300 flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium">{dateRange}</span>
                        <span>·</span>
                        <span>
                          {getDurationLabel(item.duration_type)} ({item.total_days}d)
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-neutral-400">
                        <strong>{item.reason_category}</strong>
                        {item.reason_details ? `: ${item.reason_details}` : ""}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-slate-500 dark:text-neutral-400">
                          {item.attachment_url ? "📎 Med Cert Attached" : "No attachment"}
                        </span>
                        <button
                          type="button"
                          onClick={() => openDrawer(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Review</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-800/70 dark:text-neutral-400 dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Date(s) &amp; Duration</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3">Attachment</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {displayedRequests.map((item) => {
                      const dateRange =
                        item.start_date === item.end_date
                          ? item.start_date
                          : `${item.start_date} → ${item.end_date}`;
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition"
                        >
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="font-semibold text-sm text-slate-900 dark:text-white">
                              {item.employee_name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                              #{item.biometric_id ?? "—"}
                              {item.department ? ` · ${item.department}` : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="font-mono font-medium text-slate-900 dark:text-neutral-200">
                              {dateRange}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                              {getDurationLabel(item.duration_type)} ·{" "}
                              {item.total_days}{" "}
                              {item.total_days === 1 ? "day" : "days"}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 max-w-xs">
                            <div className="font-medium text-slate-900 dark:text-white">
                              {item.reason_category}
                            </div>
                            {item.reason_details && (
                              <p className="text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                                {item.reason_details}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {item.attachment_url ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">
                                <Paperclip className="h-3 w-3" />
                                Attached
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-neutral-500">
                                None
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.status === "approved" && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Approved ({item.is_paid ? "Paid" : "Unpaid"})
                                </span>
                              )}
                              {item.status === "pending" && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                                  <Clock className="h-3 w-3" />
                                  Pending
                                </span>
                              )}
                              {item.status === "rejected" && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
                                  <XCircle className="h-3 w-3" />
                                  Rejected
                                </span>
                              )}
                              {item.is_late_notice && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                                  Late Notice
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDrawer(item)}
                                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>
                                  {item.status === "pending" ? "Review" : "View"}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-neutral-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition cursor-pointer"
                                title="Delete request"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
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

      {/* Modal: Log Absence for Employee */}
      {showAddModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAddModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3 mb-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Log Absence for Employee
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Record an absence directly on behalf of an employee.
                </p>
              </div>
              <button
                type="button"
                onClick={closeAddModal}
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
                  value={manualEmpId}
                  onChange={setManualEmpId}
                  options={employees.map((emp) => ({
                    value: emp.id,
                    label: `${emp.name} (#${emp.biometric_id}${emp.department ? ` · ${emp.department}` : ""})`,
                  }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    value={manualStartDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setManualStartDate(v);
                      if (!manualEndDate || v > manualEndDate) {
                        setManualEndDate(v);
                      }
                    }}
                    required
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    End Date *
                  </label>
                  <input
                    type="date"
                    min={manualStartDate || undefined}
                    value={manualEndDate}
                    onChange={(e) => setManualEndDate(e.target.value)}
                    required
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Duration
                  </label>
                  <SelectMenu
                    ariaLabel="Duration"
                    disabled={manualStartDate !== manualEndDate}
                    value={
                      manualStartDate !== manualEndDate
                        ? "whole_day"
                        : manualDuration
                    }
                    onChange={(v) => setManualDuration(v as AbsenceDurationType)}
                    options={ABSENCE_DURATION_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Reason Category *
                  </label>
                  <SelectMenu
                    ariaLabel="Reason category"
                    value={manualCategory}
                    onChange={(v) => setManualCategory(v as AbsenceReasonCategory)}
                    options={ABSENCE_REASON_CATEGORIES.map((cat) => ({
                      value: cat,
                      label: cat,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Details / Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={manualDetails}
                  onChange={(e) => setManualDetails(e.target.value)}
                  placeholder="Optional reason or HR note..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Medical Cert / Proof (Optional)
                </label>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setManualFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 dark:text-neutral-300 file:mr-3 file:rounded-md file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-100 dark:file:border-white/10 dark:file:bg-neutral-800 dark:file:text-neutral-200"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5 dark:border-white/10 dark:bg-neutral-800/50">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={manualAutoApprove}
                    onChange={(e) => setManualAutoApprove(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Auto-approve immediately (syncs to Payroll)</span>
                </label>
                {manualAutoApprove && (
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-neutral-300 cursor-pointer select-none pl-5">
                    <input
                      type="checkbox"
                      checked={manualIsPaid}
                      onChange={(e) => setManualIsPaid(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Mark as Paid Leave (defaults to Unpaid)</span>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={closeAddModal}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualSaving || !manualEmpId}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {manualSaving ? "Saving…" : "Log Absence"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Slide-Over Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
          <div
            className="flex-1"
            onClick={() => !savingAction && setSelected(null)}
          />
          <div className="relative w-full max-w-lg h-full bg-white dark:bg-neutral-900 border-l border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {selected.employee_name}
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                  Biometric ID #{selected.biometric_id ?? "—"}
                  {selected.department ? ` · ${selected.department}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-neutral-800 dark:hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {selected.is_late_notice && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-800 dark:text-amber-300">
                    <strong>Late Notice Filing:</strong> Submitted fewer than 3
                    calendar days before the absence start date.
                  </div>
                </div>
              )}

              {/* Request Details Grid */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-neutral-800/50 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500 dark:text-neutral-400">
                    Dates
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    {selected.start_date === selected.end_date
                      ? selected.start_date
                      : `${selected.start_date} → ${selected.end_date}`}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500 dark:text-neutral-400">
                    Duration
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {getDurationLabel(selected.duration_type)} (
                    {selected.total_days}{" "}
                    {selected.total_days === 1 ? "day" : "days"})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500 dark:text-neutral-400">
                    Category
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {selected.reason_category}
                  </span>
                </div>
                {selected.reason_details && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                    <div className="text-xs text-slate-500 dark:text-neutral-400 mb-1">
                      Details
                    </div>
                    <p className="text-sm text-slate-800 dark:text-neutral-200 whitespace-pre-wrap">
                      {selected.reason_details}
                    </p>
                  </div>
                )}
                {selected.reviewed_by && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-neutral-400">
                    Last reviewed by <strong>{selected.reviewed_by}</strong>
                    {selected.reviewed_at
                      ? ` on ${new Date(selected.reviewed_at).toLocaleString()}`
                      : ""}
                  </div>
                )}
              </div>

              {/* Inline Medical Certificate Viewer */}
              {selected.attachment_url && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                      Medical Certificate
                    </h3>
                    {attachmentPreview && (
                      <a
                        href={attachmentPreview.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Open / Download</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {loadingAttachment ? (
                    <div className="rounded-lg border border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-white/10 dark:text-neutral-400">
                      Loading secure preview…
                    </div>
                  ) : attachmentPreview ? (
                    attachmentPreview.isPdf ? (
                      <div className="rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-100 dark:bg-neutral-800">
                        <iframe
                          src={attachmentPreview.url}
                          title="Medical Certificate PDF"
                          className="w-full h-64"
                        />
                      </div>
                    ) : (
                      <div className="rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-50 dark:bg-neutral-950 p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={attachmentPreview.url}
                          alt="Medical Certificate"
                          className="w-full max-h-72 object-contain rounded"
                        />
                      </div>
                    )
                  ) : (
                    <div className="rounded-lg border border-slate-200 p-4 text-xs text-slate-500 dark:border-white/10">
                      Unable to load attachment preview.
                    </div>
                  )}
                </div>
              )}

              {/* Approval Controls */}
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-white/10">
                <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-neutral-800/60 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Paid Leave
                    </div>
                    <div className="text-xs text-slate-500 dark:text-neutral-400">
                      Defaults to Unpaid (no-work-no-pay). Toggle on if covered by paid leave.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isPaidToggle}
                    onChange={(e) => setIsPaidToggle(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0 ml-3"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Admin Notes{" "}
                    <span className="font-normal text-slate-400">
                      (optional for approval, required for rejection)
                    </span>
                  </label>
                  <textarea
                    rows={3}
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Add approval remarks or reason for rejection..."
                    className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white resize-none"
                  />
                </div>

                {actionError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    {actionError}
                  </div>
                )}
              </div>
            </div>

            {/* Drawer Footer Actions */}
            <div className="border-t border-slate-200 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-neutral-900">
              {selected.status !== "pending" ? (
                <button
                  type="button"
                  onClick={() => handleDecision("pending")}
                  disabled={savingAction}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Pending</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDecision("rejected")}
                  disabled={savingAction}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white transition cursor-pointer disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDecision("approved")}
                  disabled={savingAction}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {savingAction
                      ? "Saving…"
                      : selected.status === "approved"
                        ? "Update Approval"
                        : "Approve"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
