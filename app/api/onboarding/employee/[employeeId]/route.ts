import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractEmployeeName, getPortalSession } from "@/lib/portal-auth";
import {
  CHECKLIST_ITEM_DEFS,
  formatPpeIssuanceDetails,
  normalizePpeIssuances,
  type EmployeeOnboardingChecklistRecord,
  type OnboardingSnapshotItem,
  type PpeIssuanceRow,
} from "@/lib/onboarding-types";

function emptyChecklist(employeeId: string): EmployeeOnboardingChecklistRecord {
  return {
    employee_id: employeeId,
    safety_footwear_checked: false,
    safety_footwear_note: null,
    safety_footwear_checked_at: null,
    work_uniform_checked: false,
    work_uniform_note: null,
    work_uniform_checked_at: null,
    shop_orientation_checked: false,
    shop_orientation_note: null,
    shop_orientation_checked_at: null,
    employee_info_form_checked: false,
    employee_info_form_note: null,
    employee_info_form_checked_at: null,
    ppe_issuances: [],
    confirmation_requested_at: null,
    confirmation_requested_items: [],
    updated_by: null,
    updated_at: null,
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const { employeeId } = await context.params;
    if (session.role !== "admin" && session.employee?.id !== employeeId) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const supabaseAdmin = createAdminClient();
    const [
      { data: empRow },
      { data: docs, error: docsErr },
      { data: checklistRow, error: checkErr },
      { data: sigRows, error: sigErr },
    ] = await Promise.all([
      supabaseAdmin
        .from("employees")
        .select("*")
        .eq("id", employeeId)
        .maybeSingle(),
      supabaseAdmin
        .from("onboarding_documents")
        .select("*")
        .order("doc_key", { ascending: true }),
      supabaseAdmin
        .from("employee_onboarding_checklist")
        .select("*")
        .eq("employee_id", employeeId)
        .maybeSingle(),
      supabaseAdmin
        .from("employee_onboarding_signatures")
        .select("*")
        .eq("employee_id", employeeId)
        .order("signed_at", { ascending: false }),
    ]);

    const anyMissing = [docsErr, checkErr, sigErr].some(
      (e) =>
        e &&
        (e.message.toLowerCase().includes("does not exist") ||
          e.message.toLowerCase().includes("schema cache"))
    );

    if (anyMissing) {
      return NextResponse.json({
        needsMigration: true,
        documents: [],
        checklist: emptyChecklist(employeeId),
        signatures: [],
      });
    }

    const empName = empRow
      ? extractEmployeeName(empRow as Record<string, unknown>)
      : "Employee";
    const empBioId =
      empRow && (empRow as Record<string, unknown>).biometric_id != null
        ? Number((empRow as Record<string, unknown>).biometric_id)
        : null;
    const empDept =
      empRow && (empRow as Record<string, unknown>).department
        ? String((empRow as Record<string, unknown>).department)
        : null;

    const signatures = ((sigRows || []) as Record<string, unknown>[]).map(
      (row) => ({
        ...row,
        employee_name: empName,
        biometric_id: empBioId,
        department: empDept,
        items_snapshot: Array.isArray(row.items_snapshot)
          ? row.items_snapshot
          : [],
      })
    );

    const rawRow = checklistRow as Record<string, unknown> | null;
    const checklist: EmployeeOnboardingChecklistRecord = rawRow
      ? {
          ...emptyChecklist(employeeId),
          ...(rawRow as Partial<EmployeeOnboardingChecklistRecord>),
          ppe_issuances: normalizePpeIssuances(rawRow.ppe_issuances, {
            employee_id: employeeId,
            safety_footwear_checked: Boolean(rawRow.safety_footwear_checked),
            safety_footwear_note: rawRow.safety_footwear_note
              ? String(rawRow.safety_footwear_note)
              : null,
            safety_footwear_checked_at: rawRow.safety_footwear_checked_at
              ? String(rawRow.safety_footwear_checked_at)
              : null,
            work_uniform_checked: Boolean(rawRow.work_uniform_checked),
            work_uniform_note: rawRow.work_uniform_note
              ? String(rawRow.work_uniform_note)
              : null,
            work_uniform_checked_at: rawRow.work_uniform_checked_at
              ? String(rawRow.work_uniform_checked_at)
              : null,
          }),
          confirmation_requested_items: Array.isArray(
            rawRow.confirmation_requested_items
          )
            ? (rawRow.confirmation_requested_items as OnboardingSnapshotItem[])
            : [],
        }
      : emptyChecklist(employeeId);

    return NextResponse.json({
      needsMigration: false,
      documents: docs || [],
      checklist,
      signatures,
    });
  } catch (error: unknown) {
    console.error("GET /api/onboarding/employee/[employeeId] ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load onboarding status.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ employeeId: string }> }
) {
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

    const { employeeId } = await context.params;
    const body = await request.json();
    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("employee_onboarding_checklist")
      .select("*")
      .eq("employee_id", employeeId)
      .maybeSingle();

    if (fetchErr) {
      if (
        fetchErr.message.toLowerCase().includes("does not exist") ||
        fetchErr.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261201_onboarding_system.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const prev = (existing as Partial<EmployeeOnboardingChecklistRecord> | null) || {};
    const nowIso = new Date().toISOString();

    const hasIncomingIssuances = Array.isArray(body.ppe_issuances);
    const ppeIssuances: PpeIssuanceRow[] = hasIncomingIssuances
      ? normalizePpeIssuances(body.ppe_issuances)
      : normalizePpeIssuances(prev.ppe_issuances, {
          employee_id: employeeId,
          safety_footwear_checked: prev.safety_footwear_checked,
          safety_footwear_note: prev.safety_footwear_note,
          safety_footwear_checked_at: prev.safety_footwear_checked_at,
          work_uniform_checked: prev.work_uniform_checked,
          work_uniform_note: prev.work_uniform_note,
          work_uniform_checked_at: prev.work_uniform_checked_at,
        });

    const footwearRows = ppeIssuances.filter((r) => r.item === "Safety Footwear");
    const uniformRows = ppeIssuances.filter((r) => r.item === "Work Uniform");

    const sfChecked = hasIncomingIssuances
      ? footwearRows.length > 0
      : Boolean(body.safety_footwear_checked ?? prev.safety_footwear_checked ?? false);
    const wuChecked = hasIncomingIssuances
      ? uniformRows.length > 0
      : Boolean(body.work_uniform_checked ?? prev.work_uniform_checked ?? false);
    const soChecked = Boolean(
      body.shop_orientation_checked ?? prev.shop_orientation_checked ?? false
    );
    const eiChecked = Boolean(
      body.employee_info_form_checked ?? prev.employee_info_form_checked ?? false
    );

    const sfNote = hasIncomingIssuances
      ? footwearRows.map(formatPpeIssuanceDetails).join(" | ") || null
      : body.safety_footwear_note !== undefined
        ? String(body.safety_footwear_note || "").trim() || null
        : prev.safety_footwear_note ?? null;
    const wuNote = hasIncomingIssuances
      ? uniformRows.map(formatPpeIssuanceDetails).join(" | ") || null
      : body.work_uniform_note !== undefined
        ? String(body.work_uniform_note || "").trim() || null
        : prev.work_uniform_note ?? null;
    const soNote =
      body.shop_orientation_note !== undefined
        ? String(body.shop_orientation_note || "").trim() || null
        : prev.shop_orientation_note ?? null;
    const eiNote =
      body.employee_info_form_note !== undefined
        ? String(body.employee_info_form_note || "").trim() || null
        : prev.employee_info_form_note ?? null;

    let confirmationRequestedAt = prev.confirmation_requested_at ?? null;
    let confirmationRequestedItems: OnboardingSnapshotItem[] = Array.isArray(
      prev.confirmation_requested_items
    )
      ? prev.confirmation_requested_items
      : [];

    if (body.request_confirmation === true) {
      const itemsToConfirm: OnboardingSnapshotItem[] = [];

      // Send ALL PPE & Uniform issuance rows for employee confirmation
      ppeIssuances.forEach((row, idx) => {
        itemsToConfirm.push({
          key: `ppe_${row.id || idx}`,
          label: `${row.item} (Qty ${row.quantity})`,
          description: formatPpeIssuanceDetails(row),
          note: null,
        });
      });

      if (soChecked) {
        const orientDef = CHECKLIST_ITEM_DEFS.find(
          (d) => d.key === "shop_orientation"
        );
        itemsToConfirm.push({
          key: "shop_orientation",
          label: orientDef?.label || "Daily Routine Orientation",
          description: orientDef?.description,
          note: soNote,
        });
      }

      if (itemsToConfirm.length === 0) {
        return NextResponse.json(
          {
            error:
              "Add at least one PPE/Uniform row or check Daily Routine Orientation before sending for employee confirmation.",
          },
          { status: 400 }
        );
      }

      confirmationRequestedAt = nowIso;
      confirmationRequestedItems = itemsToConfirm;
    } else if (body.cancel_confirmation === true) {
      confirmationRequestedAt = null;
      confirmationRequestedItems = [];
    }

    const payload: Record<string, unknown> = {
      employee_id: employeeId,
      safety_footwear_checked: sfChecked,
      safety_footwear_note: sfNote,
      safety_footwear_checked_at: sfChecked
        ? prev.safety_footwear_checked_at || nowIso
        : null,
      work_uniform_checked: wuChecked,
      work_uniform_note: wuNote,
      work_uniform_checked_at: wuChecked
        ? prev.work_uniform_checked_at || nowIso
        : null,
      shop_orientation_checked: soChecked,
      shop_orientation_note: soNote,
      shop_orientation_checked_at: soChecked
        ? prev.shop_orientation_checked_at || nowIso
        : null,
      employee_info_form_checked: eiChecked,
      employee_info_form_note: eiNote,
      employee_info_form_checked_at: eiChecked
        ? prev.employee_info_form_checked_at || nowIso
        : null,
      ppe_issuances: ppeIssuances,
      confirmation_requested_at: confirmationRequestedAt,
      confirmation_requested_items: confirmationRequestedItems,
      updated_by: session.displayName || session.email || "Admin",
      updated_at: nowIso,
    };

    let { data: saved, error: upsertErr } = await supabaseAdmin
      .from("employee_onboarding_checklist")
      .upsert(payload, { onConflict: "employee_id" })
      .select("*")
      .single();

    if (
      upsertErr &&
      upsertErr.message.toLowerCase().includes("ppe_issuances")
    ) {
      delete payload.ppe_issuances;
      const retry = await supabaseAdmin
        .from("employee_onboarding_checklist")
        .upsert(payload, { onConflict: "employee_id" })
        .select("*")
        .single();
      saved = retry.data;
      upsertErr = retry.error;
    }

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({
      checklist: {
        ...saved,
        ppe_issuances: ppeIssuances,
      },
    });
  } catch (error: unknown) {
    console.error("PATCH /api/onboarding/employee/[employeeId] ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save onboarding checklist.",
      },
      { status: 500 }
    );
  }
}
