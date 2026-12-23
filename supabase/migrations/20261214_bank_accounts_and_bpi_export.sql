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
  bpi_funding_account = '8249565785',
  updated_at = now()
WHERE id = 'default'
  AND coalesce(trim(bpi_funding_account), '') = '';

-- 3. Backfill active employees (13 BPI + 6 Cash)
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635163' WHERE biometric_id = 103; -- Dianne Dolor
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635155' WHERE biometric_id = 21;  -- Dexter Dolor
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635228' WHERE biometric_id = 109; -- Anthony Zamora
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635058' WHERE biometric_id = 105; -- Claire Amarante
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635082' WHERE biometric_id = 101; -- Joycen Capillan
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635147' WHERE biometric_id = 118; -- Melody Dagonio
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635201' WHERE biometric_id = 5;   -- Job Sanchez
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635112' WHERE biometric_id = 6;   -- Leever Cruz
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635023' WHERE biometric_id = 7;   -- Kerby Aguilar
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249635139' WHERE biometric_id = 9;   -- Daniella Dagonio
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249644235' WHERE biometric_id = 12;  -- Harold Broce
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249644227' WHERE biometric_id = 16;  -- Catherine Marcaida
UPDATE public.employees SET bank_name = 'BPI', bank_account_number = '8249644219' WHERE biometric_id = 15;  -- Aina Lawi

UPDATE public.employees SET bank_name = 'Cash', bank_account_number = NULL WHERE biometric_id = 10; -- Gellian Gabarda
UPDATE public.employees SET bank_name = 'Cash', bank_account_number = NULL WHERE biometric_id = 17; -- Rozz Bato
UPDATE public.employees SET bank_name = 'Cash', bank_account_number = NULL WHERE biometric_id = 20; -- Richard Impredo
UPDATE public.employees SET bank_name = 'Cash', bank_account_number = NULL WHERE biometric_id = 22; -- Glenver Gabarda
UPDATE public.employees SET bank_name = 'Cash', bank_account_number = NULL WHERE biometric_id = 4;  -- Khrysha Gamilla
UPDATE public.employees SET bank_name = 'Cash', bank_account_number = NULL WHERE biometric_id = 8;  -- Allyson Jones
