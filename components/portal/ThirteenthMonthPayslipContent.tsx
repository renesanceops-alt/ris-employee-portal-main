"use client";

import React from "react";
import { Printer, X } from "lucide-react";
import {
  extractThirteenthMonthBreakdown,
  type ThirteenthMonthBreakdownLog,
} from "@/lib/thirteenth-month";

interface ThirteenthMonthPayslipContentProps {
  employeeName: string;
  biometricId: string | number;
  department: string;
  dailyRate: number;
  hourlyRate: number;
  dateRangeLabel: string;
  breakdown?: ThirteenthMonthBreakdownLog;
  rawSlip?: Record<string, unknown>;
  onClose: () => void;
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

export default function ThirteenthMonthPayslipContent({
  employeeName,
  biometricId,
  department,
  dailyRate,
  hourlyRate,
  dateRangeLabel,
  breakdown,
  rawSlip,
  onClose,
}: ThirteenthMonthPayslipContentProps) {
  const data: ThirteenthMonthBreakdownLog =
    breakdown ||
    extractThirteenthMonthBreakdown(rawSlip || { date_range: dateRangeLabel });

  return (
    <div className="bg-white text-black w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl shadow-2xl p-4 sm:p-8 print:shadow-none print:max-h-none print:w-full print:max-w-none print:rounded-none">
      <div className="sticky top-0 z-20 -mx-4 -mt-4 sm:-mx-8 sm:-mt-8 mb-4 px-4 sm:px-6 py-3 border-b border-gray-200 bg-white/95 backdrop-blur-xs flex items-center justify-between gap-2 print:hidden">
        <span className="text-xs font-bold uppercase tracking-wider text-gray-600 truncate">
          {dateRangeLabel}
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
            onClick={onClose}
            aria-label="Close 13th-month statement"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="text-center border-b-2 border-black pb-4 mb-5">
        <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-widest">
          RIS Payroll
        </h1>
        <p className="text-sm font-semibold mt-1">{dateRangeLabel}</p>
        <p className="text-xs text-gray-600 mt-0.5">
          Annual 13th-Month Pay Statement (Presidential Decree No. 851)
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:justify-between gap-2 text-sm mb-6">
        <div>
          <p>
            <strong>Employee Name:</strong> {employeeName}
          </p>
          <p>
            <strong>Biometric ID:</strong> {biometricId}
          </p>
        </div>
        <div className="sm:text-right">
          <p>
            <strong>Department:</strong> {department || "N/A"}
          </p>
          <p>
            <strong>Current Daily Rate:</strong> {formatPhp(dailyRate)} (
            {formatPhp(hourlyRate)}/hr)
          </p>
        </div>
      </div>

      {/* Annual Basic Salary Earned Basis */}
      <div className="border border-gray-300 rounded p-3.5 sm:p-4 mb-5 text-sm space-y-3">
        <div className="flex items-center justify-between border-b border-gray-300 pb-1.5">
          <h3 className="font-bold">
            1. Annual Basic Salary Earned ({data.year})
          </h3>
          <span className="text-xs text-gray-500">
            Basic Pay Earned Net of Late &amp; Undertime
          </span>
        </div>

        <div className="space-y-1.5 text-xs sm:text-sm">
          {(data.priorBasicEarned > 0 || data.priorBasicNote) && (
            <div className="flex items-center justify-between gap-3 py-1 border-b border-gray-100">
              <div>
                <span className="font-medium">
                  Prior / Advance Basic Salary
                </span>
                {data.priorBasicNote && (
                  <span className="ml-1.5 text-xs text-gray-500">
                    ({data.priorBasicNote})
                  </span>
                )}
              </div>
              <span className="font-mono font-semibold">
                {formatPhp(data.priorBasicEarned)}
              </span>
            </div>
          )}

          {data.portalCutoffs.length > 0 ? (
            <div className="pt-1">
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1.5">
                Published Portal Cutoffs ({data.portalCutoffs.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border border-gray-300 [font-variant-numeric:tabular-nums]">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="border border-gray-300 px-2.5 py-1.5 text-left">
                        Cutoff Period
                      </th>
                      <th className="border border-gray-300 px-2.5 py-1.5 text-right">
                        Basic Pay
                      </th>
                      <th className="border border-gray-300 px-2.5 py-1.5 text-right text-rose-700">
                        Late / UT
                      </th>
                      <th className="border border-gray-300 px-2.5 py-1.5 text-right">
                        Net Basic Earned
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.portalCutoffs.map((c, idx) => (
                      <tr key={idx} className="even:bg-gray-50">
                        <td className="border border-gray-300 px-2.5 py-1 font-mono">
                          {c.dateRange}
                        </td>
                        <td className="border border-gray-300 px-2.5 py-1 text-right font-mono">
                          {formatPhp(c.basicPay)}
                        </td>
                        <td className="border border-gray-300 px-2.5 py-1 text-right font-mono text-rose-700">
                          {c.lateUt > 0 ? `-${formatPhp(c.lateUt)}` : "₱0.00"}
                        </td>
                        <td className="border border-gray-300 px-2.5 py-1 text-right font-mono font-semibold">
                          {formatPhp(c.netBasic)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 font-semibold">
                    <tr>
                      <td className="border border-gray-300 px-2.5 py-1.5">
                        Portal Cutoffs Subtotal
                      </td>
                      <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono">
                        {formatPhp(data.portalGrossBasic)}
                      </td>
                      <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono text-rose-700">
                        {data.portalLateUtDeductions > 0
                          ? `-${formatPhp(data.portalLateUtDeductions)}`
                          : "₱0.00"}
                      </td>
                      <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono">
                        {formatPhp(data.portalNetBasicEarned)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between py-1">
              <span>Portal Cutoffs Net Basic Earned</span>
              <span className="font-mono font-semibold">
                {formatPhp(data.portalNetBasicEarned)}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-gray-300 font-bold">
          <span>Total Annual Basic Salary Earned</span>
          <span className="font-mono text-base">
            {formatPhp(data.totalNetBasicEarned)}
          </span>
        </div>
      </div>

      {/* 13th-Month Computation */}
      <div className="border border-gray-300 rounded p-3.5 sm:p-4 mb-6 text-sm space-y-2">
        <h3 className="font-bold border-b border-gray-300 pb-1.5 mb-2">
          2. 13th-Month Pay Computation
        </h3>
        <div className="flex items-center justify-between">
          <span>
            Base 13th-Month Pay ({formatPhp(data.totalNetBasicEarned)} ÷ 12)
          </span>
          <span className="font-mono font-semibold">
            {formatPhp(data.baseThirteenthMonth)}
          </span>
        </div>

        {data.adjustmentAmount !== 0 && (
          <div
            className={`flex items-center justify-between ${
              data.adjustmentAmount > 0 ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            <span>
              {data.adjustmentNote ||
                (data.adjustmentAmount > 0
                  ? "13th-Month Adjustment"
                  : "Cash Advance / Deduction")}
            </span>
            <span className="font-mono font-semibold">
              {data.adjustmentAmount > 0
                ? `+${formatPhp(data.adjustmentAmount)}`
                : `-${formatPhp(Math.abs(data.adjustmentAmount))}`}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-gray-600 pt-1 border-t border-gray-200">
          <span>Statutory Contributions &amp; Withholding Tax</span>
          <span className="font-mono">₱0.00 (Tax-Exempt up to ₱90,000)</span>
        </div>
      </div>

      <div className="border-2 border-black p-4 text-center mb-6">
        <p className="text-sm font-bold uppercase">Net 13th-Month Pay</p>
        <p className="text-3xl font-extrabold mt-1 font-mono">
          {formatPhp(data.netPayout)}
        </p>
      </div>

      <div className="mt-6 flex justify-end gap-3 print:hidden">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 border border-gray-400 rounded text-sm text-gray-700 hover:bg-gray-100 transition cursor-pointer"
        >
          Close
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2 bg-blue-600 text-white rounded text-sm font-bold hover:bg-blue-700 transition cursor-pointer"
        >
          🖨️ Print / Save as PDF
        </button>
      </div>
    </div>
  );
}
