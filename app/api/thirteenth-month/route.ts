import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBiometricId,
  extractEmployeeName,
  getPortalSession,
} from "@/lib/portal-auth";
import { round2 } from "@/lib/attendance-evaluator";
import { recordAuditLog } from "@/lib/audit-logger";
import { getManilaTodayDateString } from "@/lib/absence-types";
import { cleanBankAccountNumber, cleanBankName } from "@/lib/portal-settings";
import {
  extractPayslipYear,
  getThirteenthMonthDateRangeLabel,
  isThirteenthMonthPayslip,
  type ThirteenthMonthBreakdownLog,
  type ThirteenthMonthCutoffItem,
  type ThirteenthMonthEmployeeRow,
} from "@/lib/thirteenth-month";

function normalizeBioKey(val: unknown): string {
  if (val == null) return "";
  let s = String(val).trim();
  if (!s) return "";
  if (/^\d+\.0+$/.test(s)) s = s.split(".")[0];
  s = s.replace(/^0+(?=\d)/, "");
  return s.toLowerCase();
}

function getDefaultManilaYear(): number {
  const today = getManilaTodayDateString();
  const yr = Number(today.slice(0, 4));
  return Number.isFinite(yr) && yr >= 2020 ? yr : 2026;
}

async function computeThirteenthMonthData(year: number) {
  const supabase = createAdminClient();

  const [empRes, slipRes, adjRes] = await Promise.all([
    supabase.from("employees").select("*"),
    supabase
      .from("payslips")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("thirteenth_month_adjustments")
      .select("*")
      .eq("year", year),
  ]);

  if (empRes.error) {
    throw new Error(empRes.error.message);
  }
  if (slipRes.error) {
    throw new Error(slipRes.error.message);
  }

  let needsMigration = false;
  let adjRows: Array<Record<string, unknown>> = [];
  if (adjRes.error) {
    if (
      adjRes.error.message
        .toLowerCase()
        .includes("thirteenth_month_adjustments")
    ) {
      needsMigration = true;
    } else {
      throw new Error(adjRes.error.message);
    }
  } else {
    adjRows = (adjRes.data || []) as Array<Record<string, unknown>>;
  }

  const employees = (empRes.data || []) as Array<Record<string, unknown>>;
  const payslips = (slipRes.data || []) as Array<Record<string, unknown>>;

  const availableYearsSet = new Set<number>([getDefaultManilaYear(), year]);
  const target13thRange = getThirteenthMonthDateRangeLabel(year).toLowerCase();

  // Map bioKey -> regular cutoff payslips for target year
  const cutoffsByBio = new Map<string, ThirteenthMonthCutoffItem[]>();
  // Map bioKey -> published 13th-month slip for target year (latest wins)
  const published13thByBio = new Map<string, Record<string, unknown>>();

  for (const slip of payslips) {
    const slipYear = extractPayslipYear(slip);
    if (slipYear) availableYearsSet.add(slipYear);

    const bioKey = normalizeBioKey(slip.employee_id);
    if (!bioKey) continue;

    if (isThirteenthMonthPayslip(slip)) {
      const rangeNorm = String(slip.date_range || "").trim().toLowerCase();
      if (rangeNorm === target13thRange || slipYear === year) {
        published13thByBio.set(bioKey, slip);
      }
      continue;
    }

    if (slipYear !== year) continue;

    const basicPay = round2(Number(slip.basic_pay || 0));
    const lateUt = round2(Number(slip.attendance_deductions || 0));
    const netBasic = round2(Math.max(0, basicPay - lateUt));

    if (!cutoffsByBio.has(bioKey)) cutoffsByBio.set(bioKey, []);
    cutoffsByBio.get(bioKey)!.push({
      dateRange: String(slip.date_range || "Published Cutoff"),
      basicPay,
      lateUt,
      netBasic,
    });
  }

  const adjByEmpId = new Map<string, Record<string, unknown>>();
  for (const a of adjRows) {
    if (a.employee_id) {
      adjByEmpId.set(String(a.employee_id), a);
    }
  }

  const rows: ThirteenthMonthEmployeeRow[] = employees
    .map((emp) => {
      const empId = String(emp.id);
      const rawBio = extractBiometricId(emp);
      const bioKey = normalizeBioKey(rawBio);
      const cutoffs = cutoffsByBio.get(bioKey) || [];
      const portalGrossBasic = round2(
        cutoffs.reduce((s, c) => s + c.basicPay, 0)
      );
      const portalLateUtDeductions = round2(
        cutoffs.reduce((s, c) => s + c.lateUt, 0)
      );
      const portalNetBasicEarned = round2(
        cutoffs.reduce((s, c) => s + c.netBasic, 0)
      );

      const adj = adjByEmpId.get(empId);
      const priorBasicEarned = round2(Number(adj?.prior_basic_earned || 0));
      const priorBasicNote = adj?.prior_basic_note
        ? String(adj.prior_basic_note)
        : null;
      const adjustmentAmount = round2(Number(adj?.adjustment_amount || 0));
      const adjustmentNote = adj?.adjustment_note
        ? String(adj.adjustment_note)
        : null;

      const totalNetBasicEarned = round2(
        Math.max(0, priorBasicEarned + portalNetBasicEarned)
      );
      const baseThirteenthMonth = round2(totalNetBasicEarned / 12);
      const netPayout = round2(
        Math.max(0, baseThirteenthMonth + adjustmentAmount)
      );

      const hasDaily = emp.daily_rate != null && Number(emp.daily_rate) > 0;
      const hasHourly = emp.hourly_rate != null && Number(emp.hourly_rate) > 0;
      const dailyRate = hasDaily
        ? round2(Number(emp.daily_rate))
        : hasHourly
          ? round2(Number(emp.hourly_rate) * 8)
          : 610;
      const hourlyRate = hasHourly
        ? round2(Number(emp.hourly_rate))
        : round2(dailyRate / 8);

      const rawReg = emp.regular_employee;
      const isRegular =
        rawReg === true ||
        String(rawReg).toLowerCase() === "yes" ||
        String(rawReg).toLowerCase() === "true";

      const pubSlip = published13thByBio.get(bioKey);

      return {
        employeeId: empId,
        biometricId: rawBio,
        employeeName: extractEmployeeName(emp),
        department: emp.department ? String(emp.department) : null,
        hireDate: emp.hire_date ? String(emp.hire_date) : null,
        isActive: emp.is_active !== false,
        isRegular,
        dailyRate,
        hourlyRate,
        bankName: cleanBankName(emp.bank_name),
        bankAccountNumber: cleanBankAccountNumber(emp.bank_account_number),
        priorBasicEarned,
        priorBasicNote,
        portalGrossBasic,
        portalLateUtDeductions,
        portalNetBasicEarned,
        portalCutoffs: cutoffs,
        totalNetBasicEarned,
        baseThirteenthMonth,
        adjustmentAmount,
        adjustmentNote,
        netPayout,
        publishedSlipId: pubSlip?.id ? String(pubSlip.id) : null,
        publishedNetPay:
          pubSlip?.net_pay != null ? round2(Number(pubSlip.net_pay)) : null,
        publishedAt: pubSlip?.created_at ? String(pubSlip.created_at) : null,
      };
    })
    .sort((a, b) =>
      a.employeeName.localeCompare(b.employeeName, undefined, {
        sensitivity: "base",
      })
    );

  const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);

  return {
    rows,
    availableYears,
    needsMigration,
  };
}

