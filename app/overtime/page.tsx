"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Send,
  Trash2,
  UserCheck,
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
  type DateRangePreset,
} from "@/lib/date-ranges";
import {
  OVERTIME_TYPES,
  getMultiplierForOvertimeType,
  type OvertimeRequestStatus,
} from "@/lib/overtime-types";
import type { PortalEmployeeProfile } from "@/lib/portal-auth";

interface EmployeeOtItem {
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
  reviewer_note: string | null;
  created_at: string;
}

interface OtCounts {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
  approvedHours: number;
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

const INPUT_CLASS =
  "w-full h-12 sm:h-10 rounded-lg border border-slate-300 bg-white px-3.5 sm:px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-blue-500 transition";

export default function EmployeeOvertimePage() {
  const router = useRouter();
  const toast = useToast();
  const [employee, setEmployee] = useState<PortalEmployeeProfile | null>(null);
  const [requests, setRequests] = useState<EmployeeOtItem[]>([]);
  const [counts, setCounts] = useState<OtCounts>({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    approvedHours: 0,
  });
  const [statusFilter, setStatusFilter] = useState<
    "all" | OvertimeRequestStatus
  >("pending");
  const [dateRangePreset, setDateRangePreset] =
    useState<DateRangePreset>("current_cutoff");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [todayYmd, setTodayYmd] = useState("");
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Form state
  const [overtimeDate, setOvertimeDate] = useState("");
  const [overtimeHours, setOvertimeHours] = useState("2");
  const [overtimeType, setOvertimeType] = useState(OVERTIME_TYPES[0].value);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    setOvertimeDate((prev) => prev || getTodayDateString());
    setTodayYmd(getManilaTodayDateString());
  }, []);

  const loadOvertime = useCallback(async () => {
    try {
      const res = await fetch("/api/overtime", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load overtime requests.");
      }

      if (data.role === "admin") {
        router.replace("/overtime/admin");
        return;
      }

      setEmployee(data.employee || null);
      setRequests(data.requests || []);
      setCounts(
        data.counts || {
          all: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          approvedHours: 0,
        }
      );
      setFetchError(null);
    } catch (err: unknown) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load overtime requests."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadOvertime();
  }, [loadOvertime]);

  const selectedMultiplier = getMultiplierForOvertimeType(overtimeType);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    try {
      const res = await fetch("/api/overtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          overtime_date: overtimeDate,
          overtime_hours: Number(overtimeHours),
          overtime_type: overtimeType,
          reason: reason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit overtime request.");
      }

      setSubmitSuccess(
        `Submitted ${overtimeHours}h overtime request for ${overtimeDate}. Pending HR approval.`
      );
      setReason("");
      await loadOvertime();
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to submit overtime request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (id: string) => {
    if (!window.confirm("Cancel this pending overtime request?")) return;
    setCancellingId(id);
    try {
      const res = await fetch(`/api/overtime/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel request.");
      toast.success("Overtime request cancelled.");
      await loadOvertime();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to cancel request.");
    } finally {
      setCancellingId(null);
    }
  };

  const dateBounds = getDateRangeBounds(dateRangePreset, customFrom, customTo, todayYmd);
  const visibleRequests = requests.filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (statusFilter !== "pending" && !isDateInRange(r.overtime_date, dateBounds)) {
      return false;
    }
    return true;
  });

  return (
    <PortalShell
      activeApp="overtime"
      defaultRole="employee"
      pendingOtCount={loading ? undefined : counts.pending}
    >
      <div className="space-y-6">
        <RequestsTabs role="employee" active="overtime" />
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Overtime Requests
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              File your overtime hours for HR approval. Approved hours sync automatically to payroll.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-300">
              Pending: <strong className="font-mono">{counts.pending}</strong>
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-300">
              Approved:{" "}
              <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                {counts.approvedHours}h
              </strong>
            </span>
          </div>
        </div>

        {fetchError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Clean Overtime Application Form */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-neutral-900">
            <div className="mb-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                New Overtime Application
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                Your name and Biometric ID are attached automatically.
              </p>
            </div>

            {employee && (
              <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-800/60 flex items-center gap-2.5">
                <UserCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div className="min-w-0 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {employee.name}
                  </div>
                  <div className="text-slate-500 dark:text-neutral-400">
                    Biometric ID #{employee.biometric_id}
                    {employee.department ? ` · ${employee.department}` : ""}
                  </div>
                </div>
              </div>
            )}

            {submitError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {submitError}
              </div>
            )}

            {submitSuccess && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                {submitSuccess}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Date of Overtime */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Date of Overtime <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={overtimeDate}
                  onChange={(e) => setOvertimeDate(e.target.value)}
                  required
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              {/* Total Overtime Hours */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Total Overtime Hours <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-neutral-500">
                    Number only (0.5 – 24)
                  </span>
                </div>
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={overtimeHours}
                  onChange={(e) => setOvertimeHours(e.target.value)}
                  placeholder="e.g. 2"
                  required
                  className={`${INPUT_CLASS} font-mono`}
                />
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {["1", "2", "3", "4", "6", "8"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setOvertimeHours(preset)}
                      className={`min-h-[40px] sm:min-h-0 rounded-lg sm:rounded-md border px-3.5 py-2 sm:px-2.5 sm:py-1 font-mono text-sm sm:text-xs font-medium transition cursor-pointer ${
                        overtimeHours === preset
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-400"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                      }`}
                    >
                      {preset}h
                    </button>
                  ))}
                </div>
              </div>

              {/* Overtime Type */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Overtime Type <span className="text-rose-500">*</span>
                  </label>
                  <span className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                    {selectedMultiplier}× rate
                  </span>
                </div>
                <SelectMenu
                  ariaLabel="Overtime type"
                  value={overtimeType}
                  onChange={setOvertimeType}
                  options={OVERTIME_TYPES.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              </div>

              {/* Reason */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Reason for Overtime <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Briefly describe the work or shift coverage completed..."
                  required
                  minLength={3}
                  className="w-full rounded-lg border border-slate-300 bg-white p-3.5 sm:p-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-blue-500 transition resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !employee}
                className="w-full h-11 sm:h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? "Submitting…" : "Submit Request"}</span>
              </button>
            </form>
          </section>

          {/* Right: My Filing History */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            <div className="border-b border-slate-200 dark:border-white/10 px-5 py-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  My Filings ({counts.all})
                </h2>

                <div className="grid grid-cols-4 sm:inline-flex sm:flex-nowrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-800">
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
                      onClick={() => setStatusFilter(tab.id)}
                      className={`rounded-md px-1.5 sm:px-2.5 py-1.5 sm:py-1 text-[11px] sm:text-xs font-medium whitespace-nowrap text-center transition cursor-pointer ${
                        statusFilter === tab.id
                          ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                          : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {statusFilter !== "pending" && (
                <DateRangeFilter
                  preset={dateRangePreset}
                  onPresetChange={setDateRangePreset}
                  customFrom={customFrom}
                  customTo={customTo}
                  onCustomFromChange={setCustomFrom}
                  onCustomToChange={setCustomTo}
                />
              )}
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-neutral-400">
                Loading your overtime filings…
              </div>
            ) : visibleRequests.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FileText className="h-7 w-7 text-slate-300 dark:text-neutral-600 mx-auto" />
                <p className="text-sm text-slate-500 dark:text-neutral-400">
                  No overtime requests in this view.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {visibleRequests.map((item) => {
                  const day = formatDayName(item.overtime_date);
                  return (
                    <div
                      key={item._fallbackKey}
                      className="p-5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-white">
                            <Calendar className="h-3.5 w-3.5 text-slate-400 dark:text-neutral-500" />
                            {item.overtime_date}
                            {day && (
                              <span className="font-sans font-normal text-xs text-slate-500 dark:text-neutral-400">
                                ({day})
                              </span>
                            )}
                          </span>
                          <span className="text-slate-300 dark:text-neutral-700">•</span>
                          <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                            {item.overtime_hours}h
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-neutral-800 dark:text-neutral-300">
                            {item.overtime_type} ({item.ot_multiplier}×)
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {item.status === "approved" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Approved
                            </span>
                          )}
                          {item.status === "pending" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                              <Clock className="h-3 w-3" />
                              Pending
                            </span>
                          )}
                          {item.status === "rejected" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
                              <XCircle className="h-3 w-3" />
                              Rejected
                            </span>
                          )}

                          {item.status === "pending" && item.id && (
                            <button
                              type="button"
                              onClick={() => handleCancelRequest(item.id!)}
                              disabled={cancellingId === item.id}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-neutral-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition cursor-pointer"
                              title="Cancel pending request"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {item.reason && (
                        <p className="text-sm text-slate-600 dark:text-neutral-300 leading-relaxed">
                          {item.reason}
                        </p>
                      )}

                      {item.reviewer_note && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
                          <span className="font-semibold text-slate-800 dark:text-white">
                            HR Note:
                          </span>{" "}
                          {item.reviewer_note}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </PortalShell>
  );
}

