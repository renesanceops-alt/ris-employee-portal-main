import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("employee_memos")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: fetchErr?.message || "Memo not found." },
        { status: 404 }
      );
    }

    // Employee can ONLY acknowledge receipt of their own memo
    if (session.role !== "admin") {
      if (
        !session.employee?.id ||
        String(existing.employee_id) !== session.employee.id
      ) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      if (!body.acknowledge) {
        return NextResponse.json(
          { error: "Invalid action." },
          { status: 400 }
        );
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from("employee_memos")
        .update({
          acknowledged_at:
            existing.acknowledged_at || new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .single();

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
      return NextResponse.json({ memo: updated });
    }

    // Admin edit
    const updates: Record<string, unknown> = {};
    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.category !== undefined)
      updates.category = String(body.category).trim();
    if (body.offense_level !== undefined)
      updates.offense_level = String(body.offense_level).trim();
    if (body.memo_date !== undefined)
      updates.memo_date = String(body.memo_date).trim();
    if (body.notes !== undefined)
      updates.notes = String(body.notes).trim() || null;

    const { data: updated, error: updErr } = await supabaseAdmin
      .from("employee_memos")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ memo: updated });
  } catch (error: unknown) {
    console.error("PATCH /api/memos/[id] ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to update memo.",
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

    const { id } = await context.params;
    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("employee_memos")
      .select("id, attachment_url")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: fetchErr?.message || "Memo not found." },
        { status: 404 }
      );
    }

    if (existing.attachment_url) {
      await supabaseAdmin.storage
        .from("memo-attachments")
        .remove([String(existing.attachment_url)]);
    }

    const { error: delErr } = await supabaseAdmin
      .from("employee_memos")
      .delete()
      .eq("id", id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error: unknown) {
    console.error("DELETE /api/memos/[id] ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete memo.",
      },
      { status: 500 }
    );
  }
}
