import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractEmployeeName, getPortalSession } from "@/lib/portal-auth";
import { resolveEmployeeSchedule } from "@/lib/shift-schedules";
import {
  cleanBankAccountNumber,
  cleanBankName,
  cleanGovIdValue,
  extractShiftLunchDefaults,
  getMissingGovIds,
  normalizePortalSettings,
  type GovIdNumbers,
} from "@/lib/portal-settings";

export async function GET() {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "employee" || !session.employee?.id) {
      return NextResponse.json(
        { error: "Employee profile is only available for employee accounts." },
        { status: 403 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const [
      { data: empRow, error: empErr },
      { data: sigRows },
      { data: portalSettingsRow },
    ] = await Promise.all([
      supabaseAdmin
        .from("employees")
        .select("*")
        .eq("id", session.employee.id)
        .maybeSingle(),
      supabaseAdmin
        .from("employee_onboarding_signatures")
        .select("*")
        .eq("employee_id", session.employee.id)
        .order("signed_at", { ascending: false })
        .then((r) => (r.error ? { data: [] } : r)),
      supabaseAdmin
        .from("portal_settings")
        .select("*")
        .eq("id", "default")
        .maybeSingle()
        .then((r) => (r.error ? { data: null } : r)),
    ]);
    const lunchDefaults = extractShiftLunchDefaults(
      normalizePortalSettings(portalSettingsRow as Record<string, unknown> | null)
    );

    if (empErr || !empRow) {
      return NextResponse.json(
        { error: empErr?.message || "Employee record not found." },
        { status: 404 }
      );
    }

    const rec = empRow as Record<string, unknown>;
    const rawReg = rec.regular_employee;
    const isRegular =
      rawReg === true ||
      String(rawReg || "").toLowerCase() === "yes" ||
      String(rawReg || "").toLowerCase() === "true";

    const govIds: GovIdNumbers = {
      sss_number: cleanGovIdValue(rec.sss_number),
      philhealth_number: cleanGovIdValue(rec.philhealth_number),
      tin_number: cleanGovIdValue(rec.tin_number),
      pagibig_number: cleanGovIdValue(rec.pagibig_number),
    };

    const empName = extractEmployeeName(rec);
    const empBioId = rec.biometric_id != null ? Number(rec.biometric_id) : null;
    const empDept = rec.department ? String(rec.department) : null;

    const onboardingSignatures = (
      (sigRows || []) as Record<string, unknown>[]
    ).map((row) => ({
      ...row,
      employee_name: empName,
      biometric_id: empBioId,
      department: empDept,
      items_snapshot: Array.isArray(row.items_snapshot)
        ? row.items_snapshot
        : [],
    }));

    return NextResponse.json({
      session,
      profile: {
        id: String(rec.id),
        biometric_id: empBioId,
        employee_name: empName,
        username: rec.username ? String(rec.username) : "",
        department: empDept,
        hire_date: rec.hire_date ? String(rec.hire_date).slice(0, 10) : null,
        regular_employee: isRegular ? "Yes" : "No",
        ...govIds,
        missing_gov_ids: getMissingGovIds(govIds),
        bank_name: cleanBankName(rec.bank_name),
        bank_account_number: cleanBankAccountNumber(rec.bank_account_number),
      },
      schedule: resolveEmployeeSchedule(rec, empDept, lunchDefaults),
      lunchDefaults,
      onboardingSignatures,
    });
  } catch (error: unknown) {
    console.error("GET /api/portal/profile ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load profile.",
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
    if (session.role !== "employee" || !session.employee?.id) {
      return NextResponse.json(
        { error: "Only employees can update their own profile here." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("employees")
      .select("*")
      .eq("id", session.employee.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: fetchErr?.message || "Employee record not found." },
        { status: 404 }
      );
    }

    const rec = existing as Record<string, unknown>;
    const updates: Record<string, string> = {};

    // Strictly enforce lock rule: employees may ONLY fill in currently empty Gov't ID fields
    const fields: Array<keyof GovIdNumbers> = [
      "sss_number",
      "philhealth_number",
      "tin_number",
      "pagibig_number",
    ];
    for (const field of fields) {
      const currentVal = cleanGovIdValue(rec[field]);
      const incomingVal = cleanGovIdValue(body[field]);
      if (!currentVal && incomingVal) {
        updates[field] = incomingVal;
      }
    }

    // Allow employee to submit Bank Name + Bank Account Number ONCE if bank_account_number is currently blank
    const currentBankAcct = cleanBankAccountNumber(rec.bank_account_number);
    const incomingBankAcct = cleanBankAccountNumber(body.bank_account_number);
    const incomingBankName = cleanBankName(body.bank_name);
    if (!currentBankAcct && incomingBankAcct) {
      updates.bank_account_number = incomingBankAcct;
      updates.bank_name = incomingBankName || cleanBankName(rec.bank_name) || "BPI";
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        {
          error:
            "No new profile fields to save (existing IDs and bank account are locked; contact Admin to update).",
        },
        { status: 400 }
      );
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from("employees")
      .update(updates)
      .eq("id", session.employee.id)
      .select("*")
      .single();

    if (updErr) {
      if (
        updErr.message.toLowerCase().includes("column") ||
        updErr.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json(
          {
            error:
              "Please ask Admin to run supabase/migrations/20261203_gov_ids_and_payroll_defaults.sql first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    const updRec = updated as Record<string, unknown>;
    const nextGovIds: GovIdNumbers = {
      sss_number: cleanGovIdValue(updRec.sss_number),
      philhealth_number: cleanGovIdValue(updRec.philhealth_number),
      tin_number: cleanGovIdValue(updRec.tin_number),
      pagibig_number: cleanGovIdValue(updRec.pagibig_number),
    };

    return NextResponse.json({
      savedFields: Object.keys(updates),
      ...nextGovIds,
      missing_gov_ids: getMissingGovIds(nextGovIds),
      bank_name: cleanBankName(updRec.bank_name),
      bank_account_number: cleanBankAccountNumber(updRec.bank_account_number),
    });
  } catch (error: unknown) {
    console.error("PATCH /api/portal/profile ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save Government ID numbers.",
      },
      { status: 500 }
    );
  }
}
