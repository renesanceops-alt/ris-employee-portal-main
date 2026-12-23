import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function GET(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const dateRange = searchParams.get("date_range")?.trim() || "";

    const supabase = createAdminClient();
    let query = supabase
      .from("payroll_adjustment_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (dateRange) {
      query = query.eq("date_range", dateRange);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({
        requests: [],
        counts: { pending: 0, approved: 0, rejected: 0 },
        isSuperAdmin: Boolean(session.isSuperAdmin),
        needsMigration: true,
      });
    }

    const list = (data || []) as Record<string, unknown>[];
    const counts = {
      pending: list.filter((r) => r.status === "pending").length,
      approved: list.filter((r) => r.status === "approved").length,
      rejected: list.filter((r) => r.status === "rejected").length,
    };

    return NextResponse.json({
      requests: list,
      counts,
      isSuperAdmin: Boolean(session.isSuperAdmin),
      needsMigration: false,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load adjustment requests.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json();
    const dateRange = String(body.date_range || "Unknown").trim();
    const biometricId = String(body.biometric_id || "").trim();
    const employeeName = String(body.employee_name || "Employee").trim();
    const logDate = body.log_date ? String(body.log_date).trim() : null;
    const fieldType = String(body.field_type || "").trim();
    const currentValue = body.current_value ?? null;
    const proposedValue = body.proposed_value;
    const label = body.label ? String(body.label).trim() : null;
    const reason = body.reason ? String(body.reason).trim() : null;

    if (!biometricId || !fieldType || proposedValue === undefined) {
      return NextResponse.json(
        { error: "Missing required adjustment fields." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const isSuperAdmin = Boolean(session.isSuperAdmin);
    const initialStatus = isSuperAdmin ? "approved" : "pending";

    // For per-day fields (days_credited, late_ut, ot_action), supersede any existing pending request for the exact same employee + date + field
    if (
      logDate &&
      (fieldType === "days_credited" ||
        fieldType === "late_ut" ||
        fieldType === "ot_action")
    ) {
      await supabase
        .from("payroll_adjustment_requests")
        .delete()
        .eq("date_range", dateRange)
        .eq("biometric_id", biometricId)
        .eq("log_date", logDate)
        .eq("field_type", fieldType)
        .eq("status", "pending");

      // If SuperAdmin makes a direct edit, also replace previous approved override for that same cell
      if (isSuperAdmin) {
        await supabase
          .from("payroll_adjustment_requests")
          .delete()
          .eq("date_range", dateRange)
          .eq("biometric_id", biometricId)
          .eq("log_date", logDate)
          .eq("field_type", fieldType)
          .eq("status", "approved");
      }
    }

    const { data, error } = await supabase
      .from("payroll_adjustment_requests")
      .insert({
        date_range: dateRange,
        biometric_id: biometricId,
        employee_name: employeeName,
        log_date: logDate,
        field_type: fieldType,
        current_value: currentValue,
        proposed_value: proposedValue,
        label,
        reason,
        status: initialStatus,
        requested_by: session.displayName || session.email,
        reviewed_by: isSuperAdmin ? session.displayName || session.email : null,
        reviewed_at: isSuperAdmin ? new Date().toISOString() : null,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ request: data }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to submit adjustment request.",
      },
      { status: 500 }
    );
  }
}
