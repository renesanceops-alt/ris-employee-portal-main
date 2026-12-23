-- ============================================================================
-- APEX WORKFORCE PORTAL — FULL DEMO DATABASE SCHEMA (SINGLE-PASTE)
-- Run this ONCE in a BRAND-NEW Demo Supabase Project -> SQL Editor.
-- DO NOT run on production!
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Base Table 1: public.employees
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  biometric_id integer,
  employee_name text NOT NULL,
  username text,
  department text,
  nickname text,
  hire_date date,
  daily_rate numeric(10,2) DEFAULT 645,
  hourly_rate numeric(10,2) DEFAULT 80.63,
  regular_employee boolean DEFAULT true,
  sss_deduction numeric(10,2) DEFAULT 0,
  philhealth_deduction numeric(10,2) DEFAULT 0,
  pagibig_deduction numeric(10,2) DEFAULT 0,
  tax_deduction numeric(10,2) DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Base Table 2: public.payslips
CREATE TABLE IF NOT EXISTS public.payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text NOT NULL,
  employee_name text NOT NULL,
  date_range text NOT NULL,
  department text,
  hourly_rate numeric(10,2) DEFAULT 0,
  daily_rate numeric(10,2) DEFAULT 0,
  basic_pay numeric(12,2) DEFAULT 0,
  ot_pay numeric(12,2) DEFAULT 0,
  attendance_deductions numeric(12,2) DEFAULT 0,
  sss numeric(10,2) DEFAULT 0,
  philhealth numeric(10,2) DEFAULT 0,
  pagibig numeric(10,2) DEFAULT 0,
  tax numeric(10,2) DEFAULT 0,
  net_pay numeric(12,2) DEFAULT 0,
  daily_logs jsonb NOT NULL DEFAULT '[]'::jsonb,
  additional_deductions jsonb NOT NULL DEFAULT '[]'::jsonb,
  additional_earnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Base Table 3: public.overtime_requests
CREATE TABLE IF NOT EXISTS public.overtime_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  biometric_id text NOT NULL,
  employee_name text,
  overtime_date date NOT NULL,
  hours_requested numeric(6,2) NOT NULL DEFAULT 0,
  ot_multiplier numeric(5,2) NOT NULL DEFAULT 1.25,
  overtime_type text DEFAULT 'Regular Day Overtime',
  reason text,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by text,
  reviewed_at timestamptz,
  reviewer_note text,
  paid_in_period text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Base Table 4: public.payroll_drafts
CREATE TABLE IF NOT EXISTS public.payroll_drafts (
  id text PRIMARY KEY DEFAULT 'active',
  date_range text,
  raw_records jsonb DEFAULT '[]'::jsonb,
  reconciled_data jsonb DEFAULT '[]'::jsonb,
  manual_adjustments jsonb DEFAULT '{}'::jsonb,
  emp_rest_days jsonb DEFAULT '{}'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);


-- >>> MIGRATION: 20261119_overtime_portal.sql <<<
-- RIS Employee Portal: Overtime Mini-App Schema Migration
-- Safe & non-destructive for existing overtime_requests rows (supports both existing bigint id or no id).
-- Run this in your Supabase Dashboard -> SQL Editor.

-- 1. Add missing portal columns to overtime_requests
ALTER TABLE public.overtime_requests
  ADD COLUMN IF NOT EXISTS employee_name text,
  ADD COLUMN IF NOT EXISTS overtime_type text DEFAULT 'Regular Day Overtime',
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewer_note text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

-- 2. Only add a UUID id column if the table does NOT already have an id column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'overtime_requests'
      AND column_name = 'id'
  ) THEN
    ALTER TABLE public.overtime_requests ADD COLUMN id uuid DEFAULT gen_random_uuid();
    UPDATE public.overtime_requests SET id = gen_random_uuid() WHERE id IS NULL;
    ALTER TABLE public.overtime_requests ALTER COLUMN id SET NOT NULL;
  END IF;
END $$;

-- 3. Backfill existing legacy rows so they remain valid & approved for Payroll
UPDATE public.overtime_requests
SET
  status = COALESCE(status, 'approved'),
  overtime_type = COALESCE(overtime_type, 'Regular Day Overtime'),
  ot_multiplier = COALESCE(ot_multiplier, 1.25),
  created_at = COALESCE(created_at, now())
