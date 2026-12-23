-- RIS Employee Portal: Global Shift Lunch Defaults & SuperAdmin Announcement Banners
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. Global Shift Lunch Defaults on public.portal_settings
-- ============================================================================
ALTER TABLE public.portal_settings
  ADD COLUMN IF NOT EXISTS regular_lunch_start text NOT NULL DEFAULT '12:00',
  ADD COLUMN IF NOT EXISTS regular_lunch_end text NOT NULL DEFAULT '12:45',
  ADD COLUMN IF NOT EXISTS morning_lunch_start text NOT NULL DEFAULT '12:00',
  ADD COLUMN IF NOT EXISTS morning_lunch_end text NOT NULL DEFAULT '12:45',
  ADD COLUMN IF NOT EXISTS mid_lunch_start text NOT NULL DEFAULT '15:30',
  ADD COLUMN IF NOT EXISTS mid_lunch_end text NOT NULL DEFAULT '16:15';

-- ============================================================================
-- 2. Private Storage Bucket for Announcement Banner Images (5 MB max)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('portal-announcements', 'portal-announcements', false, 5242880)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 3. SuperAdmin Announcement Banners (Home Banner + Optional Login Pop-up)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.portal_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text,
  image_path text,
  tone text NOT NULL DEFAULT 'info' CHECK (tone IN ('info', 'warning', 'celebration', 'urgent')),
  show_as_popup boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  expires_at date,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_portal_announcements_active
  ON public.portal_announcements (is_active, created_at DESC);

ALTER TABLE public.portal_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage announcements" ON public.portal_announcements;
CREATE POLICY "Admins manage announcements"
  ON public.portal_announcements
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS "Employees read active announcements" ON public.portal_announcements;
CREATE POLICY "Employees read active announcements"
  ON public.portal_announcements
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    AND (expires_at IS NULL OR expires_at >= current_date)
  );
