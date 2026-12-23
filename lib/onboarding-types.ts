import { BRANDING } from "@/lib/branding";

export type OnboardingDocKey = "nda" | "handbook";
export type OnboardingSignatureKind = "nda" | "handbook" | "ppe_receipt";
export type OnboardingChecklistItemKey =
  | "safety_footwear"
  | "work_uniform"
  | "shop_orientation"
  | "employee_info_form";

export type PpeItemType = "Safety Footwear" | "Work Uniform" | "Other PPE";

export const PPE_ITEM_TYPES: PpeItemType[] = [
  "Safety Footwear",
  "Work Uniform",
  "Other PPE",
];

export interface PpeIssuanceRow {
  id: string;
  item: PpeItemType;
  description: string;
  size: string;
  date_given: string; // YYYY-MM-DD
  quantity: number;
}

export interface OnboardingDocumentRecord {
  doc_key: OnboardingDocKey;
  title: string;
  description: string | null;
  file_path: string;
  file_name: string;
  file_sha256: string;
  version: number;
  uploaded_by: string | null;
  updated_at: string;
}

export interface OnboardingSnapshotItem {
  key: string;
  label: string;
  description?: string;
  note?: string | null;
}

export interface OnboardingSignatureRecord {
  id: string;
  employee_id: string;
  employee_name?: string;
  biometric_id?: number | null;
  department?: string | null;
  kind: OnboardingSignatureKind;
  document_version: number | null;
  document_file_name: string | null;
  document_file_sha256: string | null;
  items_snapshot: OnboardingSnapshotItem[];
  typed_name: string;
  signature_data_url: string;
  owner_name: string;
  signed_at: string;
  signer_ip: string | null;
  signer_user_agent: string | null;
  content_sha256: string;
}

export interface EmployeeOnboardingChecklistRecord {
  employee_id: string;
  safety_footwear_checked: boolean;
  safety_footwear_note: string | null;
  safety_footwear_checked_at: string | null;
  work_uniform_checked: boolean;
  work_uniform_note: string | null;
  work_uniform_checked_at: string | null;
  shop_orientation_checked: boolean;
  shop_orientation_note: string | null;
  shop_orientation_checked_at: string | null;
  employee_info_form_checked: boolean;
  employee_info_form_note: string | null;
  employee_info_form_checked_at: string | null;
  ppe_issuances: PpeIssuanceRow[];
  confirmation_requested_at: string | null;
  confirmation_requested_items: OnboardingSnapshotItem[];
  updated_by: string | null;
  updated_at: string | null;
}

export interface PendingPpeConfirmation {
  requested_at: string;
  items: OnboardingSnapshotItem[];
}

export const ONBOARDING_OWNER_NAME = BRANDING.ownerName;

export const ONBOARDING_DOC_META: Record<
  OnboardingDocKey,
  { title: string; shortLabel: string; description: string; attestation: string }
> = {
  nda: {
    title: "Non-Disclosure Agreement (NDA)",
    shortLabel: "NDA",
    description:
      "Confidentiality and non-disclosure terms protecting company operations, client records, and trade secrets.",
    attestation:
      "I confirm that I have opened, read, and fully agree to the terms of the Non-Disclosure Agreement (NDA) above.",
  },
  handbook: {
    title: "RIS Employee Handbook & Policy Acknowledgment",
    shortLabel: "RIS Handbook",
    description:
      "Company rules, attendance policies, workplace conduct, and safety guidelines.",
    attestation:
      "I confirm that I have opened, read, and agree to comply with the RIS Employee Handbook & Company Policies above.",
  },
};

export const CHECKLIST_ITEM_DEFS: Array<{
  key: OnboardingChecklistItemKey;
  section: "PPE & Uniform" | "Shop Orientation" | "HR Intake";
  label: string;
  description: string;
  requiresEmployeeConfirmation: boolean;
}> = [
  {
    key: "safety_footwear",
    section: "PPE & Uniform",
    label: "Safety Footwear",
    description:
      "Steel-toe or composite-toe work shoes/boots (closed-toe, puncture-resistant sole).",
    requiresEmployeeConfirmation: true,
  },
  {
    key: "work_uniform",
    section: "PPE & Uniform",
    label: "Work Uniform",
    description: "Company work shirts issued to the employee.",
    requiresEmployeeConfirmation: true,
  },
  {
    key: "shop_orientation",
    section: "Shop Orientation",
    label: "Daily Routine Orientation",
    description:
      "Daily clock-in/out procedures, morning job briefing routine, and break schedules.",
    requiresEmployeeConfirmation: true,
  },
  {
    key: "employee_info_form",
    section: "HR Intake",
    label: "Employee Info Form",
    description:
      "Employee completed the Google Intake Form (emergency contact & payroll bank details).",
    requiresEmployeeConfirmation: false,
  },
];

