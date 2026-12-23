"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  Save,
  Search,
  Send,
} from "lucide-react";
import { round2 } from "@/lib/attendance-evaluator";
import {
  getThirteenthMonthDateRangeLabel,
  type ThirteenthMonthBreakdownLog,
  type ThirteenthMonthEmployeeRow,
} from "@/lib/thirteenth-month";
import SelectMenu from "@/components/ui/SelectMenu";
import BpiExportModal from "@/components/portal/BpiExportModal";
import ThirteenthMonthPayslipContent from "@/components/portal/ThirteenthMonthPayslipContent";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface ThirteenthMonthTabProps {
  onPublished?: (dateRangeLabel: string) => Promise<void> | void;
}

interface DraftEditRow {
  priorBasicInput: string;
  priorBasicNote: string;
  adjustmentInput: string;
  adjustmentNote: string;
}

function formatPhp(val: number): string {
  return (
    "₱" +
    (Number(val) || 0).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export default function ThirteenthMonthTab({
  onPublished,
}: ThirteenthMonthTabProps) {
  const toast = useToast();
  const [year, setYear] = useState<number | null>(null);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [rows, setRows] = useState<ThirteenthMonthEmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);

  const [staffFilter, setStaffFilter] = useState<"active" | "all">("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [edits, setEdits] = useState<Record<string, DraftEditRow>>({});
  const [expandedCutoffsEmpId, setExpandedCutoffsEmpId] = useState<string | null>(
    null
  );
  const [mobileExpandedEmpId, setMobileExpandedEmpId] = useState<string | null>(
    null
  );
  const [previewEmpId, setPreviewEmpId] = useState<string | null>(null);
  const [bpiModalOpen, setBpiModalOpen] = useState(false);

  useModalBehavior(Boolean(previewEmpId), () => setPreviewEmpId(null));

  const fetchYearData = useCallback(
    async (targetYear?: number | null) => {
      setLoading(true);
      try {
        const qs = targetYear ? `?year=${targetYear}` : "";
        const res = await fetch(`/api/thirteenth-month${qs}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to load 13th-month pay data.");
        }
        setYear(Number(data.year));
        setAvailableYears(
          Array.isArray(data.availableYears) ? data.availableYears : [data.year]
        );
        setRows(Array.isArray(data.rows) ? data.rows : []);
        setNeedsMigration(Boolean(data.needsMigration));
        setEdits({});
      } catch (err: unknown) {
        toast.error(
          err instanceof Error
            ? err.message
            : "Failed to load 13th-month pay data."
        );
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchYearData(null);
  }, [fetchYearData]);

  const getRowDraft = useCallback(
    (row: ThirteenthMonthEmployeeRow): DraftEditRow => {
      const existing = edits[row.employeeId];
      if (existing) return existing;
      return {
        priorBasicInput:
          row.priorBasicEarned !== 0 ? String(row.priorBasicEarned) : "",
        priorBasicNote: row.priorBasicNote || "",
        adjustmentInput:
          row.adjustmentAmount !== 0 ? String(row.adjustmentAmount) : "",
        adjustmentNote: row.adjustmentNote || "",
      };
    },
    [edits]
  );

  const updateRowDraft = (
    row: ThirteenthMonthEmployeeRow,
    patch: Partial<DraftEditRow>
  ) => {
    setEdits((prev) => {
      const base = prev[row.employeeId] || {
        priorBasicInput:
          row.priorBasicEarned !== 0 ? String(row.priorBasicEarned) : "",
        priorBasicNote: row.priorBasicNote || "",
        adjustmentInput:
          row.adjustmentAmount !== 0 ? String(row.adjustmentAmount) : "",
        adjustmentNote: row.adjustmentNote || "",
      };
      return {
        ...prev,
        [row.employeeId]: { ...base, ...patch },
      };
    });
  };

  const computedRows = useMemo(() => {
    return rows.map((row) => {
      const draft = getRowDraft(row);
      const parsedPrior = Number(draft.priorBasicInput);
      const priorBasicEarned = round2(
        Number.isFinite(parsedPrior) && parsedPrior >= 0 ? parsedPrior : 0
      );
      const parsedAdj = Number(draft.adjustmentInput);
      const adjustmentAmount = round2(
        Number.isFinite(parsedAdj) ? parsedAdj : 0
      );
      const totalNetBasicEarned = round2(
        Math.max(0, priorBasicEarned + row.portalNetBasicEarned)
      );
      const baseThirteenthMonth = round2(totalNetBasicEarned / 12);
      const netPayout = round2(
        Math.max(0, baseThirteenthMonth + adjustmentAmount)
      );

      const isDirty =
        priorBasicEarned !== row.priorBasicEarned ||
        (draft.priorBasicNote.trim() || "") !== (row.priorBasicNote || "") ||
        adjustmentAmount !== row.adjustmentAmount ||
        (draft.adjustmentNote.trim() || "") !== (row.adjustmentNote || "");

      return {
        ...row,
        priorBasicEarned,
        priorBasicNote: draft.priorBasicNote.trim() || null,
        adjustmentAmount,
        adjustmentNote: draft.adjustmentNote.trim() || null,
        totalNetBasicEarned,
        baseThirteenthMonth,
        netPayout,
        draft,
        isDirty,
      };
    });
  }, [rows, getRowDraft]);

  const dirtyRows = useMemo(
    () => computedRows.filter((r) => r.isDirty),
    [computedRows]
  );

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedRows.filter((r) => {
      if (staffFilter === "active" && !r.isActive) return false;
      if (!q) return true;
      return (
        r.employeeName.toLowerCase().includes(q) ||
        r.biometricId.toLowerCase().includes(q) ||
        String(r.department || "").toLowerCase().includes(q)
      );
    });
  }, [computedRows, staffFilter, searchQuery]);

  const totals = useMemo(() => {
    const priorTotal = round2(
      visibleRows.reduce((s, r) => s + r.priorBasicEarned, 0)
    );
    const portalNetTotal = round2(
      visibleRows.reduce((s, r) => s + r.portalNetBasicEarned, 0)
    );
    const annualBasicTotal = round2(
      visibleRows.reduce((s, r) => s + r.totalNetBasicEarned, 0)
    );
    const base13thTotal = round2(
      visibleRows.reduce((s, r) => s + r.baseThirteenthMonth, 0)
    );
    const adjTotal = round2(
      visibleRows.reduce((s, r) => s + r.adjustmentAmount, 0)
    );
    const netPayoutTotal = round2(
      visibleRows.reduce((s, r) => s + r.netPayout, 0)
    );
    const eligibleCount = visibleRows.filter(
      (r) => r.totalNetBasicEarned > 0 || r.netPayout > 0
    ).length;

    return {
      priorTotal,
      portalNetTotal,
      annualBasicTotal,
      base13thTotal,
      adjTotal,
      netPayoutTotal,
      eligibleCount,
    };
  }, [visibleRows]);

  const saveDirtyEntries = async (silent?: boolean): Promise<boolean> => {
    if (!year || dirtyRows.length === 0) return true;
    setSaving(true);
    try {
      const res = await fetch("/api/thirteenth-month", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year,
          items: dirtyRows.map((r) => ({
            employee_id: r.employeeId,
            prior_basic_earned: r.priorBasicEarned,
            prior_basic_note: r.priorBasicNote,
            adjustment_amount: r.adjustmentAmount,
            adjustment_note: r.adjustmentNote,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save 13th-month entries.");
      }
      if (Array.isArray(data.rows)) {
        setRows(data.rows);
      }
      setEdits({});
      if (!silent) {
        toast.success(`Saved ${dirtyRows.length} 13th-month record(s).`);
      }
      return true;
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save 13th-month entries."
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!year) return;
    if (totals.eligibleCount === 0) {
      toast.error("No eligible staff with earned basic salary > ₱0 to publish.");
      return;
    }
    const label = getThirteenthMonthDateRangeLabel(year);
    const confirmed = window.confirm(
      `Publish ${label} payslips to ${totals.eligibleCount} employee portal(s)?\n\nTotal Net Payout: ${formatPhp(totals.netPayoutTotal)}\nRe-publishing updates existing ${label} payslips without duplicating.`
    );
    if (!confirmed) return;

    setPublishing(true);
    try {
      if (dirtyRows.length > 0) {
        const saved = await saveDirtyEntries(true);
        if (!saved) {
          setPublishing(false);
          return;
        }
      }

      const eligibleIds = visibleRows
        .filter((r) => r.totalNetBasicEarned > 0 || r.netPayout > 0)
        .map((r) => r.employeeId);

      const res = await fetch("/api/thirteenth-month", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year,
          includeInactive: staffFilter === "all",
          employeeIds: eligibleIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish 13th-month payslips.");
      }
      if (Array.isArray(data.rows)) {
        setRows(data.rows);
      }
      toast.success(
        `Published ${data.count} payslips for ${data.dateRange}!`
      );
      await onPublished?.(String(data.dateRange || label));
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to publish 13th-month payslips."
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleExportCsv = () => {
    if (!year) return;
    const headers = [
      "Biometric ID",
      "Employee Name",
      "Department",
      "Status",
      "Pre-Portal Basic Earned",
      "Portal Gross Basic",
      "Portal Late/UT Ded.",
      "Portal Net Basic Earned",
      "Total Annual Basic Earned",
      "Base 13th-Month (Div 12)",
      "Adjustment",
      "Adjustment Note",
      "Net 13th-Month Payout",
    ];
    const csvRows = visibleRows.map((r) =>
      [
        r.biometricId,
        `"${r.employeeName.replace(/"/g, '""')}"`,
        `"${(r.department || "N/A").replace(/"/g, '""')}"`,
        r.isActive ? "Active" : "Inactive",
        r.priorBasicEarned.toFixed(2),
        r.portalGrossBasic.toFixed(2),
        r.portalLateUtDeductions.toFixed(2),
        r.portalNetBasicEarned.toFixed(2),
        r.totalNetBasicEarned.toFixed(2),
        r.baseThirteenthMonth.toFixed(2),
        r.adjustmentAmount.toFixed(2),
        `"${(r.adjustmentNote || "").replace(/"/g, '""')}"`,
        r.netPayout.toFixed(2),
      ].join(",")
    );
    const blob = new Blob([[headers.join(","), ...csvRows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `13th_Month_Pay_${year}.csv`;
    link.click();
  };

  const yearOptions = useMemo(() => {
    const list =
      availableYears.length > 0
        ? availableYears
        : year
          ? [year]
          : [2026];
    return list.map((y) => ({
      value: String(y),
      label: `Year ${y}`,
    }));
  }, [availableYears, year]);

  const previewRow = useMemo(
    () =>
      previewEmpId
        ? computedRows.find((r) => r.employeeId === previewEmpId) || null
        : null,
    [previewEmpId, computedRows]
  );

  return (
    <div className="space-y-4">
      {needsMigration && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
          <strong>Database Setup Required to Save Backfills:</strong> Portal
          cutoffs are already auto-calculated below. Run{" "}
          <code className="font-mono">
            supabase/migrations/20261214_security_audit_and_13th_month.sql
          </code>{" "}
          in Supabase SQL Editor so Pre-Portal Basic and Adjustment entries save
          permanently.
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-neutral-900">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            13th-Month Pay Workspace {year ? `(${year})` : ""}
          </h2>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
            Formula: (Prior / Advance Basic + Portal Basic Pay minus Late/UT) ÷ 12,
            plus/minus optional Adjustment. Statutory &amp; tax deductions are
            ₱0.00.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {year && (
            <div className="w-32">
              <SelectMenu
                value={String(year)}
                onChange={(val) => {
                  const nextYr = Number(val);
                  if (dirtyRows.length > 0) {
                    const proceed = window.confirm(
                      "Discard unsaved Pre-Portal / Adjustment edits and switch year?"
                    );
                    if (!proceed) return;
                  }
                  fetchYearData(nextYr);
                }}
                options={yearOptions}
                ariaLabel="Select 13th-Month Year"
              />
            </div>
          )}

          <div className="w-44">
            <SelectMenu
              value={staffFilter}
              onChange={(val) => setStaffFilter(val as "active" | "all")}
              options={[
                { value: "active", label: "Active Staff Only" },
                { value: "all", label: "Include Inactive" },
              ]}
              ariaLabel="Filter Staff Status"
            />
          </div>

          <button
            type="button"
            disabled={saving || dirtyRows.length === 0}
            onClick={() => saveDirtyEntries(false)}
            className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 dark:border-white/15 dark:bg-neutral-800 dark:text-white cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>
              {saving
                ? "Saving…"
                : dirtyRows.length > 0
                  ? `Save Entries (${dirtyRows.length})`
                  : "Saved"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || visibleRows.length === 0}
            className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-45 dark:border-white/15 dark:bg-neutral-800 dark:text-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setBpiModalOpen(true)}
            disabled={loading || totals.eligibleCount === 0}
            className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-45 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 cursor-pointer"
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>BPI Export</span>
          </button>

          <button
            type="button"
            disabled={publishing || loading || totals.eligibleCount === 0}
            onClick={handlePublish}
            className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>
              {publishing
                ? "Publishing…"
                : `Publish Payslips (${totals.eligibleCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <div className="text-xs text-slate-500 dark:text-neutral-400">
            Prior / Advance Basic
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white">
            {formatPhp(totals.priorTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Historical backfill &amp; advanced Dec
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <div className="text-xs text-slate-500 dark:text-neutral-400">
            Portal Net Basic Earned
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-blue-700 dark:text-blue-400">
            {formatPhp(totals.portalNetTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Auto-summed (Basic minus Late/UT)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <div className="text-xs text-slate-500 dark:text-neutral-400">
            Base 13th-Month (÷ 12)
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white">
            {formatPhp(totals.base13thTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Annual Basic: {formatPhp(totals.annualBasicTotal)}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            Total Net 13th-Month Payout
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-emerald-800 dark:text-emerald-300">
            {formatPhp(totals.netPayoutTotal)}
          </div>
          <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
            {totals.eligibleCount} eligible employee(s)
            {totals.adjTotal !== 0
              ? ` · Adj ${totals.adjTotal > 0 ? "+" : ""}${formatPhp(totals.adjTotal)}`
              : ""}
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employee, ID, or department..."
            className="h-10 sm:h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
          />
        </div>
        <div className="text-xs text-slate-500 dark:text-neutral-400">
          Showing <strong className="font-mono">{visibleRows.length}</strong>{" "}
          employee(s). Click any <strong>Portal Net Basic</strong> amount to
          inspect included cutoffs.
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-400">
          Calculating 13th-month pay ledger…
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-400">
          No employees match this filter.
        </div>
      ) : (
        <>
          {/* Mobile Expandable Cards (< md) */}
          <div className="md:hidden rounded-xl border border-slate-200 bg-white shadow-xs divide-y divide-slate-200/80 dark:border-white/10 dark:bg-neutral-900 dark:divide-white/10 overflow-hidden">
            {visibleRows.map((row) => {
              const isOpen = mobileExpandedEmpId === row.employeeId;
              return (
                <div key={row.employeeId}>
                  <button
                    type="button"
                    onClick={() =>
                      setMobileExpandedEmpId((prev) =>
                        prev === row.employeeId ? null : row.employeeId
                      )
                    }
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {row.employeeName}
                        </span>
                        {!row.isActive && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                            Inactive
                          </span>
                        )}
                        {row.publishedSlipId && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Published
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                        #{row.biometricId} · {row.department || "Unassigned"} ·{" "}
                        {row.portalCutoffs.length} cutoff(s)
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-[10px] uppercase text-slate-400">
                          Net 13th
                        </div>
                        <div className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                          {formatPhp(row.netPayout)}
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 text-slate-400 transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/70 dark:border-white/10 dark:bg-white/[0.02] space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-neutral-300 mb-1">
                            Prior / Advance Basic (₱)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.draft.priorBasicInput}
                            onChange={(e) =>
                              updateRowDraft(row, {
                                priorBasicInput: e.target.value,
                              })
                            }
                            placeholder="0.00"
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-neutral-300 mb-1">
                            Period Note
                          </label>
                          <input
                            type="text"
                            value={row.draft.priorBasicNote}
                            onChange={(e) =>
                              updateRowDraft(row, {
                                priorBasicNote: e.target.value,
                              })
                            }
                            placeholder="e.g. Jan-Oct"
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-neutral-900 space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-500">
                            Portal Net Basic ({row.portalCutoffs.length} cutoffs)
                          </span>
                          <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                            {formatPhp(row.portalNetBasicEarned)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">
                            Total Annual Basic Earned
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {formatPhp(row.totalNetBasicEarned)}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-slate-100 dark:border-white/10 pt-1">
                          <span className="font-semibold text-slate-700 dark:text-neutral-200">
                            Base 13th-Month (÷ 12)
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {formatPhp(row.baseThirteenthMonth)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-neutral-300 mb-1">
                            Adjustment (-/+ ₱)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={row.draft.adjustmentInput}
                            onChange={(e) =>
                              updateRowDraft(row, {
                                adjustmentInput: e.target.value,
                              })
                            }
                            placeholder="0.00"
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-neutral-300 mb-1">
                            Adjustment Note
                          </label>
                          <input
                            type="text"
                            value={row.draft.adjustmentNote}
                            onChange={(e) =>
                              updateRowDraft(row, {
                                adjustmentNote: e.target.value,
                              })
                            }
                            placeholder="e.g. Cash Advance"
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPreviewEmpId(row.employeeId)}
                        className="h-10 w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-white cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Preview 13th-Month Statement</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-x-auto max-h-[72vh] overflow-y-auto">
            <table className="w-full min-w-[980px] text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 uppercase tracking-wider text-[11px] font-semibold text-slate-500 border-b border-slate-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-white/10">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Prior / Advance Basic (₱)</th>
                  <th className="px-3 py-3 text-right">Portal Net Basic</th>
                  <th className="px-3 py-3 text-right">Total Basic Earned</th>
                  <th className="px-3 py-3 text-right">Base 13th (÷ 12)</th>
                  <th className="px-3 py-3">Adjustment (-/+)</th>
                  <th className="px-3 py-3 text-right text-emerald-700 dark:text-emerald-400">
                    Net Payout
                  </th>
                  <th className="px-4 py-3 text-right">Slip</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {visibleRows.map((row) => {
                  const showCutoffs = expandedCutoffsEmpId === row.employeeId;
                  return (
                    <React.Fragment key={row.employeeId}>
                      <tr className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-sm text-slate-900 dark:text-white">
                              {row.employeeName}
                            </span>
                            <span className="font-mono text-xs text-slate-400">
                              #{row.biometricId}
                            </span>
                            {!row.isActive && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                Inactive
                              </span>
                            )}
                            {row.publishedSlipId && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                <CheckCircle2 className="h-2.5 w-2.5" />
                                Published
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                            {row.department || "Unassigned"} · Daily{" "}
                            {formatPhp(row.dailyRate)}
                          </div>
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.draft.priorBasicInput}
                              onChange={(e) =>
                                updateRowDraft(row, {
                                  priorBasicInput: e.target.value,
                                })
                              }
                              placeholder="0.00"
                              className="h-8 w-28 rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                            />
                            <input
                              type="text"
                              value={row.draft.priorBasicNote}
                              onChange={(e) =>
                                updateRowDraft(row, {
                                  priorBasicNote: e.target.value,
                                })
                              }
                              placeholder="Jan-Oct"
                              title="Optional period note (e.g. Jan-Oct)"
                              className="h-8 w-24 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-200"
                            />
                          </div>
                        </td>

                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCutoffsEmpId((prev) =>
                                prev === row.employeeId ? null : row.employeeId
                              )
                            }
                            className="inline-flex flex-col items-end text-right hover:underline cursor-pointer"
                          >
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                              {formatPhp(row.portalNetBasicEarned)}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {row.portalCutoffs.length} cutoff(s){" "}
                              {row.portalLateUtDeductions > 0
                                ? `(-${formatPhp(row.portalLateUtDeductions)} L/UT)`
                                : ""}
                            </span>
                          </button>
                        </td>

                        <td className="px-3 py-3 text-right font-mono font-semibold text-slate-800 dark:text-neutral-200">
                          {formatPhp(row.totalNetBasicEarned)}
                        </td>

                        <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {formatPhp(row.baseThirteenthMonth)}
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              value={row.draft.adjustmentInput}
                              onChange={(e) =>
                                updateRowDraft(row, {
                                  adjustmentInput: e.target.value,
                                })
                              }
                              placeholder="0.00"
                              className="h-8 w-24 rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                            />
                            <input
                              type="text"
                              value={row.draft.adjustmentNote}
                              onChange={(e) =>
                                updateRowDraft(row, {
                                  adjustmentNote: e.target.value,
                                })
                              }
                              placeholder="Note / CA"
                              title="Reason for adjustment or cash advance"
                              className="h-8 w-28 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-200"
                            />
                          </div>
                        </td>

                        <td className="px-3 py-3 text-right font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                          {formatPhp(row.netPayout)}
                        </td>

                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setPreviewEmpId(row.employeeId)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                          >
                            Preview
                          </button>
                        </td>
                      </tr>

                      {showCutoffs && (
                        <tr className="bg-slate-50/90 dark:bg-white/[0.03]">
                          <td colSpan={8} className="px-6 py-3">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-2">
                              Published Portal Cutoffs Included for{" "}
                              {row.employeeName} ({year})
                            </div>
                            {row.portalCutoffs.length === 0 ? (
                              <div className="text-xs text-slate-500 dark:text-neutral-400">
                                No published portal cutoff payslips found in{" "}
                                {year} for Biometric ID #{row.biometricId}.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {row.portalCutoffs.map((c, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-neutral-900"
                                  >
                                    <div className="font-mono font-semibold text-slate-800 dark:text-neutral-200">
                                      {c.dateRange}
                                    </div>
                                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400">
                                      <span>
                                        Basic {formatPhp(c.basicPay)}
                                        {c.lateUt > 0
                                          ? ` - L/UT ${formatPhp(c.lateUt)}`
                                          : ""}
                                      </span>
                                      <strong className="font-mono text-blue-700 dark:text-blue-400">
                                        {formatPhp(c.netBasic)}
                                      </strong>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 z-10 bg-slate-50 border-t-2 border-slate-200 font-bold dark:bg-neutral-900 dark:border-white/15">
                <tr>
                  <td className="px-4 py-3 text-xs uppercase tracking-wider text-slate-600 dark:text-neutral-300">
                    Grand Total ({visibleRows.length} Staff)
                  </td>
                  <td className="px-3 py-3 font-mono text-slate-900 dark:text-white">
                    {formatPhp(totals.priorTotal)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-blue-700 dark:text-blue-400">
                    {formatPhp(totals.portalNetTotal)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-900 dark:text-white">
                    {formatPhp(totals.annualBasicTotal)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-900 dark:text-white">
                    {formatPhp(totals.base13thTotal)}
                  </td>
                  <td className="px-3 py-3 font-mono text-slate-700 dark:text-neutral-300">
                    {totals.adjTotal > 0
                      ? `+${formatPhp(totals.adjTotal)}`
                      : formatPhp(totals.adjTotal)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-sm text-emerald-700 dark:text-emerald-400">
                    {formatPhp(totals.netPayoutTotal)}
                  </td>
                  <td className="px-4 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {/* BPI Export Modal for 13th-Month Pay */}
      {year && (
        <BpiExportModal
          open={bpiModalOpen}
          title={`BPI Export (13th-Month Pay ${year})`}
          fileNameBase={`13th_Month_${year}`}
          defaultRemarkSuffix="13th"
          candidates={visibleRows.map((r) => ({
            biometricId: r.biometricId,
            employeeName: r.employeeName,
            netPay: r.netPayout,
            bankName: r.bankName ?? null,
            bankAccountNumber: r.bankAccountNumber ?? null,
          }))}
          onClose={() => setBpiModalOpen(false)}
        />
      )}

      {/* Preview 13th-Month Payslip Modal */}
      {previewRow && year && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewEmpId(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 print:bg-white print:p-0 print:block print:static print:w-full print:h-full"
        >
          <ThirteenthMonthPayslipContent
            employeeName={previewRow.employeeName}
            biometricId={previewRow.biometricId}
            department={previewRow.department || "N/A"}
            dailyRate={previewRow.dailyRate}
            hourlyRate={previewRow.hourlyRate}
            dateRangeLabel={getThirteenthMonthDateRangeLabel(year)}
            breakdown={
              {
                kind: "13th_month_breakdown",
                year,
                priorBasicEarned: previewRow.priorBasicEarned,
                priorBasicNote: previewRow.priorBasicNote,
                portalGrossBasic: previewRow.portalGrossBasic,
                portalLateUtDeductions: previewRow.portalLateUtDeductions,
                portalNetBasicEarned: previewRow.portalNetBasicEarned,
                portalCutoffs: previewRow.portalCutoffs,
                totalNetBasicEarned: previewRow.totalNetBasicEarned,
                baseThirteenthMonth: previewRow.baseThirteenthMonth,
                adjustmentAmount: previewRow.adjustmentAmount,
                adjustmentNote: previewRow.adjustmentNote,
                netPayout: previewRow.netPayout,
              } satisfies ThirteenthMonthBreakdownLog
            }
            onClose={() => setPreviewEmpId(null)}
          />
        </div>
      )}
    </div>
  );
}