WHERE status IS NULL OR created_at IS NULL OR overtime_type IS NULL OR ot_multiplier IS NULL;

-- 4. Set defaults so all NEW overtime requests filed through the Portal start as 'pending'
ALTER TABLE public.overtime_requests
  ALTER COLUMN status SET DEFAULT 'pending',
  ALTER COLUMN status SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL;

-- 5. Ensure a Primary Key exists on id if the table doesn't already have a PK
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.overtime_requests'::regclass
      AND contype = 'p'
  ) THEN
    ALTER TABLE public.overtime_requests
      ADD CONSTRAINT overtime_requests_pkey PRIMARY KEY (id);
  END IF;
END $$;

-- 6. Helpful indexes for fast Portal & Payroll queries
CREATE INDEX IF NOT EXISTS overtime_requests_bio_date_idx
  ON public.overtime_requests (biometric_id, overtime_date DESC);

CREATE INDEX IF NOT EXISTS overtime_requests_status_idx
  ON public.overtime_requests (status, created_at DESC);


-- >>> MIGRATION: 20261120_absences_and_employees.sql <<<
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
  ('superadmin@rispayroll.local', NULL, 'Demo SuperAdmin'),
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


-- >>> MIGRATION: 20261124_memos.sql <<<
-- RIS Employee Portal: Employee Memos & Offense Tracking Migration
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. Create public.employee_memos table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.employee_memos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  biometric_id integer,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Policy / Conduct',
  offense_level text NOT NULL DEFAULT '1st Offense',
  offense_number integer NOT NULL DEFAULT 1,
  memo_date date NOT NULL DEFAULT current_date,
  suspension_start_date date,
  suspension_end_date date,
  notes text,
  attachment_url text,
  issued_by text,
  acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.employee_memos
  ADD COLUMN IF NOT EXISTS suspension_start_date date,
  ADD COLUMN IF NOT EXISTS suspension_end_date date;

CREATE INDEX IF NOT EXISTS employee_memos_emp_created_idx
  ON public.employee_memos (employee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS employee_memos_date_idx
  ON public.employee_memos (memo_date DESC);

-- ============================================================================
-- 2. Row-Level Security (RLS) on public.employee_memos
-- ============================================================================
ALTER TABLE public.employee_memos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Employees view own memos and admins view all" ON public.employee_memos;
CREATE POLICY "Employees view own memos and admins view all"
  ON public.employee_memos
  FOR SELECT
  TO authenticated
  USING (
    employee_id = public.current_employee_id()
    OR public.is_portal_admin()
  );

DROP POLICY IF EXISTS "Admins can insert memos" ON public.employee_memos;
CREATE POLICY "Admins can insert memos"
  ON public.employee_memos
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS "Admins can update memos or employees acknowledge own" ON public.employee_memos;
CREATE POLICY "Admins can update memos or employees acknowledge own"
  ON public.employee_memos
  FOR UPDATE
  TO authenticated
  USING (
    public.is_portal_admin()
    OR employee_id = public.current_employee_id()
  )
  WITH CHECK (
    public.is_portal_admin()
    OR employee_id = public.current_employee_id()
  );

DROP POLICY IF EXISTS "Admins can delete memos" ON public.employee_memos;
CREATE POLICY "Admins can delete memos"
  ON public.employee_memos
  FOR DELETE
  TO authenticated
  USING (public.is_portal_admin());

-- ============================================================================
-- 3. Private Supabase Storage bucket & RLS policies (memo-attachments)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'memo-attachments',
  'memo-attachments',
  false,
  10485760, -- 10 MB
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Admins upload memo attachments" ON storage.objects;
CREATE POLICY "Admins upload memo attachments"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'memo-attachments'
    AND public.is_portal_admin()
  );

DROP POLICY IF EXISTS "Employees and admins read memo attachments" ON storage.objects;
CREATE POLICY "Employees and admins read memo attachments"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'memo-attachments'
    AND (
      public.is_portal_admin()
      OR (storage.foldername(name))[1] = public.current_employee_id()::text
    )
  );

