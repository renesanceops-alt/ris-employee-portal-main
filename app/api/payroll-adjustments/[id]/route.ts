import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin" || !session.isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden. Only SuperAdmin can approve or reject payroll adjustments." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const status = String(body.status || "").toLowerCase();
    if (status !== "approved" && status !== "rejected") {
      return NextResponse.json(
        { error: "Invalid status. Must be approved or rejected." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("payroll_adjustment_requests")
      .update({
        status,
        reviewer_note: body.reviewer_note
          ? String(body.reviewer_note).trim()
          : null,
        reviewed_by: session.displayName || session.email,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ request: data });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update adjustment request.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await context.params;
    const supabase = createAdminClient();

    const { data: existing } = await supabase
      .from("payroll_adjustment_requests")
      .select("status")
      .eq("id", id)
      .maybeSingle();

    if (!session.isSuperAdmin && existing && existing.status !== "pending") {
      return NextResponse.json(
        { error: "Only SuperAdmin can delete already approved or rejected adjustments." },
        { status: 403 }
      );
    }

    const { error } = await supabase
      .from("payroll_adjustment_requests")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete adjustment request.",
      },
      { status: 500 }
    );
  }
}
