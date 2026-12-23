-- RIS Employee Portal: Admin Users, Absences, Storage & Employee Onboarding Migration
-- Safe & idempotent for your existing public.employees table.
-- Run this once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. Dedicated Admin Users table (kept completely separate from public.employees)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  username text UNIQUE,
  display_name text NOT NULL DEFAULT 'Admin',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed your two admin logins (neither is added to public.employees)
INSERT INTO public.admin_users (email, username, display_name)
VALUES
  ('renesanceops@gmail.com', NULL, 'Renesance Ops'),
  ('admin@rispayroll.local', 'admin', 'System Admin')
ON CONFLICT (email) DO NOTHING;

-- ============================================================================
-- 2. Extend public.employees for Onboarding & Directory (no admin rows needed)
-- ============================================================================
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS nickname text,
  ADD COLUMN IF NOT EXISTS hire_date date;

CREATE UNIQUE INDEX IF NOT EXISTS employees_biometric_id_uidx
  ON public.employees (biometric_id)
  WHERE biometric_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS employees_username_lower_uidx
  ON public.employees (lower(username))
  WHERE username IS NOT NULL;

-- ============================================================================
-- 3. RLS Helper Functions (works via admin_users & employees.username — no user_id needed)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_portal_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1
      FROM public.admin_users a
      WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
    OR (
      coalesce(auth.jwt() ->> 'email', '') <> ''
      AND lower(auth.jwt() ->> 'email') NOT LIKE '%@rispayroll.local'
    );
$$;

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id
  FROM public.employees e
  WHERE lower(e.username) = split_part(lower(coalesce(auth.jwt() ->> 'email', '')), '@', 1)
  LIMIT 1;
$$;

-- ============================================================================
-- 4. Create public.absence_requests table (zero payroll coupling)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.absence_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  biometric_id integer,
  start_date date NOT NULL,
  end_date date NOT NULL,
  duration_type text NOT NULL CHECK (duration_type IN ('whole_day', 'half_day_am', 'half_day_pm')),
  total_days numeric(4,1) NOT NULL,
  reason_category text NOT NULL CHECK (
    reason_category IN (
      'Personal Illness',
      'Family Emergency',
      'Personal Reasons | Vacation',
      'Others'
    )
  ),
  reason_details text,
  attachment_url text,
  is_late_notice boolean NOT NULL DEFAULT false,
  policy_acknowledged boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  is_paid boolean NOT NULL DEFAULT false,
  admin_notes text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT absence_requests_date_order_chk CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS absence_requests_emp_created_idx
  ON public.absence_requests (employee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS absence_requests_status_created_idx
  ON public.absence_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS absence_requests_dates_idx
  ON public.absence_requests (start_date DESC, end_date DESC);

-- ============================================================================
-- 5. Row-Level Security (RLS) on public.absence_requests & public.admin_users
-- ============================================================================
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read admin_users" ON public.admin_users;
CREATE POLICY "Admins can read admin_users"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (public.is_portal_admin());

ALTER TABLE public.absence_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Employees can view own absence requests" ON public.absence_requests;
CREATE POLICY "Employees can view own absence requests"
  ON public.absence_requests
  FOR SELECT
  TO authenticated
  USING (
    employee_id = public.current_employee_id()
    OR public.is_portal_admin()
  );

DROP POLICY IF EXISTS "Employees can insert own absence requests" ON public.absence_requests;
CREATE POLICY "Employees can insert own absence requests"
  ON public.absence_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    employee_id = public.current_employee_id()
    OR public.is_portal_admin()
  );

DROP POLICY IF EXISTS "Admins can update all absence requests" ON public.absence_requests;
CREATE POLICY "Admins can update all absence requests"
  ON public.absence_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS "Admins can delete all absence requests" ON public.absence_requests;
CREATE POLICY "Admins can delete all absence requests"
  ON public.absence_requests
  FOR DELETE
  TO authenticated
  USING (public.is_portal_admin());

-- ============================================================================
-- 6. Private Supabase Storage bucket & RLS policies (absence-attachments)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'absence-attachments',
  'absence-attachments',
  false,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DROP POLICY IF EXISTS "Employees upload own absence attachments" ON storage.objects;
CREATE POLICY "Employees upload own absence attachments"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'absence-attachments'
    AND (storage.foldername(name))[1] = public.current_employee_id()::text
  );

DROP POLICY IF EXISTS "Employees and admins read absence attachments" ON storage.objects;
CREATE POLICY "Employees and admins read absence attachments"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'absence-attachments'
    AND (
      public.is_portal_admin()
      OR (storage.foldername(name))[1] = public.current_employee_id()::text
    )
  );

DROP POLICY IF EXISTS "Admins delete absence attachments" ON storage.objects;
CREATE POLICY "Admins delete absence attachments"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'absence-attachments'
    AND (
      public.is_portal_admin()
      OR (storage.foldername(name))[1] = public.current_employee_id()::text
    )
  );
