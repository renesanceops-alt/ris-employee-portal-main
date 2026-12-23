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