export async function GET(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawYear = Number(searchParams.get("year"));
    const year =
      Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
        ? rawYear
        : getDefaultManilaYear();

    const { rows, availableYears, needsMigration } =
      await computeThirteenthMonthData(year);

    return NextResponse.json({
      year,
      availableYears,
      rows,
      isSuperAdmin: Boolean(session.isSuperAdmin),
      needsMigration,
    });
  } catch (error: unknown) {
    console.error("GET /api/thirteenth-month ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load 13th-month pay data.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const rawYear = Number(body?.year);
    const year =
      Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
        ? rawYear
        : getDefaultManilaYear();

    const items = Array.isArray(body?.items) ? body.items : [];
    if (items.length === 0) {
      return NextResponse.json(
        { error: "No 13th-month updates provided." },
        { status: 400 }
      );
    }

    const upsertRows = items
      .map((item: Record<string, unknown>) => {
        const employeeId = String(item.employee_id || "").trim();
        if (!employeeId) return null;
        const priorBasic = round2(
          Math.max(0, Number(item.prior_basic_earned || 0))
        );
        const adjAmt = round2(Number(item.adjustment_amount || 0));
        return {
          employee_id: employeeId,
          year,
          prior_basic_earned: Number.isFinite(priorBasic) ? priorBasic : 0,
          prior_basic_note:
            String(item.prior_basic_note || "").trim() || null,
          adjustment_amount: Number.isFinite(adjAmt) ? adjAmt : 0,
          adjustment_note:
            String(item.adjustment_note || "").trim() || null,
          updated_by: session.displayName || session.email,
          updated_at: new Date().toISOString(),
        };
      })
      .filter(Boolean);

    const supabase = createAdminClient();
    const { error } = await supabase
      .from("thirteenth_month_adjustments")
      .upsert(upsertRows, { onConflict: "employee_id,year" });

    if (error) {
      if (
        error.message
          .toLowerCase()
          .includes("thirteenth_month_adjustments")
      ) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261214_security_audit_and_13th_month.sql in Supabase SQL Editor first to save Pre-Portal Basic and Adjustment entries.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await recordAuditLog({
      session,
      action: "thirteenth_month.saved",
      entityType: "thirteenth_month",
      entityId: String(year),
      entityLabel: `13th-Month Pay ${year}`,
      summary: `Saved ${upsertRows.length} 13th-month backfill/adjustment record(s) for ${year}`,
      after: {
        year,
        updated_count: upsertRows.length,
      },
    });

    const refreshed = await computeThirteenthMonthData(year);
    return NextResponse.json({
      ok: true,
      year,
      rows: refreshed.rows,
    });
  } catch (error: unknown) {
    console.error("PATCH /api/thirteenth-month ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save 13th-month entries.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const rawYear = Number(body?.year);
    const year =
      Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
        ? rawYear
        : getDefaultManilaYear();
    const includeInactive = Boolean(body?.includeInactive);
    const filterEmpIds: Set<string> | null = Array.isArray(body?.employeeIds)
      ? new Set(body.employeeIds.map((id: unknown) => String(id)))
      : null;

    const { rows } = await computeThirteenthMonthData(year);

    const eligibleRows = rows.filter((r) => {
      if (!r.biometricId) return false;
      if (filterEmpIds) return filterEmpIds.has(r.employeeId);
      if (!includeInactive && !r.isActive) return false;
      return r.totalNetBasicEarned > 0 || r.netPayout > 0;
    });

    if (eligibleRows.length === 0) {
      return NextResponse.json(
        {
          error:
            "No eligible employees with earned basic salary > ₱0 found to publish for this year.",
        },
        { status: 400 }
      );
    }

    const dateRange = getThirteenthMonthDateRangeLabel(year);
    const payslipsPayload = eligibleRows.map((r) => {
      const breakdown: ThirteenthMonthBreakdownLog = {
        kind: "13th_month_breakdown",
        year,
        priorBasicEarned: r.priorBasicEarned,
        priorBasicNote: r.priorBasicNote,
        portalGrossBasic: r.portalGrossBasic,
        portalLateUtDeductions: r.portalLateUtDeductions,
        portalNetBasicEarned: r.portalNetBasicEarned,
        portalCutoffs: r.portalCutoffs,
        totalNetBasicEarned: r.totalNetBasicEarned,
        baseThirteenthMonth: r.baseThirteenthMonth,
        adjustmentAmount: r.adjustmentAmount,
        adjustmentNote: r.adjustmentNote,
        netPayout: r.netPayout,
      };

      const additionalEarnings =
        r.adjustmentAmount > 0
          ? [
              {
                id: `adj13_pos_${year}`,
                name: r.adjustmentNote || "13th-Month Adjustment",
                amount: round2(r.adjustmentAmount),
              },
            ]
          : [];
      const additionalDeductions =
        r.adjustmentAmount < 0
          ? [
              {
                id: `adj13_neg_${year}`,
                name: r.adjustmentNote || "Cash Advance / Deduction",
                amount: round2(Math.abs(r.adjustmentAmount)),
              },
            ]
          : [];

      return {
        employee_id: String(r.biometricId),
        employee_name: r.employeeName,
        date_range: dateRange,
        department: r.department || "N/A",
        hourly_rate: r.hourlyRate,
        daily_rate: r.dailyRate,
        basic_pay: r.baseThirteenthMonth,
        ot_pay: 0,
        attendance_deductions: 0,
        sss: 0,
        philhealth: 0,
        pagibig: 0,
        tax: 0,
        net_pay: r.netPayout,
        daily_logs: [breakdown],
        additional_earnings: additionalEarnings,
        additional_deductions: additionalDeductions,
      };
    });

    const empBioIds = Array.from(
      new Set(payslipsPayload.map((p) => String(p.employee_id).trim()))
    );

    const supabase = createAdminClient();
    const { error: rpcErr } = await supabase.rpc("publish_payroll_atomic", {
      p_date_range: dateRange,
      p_emp_ids: empBioIds,
      p_payslips: payslipsPayload,
    });

    if (rpcErr) {
      const rpcMsg = String(rpcErr.message || "").toLowerCase();
      const missingRpc =
        rpcMsg.includes("publish_payroll_atomic") ||
        rpcMsg.includes("could not find the function");

      if (!missingRpc) {
        return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      }

      if (empBioIds.length > 0) {
        await supabase
          .from("payslips")
          .delete()
          .eq("date_range", dateRange)
          .in("employee_id", empBioIds);
      }

      const { error: insErr } = await supabase
        .from("payslips")
        .insert(payslipsPayload);
      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 500 });
      }
    }

    const totalNet = round2(
      payslipsPayload.reduce((s, p) => s + Number(p.net_pay || 0), 0)
    );

    await recordAuditLog({
      session,
      action: "thirteenth_month.published",
      entityType: "thirteenth_month",
      entityId: String(year),
      entityLabel: dateRange,
      summary: `Published ${payslipsPayload.length} 13th-Month payslips for ${year} (Total Net: ₱${totalNet.toFixed(2)})`,
      after: {
        year,
        date_range: dateRange,
        employee_count: payslipsPayload.length,
        total_net_pay: totalNet,
      },
    });

    const refreshed = await computeThirteenthMonthData(year);
    return NextResponse.json({
      success: true,
      count: payslipsPayload.length,
      dateRange,
      totalNet,
      rows: refreshed.rows,
    });
  } catch (error: unknown) {
    console.error("POST /api/thirteenth-month ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to publish 13th-month payslips.",
      },
      { status: 500 }
    );
  }
}
