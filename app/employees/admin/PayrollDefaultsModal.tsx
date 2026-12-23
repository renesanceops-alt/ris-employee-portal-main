"use client";

import React, { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import {
  DEFAULT_PORTAL_SETTINGS,
  type PortalPayrollSettings,
} from "@/lib/portal-settings";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface PayrollDefaultsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (settings: PortalPayrollSettings) => void;
}

const INPUT_CLASS =
  "w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white";

export default function PayrollDefaultsModal({
  open,
  onClose,
  onSaved,
}: PayrollDefaultsModalProps) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [minWage, setMinWage] = useState(
    String(DEFAULT_PORTAL_SETTINGS.min_wage_daily_rate)
  );
  const [sss, setSss] = useState(
    String(DEFAULT_PORTAL_SETTINGS.default_sss_contribution)
  );
  const [philhealth, setPhilhealth] = useState(
    String(DEFAULT_PORTAL_SETTINGS.default_philhealth_contribution)
  );
  const [pagibig, setPagibig] = useState(
    String(DEFAULT_PORTAL_SETTINGS.default_pagibig_contribution)
  );
  const [tax, setTax] = useState(
    String(DEFAULT_PORTAL_SETTINGS.default_withholding_tax)
  );
  const [bpiFundingAccount, setBpiFundingAccount] = useState(
    DEFAULT_PORTAL_SETTINGS.bpi_funding_account || ""
  );
  const [regularLunchStart, setRegularLunchStart] = useState(
    DEFAULT_PORTAL_SETTINGS.regular_lunch_start
  );
  const [regularLunchEnd, setRegularLunchEnd] = useState(
    DEFAULT_PORTAL_SETTINGS.regular_lunch_end
  );
  const [morningLunchStart, setMorningLunchStart] = useState(
    DEFAULT_PORTAL_SETTINGS.morning_lunch_start
  );
  const [morningLunchEnd, setMorningLunchEnd] = useState(
    DEFAULT_PORTAL_SETTINGS.morning_lunch_end
  );
  const [midLunchStart, setMidLunchStart] = useState(
    DEFAULT_PORTAL_SETTINGS.mid_lunch_start
  );
  const [midLunchEnd, setMidLunchEnd] = useState(
    DEFAULT_PORTAL_SETTINGS.mid_lunch_end
  );

  useModalBehavior(open, onClose, { disabled: saving });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/portal/settings", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load defaults.");
        if (cancelled) return;
        const s: PortalPayrollSettings =
          data.settings || DEFAULT_PORTAL_SETTINGS;
        setMinWage(String(s.min_wage_daily_rate));
        setSss(String(s.default_sss_contribution));
        setPhilhealth(String(s.default_philhealth_contribution));
        setPagibig(String(s.default_pagibig_contribution));
        setTax(String(s.default_withholding_tax));
        setBpiFundingAccount(s.bpi_funding_account || "");
        setRegularLunchStart(s.regular_lunch_start);
        setRegularLunchEnd(s.regular_lunch_end);
        setMorningLunchStart(s.morning_lunch_start);
        setMorningLunchEnd(s.morning_lunch_end);
        setMidLunchStart(s.mid_lunch_start);
        setMidLunchEnd(s.mid_lunch_end);
        setNeedsMigration(Boolean(data.needsMigration));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load defaults."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          min_wage_daily_rate: Number(minWage || 0),
          default_sss_contribution: Number(sss || 0),
          default_philhealth_contribution: Number(philhealth || 0),
          default_pagibig_contribution: Number(pagibig || 0),
          default_withholding_tax: Number(tax || 0),
          bpi_funding_account: bpiFundingAccount.trim() || null,
          regular_lunch_start: regularLunchStart,
          regular_lunch_end: regularLunchEnd,
          morning_lunch_start: morningLunchStart,
          morning_lunch_end: morningLunchEnd,
          mid_lunch_start: midLunchStart,
          mid_lunch_end: midLunchEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save defaults.");
      toast.success("Payroll defaults updated.");
      onSaved?.(data.settings);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save defaults.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!saving && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Payroll Defaults
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              Pre-filled values for 3-Month Reviews &amp; 6-Month Regularizations.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {needsMigration && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Run{" "}
              <code className="font-mono">
                supabase/migrations/20261203_gov_ids_and_payroll_defaults.sql
              </code>{" "}
              in Supabase SQL Editor first to persist custom defaults.
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Loading defaults…
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  3-Month Review Default Daily Rate / Min Wage (₱)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={minWage}
                  onChange={(e) => setMinWage(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  Regular Employee Default Monthly Deductions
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

              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  BPI Payroll Funding Account (10-digit)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={bpiFundingAccount}
                  onChange={(e) =>
                    setBpiFundingAccount(
                      e.target.value.replace(/\D/g, "").slice(0, 10)
                    )
                  }
                  placeholder="8249565785"
                  className={INPUT_CLASS}
                />
                <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                  Auto-fills the Funding Account (cell K1) on BPI Export files.
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  Global Shift Lunch Times
                </p>
                <div className="space-y-2">
                  {[
                    {
                      label: "Regular (9AM–5PM)",
                      start: regularLunchStart,
                      end: regularLunchEnd,
                      setStart: setRegularLunchStart,
                      setEnd: setRegularLunchEnd,
                    },
                    {
                      label: "Morning (8AM–4PM)",
                      start: morningLunchStart,
                      end: morningLunchEnd,
                      setStart: setMorningLunchStart,
                      setEnd: setMorningLunchEnd,
                    },
                    {
                      label: "Mid (12PM–8PM)",
                      start: midLunchStart,
                      end: midLunchEnd,
                      setStart: setMidLunchStart,
                      setEnd: setMidLunchEnd,
                    },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-white/10 dark:bg-neutral-800/40"
                    >
                      <span className="text-xs font-medium text-slate-700 dark:text-neutral-200">
                        {row.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          value={row.start}
                          onChange={(e) => row.setStart(e.target.value)}
                          required
                          className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                        />
                        <span className="text-xs text-slate-400">to</span>
                        <input
                          type="time"
                          value={row.end}
                          onChange={(e) => row.setEnd(e.target.value)}
                          required
                          className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                  Applies automatically to Payroll evaluation and Employee Schedules (Custom shifts keep their own lunch times).
                </p>
              </div>
            </>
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
              disabled={saving || loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving…" : "Save Defaults"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
