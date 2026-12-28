import { createAdminClient } from "@/lib/supabase/admin";
import {
  notifyAdmins,
  notifyEmployee,
} from "@/lib/notifications/portal-notifications";

export interface ReminderRunResult {
  employeesReminded: number;
  unsignedMemosCount: number;
  unsignedDocsCount: number;
  pendingPpeCount: number;
}

function formatItemList(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

export async function sendMemoReminderById(
  memoId: string
): Promise<{ ok: boolean; employeeName?: string; error?: string }> {
  const supabase = createAdminClient();
  const { data: memo, error } = await supabase
    .from("employee_memos")
    .select("id, employee_id, title, offense_level, acknowledged_at")
    .eq("id", memoId)
    .maybeSingle();

  if (error || !memo) {
    return { ok: false, error: error?.message || "Memo not found." };
  }
  if (memo.acknowledged_at) {
    return { ok: false, error: "This memo has already been signed." };
  }

  const { data: emp } = await supabase
    .from("employees")
    .select("employee_name")
    .eq("id", memo.employee_id)
    .maybeSingle();

  const employeeName = String(emp?.employee_name || "Employee");

  await notifyEmployee(String(memo.employee_id), {
    category: "memo",
    title: "Reminder: Memo Pending Signature",
    body: `Please review and sign "${String(memo.title || "Official Memo")}" in the portal.`,
    href: "/memos",
  });

  return { ok: true, employeeName };
}

export async function sendPendingSignatureReminders(options?: {
  includeAdminSummary?: boolean;
  targetEmployeeId?: string;
}): Promise<ReminderRunResult> {
  const includeAdminSummary = options?.includeAdminSummary ?? false;
  const targetEmployeeId = options?.targetEmployeeId;

  const supabase = createAdminClient();

  const [
    employeesRes,
    memosRes,
    docsRes,
    sigsRes,
    checklistsRes,
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, employee_name, is_active"),
    supabase
      .from("employee_memos")
      .select("id, employee_id, acknowledged_at")
      .is("acknowledged_at", null)
      .then((r) => (r.error ? { data: [] } : r)),
    supabase
      .from("onboarding_documents")
      .select("doc_key, version")
      .then((r) => (r.error ? { data: [] } : r)),
    supabase
      .from("employee_onboarding_signatures")
      .select("employee_id, kind, document_version")
      .then((r) => (r.error ? { data: [] } : r)),
    supabase
      .from("employee_onboarding_checklist")
      .select(
        "employee_id, confirmation_requested_at, confirmation_requested_items"
      )
      .then((r) => (r.error ? { data: [] } : r)),
  ]);

  const activeEmployees = (
    (employeesRes.data || []) as Array<{
      id?: string;
      employee_name?: string;
      is_active?: boolean;
    }>
  ).filter((e) => {
    if (!e.id || e.is_active === false) return false;
    if (targetEmployeeId && String(e.id) !== targetEmployeeId) return false;
    return true;
  });

  // Group unsigned memos by employee_id
  const memosByEmp = new Map<string, number>();
  for (const m of (memosRes.data || []) as Array<{ employee_id?: string }>) {
    const eid = String(m.employee_id || "");
    if (!eid) continue;
    memosByEmp.set(eid, (memosByEmp.get(eid) || 0) + 1);
  }

  // Active onboarding docs (NDA, Handbook)
  const activeDocs = (
    (docsRes.data || []) as Array<{ doc_key?: string; version?: number }>
  ).filter((d) => d.doc_key === "nda" || d.doc_key === "handbook");

  // Signed doc versions per employee
  const signedByEmp = new Map<string, Set<string>>();
  for (const s of (sigsRes.data || []) as Array<{
    employee_id?: string;
    kind?: string;
    document_version?: number;
  }>) {
    const eid = String(s.employee_id || "");
    if (!eid || (s.kind !== "nda" && s.kind !== "handbook")) continue;
    const set = signedByEmp.get(eid) || new Set<string>();
    set.add(`${s.kind}_v${Number(s.document_version || 1)}`);
    signedByEmp.set(eid, set);
  }

  // Pending PPE per employee
  const ppePendingEmps = new Set<string>();
  for (const c of (checklistsRes.data || []) as Array<{
    employee_id?: string;
    confirmation_requested_at?: string | null;
    confirmation_requested_items?: unknown;
  }>) {
    const eid = String(c.employee_id || "");
    if (
      eid &&
      c.confirmation_requested_at &&
      Array.isArray(c.confirmation_requested_items) &&
      c.confirmation_requested_items.length > 0
    ) {
      ppePendingEmps.add(eid);
    }
  }

  let employeesReminded = 0;
  let unsignedMemosCount = 0;
  let unsignedDocsCount = 0;
  let pendingPpeCount = 0;

  await Promise.allSettled(
    activeEmployees.map(async (emp) => {
      const eid = String(emp.id);
      const memoCount = memosByEmp.get(eid) || 0;
      const empSigned = signedByEmp.get(eid) || new Set<string>();

      const pendingDocLabels: string[] = [];
      for (const d of activeDocs) {
        const key = `${d.doc_key}_v${Number(d.version || 1)}`;
        if (!empSigned.has(key)) {
          pendingDocLabels.push(d.doc_key === "nda" ? "NDA" : "RIS Handbook");
        }
      }
      const hasPpe = ppePendingEmps.has(eid);

      if (memoCount === 0 && pendingDocLabels.length === 0 && !hasPpe) {
        return;
      }

      employeesReminded++;
      unsignedMemosCount += memoCount;
      unsignedDocsCount += pendingDocLabels.length;
      if (hasPpe) pendingPpeCount++;

      const parts: string[] = [];
      if (memoCount > 0) {
        parts.push(
          `${memoCount} unsigned memo${memoCount === 1 ? "" : "s"}`
        );
      }
      if (pendingDocLabels.length > 0) {
        parts.push(pendingDocLabels.join(" & "));
      }
      if (hasPpe) {
        parts.push("PPE receipt confirmation");
      }

      const href =
        pendingDocLabels.length > 0 || hasPpe ? "/portal" : "/memos";

      await notifyEmployee(eid, {
        category: "memo",
        title: "Signature Reminder",
        body: `You still have ${formatItemList(parts)} waiting for your signature.`,
        href,
      });
    })
  );

  if (includeAdminSummary && employeesReminded > 0) {
    const breakdown: string[] = [];
    if (unsignedMemosCount > 0) {
      breakdown.push(
        `${unsignedMemosCount} memo${unsignedMemosCount === 1 ? "" : "s"}`
      );
    }
    if (unsignedDocsCount > 0) {
      breakdown.push(`${unsignedDocsCount} NDA/Handbook`);
    }
    if (pendingPpeCount > 0) {
      breakdown.push(`${pendingPpeCount} PPE`);
    }

    await notifyAdmins({
      category: "memo",
      title: "Pending Signatures Summary",
      body: `${employeesReminded} employee${employeesReminded === 1 ? "" : "s"} still have pending signatures (${breakdown.join(", ")}).`,
      href: "/employees/admin",
    });
  }

  return {
    employeesReminded,
    unsignedMemosCount,
    unsignedDocsCount,
    pendingPpeCount,
  };
}
