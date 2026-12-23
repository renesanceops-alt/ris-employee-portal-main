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