export function formatPhDateTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

/**
 * Returns a human-readable list of pending onboarding requirements for an employee.
 * Checks uploaded Legal Docs (NDA / RIS Handbook), Admin checklist items, and pending PPE sign-off.
 */
export function computePendingOnboardingItems(
  activeDocs: Array<{ doc_key: string; version?: number | null }>,
  checklist: Record<string, unknown> | null | undefined,
  signatures: Array<{ kind: string; document_version?: number | null }>,
  missingGovIds: string[] = []
): string[] {
  const pending: string[] = [];

  const signedDocKeys = new Set(
    signatures
      .filter((s) => s.kind === "nda" || s.kind === "handbook")
      .map((s) => `${s.kind}_v${Number(s.document_version || 1)}`)
  );

  for (const doc of activeDocs) {
    const key = `${doc.doc_key}_v${Number(doc.version || 1)}`;
    if (!signedDocKeys.has(key)) {
      const shortLabel =
        doc.doc_key === "nda"
          ? "NDA"
          : doc.doc_key === "handbook"
            ? "RIS Handbook"
            : doc.doc_key;
      pending.push(shortLabel);
    }
  }

  for (const def of CHECKLIST_ITEM_DEFS) {
    const isChecked = Boolean(checklist?.[`${def.key}_checked`]);
    if (!isChecked) {
      pending.push(def.label);
    }
  }

  if (
    checklist?.confirmation_requested_at &&
    Array.isArray(checklist.confirmation_requested_items) &&
    checklist.confirmation_requested_items.length > 0
  ) {
    pending.push("Awaiting PPE Sign-Off");
  }

  for (const gov of missingGovIds) {
    pending.push(`No ${gov}`);
  }

  return pending;
}

export function normalizePpeIssuances(
  raw: unknown,
  legacy?: {
    employee_id?: string;
    safety_footwear_checked?: boolean;
    safety_footwear_note?: string | null;
    safety_footwear_checked_at?: string | null;
    work_uniform_checked?: boolean;
    work_uniform_note?: string | null;
    work_uniform_checked_at?: string | null;
  }
): PpeIssuanceRow[] {
  const validItems = new Set<string>(PPE_ITEM_TYPES);
  if (Array.isArray(raw) && raw.length > 0) {
    return raw
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
      .map((r, idx) => {
        const rawItem = String(r.item || "Work Uniform").trim();
        const item: PpeItemType = validItems.has(rawItem)
          ? (rawItem as PpeItemType)
          : "Other PPE";
        const qty = Math.max(1, Math.round(Number(r.quantity) || 1));
        return {
          id: String(r.id || `ppe-${idx}-${Date.now()}`),
          item,
          description: String(r.description || "").trim(),
          size: String(r.size || "").trim(),
          date_given: String(r.date_given || "").slice(0, 10),
          quantity: qty,
        };
      });
  }

  // Synthesize from legacy single checkboxes if ppe_issuances hasn't been populated yet
  const synthesized: PpeIssuanceRow[] = [];
  if (legacy?.safety_footwear_checked) {
    synthesized.push({
      id: `legacy-footwear-${legacy.employee_id || "0"}`,
      item: "Safety Footwear",
      description: String(legacy.safety_footwear_note || "").trim(),
      size: "",
      date_given: legacy.safety_footwear_checked_at
        ? String(legacy.safety_footwear_checked_at).slice(0, 10)
        : "",
      quantity: 1,
    });
  }
  if (legacy?.work_uniform_checked) {
    synthesized.push({
      id: `legacy-uniform-${legacy.employee_id || "0"}`,
      item: "Work Uniform",
      description: String(legacy.work_uniform_note || "").trim(),
      size: "",
      date_given: legacy.work_uniform_checked_at
        ? String(legacy.work_uniform_checked_at).slice(0, 10)
        : "",
      quantity: 1,
    });
  }
  return synthesized;
}

export function formatPpeIssuanceDetails(row: PpeIssuanceRow): string {
  const parts: string[] = [];
  if (row.description) parts.push(row.description);
  if (row.size) parts.push(`Size: ${row.size}`);
  parts.push(`Qty: ${row.quantity}`);
  if (row.date_given) parts.push(`Date Given: ${row.date_given}`);
  return parts.join(" · ");
}
