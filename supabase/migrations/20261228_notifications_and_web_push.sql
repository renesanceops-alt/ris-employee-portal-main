-- RIS Employee Portal: In-App Notifications & PWA Web Push Subscriptions
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. In-App Notifications (per employee: 'emp:<employee_id>', or shared 'admin')
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.portal_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_key text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  title text NOT NULL,
  body text NOT NULL,
  href text NOT NULL DEFAULT '/portal',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_portal_notifications_recipient_created
  ON public.portal_notifications (recipient_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_portal_notifications_recipient_unread
  ON public.portal_notifications (recipient_key, is_read)
  WHERE is_read = false;

ALTER TABLE public.portal_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct anon access to portal_notifications" ON public.portal_notifications;
CREATE POLICY "No direct anon access to portal_notifications"
  ON public.portal_notifications
  FOR SELECT
  TO authenticated
  USING (
    (public.is_portal_admin() AND recipient_key = 'admin')
    OR recipient_key = ('emp:' || public.current_employee_id()::text)
  );

-- ============================================================================
-- 2. PWA Web Push Subscriptions (one row per subscribed browser/phone)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_key text NOT NULL,
  user_email text,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_recipient
  ON public.push_subscriptions (recipient_key);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users manage own push subscriptions"
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (
    (public.is_portal_admin() AND recipient_key = 'admin')
    OR recipient_key = ('emp:' || public.current_employee_id()::text)
  );
