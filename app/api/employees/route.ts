import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractEmployeeName, getPortalSession } from "@/lib/portal-auth";
import { round2 } from "@/lib/attendance-evaluator";
import { recordAuditLog } from "@/lib/audit-logger";
import { computeEmployeeAbsenceSummary } from "@/lib/absence-summary";
import { computeProbationMilestone } from "@/lib/employee-milestones";
import { computePendingOnboardingItems } from "@/lib/onboarding-types";
import {
  cleanBankAccountNumber,
  cleanBankName,
  cleanGovIdValue,
  getMissingGovIds,
  normalizePortalSettings,
} from "@/lib/portal-settings";
import {
  getPresetDefaults,
  normalizeDayShiftOverrides,
  normalizeRestDays,
  normalizeShiftPreset,
  resolveEmployeeSchedule,
  type ShiftPreset,
} from "@/lib/shift-schedules";

export async function GET() {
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

    const supabaseAdmin = createAdminClient();
    const [
      { data, error },
      { data: absenceRows },
      { data: payslipRows },
      { data: memoRows },
      { data: onboardingDocRows },
      { data: onboardingChecklistRows },
      { data: onboardingSigRows },
      { data: portalSettingsRow },
    ] = await Promise.all([
      supabaseAdmin
        .from("employees")
        .select("*")
        .order("employee_name", { ascending: true }),
      supabaseAdmin.from("absence_requests").select("*"),
      supabaseAdmin.from("payslips").select("employee_id, date_range, daily_logs"),
      supabaseAdmin
        .from("employee_memos")
        .select("*")
        .order("memo_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("onboarding_documents")
        .select("doc_key, version")
        .then((r) => (r.error ? { data: [] } : r)),
      supabaseAdmin
        .from("employee_onboarding_checklist")
        .select("*")
        .then((r) => (r.error ? { data: [] } : r)),
      supabaseAdmin
        .from("employee_onboarding_signatures")
        .select("employee_id, kind, document_version")
        .then((r) => (r.error ? { data: [] } : r)),
      supabaseAdmin
        .from("portal_settings")
        .select("*")
        .eq("id", "default")
        .maybeSingle()
        .then((r) => (r.error ? { data: null } : r)),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const activeOnboardingDocs = (onboardingDocRows || []) as Array<{
      doc_key: string;
      version?: number | null;
    }>;
    const checklistByEmpId = new Map<string, Record<string, unknown>>();
    ((onboardingChecklistRows || []) as Record<string, unknown>[]).forEach(
      (row) => {
        const k = String(row.employee_id || "");
        if (k) checklistByEmpId.set(k, row);
      }
    );
    const sigsByEmpId = new Map<
      string,
      Array<{ kind: string; document_version?: number | null }>
    >();
    ((onboardingSigRows || []) as Record<string, unknown>[]).forEach((row) => {
      const k = String(row.employee_id || "");
      if (!k) return;
      const list = sigsByEmpId.get(k) || [];
      list.push({
        kind: String(row.kind || ""),
        document_version:
          row.document_version != null ? Number(row.document_version) : null,
      });
      sigsByEmpId.set(k, list);
    });

    const todayPhYmd = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
    }).format(new Date());

    const absencesByEmpId = new Map<string, Record<string, unknown>[]>();
    ((absenceRows || []) as Record<string, unknown>[]).forEach((row) => {
      const k = String(row.employee_id || "");
      if (!k) return;
      const list = absencesByEmpId.get(k) || [];
      list.push(row);
      absencesByEmpId.set(k, list);
    });

    const payslipsByBioId = new Map<string, Record<string, unknown>[]>();
    ((payslipRows || []) as Record<string, unknown>[]).forEach((slip) => {
      const k = String(slip.employee_id || "").trim();
      if (!k) return;
      const list = payslipsByBioId.get(k) || [];
      list.push(slip);
      payslipsByBioId.set(k, list);
    });

    const memosByEmpId = new Map<string, Record<string, unknown>[]>();
    ((memoRows || []) as Record<string, unknown>[]).forEach((m) => {
      const k = String(m.employee_id || "");
      if (!k) return;
      const list = memosByEmpId.get(k) || [];
      list.push(m);
      memosByEmpId.set(k, list);
    });

    const employees = ((data || []) as Record<string, unknown>[]).map((emp) => {
      const rawReg = emp.regular_employee;
      const isRegular =
        rawReg === true ||
        String(rawReg || "").toLowerCase() === "yes" ||
        String(rawReg || "").toLowerCase() === "true";

      const dailyRate =
        emp.daily_rate != null
          ? round2(Number(emp.daily_rate))
          : emp.hourly_rate != null
            ? round2(Number(emp.hourly_rate) * 8)
            : 0;
      const hourlyRate =
        emp.hourly_rate != null
          ? round2(Number(emp.hourly_rate))
          : round2(dailyRate / 8);

      const empId = String(emp.id);
      const bioIdStr = String(emp.biometric_id ?? "").trim();
      const empMemos = memosByEmpId.get(empId) || [];
      const empHireDate = emp.hire_date ? String(emp.hire_date).slice(0, 10) : null;
      const absenceSummary = computeEmployeeAbsenceSummary(
        absencesByEmpId.get(empId) || [],
        payslipsByBioId.get(bioIdStr) || [],
        empMemos,
        empHireDate
      );

      const sched = resolveEmployeeSchedule(emp);
      const isActive = emp.is_active !== false;
      const probationMilestone = computeProbationMilestone(
        {
          hire_date: empHireDate,
          regular_employee: isRegular,
          is_active: isActive,
          probation_3m_reviewed_at: emp.probation_3m_reviewed_at
            ? String(emp.probation_3m_reviewed_at)
            : null,
        },
        todayPhYmd,
        30
      );
      const sssNumber = cleanGovIdValue(emp.sss_number);
      const philhealthNumber = cleanGovIdValue(emp.philhealth_number);
      const tinNumber = cleanGovIdValue(emp.tin_number);
      const pagibigNumber = cleanGovIdValue(emp.pagibig_number);
      const missingGovIds = isActive
        ? getMissingGovIds({
            sss_number: sssNumber,
            philhealth_number: philhealthNumber,
            tin_number: tinNumber,
            pagibig_number: pagibigNumber,
          })
        : [];
      const onboardingPending = isActive
        ? computePendingOnboardingItems(
            activeOnboardingDocs,
            checklistByEmpId.get(empId) || null,
            sigsByEmpId.get(empId) || [],
            missingGovIds
          )
        : [];

      return {
        id: empId,
        biometric_id: Number(emp.biometric_id ?? 0),
        employee_name: extractEmployeeName(emp),
        nickname: emp.nickname ? String(emp.nickname) : null,
        username: emp.username ? String(emp.username) : "",
        department: emp.department ? String(emp.department) : null,
        hire_date: emp.hire_date ? String(emp.hire_date) : null,
        regular_employee: isRegular ? "Yes" : "No",
        is_active: isActive,
        deactivated_at: emp.deactivated_at ? String(emp.deactivated_at) : null,
        deactivation_reason: emp.deactivation_reason
          ? String(emp.deactivation_reason)
          : null,
        probation_3m_reviewed_at: emp.probation_3m_reviewed_at
          ? String(emp.probation_3m_reviewed_at)
          : null,
        probation_milestone: probationMilestone,
        sss_number: sssNumber,
        philhealth_number: philhealthNumber,
        tin_number: tinNumber,
        pagibig_number: pagibigNumber,
        bank_name: cleanBankName(emp.bank_name),
        bank_account_number: cleanBankAccountNumber(emp.bank_account_number),
        missing_gov_ids: missingGovIds,
        onboarding_pending: onboardingPending,
        daily_rate: dailyRate,
        hourly_rate: hourlyRate,
        sss_contribution: round2(Number(emp.sss_contribution || 0)),
        philhealth_contribution: round2(
          Number(emp.philhealth_contribution || 0)
        ),
        pagibig_contribution: round2(Number(emp.pagibig_contribution || 0)),
        withholding_tax: Math.round(Number(emp.withholding_tax || 0)),
        shift_preset: sched.shift_preset,
        shift_start: sched.shift_start,
        shift_end: sched.shift_end,
        lunch_start: sched.lunch_start,
        lunch_end: sched.lunch_end,
        rest_days: sched.rest_days,
        day_shift_overrides: sched.day_shift_overrides,
        created_at: emp.created_at ? String(emp.created_at) : null,
        absences_month: absenceSummary.month,
        absences_year: absenceSummary.year,
        absence_approved_details: absenceSummary.approvedDetails,
        absence_unfiled_details: absenceSummary.unfiledDetails,
        memo_count: empMemos.length,
        unacknowledged_memos: empMemos.filter((m) => !m.acknowledged_at).length,
        latest_offense:
          empMemos.length > 0 ? String(empMemos[0].offense_level || "") : null,
      };
    });

    return NextResponse.json({
      employees,
      isSuperAdmin: session.isSuperAdmin,
      portalSettings: normalizePortalSettings(
        portalSettingsRow as Record<string, unknown> | null
      ),
    });
  } catch (error: unknown) {
    console.error("GET /api/employees ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load employees.",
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
    const employeeName = String(body.employee_name || "").trim();
    const nickname = String(body.nickname || "").trim() || null;
    const biometricId = Number(body.biometric_id);
    const username = String(body.username || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const password = String(body.password || "").trim();
    const department = String(body.department || "").trim() || null;
    const hireDate = String(body.hire_date || "").trim() || null;
    const regularEmployee =
      body.regular_employee === true ||
      String(body.regular_employee || "").toLowerCase() === "yes" ||
      String(body.regular_employee || "").toLowerCase() === "regular"
        ? "Yes"
        : "No";

    const dailyRate = round2(Number(body.daily_rate || 0));
    const hourlyRate = round2(dailyRate / 8);
    const sssContribution = round2(Number(body.sss_contribution || 0));
    const philhealthContribution = round2(
      Number(body.philhealth_contribution || 0)
    );
    const pagibigContribution = round2(Number(body.pagibig_contribution || 0));
    const withholdingTax = Math.round(Number(body.withholding_tax || 0));

    if (!employeeName || employeeName.length < 2) {
      return NextResponse.json(
        { error: "Full Name is required." },
        { status: 400 }
      );
    }
    if (!Number.isInteger(biometricId) || biometricId <= 0) {
      return NextResponse.json(
        { error: "Biometric ID must be a positive whole number." },
        { status: 400 }
      );
    }
    if (!username || username.length < 2) {
      return NextResponse.json(
        { error: "Username must be at least 2 characters (letters/numbers)." },
        { status: 400 }
      );
    }
    if (username === "admin") {
      return NextResponse.json(
        { error: 'Username "admin" is reserved for system administrators.' },
        { status: 400 }
      );
    }
    if (!password || password.length < 6) {
      return NextResponse.json(
        { error: "Initial Password must be at least 6 characters." },
        { status: 400 }
      );
    }
    if (dailyRate < 0) {
      return NextResponse.json(
        { error: "Daily Rate cannot be negative." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();

    // Check unique biometric_id and username
    const [{ data: dupBio }, { data: dupUser }] = await Promise.all([
      supabaseAdmin
        .from("employees")
        .select("id, employee_name")
        .eq("biometric_id", biometricId)
        .maybeSingle(),
      supabaseAdmin
        .from("employees")
        .select("id, employee_name")
        .ilike("username", username)
        .maybeSingle(),
    ]);

    if (dupBio) {
      return NextResponse.json(
        {
          error: `Biometric ID #${biometricId} is already assigned to ${dupBio.employee_name}.`,
        },
        { status: 409 }
      );
    }
    if (dupUser) {
      return NextResponse.json(
        {
          error: `Username "${username}" is already assigned to ${dupUser.employee_name}.`,
        },
        { status: 409 }
      );
    }

    // Create Supabase Auth user (<username>@rispayroll.local)
    const internalEmail = `${username}@rispayroll.local`;
    const { data: authCreated, error: authErr } =
      await supabaseAdmin.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: employeeName,
          username,
          biometric_id: biometricId,
        },
      });

    if (authErr || !authCreated.user) {
      return NextResponse.json(
        {
          error:
            authErr?.message ||
            "Failed to create login account in Supabase Auth.",
        },
        { status: 400 }
      );
    }

    const shiftPreset: ShiftPreset = normalizeShiftPreset(body.shift_preset);
    const presetDef = getPresetDefaults(shiftPreset);
    const shiftStart =
      shiftPreset === "custom"
        ? String(body.shift_start || presetDef.shift_start).slice(0, 5)
        : presetDef.shift_start;
    const shiftEnd =
      shiftPreset === "custom"
        ? String(body.shift_end || presetDef.shift_end).slice(0, 5)
        : presetDef.shift_end;
    const lunchStart =
      shiftPreset === "custom"
        ? String(body.lunch_start || presetDef.lunch_start).slice(0, 5)
        : presetDef.lunch_start;
    const lunchEnd =
      shiftPreset === "custom"
        ? String(body.lunch_end || presetDef.lunch_end).slice(0, 5)
        : presetDef.lunch_end;
    const restDays = normalizeRestDays(body.rest_days, department);
    const dayShiftOverrides = normalizeDayShiftOverrides(body.day_shift_overrides);

    // Insert into public.employees
    const insertPayload: Record<string, unknown> = {
      employee_name: employeeName,
      nickname,
      biometric_id: biometricId,
      username,
      department,
      hire_date: hireDate,
      regular_employee: regularEmployee,
      daily_rate: dailyRate,
      hourly_rate: hourlyRate,
      sss_contribution: sssContribution,
      philhealth_contribution: philhealthContribution,
      pagibig_contribution: pagibigContribution,
      withholding_tax: withholdingTax,
      sss_number: cleanGovIdValue(body.sss_number),
      philhealth_number: cleanGovIdValue(body.philhealth_number),
      tin_number: cleanGovIdValue(body.tin_number),
      pagibig_number: cleanGovIdValue(body.pagibig_number),
      bank_name: cleanBankName(body.bank_name),
      bank_account_number: cleanBankAccountNumber(body.bank_account_number),
      shift_preset: shiftPreset,
      shift_start: shiftStart,
      shift_end: shiftEnd,
      lunch_start: lunchStart,
      lunch_end: lunchEnd,
      rest_days: restDays,
      day_shift_overrides: dayShiftOverrides,
    };

    let { data: createdEmp, error: insertErr } = await supabaseAdmin
      .from("employees")
      .insert(insertPayload)
      .select("*")
      .single();

    if (
      insertErr &&
      (insertErr.message.toLowerCase().includes("shift_") ||
        insertErr.message.toLowerCase().includes("lunch_") ||
        insertErr.message.toLowerCase().includes("rest_days") ||
        insertErr.message.toLowerCase().includes("day_shift_overrides") ||
        insertErr.message.toLowerCase().includes("bank_"))
    ) {
      if (insertErr.message.toLowerCase().includes("bank_")) {
        delete insertPayload.bank_name;
        delete insertPayload.bank_account_number;
      } else if (insertErr.message.toLowerCase().includes("day_shift_overrides")) {
        delete insertPayload.day_shift_overrides;
      } else {
        delete insertPayload.shift_preset;
        delete insertPayload.shift_start;
        delete insertPayload.shift_end;
        delete insertPayload.lunch_start;
        delete insertPayload.lunch_end;
        delete insertPayload.rest_days;
        delete insertPayload.day_shift_overrides;
      }
      const retry = await supabaseAdmin
        .from("employees")
        .insert(insertPayload)
        .select("*")
        .single();
      createdEmp = retry.data;
      insertErr = retry.error;
    }

    if (insertErr) {
      // Roll back the created Auth user so no orphaned login remains
      await supabaseAdmin.auth.admin.deleteUser(authCreated.user.id);
      const msg = insertErr.message || "Failed to create employee record.";
      if (msg.toLowerCase().includes("column")) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261120_absences_and_employees.sql in Supabase SQL Editor first to add department, nickname, and hire_date columns.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    if (createdEmp?.id) {
      await recordAuditLog({
        session,
        action: "employee.created",
        entityType: "employee",
        entityId: String(createdEmp.id),
        entityLabel: employeeName,
        summary: `Created employee profile (${department || "Unassigned"} · Daily Rate ₱${dailyRate.toFixed(2)} · Regular: ${regularEmployee})`,
        after: {
          employee_name: employeeName,
          biometric_id: biometricId,
          username,
          department,
          daily_rate: dailyRate,
          regular_employee: regularEmployee,
        },
      });
    }

    return NextResponse.json(
      {
        employee: createdEmp,
        login_username: username,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error("POST /api/employees ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to onboard employee.",
      },
      { status: 500 }
    );
  }
}
