import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function GET(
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
    const supabaseAdmin = createAdminClient();

    const { data: row, error } = await supabaseAdmin
      .from("absence_requests")
      .select("id, employee_id, attachment_url")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!row || !row.attachment_url) {
      return NextResponse.json(
        { error: "No attachment found for this request." },
        { status: 404 }
      );
    }

    if (
      session.role !== "admin" &&
      String(row.employee_id) !== session.employee?.id
    ) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const path = String(row.attachment_url);
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from("absence-attachments")
      .createSignedUrl(path, 600); // 10 minutes

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json(
        { error: signErr?.message || "Failed to generate download link." },
        { status: 500 }
      );
    }

    const isPdf = path.toLowerCase().endsWith(".pdf");
    const fileName = path.split("/").pop() || "attachment";

    return NextResponse.json({
      url: signed.signedUrl,
      isPdf,
      fileName,
    });
  } catch (error: unknown) {
    console.error("GET /api/absences/[id]/attachment ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load attachment.",
      },
      { status: 500 }
    );
  }
}
