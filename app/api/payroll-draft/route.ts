import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function GET() {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("payroll_drafts")
      .select("*")
      .eq("id", "active")
      .maybeSingle();

    if (error) {
      // Soft-fail if table not yet migrated
      return NextResponse.json({ draft: null, needsMigration: true });
    }

    return NextResponse.json({ draft: data || null, needsMigration: false });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load draft.",
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json();
    const supabase = createAdminClient();

    const empShiftOverrides =
      body.empShiftOverrides || body.fileMeta?.empShiftOverrides || {};
    const dailyShiftOverrides =
      body.dailyShiftOverrides || body.fileMeta?.dailyShiftOverrides || {};
    const mergedFileMeta = {
      ...(body.fileMeta || {}),
      empShiftOverrides,
      dailyShiftOverrides,
    };

    const fullPayload: Record<string, unknown> = {
      id: "active",
      file_meta: mergedFileMeta,
      records: Array.isArray(body.records) ? body.records : [],
      holidays: body.holidays || {},
      rest_days: body.restDays || {},
      expo_dates: body.expoDates || {},
      resolved_employees: body.resolvedEmployees || {},
      emp_shift_overrides: empShiftOverrides,
      daily_shift_overrides: dailyShiftOverrides,
      updated_by: session.displayName || session.email,
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase
      .from("payroll_drafts")
      .upsert(fullPayload, { onConflict: "id" });

    if (
      error &&
      (error.message.toLowerCase().includes("emp_shift_overrides") ||
        error.message.toLowerCase().includes("daily_shift_overrides"))
    ) {
      delete fullPayload.emp_shift_overrides;
      delete fullPayload.daily_shift_overrides;
      const retry = await supabase
        .from("payroll_drafts")
        .upsert(fullPayload, { onConflict: "id" });
      error = retry.error;
    }

    if (error) {
      return NextResponse.json(
        { error: error.message, needsMigration: true },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to save draft.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const supabase = createAdminClient();
    await supabase.from("payroll_drafts").delete().eq("id", "active");
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to clear draft.",
      },
      { status: 500 }
    );
  }
}