DROP POLICY IF EXISTS "Admins delete memo attachments" ON storage.objects;
CREATE POLICY "Admins delete memo attachments"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'memo-attachments'
    AND public.is_portal_admin()
  );


-- >>> MIGRATION: 20261126_superadmin_and_payroll_approvals.sql <<<
-- RIS Employee Portal: Superadmin Role, Shared Payroll Drafts & Payroll Adjustment Approvals
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. Add role column to public.admin_users & seed SuperAdmins
-- ============================================================================
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'admin';

UPDATE public.admin_users
  SET role = 'superadmin'
  WHERE lower(email) IN ('superadmin@rispayroll.local', 'superadmin@rispayroll.local');

INSERT INTO public.admin_users (email, username, display_name, role)
VALUES
  ('superadmin@rispayroll.local', 'renesanceops', 'Demo SuperAdmin', 'superadmin'),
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


-- >>> MIGRATION: 20261128_employee_schedules.sql <<<
-- RIS Employee Portal: Per-Employee Shift Schedules & Rest Days
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS shift_preset text NOT NULL DEFAULT 'regular',
  ADD COLUMN IF NOT EXISTS shift_start text NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS shift_end text NOT NULL DEFAULT '17:00',
  ADD COLUMN IF NOT EXISTS lunch_start text NOT NULL DEFAULT '12:00',
  ADD COLUMN IF NOT EXISTS lunch_end text NOT NULL DEFAULT '12:45',
  ADD COLUMN IF NOT EXISTS rest_days integer[] NOT NULL DEFAULT ARRAY[0];

-- Pre-fill existing employees based on current department defaults:
-- 1. HK & MAINT2 -> Morning Shift (8:00 AM - 4:00 PM, Lunch 12:00 - 12:45 PM), Sunday off
UPDATE public.employees
SET
  shift_preset = 'morning',
  shift_start = '08:00',
  shift_end = '16:00',
  lunch_start = '12:00',
  lunch_end = '12:45',
  rest_days = ARRAY[0]
WHERE upper(coalesce(department, '')) IN ('HK', 'MAINT2');

-- 2. MAINT1 -> Late Shift (12:00 PM - 8:00 PM, Lunch 3:30 - 4:15 PM), Wednesday off
UPDATE public.employees
SET
  shift_preset = 'late',
  shift_start = '12:00',
  shift_end = '20:00',
  lunch_start = '15:30',
  lunch_end = '16:15',
  rest_days = ARRAY[3]
WHERE upper(coalesce(department, '')) = 'MAINT1';

-- 3. PROD2 -> Regular Shift (9:00 AM - 5:00 PM, Lunch 12:00 - 12:45 PM), Wednesday off
UPDATE public.employees
SET
  shift_preset = 'regular',
  shift_start = '09:00',
  shift_end = '17:00',
  lunch_start = '12:00',
  lunch_end = '12:45',
  rest_days = ARRAY[3]
WHERE upper(coalesce(department, '')) = 'PROD2';

-- 4. Update Richard Impredo to Morning Shift (8:00 AM - 4:00 PM, Lunch 12:00 - 12:45 PM)
UPDATE public.employees
SET
  shift_preset = 'morning',
  shift_start = '08:00',
  shift_end = '16:00',
  lunch_start = '12:00',
  lunch_end = '12:45'
WHERE lower(coalesce(employee_name, '')) LIKE '%richard%impredo%';


-- >>> MIGRATION: 20261201_mid_shift_and_day_overrides.sql <<<
-- RIS Employee Portal: Rename 'late' Shift Preset to 'mid' + Per-Day Shift Overrides
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- 1. Add per-day permanent shift overrides (JSONB mapping weekday "0"=Sun .. "6"=Sat -> 'regular' | 'morning' | 'mid')
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS day_shift_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Rename all 'late' shift presets to 'mid' (12:00 PM - 8:00 PM, Lunch 3:30 - 4:15 PM)
UPDATE public.employees
SET shift_preset = 'mid'
WHERE lower(coalesce(shift_preset, '')) = 'late';

