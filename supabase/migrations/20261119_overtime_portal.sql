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
