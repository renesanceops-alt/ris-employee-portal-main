-- RIS Employee Portal: Superadmin Role, Shared Payroll Drafts & Payroll Adjustment Approvals
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. Add role column to public.admin_users & seed SuperAdmins
-- ============================================================================
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'admin';

UPDATE public.admin_users
  SET role = 'superadmin'
  WHERE lower(email) IN ('renesanceops@gmail.com', 'superadmin@rispayroll.local');

INSERT INTO public.admin_users (email, username, display_name, role)
VALUES
  ('renesanceops@gmail.com', 'renesanceops', 'Renesance Ops', 'superadmin'),
  ('superadmin@rispayroll.local', 'superadmin', 'SuperAdmin', 'superadmin')
ON CONFLICT (email) DO UPDATE SET
  role = 'superadmin',
  username = EXCLUDED.username,
  display_name = EXCLUDED.display_name;

-- ============================================================================
-- 2. Shared active payroll draft (so SuperAdmin sees the file Admin uploaded)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payroll_drafts (
  id text PRIMARY KEY DEFAULT 'active',
  file_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  records jsonb NOT NULL DEFAULT '[]'::jsonb,
  holidays jsonb NOT NULL DEFAULT '{}'::jsonb,
  rest_days jsonb NOT NULL DEFAULT '{}'::jsonb,
  expo_dates jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved_employees jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payroll_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage payroll drafts" ON public.payroll_drafts;
CREATE POLICY "Admins manage payroll drafts"
  ON public.payroll_drafts
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

-- ============================================================================
-- 3. Payroll Adjustment Requests (Credited Days, Late/UT, OT, Earnings, Deductions)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payroll_adjustment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date_range text NOT NULL,
  biometric_id text NOT NULL,
  employee_name text NOT NULL,
  log_date text,
  field_type text NOT NULL, -- 'days_credited' | 'late_ut' | 'ot_action' | 'additional_earning' | 'additional_deduction'
  current_value jsonb,
  proposed_value jsonb NOT NULL,
  label text,
  reason text,
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
  requested_by text,
  reviewed_by text,
  reviewed_at timestamptz,
  reviewer_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payroll_adj_range_status_idx
  ON public.payroll_adjustment_requests (date_range, status, created_at DESC);

ALTER TABLE public.payroll_adjustment_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage payroll adjustments" ON public.payroll_adjustment_requests;
CREATE POLICY "Admins manage payroll adjustments"
  ON public.payroll_adjustment_requests
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());
