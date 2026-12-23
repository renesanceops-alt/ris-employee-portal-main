"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Building2, Download, X } from "lucide-react";
import {
  BPI_PAYROLL_TIME_OPTIONS,
  buildBpiRemark,
  downloadBpiPayrollWorkbook,
  partitionBpiCandidates,
  type BpiExportCandidate,
} from "@/lib/bpi-export";
import {
  cleanBankAccountNumber,
  DEFAULT_PORTAL_SETTINGS,
} from "@/lib/portal-settings";
import SelectMenu from "@/components/ui/SelectMenu";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface BpiExportModalProps {
  open: boolean;
  title: string;
  fileNameBase: string;
  defaultRemarkSuffix?: string;
  candidates: BpiExportCandidate[];
  onClose: () => void;
}

function formatPhp(n: number): string {
  return (
    "₱" +
    (Number(n) || 0).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export default function BpiExportModal({
  open,
  title,
  fileNameBase,
  defaultRemarkSuffix = "",
  candidates,
  onClose,
}: BpiExportModalProps) {
  const toast = useToast();
  const [payrollDateYmd, setPayrollDateYmd] = useState("");
  const [payrollTime, setPayrollTime] = useState("");
  const [fundingAccount, setFundingAccount] = useState(
    DEFAULT_PORTAL_SETTINGS.bpi_funding_account || "8249565785"
  );
  const [remarkSuffix, setRemarkSuffix] = useState(defaultRemarkSuffix);
  const [confirmSkippedStep, setConfirmSkippedStep] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useModalBehavior(open, () => {
    if (confirmSkippedStep) {
      setConfirmSkippedStep(false);
      return;
    }
    onClose();
  });

  useEffect(() => {
    if (!open) return;
    setConfirmSkippedStep(false);
    setError(null);
    setRemarkSuffix(defaultRemarkSuffix);

    const todayPh = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
    }).format(new Date());
    setPayrollDateYmd(todayPh);

    let cancelled = false;
    fetch("/api/portal/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const acct = cleanBankAccountNumber(
          data?.settings?.bpi_funding_account
        );
        if (acct) setFundingAccount(acct);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, defaultRemarkSuffix]);

  const { eligible, skipped, eligibleTotal, skippedTotal } = useMemo(
    () => partitionBpiCandidates(candidates),
    [candidates]
  );

  if (!open) return null;

  const sampleRemark = buildBpiRemark(
    eligible[0]?.employeeName || "Dianne Dolor",
    payrollDateYmd || "2026-12-15",
    remarkSuffix
  );

  const executeDownload = () => {
    const cleanFunding = cleanBankAccountNumber(fundingAccount) || "";
    downloadBpiPayrollWorkbook({
      eligibleRows: eligible,
      payrollDateYmd,
      payrollTime,
      fundingAccount: cleanFunding,
      remarkSuffix,
      fileNameBase,
    });
    toast.success(
      `Downloaded BPI Excel for ${eligible.length} employee(s) (${formatPhp(eligibleTotal)}).`
    );
    onClose();
  };

  const handlePrimaryClick = () => {
    setError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payrollDateYmd)) {
      setError("Please select a valid Payroll Date.");
      return;
    }
    const cleanFunding = cleanBankAccountNumber(fundingAccount) || "";
    if (!/^\d{10}$/.test(cleanFunding)) {
      setError("Funding Account must be a 10-digit BPI account number.");
      return;
    }
    if (eligible.length === 0) {
      setError("No eligible employees with a valid 10-digit BPI account found.");
      return;
    }

    if (skipped.length > 0) {
      setConfirmSkippedStep(true);
      return;
    }

    executeDownload();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {confirmSkippedStep ? "Confirm Skipped Employees" : title}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              {confirmSkippedStep
                ? "The employees below will NOT be included in this BPI upload file."
                : "Generates a BPI BizLink-compliant .xlsx payroll file."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {confirmSkippedStep ? (
          /* Confirmation Pop-Up Step for Skipped Employees */
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>{skipped.length} employee(s)</strong> will be skipped
                from the BPI file because they have no BPI account number or are
                set to Cash / another bank.
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5 text-xs">
              {skipped.map((s) => (
                <div
                  key={`${s.biometricId}-${s.employeeName}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {s.employeeName}{" "}
                      <span className="font-mono text-[11px] font-normal text-slate-400">
                        (#{s.biometricId})
                      </span>
                    </div>
                    <div className="text-[11px] text-amber-700 dark:text-amber-400">
                      {s.reason}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-neutral-200 shrink-0">
                    {formatPhp(s.netPay)}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  Included in BPI ({eligible.length})
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  {formatPhp(eligibleTotal)}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                <div className="text-[11px] text-amber-800 dark:text-amber-300">
                  Skipped / Cash ({skipped.length})
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-amber-800 dark:text-amber-300">
                  {formatPhp(skippedTotal)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setConfirmSkippedStep(false)}
                className="h-10 sm:h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={executeDownload}
                className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Confirm &amp; Download BPI File</span>
              </button>
            </div>
          </div>
        ) : (
          /* Main Export Config Step */
          <div className="p-5 space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Payroll Date (MM/DD/YYYY)
                </label>
                <input
                  type="date"
                  value={payrollDateYmd}
                  onChange={(e) => setPayrollDateYmd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Payroll Time
                </label>
                <SelectMenu
                  value={payrollTime}
                  onChange={setPayrollTime}
                  options={BPI_PAYROLL_TIME_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                  ariaLabel="Payroll Time"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Funding Account (10-digit)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={fundingAccount}
                  onChange={(e) =>
                    setFundingAccount(e.target.value.replace(/\D/g, "").slice(0, 10))
                  }
                  placeholder="8249565785"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Remarks Suffix (Optional)
                </label>
                <input
                  type="text"
                  value={remarkSuffix}
                  onChange={(e) => setRemarkSuffix(e.target.value)}
                  placeholder="Leave blank for Name-Date"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
              Remarks preview:{" "}
              <strong className="font-mono text-slate-900 dark:text-white">
                {sampleRemark}
              </strong>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  Ready for BPI ({eligible.length})
                </div>
                <div className="mt-0.5 font-mono text-base font-bold text-emerald-800 dark:text-emerald-300">
                  {formatPhp(eligibleTotal)}
                </div>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  skipped.length > 0
                    ? "border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10"
                    : "border-slate-200 bg-slate-50/70 dark:border-white/10 dark:bg-neutral-800/40"
                }`}
              >
                <div className="text-[11px] text-slate-600 dark:text-neutral-300">
                  Skipped / Cash ({skipped.length})
                </div>
                <div className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
                  {formatPhp(skippedTotal)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="h-10 sm:h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={eligible.length === 0}
                onClick={handlePrimaryClick}
                className="h-10 sm:h-9 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export BPI Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
