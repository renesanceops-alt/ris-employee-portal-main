-- RIS Employee Portal: Multi-Row PPE & Uniform Issuance Log
-- Safe & idempotent. Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.employee_onboarding_checklist
  ADD COLUMN IF NOT EXISTS ppe_issuances jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Convert any previously checked Safety Footwear / Work Uniform rows into structured ppe_issuances rows
UPDATE public.employee_onboarding_checklist
SET ppe_issuances = (
  coalesce(
    CASE
      WHEN safety_footwear_checked THEN jsonb_build_array(
        jsonb_build_object(
          'id', 'legacy-footwear-' || employee_id::text,
          'item', 'Safety Footwear',
          'description', coalesce(safety_footwear_note, ''),
          'size', '',
          'date_given', coalesce(to_char(safety_footwear_checked_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD'), ''),
          'quantity', 1
        )
      )
      ELSE '[]'::jsonb
    END,
    '[]'::jsonb
  )
  ||
  coalesce(
    CASE
      WHEN work_uniform_checked THEN jsonb_build_array(
        jsonb_build_object(
          'id', 'legacy-uniform-' || employee_id::text,
          'item', 'Work Uniform',
          'description', coalesce(work_uniform_note, ''),
          'size', '',
          'date_given', coalesce(to_char(work_uniform_checked_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD'), ''),
          'quantity', 1
        )
      )
      ELSE '[]'::jsonb
    END,
    '[]'::jsonb
  )
)
WHERE jsonb_array_length(coalesce(ppe_issuances, '[]'::jsonb)) = 0
  AND (safety_footwear_checked = true OR work_uniform_checked = true);
