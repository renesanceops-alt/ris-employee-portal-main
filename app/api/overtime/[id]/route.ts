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
        { error: "Forbidden. Only Admin / HR can review overtime requests." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: "Missing overtime request ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const updates: Record<string, unknown> = {};

    if (body.status !== undefined) {
      const nextStatus = String(body.status).toLowerCase().trim();
      if (!["pending", "approved", "rejected"].includes(nextStatus)) {
        return NextResponse.json(
          { error: "Invalid status. Must be pending, approved, or rejected." },
          { status: 400 }
        );
      }
      updates.status = nextStatus;
      if (nextStatus === "pending") {
        updates.reviewed_by = null;
        updates.reviewed_at = null;
      } else {
        updates.reviewed_by = session.email;
        updates.reviewed_at = new Date().toISOString();
      }
    }

    if (body.overtime_hours !== undefined) {
      const hrs = Number(body.overtime_hours);
      if (!Number.isFinite(hrs) || hrs <= 0 || hrs > 24) {
        return NextResponse.json(
          { error: "Overtime hours must be between 0.5 and 24." },
          { status: 400 }
        );
      }
      updates.overtime_hours = hrs;
    }

    if (body.ot_multiplier !== undefined) {
      const mult = Number(body.ot_multiplier);
      if (!Number.isFinite(mult) || mult <= 0 || mult > 5) {
        return NextResponse.json(
          { error: "OT multiplier must be between 0.1 and 5.0." },
          { status: 400 }
        );
      }
      updates.ot_multiplier = mult;
    }

    if (body.overtime_type !== undefined) {
      updates.overtime_type = String(body.overtime_type).trim();
    }

    if (body.reviewer_note !== undefined) {
      updates.reviewer_note = String(body.reviewer_note).trim() || null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from("overtime_requests")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      console.error("PATCH /api/overtime/[id] error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const updatedStatus = String(updates.status || "").toLowerCase();
    if (
      (updatedStatus === "approved" || updatedStatus === "rejected") &&
      data?.biometric_id != null
    ) {
      const { data: empRow } = await supabaseAdmin
        .from("employees")
        .select("id")
        .eq("biometric_id", data.biometric_id)
        .maybeSingle();
      if (empRow?.id) {
        const label = updatedStatus === "approved" ? "Approved" : "Rejected";
        await notifyEmployee(String(empRow.id), {
          category: "overtime",
          title: `Overtime ${label}`,
          body: `Your ${Number(data.overtime_hours || 0)}h OT request for ${String(data.overtime_date || "")} was ${label.toLowerCase()}.`,
          href: "/overtime",
        });
      }
    }

    return NextResponse.json({ request: data });
  } catch (error: unknown) {
    console.error("PATCH /api/overtime/[id] CRASH:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update overtime request.",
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
        { error: "Missing overtime request ID." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("overtime_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json(
        { error: "Overtime request not found." },
        { status: 404 }
      );
    }

    if (session.role !== "admin") {
      const myBioId = String(session.employee?.biometric_id || "").trim();
      const rowBioId = String(existing.biometric_id ?? "").trim();
      if (!myBioId || myBioId !== rowBioId) {
        return NextResponse.json(
          {
            error: "Forbidden. You can only cancel your own overtime requests.",
          },
          { status: 403 }
        );
      }

      const currentStatus = String(existing.status || "approved").toLowerCase();
      if (currentStatus !== "pending") {
        return NextResponse.json(
          {
            error:
              "Only pending overtime requests can be cancelled. Contact HR to modify a reviewed request.",
          },
          { status: 400 }
        );
      }
    }

    const { error: delErr } = await supabaseAdmin
      .from("overtime_requests")
      .delete()
      .eq("id", id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error: unknown) {
    console.error("DELETE /api/overtime/[id] CRASH:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to cancel overtime request.",
      },
      { status: 500 }
    );
  }
}

