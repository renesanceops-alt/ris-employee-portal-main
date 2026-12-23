-- RIS / Apex Team Portal: Unified Feed Reactions, Comments & Anonymous Suggestion Box
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. Announcement / Feed Post Reactions (1 active reaction per user per post)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.announcement_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.portal_announcements(id) ON DELETE CASCADE,
  actor_key text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL DEFAULT 'employee',
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcement_reactions_post_actor_uidx UNIQUE (announcement_id, actor_key)
);

CREATE INDEX IF NOT EXISTS idx_announcement_reactions_post
  ON public.announcement_reactions (announcement_id);

ALTER TABLE public.announcement_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read announcement reactions" ON public.announcement_reactions;
CREATE POLICY "Authenticated read announcement reactions"
  ON public.announcement_reactions
  FOR SELECT
  TO authenticated
  USING (true);

-- ============================================================================
-- 2. Announcement / Feed Post Comments
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.announcement_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.portal_announcements(id) ON DELETE CASCADE,
  actor_key text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL DEFAULT 'employee',
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_announcement_comments_post
  ON public.announcement_comments (announcement_id, created_at ASC);

ALTER TABLE public.announcement_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read announcement comments" ON public.announcement_comments;
CREATE POLICY "Authenticated read announcement comments"
  ON public.announcement_comments
  FOR SELECT
  TO authenticated
  USING (true);

-- ============================================================================
-- 3. Employee Suggestion Box (100% Anonymous when is_anonymous = true)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.employee_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL DEFAULT 'General',
  message text NOT NULL,
  is_anonymous boolean NOT NULL DEFAULT true,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  author_name text,
  author_department text,
  status text NOT NULL DEFAULT 'new',
  admin_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now() 
);

CREATE INDEX IF NOT EXISTS idx_employee_suggestions_status_created
  ON public.employee_suggestions (status, created_at DESC);

ALTER TABLE public.employee_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage employee suggestions" ON public.employee_suggestions;
CREATE POLICY "Admins manage employee suggestions"
  ON public.employee_suggestions
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());
