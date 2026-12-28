import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { notifyEmployee } from "@/lib/notifications/portal-notifications";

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
    if (!id) {
      return NextResponse.json(
        { error: "Missing absence request ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const nextStatus = String(body.status || "").toLowerCase().trim();
    if (!["pending", "approved", "rejected"].includes(nextStatus)) {
      return NextResponse.json(
        { error: "Invalid status. Must be pending, approved, or rejected." },
        { status: 400 }
      );
    }

    const adminNotes = String(body.admin_notes || "").trim();
    if (nextStatus === "rejected" && adminNotes.length < 3) {
      return NextResponse.json(
        { error: "Please provide a rejection reason in Admin Notes." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {
      status: nextStatus,
      admin_notes: adminNotes || null,
    };

    if (typeof body.is_paid === "boolean") {
      updates.is_paid = nextStatus === "approved" ? body.is_paid : false;
    } else if (nextStatus !== "approved") {
      updates.is_paid = false;
    }

    if (nextStatus === "pending") {
      updates.reviewed_by = null;
      updates.reviewed_at = null;
    } else {
      updates.reviewed_by = session.email;
      updates.reviewed_at = new Date().toISOString();
    }

    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from("absence_requests")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      console.error("PATCH /api/absences/[id] error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (
      (nextStatus === "approved" || nextStatus === "rejected") &&
      data?.employee_id
    ) {
      const label = nextStatus === "approved" ? "Approved" : "Rejected";
      const dateSpan =
        data.end_date && data.end_date !== data.start_date
          ? `${data.start_date} to ${data.end_date}`
          : String(data.start_date || "");
      await notifyEmployee(String(data.employee_id), {
        category: "absence",
        title: `Absence Notice ${label}`,
        body: `Your ${String(data.reason_category || "absence")} notice (${dateSpan}) was ${label.toLowerCase()}.`,
        href: "/absences",
      });
    }

    return NextResponse.json({ request: data });
  } catch (error: unknown) {
    console.error("PATCH /api/absences/[id] CRASH:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update absence request.",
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

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: "Missing absence request ID." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("absence_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Absence request not found." },
        { status: 404 }
      );
    }

    if (session.role !== "admin") {
      if (
        !session.employee?.id ||
        String(existing.employee_id) !== session.employee.id
      ) {
        return NextResponse.json(
          { error: "Forbidden. You can only cancel your own absence requests." },
          { status: 403 }
        );
      }
      if (String(existing.status).toLowerCase() !== "pending") {
        return NextResponse.json(
          {
            error:
              "Only pending absence requests can be cancelled. Contact HR to modify a reviewed request.",
          },
          { status: 400 }
        );
      }
    }

    if (existing.attachment_url) {
      await supabaseAdmin.storage
        .from("absence-attachments")
        .remove([String(existing.attachment_url)]);
    }

    const { error: delErr } = await supabaseAdmin
      .from("absence_requests")
      .delete()
      .eq("id", id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error: unknown) {
    console.error("DELETE /api/absences/[id] CRASH:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete absence request.",
      },
      { status: 500 }
    );
  }
}