-- 3. Pre-fill rotating/mixed schedules:
-- Allyson Jones (#8) & Joycen Capillan (#101):
-- Default Mid Shift (12:00 PM - 8:00 PM, Lunch 3:30 - 4:15 PM), Sunday off, Saturday -> Regular (9:00 AM - 5:00 PM)
UPDATE public.employees
SET
  shift_preset = 'mid',
  shift_start = '12:00',
  shift_end = '20:00',
  lunch_start = '15:30',
  lunch_end = '16:15',
  rest_days = ARRAY[0],
  day_shift_overrides = '{"6":"regular"}'::jsonb
WHERE lower(coalesce(employee_name, '')) LIKE '%allyson%jones%'
   OR lower(coalesce(employee_name, '')) LIKE '%joycen%capillan%';

-- Khrysha Gamilla (#4) & Claire Amarante (#105):
-- Default Morning Shift (8:00 AM - 4:00 PM, Lunch 12:00 - 12:45 PM), Saturday off, Sunday -> Regular (9:00 AM - 5:00 PM)
UPDATE public.employees
SET
  shift_preset = 'morning',
  shift_start = '08:00',
  shift_end = '16:00',
  lunch_start = '12:00',
  lunch_end = '12:45',
  rest_days = ARRAY[6],
  day_shift_overrides = '{"0":"regular"}'::jsonb
WHERE lower(coalesce(employee_name, '')) LIKE '%khrysha%gamilla%'
   OR lower(coalesce(employee_name, '')) LIKE '%claire%amarante%';


-- >>> MIGRATION: 20261201_onboarding_system.sql <<<
-- RIS Employee Portal: 2-Track Onboarding System (Legal Docs + PPE/Orientation Checklist)
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- 1. Private Storage Bucket for Master Onboarding PDFs (NDA & RIS Employee Handbook)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('onboarding-docs', 'onboarding-docs', false, 15728640)
ON CONFLICT (id) DO NOTHING;

-- 2. Master Company Legal Documents ('nda' | 'handbook')
CREATE TABLE IF NOT EXISTS public.onboarding_documents (
  doc_key text PRIMARY KEY CHECK (doc_key IN ('nda', 'handbook')),
  title text NOT NULL,
  description text,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_sha256 text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  uploaded_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Per-Employee Admin Onboarding Checklist (Track 2: PPE, Shop Orientation, Employee Info Form)
CREATE TABLE IF NOT EXISTS public.employee_onboarding_checklist (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  safety_footwear_checked boolean NOT NULL DEFAULT false,
  safety_footwear_note text,
  safety_footwear_checked_at timestamptz,
  work_uniform_checked boolean NOT NULL DEFAULT false,
  work_uniform_note text,
  work_uniform_checked_at timestamptz,
  shop_orientation_checked boolean NOT NULL DEFAULT false,
  shop_orientation_note text,
  shop_orientation_checked_at timestamptz,
  employee_info_form_checked boolean NOT NULL DEFAULT false,
  employee_info_form_note text,
  employee_info_form_checked_at timestamptz,
  confirmation_requested_at timestamptz,
  confirmation_requested_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Immutable, Legally Auditable Employee Sign-Off Records (Track 1 Legal Docs & Track 2 PPE/Orientation Receipts)
CREATE TABLE IF NOT EXISTS public.employee_onboarding_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('nda', 'handbook', 'ppe_receipt')),
  document_version integer,
  document_file_name text,
  document_file_sha256 text,
  items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  typed_name text NOT NULL,
  signature_data_url text NOT NULL,
  owner_name text NOT NULL DEFAULT 'Elena Reyes',
  signed_at timestamptz NOT NULL DEFAULT now(),
  signer_ip text,
  signer_user_agent text,
  content_sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_onboarding_signatures_employee_kind
  ON public.employee_onboarding_signatures (employee_id, kind, signed_at DESC);

-- Enable Row Level Security (Service Role bypasses RLS in API routes)
ALTER TABLE public.onboarding_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_onboarding_checklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_onboarding_signatures ENABLE ROW LEVEL SECURITY;


-- >>> MIGRATION: 20261203_employee_lifecycle_and_milestones.sql <<<
-- RIS Employee Portal: Employee Deactivation, Probation 3-Month Review, & Inactive Payslip Cleanup
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- 1. Add lifecycle & probation review columns to public.employees
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivation_reason text,
  ADD COLUMN IF NOT EXISTS probation_3m_reviewed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_employees_is_active
  ON public.employees (is_active);

-- 2. Remove published payslips belonging to biometric IDs that are NOT in public.employees
DELETE FROM public.payslips p
WHERE NOT EXISTS (
  SELECT 1
  FROM public.employees e
  WHERE e.biometric_id::text = trim(coalesce(p.employee_id::text, ''))
    AND coalesce(e.is_active, true) = true
);


-- >>> MIGRATION: 20261203_gov_ids_and_payroll_defaults.sql <<<
-- RIS Employee Portal: Government ID Numbers, Configurable Payroll Defaults, & CSV Backfill
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- 1. Add Government ID columns to public.employees
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS sss_number text,
  ADD COLUMN IF NOT EXISTS philhealth_number text,
  ADD COLUMN IF NOT EXISTS tin_number text,
  ADD COLUMN IF NOT EXISTS pagibig_number text;

-- 2. Configurable Company Payroll Defaults (3-Mo Review Min Wage & Regularization Gov't Deductions)
CREATE TABLE IF NOT EXISTS public.portal_settings (
  id text PRIMARY KEY DEFAULT 'default',
  min_wage_daily_rate numeric(10, 2) NOT NULL DEFAULT 645.00,
  default_sss_contribution numeric(10, 2) NOT NULL DEFAULT 725.00,
  default_philhealth_contribution numeric(10, 2) NOT NULL DEFAULT 363.00,
  default_pagibig_contribution numeric(10, 2) NOT NULL DEFAULT 200.00,
  default_withholding_tax numeric(10, 2) NOT NULL DEFAULT 0.00,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.portal_settings ENABLE ROW LEVEL SECURITY;

INSERT INTO public.portal_settings (
  id,
  min_wage_daily_rate,
  default_sss_contribution,
  default_philhealth_contribution,
  default_pagibig_contribution,
  default_withholding_tax
)
VALUES ('default', 645.00, 725.00, 363.00, 200.00, 0.00)
ON CONFLICT (id) DO NOTHING;

-- 3. Backfill Government ID Numbers for 17 matched active employees (N/A values left NULL)
UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '35-0519514-5'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '08-051642932-5'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '396-903-616-000'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121282947339')
WHERE biometric_id = 15; -- Aina Lawi

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '34-9432014-4'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '012516261577'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '379-080-974-00000'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121273584261')
WHERE biometric_id = 8; -- Allyson Jones

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '04 4900079 7'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '008030012635'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121351160371')
WHERE biometric_id = 109; -- Anthony Zamora

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '04-4311467-6'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '080267205802'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '376-867-170')
WHERE biometric_id = 16; -- Catherine Marcaida

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '35-0002080-4'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '080267658033'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '387-872-745-000'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121278810317')
WHERE biometric_id = 105; -- Claire Amarante

UPDATE public.employees SET
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '08-251054787-6')
WHERE biometric_id = 9; -- Daniella Dagonio

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '3440417250'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '010260048843'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '6702428780000'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121162878588')
WHERE biometric_id = 21; -- Dexter Dolor

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '3472447625'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '010262312009'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '730454295000'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121256811429')
WHERE biometric_id = 103; -- Dianne Dolor

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '354250195'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '022524480631'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '803220709'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121256988141')
WHERE biometric_id = 12; -- Harold Broce

UPDATE public.employees SET
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121340885379')
WHERE biometric_id = 5; -- Job Sanchez

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '34-9984101-3'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '08-027109607-4')
WHERE biometric_id = 101; -- Joycen Capillan

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '044795341-9')
WHERE biometric_id = 7; -- Kerby Aguilar

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '35-4323681-7'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '08-255526900-1')
WHERE biometric_id = 4; -- Khrysha Gamilla

