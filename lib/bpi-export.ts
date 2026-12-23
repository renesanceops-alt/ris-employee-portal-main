import * as XLSX from "@e965/xlsx";
import { round2 } from "@/lib/attendance-evaluator";
import { cleanBankAccountNumber, cleanBankName } from "@/lib/portal-settings";

export const BPI_PAYROLL_TIME_OPTIONS = [
  { value: "", label: "Pay Now (Leave Blank)" },
  { value: "7:00 AM", label: "7:00 AM" },
  { value: "8:00 AM", label: "8:00 AM" },
  { value: "9:00 AM", label: "9:00 AM" },
  { value: "10:00 AM", label: "10:00 AM" },
  { value: "11:00 AM", label: "11:00 AM" },
  { value: "12:00 PM", label: "12:00 PM" },
  { value: "1:00 PM", label: "1:00 PM" },
  { value: "2:00 PM", label: "2:00 PM" },
  { value: "3:00 PM", label: "3:00 PM" },
  { value: "4:00 PM", label: "4:00 PM" },
  { value: "5:00 PM", label: "5:00 PM" },
  { value: "6:00 PM", label: "6:00 PM" },
  { value: "7:00 PM", label: "7:00 PM" },
] as const;

export interface BpiExportCandidate {
  biometricId: string;
  employeeName: string;
  netPay: number;
  bankName?: string | null;
  bankAccountNumber?: string | null;
}

export interface BpiEligibleRow {
  biometricId: string;
  employeeName: string;
  accountNumber: string;
  netPay: number;
}

export interface BpiSkippedRow {
  biometricId: string;
  employeeName: string;
  netPay: number;
  bankName: string | null;
  reason: string;
}

export function partitionBpiCandidates(candidates: BpiExportCandidate[]): {
  eligible: BpiEligibleRow[];
  skipped: BpiSkippedRow[];
  eligibleTotal: number;
  skippedTotal: number;
} {
  const eligible: BpiEligibleRow[] = [];
  const skipped: BpiSkippedRow[] = [];

  for (const c of candidates) {
    const net = round2(Number(c.netPay || 0));
    const bank = cleanBankName(c.bankName);
    const bankLower = (bank || "").toLowerCase();
    const acct = cleanBankAccountNumber(c.bankAccountNumber);

    if (net <= 0) {
      skipped.push({
        biometricId: c.biometricId,
        employeeName: c.employeeName,
        netPay: net,
        bankName: bank,
        reason: "Zero net pay",
      });
      continue;
    }

    if (bankLower === "cash") {
      skipped.push({
        biometricId: c.biometricId,
        employeeName: c.employeeName,
        netPay: net,
        bankName: "Cash",
        reason: "Cash payout",
      });
      continue;
    }

    if (bank && bankLower !== "bpi") {
      skipped.push({
        biometricId: c.biometricId,
        employeeName: c.employeeName,
        netPay: net,
        bankName: bank,
        reason: `${bank} (non-BPI)`,
      });
      continue;
    }

    if (!acct) {
      skipped.push({
        biometricId: c.biometricId,
        employeeName: c.employeeName,
        netPay: net,
        bankName: bank,
        reason: "No BPI account number",
      });
      continue;
    }

    if (!/^\d{10}$/.test(acct)) {
      skipped.push({
        biometricId: c.biometricId,
        employeeName: c.employeeName,
        netPay: net,
        bankName: bank || "BPI",
        reason: `Invalid BPI account (${acct.length} digits, needs 10)`,
      });
      continue;
    }

    eligible.push({
      biometricId: c.biometricId,
      employeeName: c.employeeName,
      accountNumber: acct,
      netPay: net,
    });
  }

  eligible.sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName, undefined, {
      sensitivity: "base",
    })
  );
  skipped.sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName, undefined, {
      sensitivity: "base",
    })
  );

  return {
    eligible,
    skipped,
    eligibleTotal: round2(eligible.reduce((s, r) => s + r.netPay, 0)),
    skippedTotal: round2(skipped.reduce((s, r) => s + r.netPay, 0)),
  };
}

/** Converts "YYYY-MM-DD" to "MM/DD/YYYY" for BPI C1 */
export function formatBpiPayrollDate(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  return `${m[2]}/${m[3]}/${m[1]}`;
}

/** Converts "YYYY-MM-DD" to "MM-DD-YY" for Remarks e.g. "Dianne-12-15-26" */
export function formatRemarkDateShort(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  return `${m[2]}-${m[3]}-${m[1].slice(2)}`;
}

