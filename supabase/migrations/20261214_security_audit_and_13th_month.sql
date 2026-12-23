-- RIS Employee Portal: Enterprise Security Hardening, Audit Logs, Atomic Publish & 13th-Month Pay
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

-- ============================================================================
-- 1. P0 Security: Strict Admin Check & Active-Only Employee Check in RLS
-- ============================================================================
-- Ensure all three known admin accounts exist in public.admin_users before removing domain fallback
INSERT INTO public.admin_users (email, username, display_name, role)
VALUES
  ('renesanceops@gmail.com', 'renesanceops', 'Renesance Ops', 'superadmin'),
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
