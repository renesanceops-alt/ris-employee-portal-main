"use client";

import React, { useMemo, useState } from "react";
import {
  calculateOtTiersPay,
  formatOtTiersCompact,
  round2,
} from "../../../lib/attendance-evaluator";
import type { ExtraDeduction, ExtraEarning } from "./ReconcileModal";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface EditPublishedPayslipModalProps {
  slip: any;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

const php = (n: number) =>
  "₱" +
  (Number(n) || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function EditPublishedPayslipModal({
  slip,
  onClose,
  onSaved,
}: EditPublishedPayslipModalProps) {
  const originalDailyRate = round2(
    Number(slip.daily_rate || Number(slip.hourly_rate || 0) * 8)
  );
  const [dailyRateInput, setDailyRateInput] = useState<string>(
    String(originalDailyRate)
  );
  const dailyRate = round2(Math.max(0, Number(dailyRateInput) || 0));
  const hourlyRate = round2(dailyRate / 8);
  const rateChanged = dailyRate !== originalDailyRate;
  const sss = Number(slip.sss || 0);
  const philhealth = Number(slip.philhealth || 0);
  const pagibig = Number(slip.pagibig || 0);
  const tax = Number(slip.tax || 0);
  const statutoryCutoff = round2((sss + philhealth + pagibig + tax) / 2);

  const [logs, setLogs] = useState<any[]>(() =>
    Array.isArray(slip.daily_logs)
      ? slip.daily_logs.map((l: any) => ({
          ...l,
          daysCredited: Number(l?.daysCredited ?? 0),
          finalLateUt: Number(
            l?.finalLateUt ??
              (Number(l?.lateDeductionHours || 0) +
                Number(l?.undertimeDeductionHours || 0))
          ),
          payableOtHours: Number(l?.payableOtHours ?? 0),
          otMultiplier: Number(l?.otMultiplier ?? 1.25),
        }))
      : []
  );

  const [earnings, setEarnings] = useState<ExtraEarning[]>(() =>
    Array.isArray(slip.additional_earnings)
      ? slip.additional_earnings.map((e: any, idx: number) => ({
          id: String(e?.id || `e_${idx}`),
          name: String(e?.name || "Earning"),
          amount: round2(Number(e?.amount || 0)),
        }))
      : []
  );

  const [deductions, setDeductions] = useState<ExtraDeduction[]>(() =>
    Array.isArray(slip.additional_deductions)
      ? slip.additional_deductions.map((d: any, idx: number) => ({
          id: String(d?.id || `d_${idx}`),
          name: String(d?.name || "Deduction"),
          amount: round2(Number(d?.amount || 0)),
        }))
      : []
  );

  const [newEarnName, setNewEarnName] = useState("");
  const [newEarnAmt, setNewEarnAmt] = useState("");
  const [newDedName, setNewDedName] = useState("");
  const [newDedAmt, setNewDedAmt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  useModalBehavior(true, onClose, { disabled: saving });

  const totals = useMemo(() => {
    const totalDays = round2(
      logs.reduce((s, l) => s + Number(l.daysCredited || 0), 0)
    );
    const totalLateUtHours = round2(
      logs.reduce((s, l) => s + Number(l.finalLateUt || 0), 0)
    );
    const totalOtHours = round2(
      logs.reduce((s, l) => s + Number(l.payableOtHours || 0), 0)
    );
    const basicPay = round2(totalDays * dailyRate);
    const otPay = round2(
      logs.reduce((s, l) => {
        if (
          Number(l.payableOtHours || 0) > 0 &&
          Array.isArray(l.otTiers) &&
          l.otTiers.length > 1
        ) {
          return s + calculateOtTiersPay(l.otTiers, hourlyRate).totalPay;
        }
        return (
          s +
          round2(
            Number(l.payableOtHours || 0) *
              hourlyRate *
              Number(l.otMultiplier || 1.25)
          )
        );
      }, 0)
    );
    const attendanceDeductions = round2(totalLateUtHours * hourlyRate);
    const extraEarnTotal = round2(
      earnings.reduce((s, e) => s + Number(e.amount || 0), 0)
    );
    const extraDedTotal = round2(
      deductions.reduce((s, d) => s + Number(d.amount || 0), 0)
    );
    const netPay = round2(
      basicPay +
        otPay +
        extraEarnTotal -
        attendanceDeductions -
        statutoryCutoff -
        extraDedTotal
    );

    return {
      totalDays,
      totalLateUtHours,
      totalOtHours,
      basicPay,
      otPay,
      attendanceDeductions,
      extraEarnTotal,
      extraDedTotal,
      netPay,
    };
  }, [logs, earnings, deductions, dailyRate, hourlyRate, statutoryCutoff]);

  const updateLog = (idx: number, patch: Record<string, any>) => {
    setLogs((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if ("payableOtHours" in patch || "otMultiplier" in patch) {
          delete next.otTiers;
        }
        next.dailyOtPay =
          Array.isArray(next.otTiers) && next.otTiers.length > 1
            ? calculateOtTiersPay(next.otTiers, hourlyRate).totalPay
            : round2(
                Number(next.payableOtHours || 0) *
                  hourlyRate *
                  Number(next.otMultiplier || 1.25)
              );
        if (Number(next.payableOtHours || 0) > 0) {
          next.otStatus = "approved";
        }
        return next;
      })
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const normalizedLogs = logs.map((l) => ({
        ...l,
        dailyOtPay:
          Number(l.payableOtHours || 0) > 0 &&
          Array.isArray(l.otTiers) &&
          l.otTiers.length > 1
            ? calculateOtTiersPay(l.otTiers, hourlyRate).totalPay
            : round2(
                Number(l.payableOtHours || 0) *
                  hourlyRate *
                  Number(l.otMultiplier || 1.25)
              ),
      }));
      const res = await fetch("/api/publish-payroll", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: slip.id,
          daily_rate: dailyRate,
          hourly_rate: hourlyRate,
          basic_pay: totals.basicPay,
          ot_pay: totals.otPay,
          attendance_deductions: totals.attendanceDeductions,
          net_pay: totals.netPay,
          daily_logs: normalizedLogs,
          additional_earnings: earnings,
          additional_deductions: deductions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save payslip.");
      await onSaved();
      toast.success(`Updated published payslip for ${slip.employee_name}.`);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save payslip.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 p-3">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#1A1A1E]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Edit Payslip: {slip.employee_name}{" "}
              <span className="font-mono text-xs font-normal text-slate-400">
                (#{slip.employee_id})
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              {slip.date_range} · Daily {php(dailyRate)} · Hourly {php(hourlyRate)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:border-white/10 dark:bg-white/10 dark:text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Editable Pay Rate Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex flex-wrap items-center gap-3">
              <label className="font-semibold text-slate-700 dark:text-neutral-200">
                Daily Rate (₱)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={dailyRateInput}
                onChange={(e) => setDailyRateInput(e.target.value)}
                className="h-9 w-28 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
              />
              <span className="font-mono text-slate-500 dark:text-neutral-400">
                Hourly: <strong className="text-slate-800 dark:text-neutral-200">{php(hourlyRate)}/hr</strong>
              </span>
              {rateChanged && (
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  Was {php(originalDailyRate)}
                </span>
              )}
            </div>
            {rateChanged && (
              <button
                type="button"
                onClick={() => setDailyRateInput(String(originalDailyRate))}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
              >
                Reset Rate
              </button>
            )}
          </div>

          {/* Daily Logs Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
            <table className="w-full text-left text-xs border-collapse whitespace-nowrap">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-white/10">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Punches</th>
                  <th className="px-3 py-2.5">Credited</th>
                  <th className="px-3 py-2.5">Late/UT (h)</th>
                  <th className="px-3 py-2.5">Payable OT (h)</th>
                  <th className="px-3 py-2.5">OT Mult</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {logs.map((log, idx) => (
                  <tr key={log.date || idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                      {log.date}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={log.statusTag || "Normal"}
                        onChange={(e) =>
                          updateLog(idx, {
                            statusTag: e.target.value,
                            exceptions:
                              e.target.value !== "Normal" ? [] : log.exceptions,
                          })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      >
                        <option value="Normal">Normal</option>
                        <option value="Rest Day">Rest Day</option>
                        <option value="Rest Day (Worked)">Rest Day (Worked)</option>
                        <option value="Absent">Absent</option>
                        <option value="Regular Holiday">Holiday (Paid)</option>
                        <option value="Regular Holiday (Worked)">Holiday (Worked)</option>
                        <option value="Special Holiday">Holiday (Unpaid)</option>
                        <option value="Approved Leave (Paid)">Approved Leave (Paid)</option>
                        <option value="Approved Leave (Unpaid)">Approved Leave (Unpaid)</option>
                        <option value="Half-Day Leave (Paid)">Half-Day Leave (Paid)</option>
                        <option value="Half-Day Leave (Unpaid)">Half-Day Leave (Unpaid)</option>
                        <option value="🛑 Expo">Expo</option>
                        <option value="Suspended">Suspended</option>
                      </select>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-500 dark:text-neutral-400">
                      {log.timeIn || "—"} / {log.lunchOut || "—"} / {log.lunchIn || "—"} / {log.timeOut || "—"}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={log.daysCredited}
                        onChange={(e) =>
                          updateLog(idx, { daysCredited: Number(e.target.value) })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      >
                        <option value={1}>1.0</option>
                        <option value={0.5}>0.5</option>
                        <option value={0}>0</option>
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.25"
                        value={log.finalLateUt}
                        onChange={(e) =>
                          updateLog(idx, {
                            finalLateUt: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={log.payableOtHours}
                        onChange={(e) =>
                          updateLog(idx, {
                            payableOtHours: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.05"
                        value={log.otMultiplier}
                        onChange={(e) =>
                          updateLog(idx, {
                            otMultiplier: Math.max(0, Number(e.target.value) || 1.25),
                          })
                        }
                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      />
                      {Array.isArray(log.otTiers) && log.otTiers.length > 1 && (
                        <div className="text-[10px] font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                          {formatOtTiersCompact(log.otTiers)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Additional Earnings & Deductions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-white/10 space-y-2.5">
              <div className="text-xs font-bold text-slate-700 dark:text-neutral-200">
                Additional Earnings
              </div>
              {earnings.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-neutral-300">{e.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      +{php(e.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEarnings((prev) => prev.filter((x) => x.id !== e.id))
                      }
                      className="text-rose-500 hover:underline cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <input
                  value={newEarnName}
                  onChange={(e) => setNewEarnName(e.target.value)}
                  placeholder="Earning label"
                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newEarnAmt}
                  onChange={(e) => setNewEarnAmt(e.target.value)}
                  placeholder="Amount"
                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const amt = round2(Number(newEarnAmt));
                    if (!newEarnName.trim() || amt <= 0) return;
                    setEarnings((prev) => [
                      ...prev,
                      { id: `e_${Date.now()}`, name: newEarnName.trim(), amount: amt },
                    ]);
                    setNewEarnName("");
                    setNewEarnAmt("");
                  }}
                  className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-white dark:text-slate-900 cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-white/10 space-y-2.5">
              <div className="text-xs font-bold text-slate-700 dark:text-neutral-200">
                Additional Deductions
              </div>
              {deductions.map((d) => (
                <div key={d.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-neutral-300">{d.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-rose-600 dark:text-rose-400">
                      -{php(d.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDeductions((prev) => prev.filter((x) => x.id !== d.id))
                      }
                      className="text-rose-500 hover:underline cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <input
                  value={newDedName}
                  onChange={(e) => setNewDedName(e.target.value)}
                  placeholder="Deduction label"
                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newDedAmt}
                  onChange={(e) => setNewDedAmt(e.target.value)}
                  placeholder="Amount"
                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const amt = round2(Number(newDedAmt));
                    if (!newDedName.trim() || amt <= 0) return;
                    setDeductions((prev) => [
                      ...prev,
                      { id: `d_${Date.now()}`, name: newDedName.trim(), amount: amt },
                    ]);
                    setNewDedName("");
                    setNewDedAmt("");
                  }}
                  className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-white dark:text-slate-900 cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Live Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.03]">
            <div>
              <div className="text-slate-500 dark:text-neutral-400">
                Basic ({totals.totalDays}d)
              </div>
              <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {php(totals.basicPay)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400">
                OT ({totals.totalOtHours}h)
              </div>
              <div className="font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                +{php(totals.otPay)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400">
                Late/UT ({totals.totalLateUtHours}h)
              </div>
              <div className="font-mono font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                -{php(totals.attendanceDeductions)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-neutral-400">Statutory (Cutoff)</div>
              <div className="font-mono font-bold text-slate-700 dark:text-neutral-300 mt-0.5">
                -{php(statutoryCutoff)}
              </div>
            </div>
            <div>
              <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                Updated Net Pay
              </div>
              <div className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {php(totals.netPay)}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-white/10 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving…" : "Save Changes to Published Payslip"}
          </button>
        </div>
      </div>
    </div>
  );
}
