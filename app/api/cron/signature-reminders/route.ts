import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal-auth";
import {
  sendMemoReminderById,
  sendPendingSignatureReminders,
} from "@/lib/notifications/signature-reminders";

/**
 * Daily automated cron job (9:00 AM PHT / 01:00 UTC) configured in vercel.json.
 * Sends combined pending signature reminders to employees + daily summary to admins.
 */
export async function GET(request: Request) {
  try {
    const cronSecret = (process.env.CRON_SECRET || "").trim();
    if (cronSecret) {
      const authHeader = request.headers.get("authorization") || "";
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
      }
    }

    const result = await sendPendingSignatureReminders({
      includeAdminSummary: true,
    });

    return NextResponse.json(
      { ok: true, ...result, timestamp: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to run signature reminders.",
      },
      { status: 500 }
    );
  }
}

/**
 * Manual admin trigger for sending a single-memo reminder or reminding all pending employees.
 */
export async function POST(request: Request) {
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

    const body = (await request.json()) as {
      memoId?: string;
      employeeId?: string;
      all?: boolean;
    };

    if (body.memoId) {
      const res = await sendMemoReminderById(String(body.memoId));
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: 400 });
      }
      return NextResponse.json({
        ok: true,
        reminded: 1,
        employeeName: res.employeeName,
      });
    }

    const result = await sendPendingSignatureReminders({
      includeAdminSummary: false,
      targetEmployeeId: body.employeeId ? String(body.employeeId) : undefined,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to send reminder.",
      },
      { status: 500 }
    );
  }
}
