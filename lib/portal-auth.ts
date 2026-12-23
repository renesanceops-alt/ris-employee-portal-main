import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PortalRole } from "@/lib/portal-apps";

export interface PortalEmployeeProfile {
  id: string;
  biometric_id: string;
  name: string;
  nickname: string | null;
  username: string;
  department: string | null;
  hire_date: string | null;
  daily_rate: number | null;
  hourly_rate: number | null;
  regular_employee: boolean;
}

export interface PortalSession {
  userId: string;
  email: string;
  username: string;
  role: PortalRole;
  isSuperAdmin?: boolean;
  displayName: string;
  employee: PortalEmployeeProfile | null;
}

export function extractEmployeeName(
  emp: Record<string, unknown> | null | undefined
): string {
  if (!emp) return "Unknown Employee";
  return String(
    emp.employee_name ||
      emp.name ||
      emp.full_name ||
      emp.Name ||
      emp.username ||
      "Unknown Employee"
  );
}

export function extractBiometricId(
  emp: Record<string, unknown> | null | undefined
): string {
  if (!emp) return "";
  const raw =
    emp.biometric_id ??
    emp.biometric_ID ??
    emp.Biometric_ID ??
    emp.id ??
    "";
  return String(raw).trim();
}

export async function getPortalSession(): Promise<PortalSession | null> {
  const supabaseAuth = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabaseAuth.auth.getUser();

  if (error || !user || !user.email) {
    return null;
  }

  const email = user.email.toLowerCase();
  const username = email.split("@")[0] || email;

  const supabaseAdmin = createAdminClient();

  // Check dedicated public.admin_users table (kept separate from public.employees)
  let adminRecord: {
    display_name?: string | null;
    username?: string | null;
    role?: string | null;
  } | null = null;
  const { data: adminRow, error: adminErr } = await supabaseAdmin
    .from("admin_users")
    .select("*")
    .ilike("email", email)
    .maybeSingle();

  if (!adminErr && adminRow) {
    adminRecord = adminRow as {
      display_name?: string | null;
      username?: string | null;
      role?: string | null;
    };
  }

  const isSuperAdminEmail =
    email === "renesanceops@gmail.com" ||
    email === "superadmin@rispayroll.local";

  const isSuperAdmin =
    isSuperAdminEmail ||
    String(adminRecord?.role || "").toLowerCase() === "superadmin";

  const isAdmin =
    Boolean(adminRecord) ||
    isSuperAdminEmail ||
    email === "admin@rispayroll.local";

  if (isAdmin) {
    return {
      userId: user.id,
      email,
      username: adminRecord?.username || username,
      role: "admin",
      isSuperAdmin,
      displayName:
        adminRecord?.display_name ||
        user.user_metadata?.full_name ||
        (email === "superadmin@rispayroll.local"
          ? "SuperAdmin"
          : username.toUpperCase()),
      employee: null,
    };
  }

  const { data: empRow } = await supabaseAdmin
    .from("employees")
    .select("*")
    .ilike("username", username)
    .maybeSingle();

  if (!empRow) {
    return null;
  }

  // Block deactivated employees immediately even if an old JWT cookie has not expired yet
  if (empRow.is_active === false) {
    return null;
  }

  const name = extractEmployeeName(empRow);
  const biometricId = extractBiometricId(empRow);
  const rawReg = empRow.regular_employee;
  const regularEmployee =
    rawReg === true ||
    String(rawReg).toLowerCase() === "yes" ||
    String(rawReg).toLowerCase() === "true";

  return {
    userId: user.id,
    email,
    username,
    role: "employee",
    displayName: name,
    employee: {
      id: String(empRow.id),
      biometric_id: biometricId,
      name,
      nickname: empRow.nickname ? String(empRow.nickname) : null,
      username,
      department: empRow.department || empRow.dept || null,
      hire_date: empRow.hire_date ? String(empRow.hire_date) : null,
      daily_rate:
        empRow.daily_rate != null ? Number(empRow.daily_rate) : null,
      hourly_rate:
        empRow.hourly_rate != null ? Number(empRow.hourly_rate) : null,
      regular_employee: regularEmployee,
    },
  };
}
