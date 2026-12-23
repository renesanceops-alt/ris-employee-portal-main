import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { getManilaTodayDateString } from "@/lib/absence-types";

const MONTH_INDEX: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/** Parse an ISO YYYY-MM-DD sort/filter date from a payslip date_range without fetching daily_logs */
function inferPayslipDate(dateRange: string, createdAt: string): string {
  const isoMatches = dateRange.match(/\d{4}-\d{2}-\d{2}/g);
  if (isoMatches && isoMatches.length > 0) {
    return isoMatches[isoMatches.length - 1];
  }
  // e.g. "Dec 01 - Dec 15, 2026" or "Nov 28 - Dec 12, 2026"
  const yearMatch = dateRange.match(/\b(20\d{2})\b/);
  const monthDayMatches = Array.from(
    dateRange.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})\b/gi)
  );
  if (yearMatch && monthDayMatches.length > 0) {
    const last = monthDayMatches[monthDayMatches.length - 1];
    const m = MONTH_INDEX[last[1].slice(0, 3).toLowerCase()];
    const d = Number(last[2]);
    if (m && d >= 1 && d <= 31) {
      return `${yearMatch[1]}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const created = String(createdAt || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(created) ? created : "1970-01-01";
}

export async function GET() {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const todayIso = getManilaTodayDateString();
    const supabase = createAdminClient();

    // Select ONLY lightweight columns (no daily_logs / attachment blobs) for fast load
    const [
      { data: empRows, error: empErr },
      { data: payslipRows },
      { data: otRows },
      { data: absRows },
      { data: memoRows },
    ] = await Promise.all([
      supabase
        .from("employees")
        .select("id, biometric_id, employee_name, department, is_active"),
      supabase
        .from("payslips")
        .select(
          "employee_id, date_range, department, basic_pay, ot_pay, attendance_deductions, net_pay, created_at"
        ),
      supabase
        .from("overtime_requests")
        .select(
          "biometric_id, employee_name, overtime_date, overtime_hours, overtime_type, status"
        )
        .eq("status", "approved"),
      supabase
        .from("absence_requests")
        .select(
          "employee_id, biometric_id, start_date, total_days, reason_category, status"
        )
        .eq("status", "approved"),
      supabase
        .from("employee_memos")
        .select(
          "employee_id, biometric_id, memo_date, category, acknowledged_at, created_at, suspension_start_date, suspension_end_date"
        ),
    ]);

    if (empErr) {
      return NextResponse.json({ error: empErr.message }, { status: 500 });
    }

    const allEmps = (empRows || []) as Array<Record<string, unknown>>;
    const empById = new Map<string, { name: string; department: string }>();
    const empByBio = new Map<string, { name: string; department: string }>();

    const employees = allEmps.map((e) => {
      const id = String(e.id || "");
      const bio = e.biometric_id != null ? String(e.biometric_id).trim() : "";
      const name = String(e.employee_name || "Employee");
      const department = String(e.department || "").trim();
      const isActive = e.is_active !== false;
      if (id) empById.set(id, { name, department });
      if (bio) empByBio.set(bio, { name, department });
      return { id, bio, name, department, isActive };
    });

    const departments = Array.from(
      new Set(
        employees
          .filter((e) => e.isActive && e.department)
          .map((e) => e.department)
      )
    ).sort((a, b) => a.localeCompare(b));

    const payslips = ((payslipRows || []) as Array<Record<string, unknown>>)
      .filter((s) => !String(s.date_range || "").toLowerCase().includes("13th month"))
      .map((s) => {
        const bio = String(s.employee_id || "").trim();
        const emp = empByBio.get(bio);
        const dateRange = String(s.date_range || "Unknown Cutoff");
        return {
          dateRange,
          sortDate: inferPayslipDate(dateRange, String(s.created_at || "")),
          department: (emp?.department || "").trim() || "Unassigned",
          basicPay: Number(s.basic_pay || 0),
          otPay: Number(s.ot_pay || 0),
          deductions: Number(s.attendance_deductions || 0),
          netPay: Number(s.net_pay || 0),
        };
      });

    const overtimes = ((otRows || []) as Array<Record<string, unknown>>).map(
      (o) => {
        const bio = String(o.biometric_id || "").trim();
        const emp = empByBio.get(bio);
        return {
          bio,
          name: String(emp?.name || o.employee_name || `#${bio}`),
          department: emp?.department || "",
          date: String(o.overtime_date || "").slice(0, 10),
          hours: Number(o.overtime_hours ?? 0),
          type: String(o.overtime_type || "Regular Day Overtime").trim(),
        };
      }
    );

    const absences = ((absRows || []) as Array<Record<string, unknown>>).map(
      (a) => {
        const empId = a.employee_id ? String(a.employee_id) : "";
        const bio = a.biometric_id != null ? String(a.biometric_id).trim() : "";
        const emp = (empId ? empById.get(empId) : null) || (bio ? empByBio.get(bio) : null);
        return {
          empKey: empId || bio || "unknown",
          name: emp?.name || "Employee",
          department: emp?.department || "",
          date: String(a.start_date || "").slice(0, 10),
          days: Number(a.total_days ?? 1),
          reason: String(a.reason_category || "Unspecified").trim(),
        };
      }
    );

    const suspensions: Array<{
      empKey: string;
      name: string;
      department: string;
      date: string;
      days: number;
    }> = [];

    const memos = ((memoRows || []) as Array<Record<string, unknown>>).map(
      (m) => {
        const empId = m.employee_id ? String(m.employee_id) : "";
        const bio = m.biometric_id != null ? String(m.biometric_id).trim() : "";
        const emp =
          (empId ? empById.get(empId) : null) ||
          (bio ? empByBio.get(bio) : null);

        const suspStart = String(m.suspension_start_date || "").slice(0, 10);
        const suspEnd = String(m.suspension_end_date || "").slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(suspStart)) {
          const [sy, sm, sd] = suspStart.split("-").map(Number);
          const startMs = Date.UTC(sy, sm - 1, sd);
          let dayCount = 1;
          if (/^\d{4}-\d{2}-\d{2}$/.test(suspEnd) && suspEnd > suspStart) {
            const [ey, em, ed] = suspEnd.split("-").map(Number);
            const endMs = Date.UTC(ey, em - 1, ed);
            // suspension_end_date is Return to Work Date, so exclusive of endMs
            dayCount = Math.min(60, Math.max(1, Math.round((endMs - startMs) / 86_400_000)));
          }
          for (let i = 0; i < dayCount; i++) {
            const iso = new Date(startMs + i * 86_400_000)
              .toISOString()
              .slice(0, 10);
            suspensions.push({
              empKey: empId || bio || "unknown",
              name: emp?.name || "Employee",
              department: emp?.department || "",
              date: iso,
              days: 1,
            });
          }
        }

        return {
          department: emp?.department || "",
          date: String(m.memo_date || m.created_at || "").slice(0, 10),
          category: String(m.category || "General").trim(),
          acknowledged: Boolean(m.acknowledged_at),
        };
      }
    );

    return NextResponse.json({
      todayIso,
      departments,
      employees,
      payslips,
      overtimes,
      absences,
      suspensions,
      memos,
    });
  } catch (error: unknown) {
    console.error("GET /api/analytics ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load analytics.",
      },
      { status: 500 }
    );
  }
}
