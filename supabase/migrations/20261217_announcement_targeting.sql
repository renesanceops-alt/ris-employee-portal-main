-- RIS Employee Portal: Announcement Employee Targeting (All Staff vs Specific Employees)
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.portal_announcements
  ADD COLUMN IF NOT EXISTS target_employee_ids uuid[];

DROP POLICY IF EXISTS "Employees read active announcements" ON public.portal_announcements;
CREATE POLICY "Employees read active announcements"
  ON public.portal_announcements
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    AND (expires_at IS NULL OR expires_at >= current_date)
    AND (
      target_employee_ids IS NULL
      OR cardinality(target_employee_ids) = 0
      OR public.current_employee_id() = ANY(target_employee_ids)
    )
  );
