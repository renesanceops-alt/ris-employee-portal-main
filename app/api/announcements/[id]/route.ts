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
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Only Admins can update announcements." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.title !== undefined) {
      const t = String(body.title).trim();
      if (!t) {
        return NextResponse.json(
          { error: "Title cannot be empty." },
          { status: 400 }
        );
      }
      updates.title = t;
    }
    if (body.message !== undefined) {
      updates.message = String(body.message || "").trim() || null;
    }
    if (body.tone !== undefined) {
      const s = String(body.tone).toLowerCase().trim();
      if (["info", "warning", "celebration", "urgent"].includes(s)) {
        updates.tone = s;
      }
    }
    if (body.show_as_popup !== undefined) {
      updates.show_as_popup = Boolean(body.show_as_popup);
    }
    if (body.is_active !== undefined) {
      updates.is_active = Boolean(body.is_active);
    }
    if (body.is_pinned !== undefined) {
      updates.is_pinned = Boolean(body.is_pinned);
    }
    if (body.expires_at !== undefined) {
      const exp = String(body.expires_at || "").trim();
      updates.expires_at = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? exp : null;
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("portal_announcements")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      if (error.message.toLowerCase().includes("is_pinned")) {
        return NextResponse.json(
          {
            error:
              "Pinned posts require running supabase/migrations/20261223_announcement_pinned.sql in Supabase SQL Editor first.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ announcement: data });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update announcement.",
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
        { error: "Forbidden. Only Admins can delete announcements." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const supabase = createAdminClient();

    const { data: existing } = await supabase
      .from("portal_announcements")
      .select("image_path")
      .eq("id", id)
      .maybeSingle();

    if (existing?.image_path) {
      await supabase.storage
        .from("portal-announcements")
        .remove([String(existing.image_path)]);
    }

    const { error } = await supabase
      .from("portal_announcements")
      .delete()
      .eq("id", id);

    if (error) {
      if (error.message.toLowerCase().includes("is_pinned")) {
        return NextResponse.json(
          {
            error:
              "Pinned posts require running supabase/migrations/20261223_announcement_pinned.sql in Supabase SQL Editor first.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete announcement.",
      },
      { status: 500 }
    );
  }
}
