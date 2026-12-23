"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Paperclip,
  Send,
  Trash2,
  Upload,
  UserCheck,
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
  isDateInRange,
  type DateRangePreset,
} from "@/lib/date-ranges";
import {
  ABSENCE_DURATION_OPTIONS,
  ABSENCE_REASON_CATEGORIES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  computeInclusiveDays,
  computeIsLateNotice,
  computeTotalAbsenceDays,
  getDurationLabel,
  getManilaTodayDateString,
  isMedCertRequired,
  type AbsenceDurationType,
  type AbsenceReasonCategory,
  type AbsenceRequestRecord,
  type AbsenceStatus,
} from "@/lib/absence-types";
import type { PortalEmployeeProfile } from "@/lib/portal-auth";

const INPUT_CLASS =
  "w-full h-12 sm:h-10 rounded-lg border border-slate-300 bg-white px-3.5 sm:px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-blue-500 transition";

export default function EmployeeAbsencesPage() {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [employee, setEmployee] = useState<PortalEmployeeProfile | null>(null);
  const [requests, setRequests] = useState<AbsenceRequestRecord[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [statusFilter, setStatusFilter] = useState<"all" | AbsenceStatus>("pending");
  const [dateRangePreset, setDateRangePreset] =
    useState<DateRangePreset>("current_cutoff");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [todayYmd, setTodayYmd] = useState("");
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [absenceSummary, setAbsenceSummary] = useState<{
    month: { approved: number; unfiled: number; total: number };
    year: { approved: number; unfiled: number; total: number };
    monthLabel: string;
    yearLabel: string;
  } | null>(null);

  // Form state
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [durationType, setDurationType] =
    useState<AbsenceDurationType>("whole_day");
  const [reasonCategory, setReasonCategory] =
    useState<AbsenceReasonCategory>("Personal Illness");
  const [reasonDetails, setReasonDetails] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [policyAcknowledged, setPolicyAcknowledged] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(
    null
  );

  useEffect(() => {
    const today = getManilaTodayDateString();
    setTodayYmd(today);
    setStartDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
  }, []);

  const loadAbsences = useCallback(async () => {
    try {
      const res = await fetch("/api/absences", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load absence requests.");
      }

      if (data.role === "admin") {
        router.replace("/absences/admin");
        return;
      }

      setEmployee(data.employee || null);
      setRequests(data.requests || []);
      setCounts(
        data.counts || { all: 0, pending: 0, approved: 0, rejected: 0 }
      );
      setNeedsMigration(Boolean(data.needsMigration));
      setFetchError(null);
    } catch (err: unknown) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load absence requests."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadAbsences();
    fetch("/api/portal/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.absenceSummary) {
          setAbsenceSummary(data.absenceSummary);
        }
      })
      .catch(() => {
        // Non-blocking
      });
  }, [loadAbsences]);

  // Derived business rules
  const inclusiveDays = useMemo(
    () => computeInclusiveDays(startDate, endDate),
    [startDate, endDate]
  );
  const isMultiDay = inclusiveDays !== null && inclusiveDays > 1;
  const effectiveDuration: AbsenceDurationType = isMultiDay
    ? "whole_day"
    : durationType;

  const totalDays = useMemo(
    () => computeTotalAbsenceDays(startDate, endDate, effectiveDuration),
    [startDate, endDate, effectiveDuration]
  );

  const willBeLateNotice = useMemo(
    () =>
      startDate
        ? computeIsLateNotice(startDate, reasonCategory)
        : false,
    [startDate, reasonCategory]
  );

  const medCertRequired = useMemo(
    () => isMedCertRequired(reasonCategory, totalDays),
    [reasonCategory, totalDays]
  );

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (!endDate || nextStart > endDate) {
      setEndDate(nextStart);
    }
  };

  const handleFileSelect = (file: File | null) => {
    setSubmitError(null);
    if (!file) {
      setAttachment(null);
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setSubmitError("File is larger than 5 MB. Please upload a smaller file.");
      return;
    }
    if (
      !(ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type)
    ) {
      setSubmitError(
        "Unsupported file format. Allowed: JPEG, PNG, WebP, or PDF."
      );
      return;
    }
    setAttachment(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    try {
      if (inclusiveDays === null) {
        throw new Error("End Date must be on or after Start Date.");
      }
      if (reasonCategory === "Others" && reasonDetails.trim().length < 3) {
        throw new Error(
          'Please explain further in the details box when selecting "Others".'
        );
      }
      if (medCertRequired && !attachment) {
        throw new Error(
          "A Medical Certificate is required for Personal Illness absences of 2 or more consecutive days."
        );
      }
      if (!policyAcknowledged) {
        throw new Error(
          "Please acknowledge the company's absence policies before submitting."
        );
      }

      const formData = new FormData();
      formData.append("start_date", startDate);
      formData.append("end_date", endDate);
      formData.append("duration_type", effectiveDuration);
      formData.append("reason_category", reasonCategory);
      formData.append("reason_details", reasonDetails.trim());
      formData.append("policy_acknowledged", "true");
      if (attachment) {
        formData.append("attachment", attachment);
      }

      const res = await fetch("/api/absences", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit absence request.");
      }

      setSubmitSuccess(
        `Notice of Absence (${totalDays} ${totalDays === 1 ? "day" : "days"}) submitted for HR review.`
      );
      setReasonDetails("");
      setAttachment(null);
      setPolicyAcknowledged(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadAbsences();
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to submit absence request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm("Cancel this pending absence request?")) return;
    setCancellingId(id);
    try {
      const res = await fetch(`/api/absences/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel request.");
      toast.success("Absence request cancelled.");
      await loadAbsences();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to cancel request.");
    } finally {
      setCancellingId(null);
    }
  };

  const handleViewAttachment = async (id: string) => {
    setOpeningAttachmentId(id);
    try {
      const res = await fetch(`/api/absences/${id}/attachment`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to open attachment.");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Unable to open attachment.");
    } finally {
      setOpeningAttachmentId(null);
    }
  };

  const dateBounds = getDateRangeBounds(dateRangePreset, customFrom, customTo, todayYmd);
  const visibleRequests = requests.filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (statusFilter !== "pending" && !isDateInRange(r.start_date, dateBounds)) {
      return false;
    }
    return true;
  });

  return (
    <PortalShell
      activeApp="absences"
      defaultRole="employee"
      pendingAbsenceCount={loading ? undefined : counts.pending}
    >
      <div className="space-y-6">
        <RequestsTabs role="employee" active="absences" />
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Notice of Absence
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              File planned absences, sick leave, or emergencies and track approval status.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs">
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-300">
              Pending: <strong className="font-mono">{counts.pending}</strong>
            </span>
          </div>
        </div>

        {needsMigration && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            The Absences table is not set up in Supabase yet. Ask HR/Admin to run the database migration.
          </div>
        )}

        {fetchError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Notice of Absence Form */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs dark:border-white/10 dark:bg-neutral-900">
            <div className="mb-5 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  File Absence Request
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                  Your identity is attached automatically from your session.
                </p>
              </div>
              {totalDays !== null && (
                <span className="shrink-0 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-1 font-mono text-xs font-semibold text-blue-700 dark:bg-blue-500/15 dark:border-blue-500/30 dark:text-blue-400">
                  {totalDays} {totalDays === 1 ? "day" : "days"}
                </span>
              )}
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
              {/* Start & End Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Start Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    End Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    min={startDate || undefined}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>

              {/* Duration Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Duration <span className="text-rose-500">*</span>
                  </label>
                  {isMultiDay && (
                    <span className="text-[11px] text-slate-400 dark:text-neutral-500">
                      Locked to Whole Day for multi-day range
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {ABSENCE_DURATION_OPTIONS.map((opt) => {
                    const disabled = isMultiDay && opt.value !== "whole_day";
                    const selected = effectiveDuration === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={disabled}
                        onClick={() => setDurationType(opt.value)}
                        className={`min-h-[44px] sm:min-h-0 rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                          selected
                            ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-400"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300"
                        } ${disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
                      >
                        <div>{opt.shortLabel}</div>
                        <div className="text-[10px] font-mono opacity-75">
                          {isMultiDay && opt.value === "whole_day"
                            ? `${inclusiveDays}d`
                            : `${opt.days}d`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reason Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  Reason <span className="text-rose-500">*</span>
                </label>
                <SelectMenu
                  ariaLabel="Absence reason"
                  value={reasonCategory}
                  onChange={(v) => setReasonCategory(v as AbsenceReasonCategory)}
                  options={ABSENCE_REASON_CATEGORIES.map((cat) => ({
                    value: cat,
                    label: cat,
                  }))}
                />
              </div>

              {/* Non-blocking 3-day Late Notice Warning */}
              {willBeLateNotice && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-800 dark:text-amber-300">
                    <span className="font-semibold">Late Notice:</span> Planned
                    absences and half-days should be filed at least 3 calendar
                    days in advance. You can still submit, and this request will
                    be tagged as <strong>Late Notice</strong> for HR review.
                  </div>
                </div>
              )}

              {/* Reason Details */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    {reasonCategory === "Others"
                      ? "Please explain further"
                      : "Additional Details"}
                    {reasonCategory === "Others" && (
                      <span className="text-rose-500"> *</span>
                    )}
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-neutral-500">
                    {reasonCategory === "Others" ? "Required" : "Optional"}
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={reasonDetails}
                  onChange={(e) => setReasonDetails(e.target.value)}
                  required={reasonCategory === "Others"}
                  placeholder={
                    reasonCategory === "Others"
                      ? "Please explain the reason for your absence..."
                      : "Any helpful details for your supervisor / HR..."
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white p-3.5 sm:p-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 resize-none"
                />
              </div>

              {/* Medical Certificate Drag-and-Drop Uploader */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Medical Certificate / Supporting Document
                    {medCertRequired && (
                      <span className="text-rose-500"> *</span>
                    )}
                  </label>
                  <span
                    className={`text-[11px] font-semibold ${
                      medCertRequired
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-slate-400 dark:text-neutral-500"
                    }`}
                  >
                    {medCertRequired ? "Required (2+ sick days)" : "Optional"}
                  </span>
                </div>

                {reasonCategory === "Personal Illness" && (
                  <p className="mb-2 text-[11px] text-slate-500 dark:text-neutral-400">
                    {medCertRequired
                      ? "A medical certificate is required for 2 or more consecutive sick days."
                      : "Note: Management may also request a medical certificate for repeated 1-day sick absences."}
                  </p>
                )}

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const dropped = e.dataTransfer.files?.[0] || null;
                    handleFileSelect(dropped);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-lg border-2 border-dashed p-4 text-center transition cursor-pointer ${
                    dragActive
                      ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/10"
                      : medCertRequired && !attachment
                        ? "border-rose-300 bg-rose-50/40 dark:border-rose-500/40 dark:bg-rose-500/5"
                        : "border-slate-300 bg-slate-50/70 hover:border-blue-400 dark:border-white/15 dark:bg-neutral-800/50"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) =>
                      handleFileSelect(e.target.files?.[0] || null)
                    }
                    className="hidden"
                  />

                  {attachment ? (
                    <div className="flex items-center justify-between gap-2 text-left">
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {attachment.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                            {(attachment.size / 1024).toFixed(0)} KB
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFileSelect(null);
                          if (fileInputRef.current)
                            fileInputRef.current.value = "";
                        }}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-neutral-700 dark:hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Upload className="h-5 w-5 text-slate-400 mx-auto" />
                      <p className="text-xs font-medium text-slate-700 dark:text-neutral-300">
                        Tap to choose or drag &amp; drop file
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-neutral-500">
                        JPEG, PNG, WebP, or PDF (max 5 MB)
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Policy Acknowledgment Checkbox */}
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-neutral-800/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyAcknowledged}
                  onChange={(e) => setPolicyAcknowledged(e.target.checked)}
                  required
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                />
                <span className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                  I agree to the company&apos;s absence policies (3-day advance
                  notice for planned/half-day absences; medical certificate for
                  2+ consecutive sick days).
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || !employee || needsMigration}
                className="w-full h-11 sm:h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>
                  {submitting ? "Submitting…" : "Submit Notice of Absence"}
                </span>
              </button>
            </form>
          </section>

          {/* RIGHT: My Absence History */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            <div className="border-b border-slate-200 dark:border-white/10 px-5 py-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  My Absence History ({counts.all})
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

              {absenceSummary && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-white/10 dark:bg-neutral-800/60">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="text-slate-600 dark:text-neutral-300">
                      This Month ({absenceSummary.monthLabel}):{" "}
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {absenceSummary.month.total}{" "}
                        {absenceSummary.month.total === 1 ? "day" : "days"}
                      </strong>
                    </span>
                    <span className="text-slate-600 dark:text-neutral-300">
                      This Year ({absenceSummary.yearLabel}):{" "}
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {absenceSummary.year.total}{" "}
                        {absenceSummary.year.total === 1 ? "day" : "days"}
                      </strong>
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-neutral-500">
                    Excludes Day Offs &amp; Holidays
                  </span>
                </div>
              )}
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-neutral-400">
                Loading your absence history…
              </div>
            ) : visibleRequests.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FileText className="h-7 w-7 text-slate-300 dark:text-neutral-600 mx-auto" />
                <p className="text-sm text-slate-500 dark:text-neutral-400">
                  No absence requests in this view.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {visibleRequests.map((item) => {
                  const dateLabel =
                    item.start_date === item.end_date
                      ? item.start_date
                      : `${item.start_date} → ${item.end_date}`;
                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-white">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" />
                              {dateLabel}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-neutral-800 dark:text-neutral-300">
                              {getDurationLabel(item.duration_type)} ·{" "}
                              {item.total_days}{" "}
                              {item.total_days === 1 ? "day" : "days"}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-700 dark:text-neutral-300">
                            {item.reason_category}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.is_late_notice && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                              <AlertTriangle className="h-3 w-3" />
                              Late Notice
                            </span>
                          )}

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

                          {item.status === "approved" && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                item.is_paid
                                  ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-400"
                                  : "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-400"
                              }`}
                            >
                              {item.is_paid ? "Paid" : "Unpaid"}
                            </span>
                          )}

                          {item.status === "pending" && (
                            <button
                              type="button"
                              onClick={() => handleCancel(item.id)}
                              disabled={cancellingId === item.id}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-neutral-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition cursor-pointer"
                              title="Cancel pending request"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {item.reason_details && (
                        <p className="text-sm text-slate-600 dark:text-neutral-300">
                          {item.reason_details}
                        </p>
                      )}

                      {item.attachment_url && (
                        <button
                          type="button"
                          onClick={() => handleViewAttachment(item.id)}
                          disabled={openingAttachmentId === item.id}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:border-white/10 dark:bg-neutral-800 dark:text-blue-400 cursor-pointer"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <span>
                            {openingAttachmentId === item.id
                              ? "Opening…"
                              : "View Medical Certificate"}
                          </span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}

                      {item.admin_notes && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
                          <span className="font-semibold text-slate-800 dark:text-white">
                            Management Note:
                          </span>{" "}
                          {item.admin_notes}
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
