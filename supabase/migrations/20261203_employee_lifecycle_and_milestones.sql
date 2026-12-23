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
