"use client";

import React, { useState, useEffect } from "react";
import { Printer, Receipt, X } from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import ThirteenthMonthPayslipContent from "@/components/portal/ThirteenthMonthPayslipContent";
import {
  formatOtTiersCompact,
  getLogStatusLabel,
} from "@/lib/attendance-evaluator";
import { isThirteenthMonthPayslip } from "@/lib/thirteenth-month";
import { useModalBehavior } from "@/lib/use-modal-behavior";

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function getShortDay(dateStr?: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return "—";
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  return SHORT_DAYS[new Date(y, m - 1, d).getDay()] || "—";
}

export default function MyPayslipsPage() {
  const [payslips, setPayslips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPayslip, setSelectedPayslip] = useState<any | null>(null);

  useModalBehavior(Boolean(selectedPayslip), () => setSelectedPayslip(null));

  useEffect(() => {
    fetch('/api/my-payslips', { cache: 'no-store' }) 
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to fetch");
        return data;
      })
      .then(data => {
        if (data.payslips) setPayslips(data.payslips);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setError(err.message);
        setLoading(false);
      });
  }, []);

  return (
    <PortalShell activeApp="payroll" defaultRole="employee">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print:hidden">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              My Payslips
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              View your pay history, inspect daily attendance logs, and print payslips.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-300">
            <Receipt className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>
              Total: <strong className="font-mono">{payslips.length}</strong>
            </span>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 print:hidden">
            <strong>Error:</strong> {error}
          </div>
        )}

        {loading ? (
          <div className="p-14 text-center text-base sm:text-sm text-slate-500 dark:text-neutral-400 print:hidden">
            Loading payslips…
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden print:hidden">
            {/* Mobile Card List */}
            <div className="sm:hidden divide-y divide-slate-100 dark:divide-white/5">
              {payslips.length === 0 && !error ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-neutral-500">
                  No payslips found for your account yet. Ask HR to publish payroll.
                </div>
              ) : (
                payslips.map((p) => (
                  <div key={p.id} className="px-4 py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {p.date_range}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                          Published {new Date(p.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                        ₱{Number(p.net_pay).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSelectedPayslip(p)}
                        className="h-9 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer"
                      >
                        View Payslip
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-800/70 dark:text-neutral-400 dark:border-white/10 sticky top-0 z-10">
                  <tr>
                    <th className="px-6 py-3.5">Pay Period</th>
                    <th className="px-6 py-3.5">Net Pay</th>
                    <th className="px-6 py-3.5">Date Published</th>
                    <th className="px-6 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {payslips.length === 0 && !error ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-6 py-10 text-center text-sm text-slate-500 dark:text-neutral-500"
                      >
                        No payslips found for your account yet. Ask HR to publish payroll.
                      </td>
                    </tr>
                  ) : (
                    payslips.map((p) => (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition"
                      >
                        <td className="px-6 py-4 font-semibold text-slate-900 dark:text-white">
                          {p.date_range}
                        </td>
                        <td className="px-6 py-4 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          ₱{Number(p.net_pay).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-500 dark:text-neutral-400">
                          {new Date(p.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => setSelectedPayslip(p)}
                            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer"
                          >
                            View Payslip
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {/* PAYSLIP MODAL */}
      {selectedPayslip && (() => {
        if (isThirteenthMonthPayslip(selectedPayslip)) {
          const dailyRate = Number(
            selectedPayslip.daily_rate ||
              Number(selectedPayslip.hourly_rate || 0) * 8 ||
              0
          );
          const hourlyRate = Number(
            selectedPayslip.hourly_rate || (dailyRate ? dailyRate / 8 : 0)
          );
          return (
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedPayslip(null);
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 print:bg-white print:p-0 print:block print:static print:w-full print:h-full"
            >
              <ThirteenthMonthPayslipContent
                employeeName={String(selectedPayslip.employee_name || "Employee")}
                biometricId={String(selectedPayslip.employee_id || "")}
                department={String(selectedPayslip.department || "N/A")}
                dailyRate={dailyRate}
                hourlyRate={hourlyRate}
                dateRangeLabel={String(selectedPayslip.date_range || "13th-Month Pay")}
                rawSlip={selectedPayslip}
                onClose={() => setSelectedPayslip(null)}
              />
            </div>
          );
        }

        const logs = Array.isArray(selectedPayslip.daily_logs) ? selectedPayslip.daily_logs : [];
        const totalDaysWorked = Math.round((logs.reduce((sum: number, l: any) => sum + Number(l?.daysCredited || 0), 0) + Number.EPSILON) * 100) / 100;
        const totalOtHours = Math.round((logs.reduce((sum: number, l: any) => sum + Number(l?.payableOtHours || 0), 0) + Number.EPSILON) * 100) / 100;
        const totalLateUtHours = Math.round((logs.reduce((sum: number, l: any) => sum + Number(l?.finalLateUt ?? ((l?.lateDeductionHours || 0) + (l?.undertimeDeductionHours || 0))), 0) + Number.EPSILON) * 100) / 100;
        return (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPayslip(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 print:bg-white print:p-0 print:block print:static print:w-full print:h-full"
        >
          <div className="bg-white text-black w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl shadow-2xl p-4 sm:p-8 print:shadow-none print:max-h-none print:w-full print:max-w-none print:rounded-none">
            <div className="sticky top-0 z-20 -mx-4 -mt-4 sm:-mx-8 sm:-mt-8 mb-4 px-4 sm:px-6 py-3 border-b border-gray-200 bg-white/95 backdrop-blur-xs flex items-center justify-between gap-2 print:hidden">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-600 truncate">
                {selectedPayslip.date_range}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPayslip(null)}
                  aria-label="Close payslip"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="text-center border-b-2 border-black pb-4 mb-4">
              <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-widest">RIS Payroll</h1>
              <p className="text-sm font-semibold mt-1">Payslip for {selectedPayslip.date_range}</p>
            </div>

            <div className="flex flex-col sm:flex-row sm:justify-between gap-2 text-sm mb-6">
              <div>
                <p><strong>Employee Name:</strong> {selectedPayslip.employee_name}</p>
                <p><strong>Biometric ID:</strong> {selectedPayslip.employee_id}</p>
              </div>
              <div className="sm:text-right">
                <p><strong>Department:</strong> {selectedPayslip.department || "N/A"}</p>
                <p><strong>Hourly Rate:</strong> ₱{Number(selectedPayslip.hourly_rate || 0).toFixed(2)}</p>
                <p><strong>Daily Rate:</strong> ₱{Number(selectedPayslip.daily_rate || (selectedPayslip.hourly_rate * 8) || 0).toFixed(2)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 text-sm mb-6">
              {/* EARNINGS BOX */}
              <div className="border border-gray-300 p-3 rounded">
                <h3 className="font-bold border-b border-gray-300 pb-1 mb-2">Earnings</h3>
                <div className="flex justify-between mb-1">
                  <span>Basic Pay ({totalDaysWorked} {totalDaysWorked === 1 ? "day" : "days"})</span>
                  <span>₱{Number(selectedPayslip.basic_pay).toFixed(2)}</span>
                </div>
                <div className="flex justify-between mb-1">
                  <span>Overtime Pay ({totalOtHours}h)</span>
                  <span>₱{Number(selectedPayslip.ot_pay).toFixed(2)}</span>
                </div>

                {/* Render Additional Earnings */}
                {selectedPayslip.additional_earnings?.map((e: any) => (
                  <div key={e.id} className="flex justify-between mb-1 text-emerald-600">
                    <span>{e.name}</span>
                    <span>₱{Number(e.amount).toFixed(2)}</span>
                  </div>
                ))}

                <div className="flex justify-between font-bold mt-2 pt-2 border-t border-gray-300">
                  <span>Gross Pay</span>
                  <span>
                    ₱{(
                      Number(selectedPayslip.basic_pay) + 
                      Number(selectedPayslip.ot_pay) + 
                      (selectedPayslip.additional_earnings?.reduce((sum: number, e: any) => sum + Number(e.amount), 0) || 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>
              
              {/* DEDUCTIONS BOX */}
              <div className="border border-gray-300 p-3 rounded">
                <h3 className="font-bold border-b border-gray-300 pb-1 mb-2">Deductions</h3>
                <div className="flex justify-between mb-1">
                  <span>Attendance (Late/UT){totalLateUtHours > 0 ? ` (${totalLateUtHours}h)` : ""}</span>
                  <span>₱{Number(selectedPayslip.attendance_deductions).toFixed(2)}</span>
                </div>
                <div className="flex justify-between mb-1"><span>SSS</span><span>₱{(Number(selectedPayslip.sss) / 2).toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>PhilHealth</span><span>₱{(Number(selectedPayslip.philhealth) / 2).toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>Pag-IBIG</span><span>₱{(Number(selectedPayslip.pagibig) / 2).toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>Tax</span><span>₱{(Number(selectedPayslip.tax) / 2).toFixed(2)}</span></div>

                {/* Render Additional Deductions */}
                {selectedPayslip.additional_deductions?.map((d: any) => (
                  <div key={d.id} className="flex justify-between mb-1 text-rose-600">
                    <span>{d.name}</span>
                    <span>₱{Number(d.amount).toFixed(2)}</span>
                  </div>
                ))}

                <div className="flex justify-between font-bold mt-2 pt-2 border-t border-gray-300">
                  <span>Total Deductions</span>
                  <span>
                    ₱{(
                      Number(selectedPayslip.attendance_deductions) + 
                      (Number(selectedPayslip.sss) / 2) + 
                      (Number(selectedPayslip.philhealth) / 2) + 
                      (Number(selectedPayslip.pagibig) / 2) + 
                      (Number(selectedPayslip.tax) / 2) +
                      (selectedPayslip.additional_deductions?.reduce((sum: number, d: any) => sum + Number(d.amount), 0) || 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="border-2 border-black p-4 text-center mb-8">
              <p className="text-sm font-bold uppercase">Net Pay</p>
              <p className="text-3xl font-extrabold mt-1">₱{Number(selectedPayslip.net_pay).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </div>

            <div className="overflow-x-auto">
              <h3 className="font-bold text-sm border-b border-gray-300 pb-1 mb-2">Daily Attendance Logs</h3>
              <table className="w-full min-w-[680px] table-fixed text-xs border border-gray-300 [font-variant-numeric:tabular-nums]">
                <thead className="sticky top-0 z-10 bg-gray-100 shadow-sm">
                  <tr>
                    <th className="w-[13%] border border-gray-300 px-1.5 py-1.5 text-left">Date</th>
                    <th className="w-[7%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Day</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">In</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Lunch<br />Out</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Lunch<br />In</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Out</th>
                    <th className="w-[9%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Credited</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight text-rose-600">Late/UT</th>
                    <th className="w-[7.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight text-blue-600">OT</th>
                    <th className="w-[21%] border border-gray-300 px-1.5 py-1.5 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedPayslip.daily_logs?.map((log: any, i: number) => {
                    const credited = Number(log?.daysCredited ?? 0);
                    const lateUt = Number(
                      log?.finalLateUt ??
                        (Number(log?.lateDeductionHours || 0) + Number(log?.undertimeDeductionHours || 0))
                    );
                    return (
                      <tr key={i} className="even:bg-gray-50">
                        <td className="border border-gray-300 px-1.5 py-1 font-mono font-semibold">{log.date}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center text-gray-600">{getShortDay(log.date)}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.timeIn || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.lunchOut || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.lunchIn || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.timeOut || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono font-semibold">
                          {credited === 0 ? "0" : credited.toFixed(1)}
                        </td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono text-rose-600 font-bold">
                          {lateUt > 0 ? `${lateUt}h` : "—"}
                        </td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono text-blue-600 font-bold">
                          {log.payableOtHours > 0 ? (
                            <div>
                              <div>{log.payableOtHours}h</div>
                              {Array.isArray(log.otTiers) && log.otTiers.length > 1 && (
                                <div className="text-[9px] font-normal text-blue-700 leading-tight">
                                  {formatOtTiersCompact(log.otTiers)}
                                </div>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1 text-[10px] font-medium uppercase leading-tight">
                          {getLogStatusLabel(log)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-8 flex justify-end gap-4 print:hidden">
              <button onClick={() => setSelectedPayslip(null)} className="px-4 py-2 border border-gray-400 rounded text-sm text-gray-700 hover:bg-gray-100 transition">Close</button>
              <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded text-sm font-bold hover:bg-blue-700 transition">🖨️ Print / Save as PDF</button>
            </div>

          </div>
        </div>
        );
      })()}
      </div>
    </PortalShell>
  );
}