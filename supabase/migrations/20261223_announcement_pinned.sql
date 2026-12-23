-- RIS Employee Portal: Pinned News Feed Posts
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.portal_announcements
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;
