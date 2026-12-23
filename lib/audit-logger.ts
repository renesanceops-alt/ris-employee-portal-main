import { createAdminClient } from "@/lib/supabase/admin";
import type { PortalSession } from "@/lib/portal-auth";

export interface AuditLogRecord {
  id: string;
  actor_email: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_label: string | null;
  summary: string;
  before_json: Record<string, unknown> | null;
  after_json: Record<string, unknown> | null;
  created_at: string;
}

export interface RecordAuditLogParams {
  session: PortalSession;
  action: string;
  entityType: "employee" | "payslip" | "payroll_publish" | "thirteenth_month";
  entityId: string;
  entityLabel?: string | null;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/**
 * Writes an immutable entry to `public.audit_logs`.
 * Non-blocking / soft-fails if migration `20261214_security_audit_and_13th_month.sql`
 * has not been run yet so production actions never crash.
 */
export async function recordAuditLog(
  params: RecordAuditLogParams
): Promise<void> {
  try {
    const supabaseAdmin = createAdminClient();
    const actorRole = params.session.isSuperAdmin
      ? "superadmin"
      : params.session.role;
    const { error } = await supabaseAdmin.from("audit_logs").insert({
      actor_email: params.session.email,
      actor_name: params.session.displayName || params.session.email,
      actor_role: actorRole,
      action: params.action,
      entity_type: params.entityType,
      entity_id: String(params.entityId),
      entity_label: params.entityLabel || null,
      summary: params.summary,
      before_json: params.before || null,
      after_json: params.after || null,
    });
    if (error && !error.message.toLowerCase().includes("audit_logs")) {
      console.warn("Audit log insert warning:", error.message);
    }
  } catch (err) {
    console.warn("Audit log non-blocking error:", err);
  }
}

const TRACKED_EMPLOYEE_LABELS: Array<{
  key: string;
  label: string;
  isMoney?: boolean;
}> = [
  { key: "daily_rate", label: "Daily Rate", isMoney: true },
  { key: "regular_employee", label: "Regular Status" },
  { key: "is_active", label: "Active Status" },
  { key: "department", label: "Department" },
  { key: "hire_date", label: "Hire Date" },
  { key: "sss_contribution", label: "SSS Deduction", isMoney: true },
  { key: "philhealth_contribution", label: "PhilHealth Deduction", isMoney: true },
  { key: "pagibig_contribution", label: "Pag-IBIG Deduction", isMoney: true },
  { key: "withholding_tax", label: "Withholding Tax", isMoney: true },
  { key: "shift_preset", label: "Primary Shift" },
  { key: "rest_days", label: "Rest Days" },
  { key: "day_shift_overrides", label: "Day Shift Overrides" },
  { key: "probation_3m_reviewed_at", label: "3-Month Review" },
  { key: "sss_number", label: "SSS ID" },
  { key: "philhealth_number", label: "PhilHealth ID" },
  { key: "tin_number", label: "TIN ID" },
  { key: "pagibig_number", label: "Pag-IBIG ID" },
  { key: "bank_name", label: "Bank" },
  { key: "bank_account_number", label: "Bank Account Number" },
];

function formatAuditValue(val: unknown, isMoney?: boolean): string {
  if (val === null || val === undefined || val === "") return "None";
  if (typeof val === "boolean") return val ? "Active" : "Inactive";
  if (isMoney) {
    const num = Number(val || 0);
    return `₱${num.toFixed(2)}`;
  }
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function diffEmployeeAuditChanges(
  beforeRow: Record<string, unknown>,
  afterRow: Record<string, unknown>,
  opts?: { passwordReset?: boolean }
): {
  changed: boolean;
  summary: string;
  beforeDiff: Record<string, unknown>;
  afterDiff: Record<string, unknown>;
} {
  const parts: string[] = [];
  const beforeDiff: Record<string, unknown> = {};
  const afterDiff: Record<string, unknown> = {};

  for (const field of TRACKED_EMPLOYEE_LABELS) {
    if (!(field.key in afterRow) && !(field.key in beforeRow)) continue;
    const prevVal = beforeRow[field.key] ?? null;
    const nextVal = afterRow[field.key] ?? null;
    const prevNorm =
      typeof prevVal === "object" ? JSON.stringify(prevVal) : String(prevVal ?? "");
    const nextNorm =
      typeof nextVal === "object" ? JSON.stringify(nextVal) : String(nextVal ?? "");

    if (prevNorm === nextNorm) continue;

    beforeDiff[field.key] = prevVal;
    afterDiff[field.key] = nextVal;

    if (field.key === "probation_3m_reviewed_at" && nextVal) {
      parts.push("Completed 3-Month Probation Review");
    } else if (
      field.key === "day_shift_overrides" ||
      field.key === "rest_days"
    ) {
      parts.push(`Updated ${field.label}`);
    } else {
      parts.push(
        `${field.label}: ${formatAuditValue(prevVal, field.isMoney)} → ${formatAuditValue(nextVal, field.isMoney)}`
      );
    }
  }

  if (opts?.passwordReset) {
    parts.push("Reset portal password");
    afterDiff.password_reset = true;
  }

  return {
    changed: parts.length > 0,
    summary: parts.join(" · "),
    beforeDiff,
    afterDiff,
  };
}
