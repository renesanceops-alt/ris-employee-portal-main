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
