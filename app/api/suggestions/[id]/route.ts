import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

const ALLOWED_STATUSES = new Set(["new", "reviewed", "addressed"]);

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
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = (await request.json()) as {
      status?: string;
      admin_note?: string | null;
    };

    const updates: Record<string, unknown> = {};
    if (body.status !== undefined) {
      const s = String(body.status).trim().toLowerCase();
      if (!ALLOWED_STATUSES.has(s)) {
        return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      }
      updates.status = s;
      if (s !== "new") {
        updates.reviewed_by = session.displayName || session.email;
        updates.reviewed_at = new Date().toISOString();
      }
    }
    if (body.admin_note !== undefined) {
      updates.admin_note = String(body.admin_note || "").trim() || null;
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("employee_suggestions")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ suggestion: data });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update suggestion.",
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
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("employee_suggestions")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete suggestion.",
      },
      { status: 500 }
    );
  }
}