export function extractFirstName(fullName: string): string {
  const cleaned = String(fullName || "").trim();
  if (!cleaned) return "Employee";
  return cleaned.split(/\s+/)[0] || cleaned;
}

export function buildBpiRemark(
  employeeName: string,
  payrollDateYmd: string,
  remarkSuffix?: string
): string {
  const first = extractFirstName(employeeName);
  const dt = formatRemarkDateShort(payrollDateYmd);
  const suffix = String(remarkSuffix || "").trim();
  return suffix ? `${first}-${dt} ${suffix}` : `${first}-${dt}`;
}

export function downloadBpiPayrollWorkbook(params: {
  eligibleRows: BpiEligibleRow[];
  payrollDateYmd: string; // YYYY-MM-DD
  payrollTime: string; // "" for Pay Now, or "7:00 AM" .. "7:00 PM"
  fundingAccount: string; // 10-digit string
  remarkSuffix?: string; // Optional e.g. "13th Month"
  fileNameBase: string;
}): void {
  const {
    eligibleRows,
    payrollDateYmd,
    payrollTime,
    fundingAccount,
    remarkSuffix,
    fileNameBase,
  } = params;

  const totalAmount = round2(
    eligibleRows.reduce((s, r) => s + Number(r.netPay || 0), 0)
  );
  const totalCount = eligibleRows.length;
  const cleanFunding = cleanBankAccountNumber(fundingAccount) || "";

  const ws: XLSX.WorkSheet = {};

  // Row 1: Header control row (exact BPI BizLink layout)
  ws["A1"] = { t: "s", v: "H" };
  ws["B1"] = { t: "s", v: "Payroll Date" };
  ws["C1"] = { t: "s", v: formatBpiPayrollDate(payrollDateYmd) };
  ws["D1"] = { t: "s", v: "Payroll Time" };
  ws["E1"] = { t: "s", v: payrollTime || "" };
  ws["F1"] = { t: "s", v: "Total Amount" };
  ws["G1"] = {
    t: "n",
    f: "SUM(D3:D9994)",
    v: totalAmount,
    z: "#,##0.00",
  };
  ws["H1"] = { t: "s", v: "Total Count" };
  ws["I1"] = {
    t: "n",
    f: "COUNTA(D3:D9994)",
    v: totalCount,
  };
  ws["J1"] = { t: "s", v: "FUNDING ACCOUNT" };
  ws["K1"] = { t: "s", v: cleanFunding };

  // Row 2: Column Headers
  ws["A2"] = { t: "s", v: "DETAIL CONSTANT" };
  ws["B2"] = { t: "s", v: "EMPLOYEE NAME" };
  ws["C2"] = { t: "s", v: "EMPLOYEE ACCOUNT" };
  ws["D2"] = { t: "s", v: "AMOUNT" };
  ws["E2"] = { t: "s", v: "REMARKS" };

  // Row 3+: Employee Transaction Lines
  eligibleRows.forEach((row, idx) => {
    const r = idx + 3;
    ws[`A${r}`] = { t: "s", v: "D" };
    ws[`B${r}`] = { t: "s", v: row.employeeName.trim().toUpperCase() };
    ws[`C${r}`] = { t: "s", v: row.accountNumber };
    ws[`D${r}`] = { t: "n", v: round2(row.netPay), z: "#,##0.00" };
    ws[`E${r}`] = {
      t: "s",
      v: buildBpiRemark(row.employeeName, payrollDateYmd, remarkSuffix),
    };
  });

  const lastRow = Math.max(3, eligibleRows.length + 2);
  ws["!ref"] = `A1:K${lastRow}`;
  ws["!cols"] = [
    { wch: 16 }, // A: DETAIL CONSTANT
    { wch: 28 }, // B: EMPLOYEE NAME
    { wch: 20 }, // C: EMPLOYEE ACCOUNT
    { wch: 15 }, // D: AMOUNT
    { wch: 24 }, // E: REMARKS
    { wch: 14 }, // F: Total Amount label
    { wch: 15 }, // G: Total Amount val
    { wch: 13 }, // H: Total Count label
    { wch: 10 }, // I: Total Count val
    { wch: 18 }, // J: FUNDING ACCOUNT label
    { wch: 16 }, // K: FUNDING ACCOUNT val
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");

  const safeBase = fileNameBase.replace(/[^a-zA-Z0-9_-]+/g, "_");
  XLSX.writeFile(wb, `BPI_Payroll_${safeBase}.xlsx`);
}
