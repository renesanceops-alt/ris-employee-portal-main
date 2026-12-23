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
