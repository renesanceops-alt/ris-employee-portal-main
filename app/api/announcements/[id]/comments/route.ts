import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function POST(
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

    const { id: announcementId } = await context.params;
    const payload = (await request.json()) as { body?: string };
    const text = String(payload.body || "").trim();

    if (!text) {
      return NextResponse.json(
        { error: "Comment cannot be empty." },
        { status: 400 }
      );
    }
    if (text.length > 1000) {
      return NextResponse.json(
        { error: "Comment is too long (max 1,000 characters)." },
        { status: 400 }
      );
    }

    const actorKey =
      session.role === "admin"
        ? `admin:${session.email.toLowerCase()}`
        : `emp:${session.employee?.id || session.email.toLowerCase()}`;
    const actorName =
      session.role === "admin"
        ? session.displayName || "Admin"
        : session.employee?.name || session.displayName || "Employee";

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("announcement_comments")
      .insert({
        announcement_id: announcementId,
        actor_key: actorKey,
        actor_name: actorName,
        actor_role: session.role,
        body: text,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        comment: {
          id: String(data.id),
          announcement_id: announcementId,
          actor_name: String(data.actor_name),
          actor_role:
            String(data.actor_role) === "admin" ? "admin" : "employee",
          body: String(data.body),
          created_at: String(data.created_at),
          can_delete: true,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to post comment.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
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

    const { id: announcementId } = await context.params;
    const { searchParams } = new URL(request.url);
    const commentId = String(searchParams.get("commentId") || "").trim();

    if (!commentId) {
      return NextResponse.json(
        { error: "Missing commentId." },
        { status: 400 }
      );
    }

    const actorKey =
      session.role === "admin"
        ? `admin:${session.email.toLowerCase()}`
        : `emp:${session.employee?.id || session.email.toLowerCase()}`;

    const supabase = createAdminClient();
    const { data: existing, error: fetchErr } = await supabase
      .from("announcement_comments")
      .select("id, actor_key")
      .eq("id", commentId)
      .eq("announcement_id", announcementId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }
    if (session.role !== "admin" && String(existing.actor_key) !== actorKey) {
      return NextResponse.json(
        { error: "You can only delete your own comments." },
        { status: 403 }
      );
    }

    const { error: delErr } = await supabase
      .from("announcement_comments")
      .delete()
      .eq("id", commentId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete comment.",
      },
      { status: 500 }
    );
  }
}
