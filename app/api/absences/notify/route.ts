import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBiometricId,
  extractEmployeeName,
  getPortalSession,
} from "@/lib/portal-auth";
import { getDurationLabel } from "@/lib/absence-types";
import { notifyDiscordNewAbsence } from "@/lib/notifications/discord";

export async function POST(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const absenceId = String(body.absence_id || "").trim();
    if (!absenceId) {
      return NextResponse.json(
        { error: "Missing absence_id." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data: row, error } = await supabaseAdmin
      .from("absence_requests")
      .select("*")
      .eq("id", absenceId)
      .maybeSingle();

    if (error || !row) {
      return NextResponse.json(
        { error: error?.message || "Absence request not found." },
        { status: 404 }
      );
    }

    if (
      session.role !== "admin" &&
      String(row.employee_id) !== session.employee?.id
    ) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { data: empRow } = await supabaseAdmin
      .from("employees")
      .select("*")
      .eq("id", row.employee_id)
      .maybeSingle();

    const configuredBase = process.env.NEXT_PUBLIC_APP_URL?.trim();
    const vercelBase = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "";
    const requestOrigin = (() => {
      try {
        return new URL(request.url).origin;
      } catch {
        return "";
      }
    })();
    const baseUrl = (configuredBase || vercelBase || requestOrigin).replace(
      /\/+$/,
      ""
    );
    const reviewUrl = baseUrl ? `${baseUrl}/absences/admin` : undefined;

    await notifyDiscordNewAbsence({
      employeeName: extractEmployeeName(empRow),
      biometricId: row.biometric_id ?? extractBiometricId(empRow),
      department: (empRow?.department || empRow?.dept || null) as string | null,
      startDate: String(row.start_date),
      endDate: String(row.end_date),
      durationLabel: getDurationLabel(String(row.duration_type)),
      totalDays: Number(row.total_days) || 1,
      reasonCategory: String(row.reason_category),
      reasonDetails: (row.reason_details as string) || null,
      hasAttachment: Boolean(row.attachment_url),
      isLateNotice: Boolean(row.is_late_notice),
      reviewUrl,
    });

    return NextResponse.json({ notified: true });
  } catch (error: unknown) {
    console.error("POST /api/absences/notify ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to trigger notification.",
      },
      { status: 500 }
    );
  }
}
