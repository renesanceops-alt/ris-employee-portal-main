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
  owner_name text NOT NULL DEFAULT 'Mikhaela Pachico',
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