UPDATE public.employees SET
  sss_number = coalesce(nullif(trim(sss_number), ''), '04-3506568-1'),
  philhealth_number = coalesce(nullif(trim(philhealth_number), ''), '08-025963775-2'),
  tin_number = coalesce(nullif(trim(tin_number), ''), '330-656-273-00000'),
  pagibig_number = coalesce(nullif(trim(pagibig_number), ''), '121161693207')
WHERE biometric_id = 17; -- Rozz Bato


-- >>> MIGRATION: 20261210_ppe_issuances_table.sql <<<
-- RIS Employee Portal: Multi-Row PPE & Uniform Issuance Log
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.employee_onboarding_checklist
  ADD COLUMN IF NOT EXISTS ppe_issuances jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Convert any previously checked Safety Footwear / Work Uniform rows into structured ppe_issuances rows
UPDATE public.employee_onboarding_checklist
SET ppe_issuances = (
  coalesce(
    CASE
      WHEN safety_footwear_checked THEN jsonb_build_array(
        jsonb_build_object(
          'id', 'legacy-footwear-' || employee_id::text,
          'item', 'Safety Footwear',
          'description', coalesce(safety_footwear_note, ''),
          'size', '',
          'date_given', coalesce(to_char(safety_footwear_checked_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD'), ''),
          'quantity', 1
        )
      )
      ELSE '[]'::jsonb
    END,
    '[]'::jsonb
  )
  ||
  coalesce(
    CASE
      WHEN work_uniform_checked THEN jsonb_build_array(
        jsonb_build_object(
          'id', 'legacy-uniform-' || employee_id::text,
          'item', 'Work Uniform',
          'description', coalesce(work_uniform_note, ''),
          'size', '',
          'date_given', coalesce(to_char(work_uniform_checked_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD'), ''),
          'quantity', 1
        )
      )
      ELSE '[]'::jsonb
    END,
    '[]'::jsonb
  )
)
WHERE jsonb_array_length(coalesce(ppe_issuances, '[]'::jsonb)) = 0
  AND (safety_footwear_checked = true OR work_uniform_checked = true);


-- >>> MIGRATION: 20261214_announcements_and_lunch_defaults.sql <<<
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


-- >>> MIGRATION: 20261214_bank_accounts_and_bpi_export.sql <<<
-- RIS Employee Portal: Employee Bank Accounts, BPI Funding Account & 19-Employee Backfill
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- 1. Add bank_name and bank_account_number columns to public.employees
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_account_number text;

-- 2. Add company BPI funding account column to public.portal_settings
ALTER TABLE public.portal_settings
  ADD COLUMN IF NOT EXISTS bpi_funding_account text;

UPDATE public.portal_settings
SET
  bpi_funding_account = '0000123456',
  updated_at = now()
WHERE id = 'default'
  AND coalesce(trim(bpi_funding_account), '') = '';



-- >>> MIGRATION: 20261214_security_audit_and_13th_month.sql <<<
-- RIS Employee Portal: Enterprise Security Hardening, Audit Logs, Atomic Publish & 13th-Month Pay
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. P0 Security: Strict Admin Check & Active-Only Employee Check in RLS
-- ============================================================================
-- Ensure all three known admin accounts exist in public.admin_users before removing domain fallback
INSERT INTO public.admin_users (email, username, display_name, role)
VALUES
  ('superadmin@rispayroll.local', 'renesanceops', 'Demo SuperAdmin', 'superadmin'),
  ('superadmin@rispayroll.local', 'superadmin', 'SuperAdmin', 'superadmin'),
  ('admin@rispayroll.local', 'admin', 'System Admin', 'admin')
ON CONFLICT (email) DO NOTHING;

-- Remove the old "NOT LIKE '%@rispayroll.local'" fallback so ONLY public.admin_users grants admin
CREATE OR REPLACE FUNCTION public.is_portal_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users a
    WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- Require coalesce(e.is_active, true) = true so deactivated employees get NULL from RLS helpers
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
    AND coalesce(e.is_active, true) = true
  LIMIT 1;
$$;

-- Enable RLS on core legacy tables (service_role used by Next.js API routes bypasses RLS automatically)
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overtime_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage employees" ON public.employees;
CREATE POLICY "Admins manage employees"
  ON public.employees
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS "Employees read own active profile" ON public.employees;
CREATE POLICY "Employees read own active profile"
  ON public.employees
  FOR SELECT
  TO authenticated
  USING (id = public.current_employee_id());

DROP POLICY IF EXISTS "Admins manage payslips" ON public.payslips;
CREATE POLICY "Admins manage payslips"
  ON public.payslips
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS "Employees read own payslips" ON public.payslips;
CREATE POLICY "Employees read own payslips"
  ON public.payslips
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.employees e
      WHERE e.id = public.current_employee_id()
        AND trim(e.biometric_id::text) = trim(payslips.employee_id::text)
    )
  );

DROP POLICY IF EXISTS "Admins manage overtime requests" ON public.overtime_requests;
CREATE POLICY "Admins manage overtime requests"
  ON public.overtime_requests
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS "Employees read own overtime requests" ON public.overtime_requests;
CREATE POLICY "Employees read own overtime requests"
  ON public.overtime_requests
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.employees e
      WHERE e.id = public.current_employee_id()
        AND trim(e.biometric_id::text) = trim(overtime_requests.biometric_id::text)
    )
  );

