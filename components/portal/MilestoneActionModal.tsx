"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, X } from "lucide-react";
import {
  DEFAULT_PORTAL_SETTINGS,
  type PortalPayrollSettings,
} from "@/lib/portal-settings";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

export interface MilestoneActionTarget {
  employee_id: string;
  employee_name: string;
  stage: "3m_review" | "6m_regularization";
  current_daily_rate: number;
  due_date?: string;
}

interface MilestoneActionModalProps {
  target: MilestoneActionTarget | null;
  settings?: PortalPayrollSettings;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

const INPUT_CLASS =
  "w-full h-11 sm:h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white";

export default function MilestoneActionModal({
  target,
  settings = DEFAULT_PORTAL_SETTINGS,
  onClose,
  onSuccess,
}: MilestoneActionModalProps) {
  const toast = useToast();
  const [dailyRate, setDailyRate] = useState("");
  const [sss, setSss] = useState("725");
  const [philhealth, setPhilhealth] = useState("363");
  const [pagibig, setPagibig] = useState("200");
  const [tax, setTax] = useState("0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setError(null);
    const defaultRate =
      target.stage === "3m_review"
        ? Math.max(target.current_daily_rate || 0, settings.min_wage_daily_rate)
        : Math.max(target.current_daily_rate || 0, settings.min_wage_daily_rate);
    setDailyRate(String(defaultRate));
    setSss(String(settings.default_sss_contribution));
    setPhilhealth(String(settings.default_philhealth_contribution));
    setPagibig(String(settings.default_pagibig_contribution));
    setTax(String(settings.default_withholding_tax));
  }, [target, settings]);

  useModalBehavior(Boolean(target), onClose, { disabled: saving });

  const hourlyPreview = useMemo(() => {
    const n = Number(dailyRate);
    if (!Number.isFinite(n) || n <= 0) return "0.00";
    return (Math.round((n / 8 + Number.EPSILON) * 100) / 100).toFixed(2);
  }, [dailyRate]);

  if (!target) return null;

  const is3m = target.stage === "3m_review";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const rateNum = Number(dailyRate);
      if (!Number.isFinite(rateNum) || rateNum < 0) {
        throw new Error("Please enter a valid daily rate.");
      }

      const payload: Record<string, unknown> = is3m
        ? {
            probation_3m_reviewed: true,
            daily_rate: rateNum,
          }
        : {
            regular_employee: "Yes",
            probation_3m_reviewed: true,
            daily_rate: rateNum,
            sss_contribution: Number(sss || 0),
            philhealth_contribution: Number(philhealth || 0),
            pagibig_contribution: Number(pagibig || 0),
            withholding_tax: Number(tax || 0),
          };

      const res = await fetch(`/api/employees/${target.employee_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update employee.");

      toast.success(
        is3m
          ? `3-month review completed for ${target.employee_name} (₱${rateNum.toFixed(2)}/day).`
          : `${target.employee_name} marked as Regular with government deductions applied.`
      );
      onClose();
      await onSuccess();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to save milestone update."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!saving && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {is3m ? "Complete 3-Month Review" : "Mark as Regular Employee"}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              {target.employee_name}
              {target.due_date ? ` · Due ${target.due_date}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
            Current Daily Rate:{" "}
            <strong className="font-mono text-slate-900 dark:text-white">
              ₱{Number(target.current_daily_rate || 0).toFixed(2)}
            </strong>
            {is3m && (
              <>
                {" "}
                · Default Min Wage:{" "}
                <strong className="font-mono text-blue-700 dark:text-blue-400">
                  ₱{settings.min_wage_daily_rate.toFixed(2)}
                </strong>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                New Daily Rate (₱) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                Hourly Rate (Auto)
              </label>
              <div className="h-11 sm:h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 flex items-center font-mono text-sm font-semibold text-slate-700 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-300">
                ₱{hourlyPreview} / hr
              </div>
            </div>
          </div>

          {!is3m && (
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                Monthly Government Deductions (Applied Automatically)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    SSS (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={sss}
                    onChange={(e) => setSss(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    PhilHealth (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={philhealth}
                    onChange={(e) => setPhilhealth(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Pag-IBIG (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={pagibig}
                    onChange={(e) => setPagibig(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-neutral-400 mb-1">
                    Withholding Tax (₱)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={tax}
                    onChange={(e) => setTax(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-neutral-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {saving
                  ? "Saving…"
                  : is3m
                    ? "Save & Complete Review"
                    : "Save & Mark Regular"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
