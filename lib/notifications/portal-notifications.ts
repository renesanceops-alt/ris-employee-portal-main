import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PortalSession } from "@/lib/portal-auth";

export type NotificationCategory =
  | "memo"
  | "overtime"
  | "absence"
  | "payslip"
  | "feed"
  | "suggestion"
  | "general";

export interface PortalNotificationRecord {
  id: string;
  recipient_key: string;
  category: NotificationCategory;
  title: string;
  body: string;
  href: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationPayload {
  category: NotificationCategory;
  title: string;
  body: string;
  href: string;
}

export const ADMIN_RECIPIENT_KEY = "admin";

export function employeeRecipientKey(employeeId: string): string {
  return `emp:${employeeId}`;
}

export function sessionRecipientKey(session: PortalSession): string | null {
  if (session.role === "admin") return ADMIN_RECIPIENT_KEY;
  if (session.employee?.id) return employeeRecipientKey(session.employee.id);
  return null;
}

function normalizeVapidEnv(raw: string | undefined): string {
  return (raw || "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replace(/\\n|\\r/g, "")
    .replace(/\s+/g, "")
    .replace(/=+$/, "");
}

let vapidConfigured = false;
function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = normalizeVapidEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privateKey = normalizeVapidEnv(process.env.VAPID_PRIVATE_KEY);
  const subject = (
    process.env.VAPID_SUBJECT || "mailto:renesanceops@gmail.com"
  ).trim();
  if (!publicKey || !privateKey) return false;
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error("Failed to configure VAPID details:", err);
    return false;
  }
}

/**
 * Creates in-app notification rows AND dispatches Web Push notifications
 * to all subscribed devices for the given recipient keys.
 * Never throws — safe to call from any API route without breaking core actions.
 */
export async function notifyRecipients(
  recipientKeys: string[],
  payload: NotificationPayload
): Promise<void> {
  const uniqueKeys = Array.from(
    new Set(recipientKeys.map((k) => k.trim()).filter(Boolean))
  );
  if (uniqueKeys.length === 0) return;

  try {
    const supabase = createAdminClient();

    // 1. Insert in-app notifications
    const rows = uniqueKeys.map((recipient_key) => ({
      recipient_key,
      category: payload.category,
      title: payload.title.slice(0, 160),
      body: payload.body.slice(0, 320),
      href: payload.href || "/portal",
      is_read: false,
    }));

    const { error: insErr } = await supabase
      .from("portal_notifications")
      .insert(rows);
    if (insErr) {
      // Gracefully ignore if migration hasn't been run yet
      if (!insErr.message.toLowerCase().includes("portal_notifications")) {
        console.error("notifyRecipients insert error:", insErr.message);
      }
    }

    // 2. Dispatch Web Push alerts if VAPID keys are configured
    if (!ensureVapidConfigured()) return;

    const { data: subs, error: subErr } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .in("recipient_key", uniqueKeys);

    if (subErr || !subs || subs.length === 0) return;

    const pushBody = JSON.stringify({
      title: payload.title,
      body: payload.body,
      href: payload.href || "/portal",
      tag: `ris-${payload.category}-${Date.now()}`,
    });

    const staleIds: string[] = [];

    await Promise.allSettled(
      (
        subs as Array<{
          id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
        }>
      ).map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            pushBody,
            { TTL: 60 * 60 * 24 }
          );
        } catch (err: unknown) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id);
          } else {
            console.error("Web push send failed:", err);
          }
        }
      })
    );

    if (staleIds.length > 0) {
      await supabase.from("push_subscriptions").delete().in("id", staleIds);
    }
  } catch (err) {
    console.error("notifyRecipients unexpected error:", err);
  }
}

export async function notifyEmployee(
  employeeId: string,
  payload: NotificationPayload
): Promise<void> {
  if (!employeeId) return;
  await notifyRecipients([employeeRecipientKey(employeeId)], payload);
}

export async function notifyEmployees(
  employeeIds: string[],
  payload: NotificationPayload
): Promise<void> {
  const keys = employeeIds.filter(Boolean).map(employeeRecipientKey);
  await notifyRecipients(keys, payload);
}

export async function notifyAllActiveEmployees(
  payload: NotificationPayload
): Promise<void> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("employees")
      .select("id, is_active");
    if (error || !data) return;
    const ids = (data as Array<{ id?: string; is_active?: boolean }>)
      .filter((e) => e.id && e.is_active !== false)
      .map((e) => String(e.id));
    await notifyEmployees(ids, payload);
  } catch (err) {
    console.error("notifyAllActiveEmployees error:", err);
  }
}

export async function notifyAdmins(
  payload: NotificationPayload
): Promise<void> {
  await notifyRecipients([ADMIN_RECIPIENT_KEY], payload);
}
