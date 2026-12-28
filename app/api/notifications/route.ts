import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import {
  sessionRecipientKey,
  type NotificationCategory,
  type PortalNotificationRecord,
} from "@/lib/notifications/portal-notifications";

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("portal_notifications") ||
    msg.includes("schema cache")
  );
}

export async function GET() {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const recipientKey = sessionRecipientKey(session);
    const pushConfigured = Boolean(
      (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim() &&
        (process.env.VAPID_PRIVATE_KEY || "").trim()
    );

    if (!recipientKey) {
      return NextResponse.json({
        notifications: [],
        unreadCount: 0,
        pushConfigured,
        needsMigration: false,
      });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("portal_notifications")
      .select("*")
      .eq("recipient_key", recipientKey)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      if (isMissingTable(error)) {
        return NextResponse.json({
          notifications: [],
          unreadCount: 0,
          pushConfigured,
          needsMigration: true,
        });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const notifications: PortalNotificationRecord[] = (
      (data || []) as Array<Record<string, unknown>>
    ).map((row) => ({
      id: String(row.id),
      recipient_key: String(row.recipient_key),
      category: (String(row.category || "general") as NotificationCategory),
      title: String(row.title || ""),
      body: String(row.body || ""),
      href: String(row.href || "/portal"),
      is_read: Boolean(row.is_read),
      created_at: String(row.created_at || ""),
    }));

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    return NextResponse.json(
      {
        notifications,
        unreadCount,
        pushConfigured,
        needsMigration: false,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load notifications.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const recipientKey = sessionRecipientKey(session);
    if (!recipientKey) {
      return NextResponse.json({ ok: true });
    }

    const body = (await request.json()) as {
      id?: string;
      markAllRead?: boolean;
    };

    const supabase = createAdminClient();

    if (body.markAllRead) {
      const { error } = await supabase
        .from("portal_notifications")
        .update({ is_read: true })
        .eq("recipient_key", recipientKey)
        .eq("is_read", false);

      if (error && !isMissingTable(error)) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    if (body.id) {
      const { error } = await supabase
        .from("portal_notifications")
        .update({ is_read: true })
        .eq("id", String(body.id))
        .eq("recipient_key", recipientKey);

      if (error && !isMissingTable(error)) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update notification.",
      },
      { status: 500 }
    );
  }
}
