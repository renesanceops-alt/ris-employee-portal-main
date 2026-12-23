import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function GET() {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized or inactive account. Please log in again." },
        { status: 401 }
      );
    }

    if (session.role === "admin" && !session.employee) {
      return NextResponse.json({ payslips: [] });
    }

    const bioId = String(session.employee?.biometric_id || "").trim();
    if (!bioId) {
      return NextResponse.json(
        { error: `Employee record not found for username: ${session.username}` },
        { status: 404 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data: payslips, error: payError } = await supabaseAdmin
      .from("payslips")
      .select("*")
      .eq("employee_id", bioId)
      .order("created_at", { ascending: false });

    if (payError) {
      return NextResponse.json({ error: payError.message }, { status: 500 });
    }

    return NextResponse.json({ payslips: payslips || [] });
  } catch (error: unknown) {
    console.error("GET /api/my-payslips ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Server Error: ${error.message}`
            : "Failed to fetch payslips.",
      },
      { status: 500 }
    );
  }
}