-- ============================================================================
-- 2. P1 Immutable Audit Logs (Pay Rates, Status, Deductions, Schedules, Payslips)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL DEFAULT 'admin',
  action text NOT NULL,
  entity_type text NOT NULL, -- 'employee' | 'payslip' | 'payroll_publish' | 'thirteenth_month'
  entity_id text NOT NULL,
  entity_label text,
  summary text NOT NULL,
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON public.audit_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs (created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read audit logs" ON public.audit_logs;
CREATE POLICY "Admins read audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_portal_admin());

-- ============================================================================
-- 3. P1 Shared Payroll Draft Shift Overrides Columns
-- ============================================================================
ALTER TABLE public.payroll_drafts
  ADD COLUMN IF NOT EXISTS emp_shift_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS daily_shift_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ============================================================================
-- 4. P1 Atomic Payroll Publish RPC (Single Transaction DELETE + INSERT)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.publish_payroll_atomic(
  p_date_range text,
  p_emp_ids text[],
  p_payslips jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer := 0;
BEGIN
  IF coalesce(trim(p_date_range), '') <> '' AND coalesce(array_length(p_emp_ids, 1), 0) > 0 THEN
    DELETE FROM public.payslips
    WHERE date_range = p_date_range
      AND trim(employee_id::text) = ANY(p_emp_ids);
  END IF;

  INSERT INTO public.payslips (
    employee_id,
    employee_name,
    date_range,
    department,
    hourly_rate,
    daily_rate,
    basic_pay,
    ot_pay,
    attendance_deductions,
    sss,
    philhealth,
    pagibig,
    tax,
    net_pay,
    daily_logs,
    additional_deductions,
    additional_earnings
  )
  SELECT
    r.employee_id,
    r.employee_name,
    r.date_range,
    r.department,
    r.hourly_rate,
    r.daily_rate,
    r.basic_pay,
    r.ot_pay,
    r.attendance_deductions,
    r.sss,
    r.philhealth,
    r.pagibig,
    r.tax,
    r.net_pay,
    coalesce(r.daily_logs, '[]'::jsonb),
    coalesce(r.additional_deductions, '[]'::jsonb),
    coalesce(r.additional_earnings, '[]'::jsonb)
  FROM jsonb_populate_recordset(null::public.payslips, coalesce(p_payslips, '[]'::jsonb)) AS r;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_payroll_atomic(text, text[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_payroll_atomic(text, text[], jsonb) TO service_role;

-- ============================================================================
-- 5. 13th-Month Pay Ledger (Pre-Portal Basic Backfill & Per-Employee Adjustments)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.thirteenth_month_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  year integer NOT NULL CHECK (year >= 2020 AND year <= 2100),
  prior_basic_earned numeric(12,2) NOT NULL DEFAULT 0,
  prior_basic_note text,
  adjustment_amount numeric(12,2) NOT NULL DEFAULT 0,
  adjustment_note text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thirteenth_month_emp_year_uidx UNIQUE (employee_id, year)
);

CREATE INDEX IF NOT EXISTS idx_thirteenth_month_year
  ON public.thirteenth_month_adjustments (year);

ALTER TABLE public.thirteenth_month_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage thirteenth month adjustments" ON public.thirteenth_month_adjustments;
CREATE POLICY "Admins manage thirteenth month adjustments"
  ON public.thirteenth_month_adjustments
  FOR ALL
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());


-- >>> MIGRATION: 20261217_announcement_targeting.sql <<<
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


-- >>> MIGRATION: 20261222_feed_interactions_and_suggestions.sql <<<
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
