-- RIS Employee Portal: Memo Employee E-Signature Acknowledgment
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.employee_memos
  ADD COLUMN IF NOT EXISTS acknowledged_typed_name text,
  ADD COLUMN IF NOT EXISTS acknowledged_signature_data_url text,
  ADD COLUMN IF NOT EXISTS acknowledged_ip text,
  ADD COLUMN IF NOT EXISTS acknowledged_user_agent text;
