import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBiometricId,
  extractEmployeeName,
  getPortalSession,
} from "@/lib/portal-auth";
import {
  computeEmployeeAbsenceSummary,
  getCurrentPeriodKeys,
} from "@/lib/absence-summary";
import { computeProbationMilestone } from "@/lib/employee-milestones";
import { computePendingOnboardingItems } from "@/lib/onboarding-types";
import {
  cleanGovIdValue,
  extractShiftLunchDefaults,
  getMissingGovIds,
  normalizePortalSettings,
} from "@/lib/portal-settings";
import { resolveEmployeeSchedule } from "@/lib/shift-schedules";

function normalizeStatus(raw: unknown): "pending" | "approved" | "rejected" {
  const s = String(raw || "approved").toLowerCase().trim();
  if (s === "pending" || s === "rejected") return s;
  return "approved";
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

    const supabaseAdmin = createAdminClient();

    if (session.role === "admin") {
      const [
        { data: employees },
        { data: otRows, error: otError },
        { data: absenceRows },
        { data: payslipRows },
        { data: memoRows },
        { data: onboardingDocRows },
        { data: onboardingChecklistRows },
        { data: onboardingSigRows },
        { data: portalSettingsRow },
      ] = await Promise.all([
        supabaseAdmin.from("employees").select("*"),
        supabaseAdmin.from("overtime_requests").select("*"),
        supabaseAdmin.from("absence_requests").select("*"),
        supabaseAdmin.from("payslips").select("employee_id, date_range, daily_logs"),
        supabaseAdmin.from("employee_memos").select("*"),
        supabaseAdmin
          .from("onboarding_documents")
          .select("doc_key, version")
          .then((r) => (r.error ? { data: [] } : r)),
        supabaseAdmin
          .from("employee_onboarding_checklist")
          .select("*")
          .then((r) => (r.error ? { data: [] } : r)),
        supabaseAdmin
          .from("employee_onboarding_signatures")
          .select("employee_id, kind, document_version")
          .then((r) => (r.error ? { data: [] } : r)),
        supabaseAdmin
          .from("portal_settings")
          .select("*")
          .eq("id", "default")
          .maybeSingle()
          .then((r) => (r.error ? { data: null } : r)),
      ]);

      const activeEmployees = ((employees || []) as Record<string, unknown>[]).filter(
        (e) => e.is_active !== false
      );

      const allAbsences = (absenceRows || []) as Record<string, unknown>[];
      const pendingAbsenceCount = allAbsences.filter(
        (r) => String(r.status || "").toLowerCase() === "pending"
      ).length;

      // Aggregate team-wide Monthly & Yearly Absence Totals (Approved vs Unfiled/AWOL)
      const absencesByEmpId = new Map<string, Record<string, unknown>[]>();
      allAbsences.forEach((row) => {
        const key = String(row.employee_id || "");
        if (!key) return;
        const list = absencesByEmpId.get(key) || [];
        list.push(row);
        absencesByEmpId.set(key, list);
      });

      const payslipsByBioId = new Map<string, Record<string, unknown>[]>();
      ((payslipRows || []) as Record<string, unknown>[]).forEach((slip) => {
        const key = String(slip.employee_id || "").trim();
        if (!key) return;
        const list = payslipsByBioId.get(key) || [];
        list.push(slip);
        payslipsByBioId.set(key, list);
      });

      const allMemos = (memoRows || []) as Record<string, unknown>[];
      const memosByEmpId = new Map<string, Record<string, unknown>[]>();
      allMemos.forEach((m) => {
        const key = String(m.employee_id || "");
        if (!key) return;
        const list = memosByEmpId.get(key) || [];
        list.push(m);
        memosByEmpId.set(key, list);
      });

      const { monthLabel, yearLabel, monthPrefix } = getCurrentPeriodKeys();
      let teamMonthApproved = 0;
      let teamMonthUnfiled = 0;
      let teamYearApproved = 0;
      let teamYearUnfiled = 0;

      const teamBreakdown: Array<{
        employee_id: string;
        biometric_id: string;
        employee_name: string;
        department: string | null;
        month: { approved: number; unfiled: number; total: number };
        year: { approved: number; unfiled: number; total: number };
        approvedDetails: Array<{
          start_date: string;
          end_date: string;
          days: number;
          reason_category: string;
          is_paid: boolean;
          isCurrentMonth: boolean;
        }>;
        unfiledDetails: Array<{
          date: string;
          pay_period: string;
          isCurrentMonth: boolean;
        }>;
      }> = [];

      const todayPhYmd = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Manila",
      }).format(new Date());

      const activeOnboardingDocs = (onboardingDocRows || []) as Array<{
        doc_key: string;
        version?: number | null;
      }>;
      const checklistByEmpId = new Map<string, Record<string, unknown>>();
      ((onboardingChecklistRows || []) as Record<string, unknown>[]).forEach(
        (row) => {
          const k = String(row.employee_id || "");
          if (k) checklistByEmpId.set(k, row);
        }
      );
      const sigsByEmpId = new Map<
        string,
        Array<{ kind: string; document_version?: number | null }>
      >();
      ((onboardingSigRows || []) as Record<string, unknown>[]).forEach((row) => {
        const k = String(row.employee_id || "");
        if (!k) return;
        const list = sigsByEmpId.get(k) || [];
        list.push({
          kind: String(row.kind || ""),
          document_version:
            row.document_version != null ? Number(row.document_version) : null,
        });
        sigsByEmpId.set(k, list);
      });

      const probationMilestones: Array<{
        employee_id: string;
        biometric_id: string;
        employee_name: string;
        department: string | null;
        daily_rate: number;
        stage: "3m_review" | "6m_regularization";
        label: string;
        dueDate: string;
        daysRemaining: number;
        isOverdue: boolean;
        hireDate: string;
      }> = [];

      const pendingOnboardingEmployees: Array<{
        employee_id: string;
        biometric_id: string;
        employee_name: string;
        department: string | null;
        pendingItems: string[];
      }> = [];

      activeEmployees.forEach((emp) => {
        const empId = String(emp.id || "");
        const bioId = extractBiometricId(emp);
        const empName = extractEmployeeName(emp);
        const empDept = (emp.department || emp.dept || null) as string | null;
        const empHireDate = emp.hire_date ? String(emp.hire_date).slice(0, 10) : null;

        const milestone = computeProbationMilestone(
          {
            hire_date: empHireDate,
            regular_employee: emp.regular_employee as string | boolean | null,
            is_active: true,
            probation_3m_reviewed_at: emp.probation_3m_reviewed_at
              ? String(emp.probation_3m_reviewed_at)
              : null,
          },
          todayPhYmd,
          30
        );
        if (milestone) {
          probationMilestones.push({
            employee_id: empId,
            biometric_id: bioId,
            employee_name: empName,
            department: empDept,
            daily_rate: Number(emp.daily_rate || 0),
            stage: milestone.stage,
            label: milestone.label,
            dueDate: milestone.dueDate,
            daysRemaining: milestone.daysRemaining,
            isOverdue: milestone.isOverdue,
            hireDate: milestone.hireDate,
          });
        }

        const missingGovIds = getMissingGovIds({
          sss_number: cleanGovIdValue(emp.sss_number),
          philhealth_number: cleanGovIdValue(emp.philhealth_number),
          tin_number: cleanGovIdValue(emp.tin_number),
          pagibig_number: cleanGovIdValue(emp.pagibig_number),
        });
        const pendingItems = computePendingOnboardingItems(
          activeOnboardingDocs,
          checklistByEmpId.get(empId) || null,
          sigsByEmpId.get(empId) || [],
          missingGovIds
        );
        if (pendingItems.length > 0) {
          pendingOnboardingEmployees.push({
            employee_id: empId,
            biometric_id: bioId,
            employee_name: empName,
            department: empDept,
            pendingItems,
          });
        }

        const s = computeEmployeeAbsenceSummary(
          absencesByEmpId.get(empId) || [],
          payslipsByBioId.get(bioId) || [],
          memosByEmpId.get(empId) || [],
          empHireDate
        );
        teamMonthApproved += s.month.approved;
        teamMonthUnfiled += s.month.unfiled;
        teamYearApproved += s.year.approved;
        teamYearUnfiled += s.year.unfiled;

        if (s.year.total > 0 || s.month.total > 0) {
          const monthStart = `${monthPrefix}-01`;
          const monthEnd = `${monthPrefix}-31`;
          teamBreakdown.push({
            employee_id: empId,
            biometric_id: bioId,
            employee_name: empName,
            department: empDept,
            month: s.month,
            year: s.year,
            approvedDetails: s.approvedDetails.map((a) => ({
              ...a,
              isCurrentMonth:
                a.start_date <= monthEnd &&
                (a.end_date || a.start_date) >= monthStart,
            })),
            unfiledDetails: s.unfiledDetails.map((u) => ({
              ...u,
              isCurrentMonth: u.date.startsWith(monthPrefix),
            })),
          });
        }
      });

      probationMilestones.sort(
        (a, b) =>
          a.daysRemaining - b.daysRemaining ||
          a.employee_name.localeCompare(b.employee_name)
      );
      pendingOnboardingEmployees.sort(
        (a, b) =>
          b.pendingItems.length - a.pendingItems.length ||
          a.employee_name.localeCompare(b.employee_name)
      );

      teamBreakdown.sort(
        (a, b) =>
          b.month.total - a.month.total ||
          b.year.total - a.year.total ||
          a.employee_name.localeCompare(b.employee_name)
      );

      const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;
      const absenceSummary = {
        month: {
          approved: round1(teamMonthApproved),
          unfiled: round1(teamMonthUnfiled),
          total: round1(teamMonthApproved + teamMonthUnfiled),
        },
        year: {
          approved: round1(teamYearApproved),
          unfiled: round1(teamYearUnfiled),
          total: round1(teamYearApproved + teamYearUnfiled),
        },
        monthLabel,
        yearLabel,
        teamBreakdown,
      };

      const totalMemosCount = allMemos.length;
      const unacknowledgedMemosCount = allMemos.filter(
        (m) => !m.acknowledged_at
      ).length;

      const empMap = new Map<
        string,
        { name: string; department: string | null }
      >();
      ((employees || []) as Record<string, unknown>[]).forEach((emp) => {
        const bioId = extractBiometricId(emp);
        if (bioId) {
          empMap.set(bioId, {
            name: extractEmployeeName(emp),
            department: (emp.department || emp.dept || null) as string | null,
          });
        }
      });

      const allOt = (otRows || []) as Record<string, unknown>[];
      let pendingOtCount = 0;
      let approvedOtCount = 0;
      let rejectedOtCount = 0;
      let approvedOtHours = 0;

      const enriched = allOt.map((row, idx: number) => {
        const status = normalizeStatus(row.status);
        const hours = Number(row.overtime_hours) || 0;
        if (status === "pending") pendingOtCount++;
        else if (status === "approved") {
          approvedOtCount++;
          approvedOtHours += hours;
        } else {
          rejectedOtCount++;
        }

        const empInfo = empMap.get(String(row.biometric_id ?? "").trim());
        return {
          id: (row.id as string) ?? `legacy-${idx}`,
          biometric_id: row.biometric_id,
          employee_name:
            (row.employee_name as string) || empInfo?.name || "Unknown Employee",
          department: empInfo?.department || null,
          overtime_date: String(row.overtime_date || ""),
          overtime_hours: hours,
          overtime_type:
            (row.overtime_type as string) || "Regular Day Overtime",
          ot_multiplier: Number(row.ot_multiplier) || 1.25,
          reason: (row.reason as string) || null,
          status,
          created_at:
            (row.created_at as string) || (row.overtime_date as string) || null,
        };
      });

      enriched.sort((a, b) => {
        if (a.status === "pending" && b.status !== "pending") return -1;
        if (a.status !== "pending" && b.status === "pending") return 1;
        return String(b.created_at || "").localeCompare(
          String(a.created_at || "")
        );
      });

      const needsMigration =
        allOt.length > 0 &&
        allOt.some((r) => r.id === undefined || r.status === undefined);

      return NextResponse.json({
        session,
        stats: {
          pendingOtCount,
          pendingAbsenceCount: pendingAbsenceCount || 0,
          totalMemosCount,
          unacknowledgedMemosCount,
          approvedOtCount,
          rejectedOtCount,
          approvedOtHours: Number(approvedOtHours.toFixed(2)),
          employeeCount: activeEmployees.length,
        },
        absenceSummary,
        portalSettings: normalizePortalSettings(
          portalSettingsRow as Record<string, unknown> | null
        ),
        probationMilestones,
        pendingOnboardingEmployees,
        recentOtRequests: enriched.slice(0, 5),
        needsMigration: needsMigration || Boolean(otError),
      });
    }

    // Employee stats + recent 3 payslips
    const bioId = session.employee?.biometric_id;
    if (!bioId) {
      return NextResponse.json({
        session,
        stats: {
          pendingOtCount: 0,
          approvedOtCount: 0,
          rejectedOtCount: 0,
          approvedOtHours: 0,
          payslipCount: 0,
        },
        recentOtRequests: [],
        recentPayslips: [],
        needsMigration: false,
      });
    }

    const [
      { data: otRows },
      { data: allPayslipsData },
      { data: myAbsenceRows },
      { data: myMemoRows },
      { data: myEmpRow },
      { data: onboardingDocsRows },
      { data: myOnboardingSigRows },
      { data: myOnboardingChecklistRow },
      { data: empPortalSettingsRow },
    ] = await Promise.all([
      supabaseAdmin
        .from("overtime_requests")
        .select("*")
        .eq("biometric_id", bioId),
      supabaseAdmin
        .from("payslips")
        .select("id, date_range, net_pay, created_at, daily_logs")
        .eq("employee_id", String(bioId))
        .order("created_at", { ascending: false }),
      session.employee?.id
        ? supabaseAdmin
            .from("absence_requests")
            .select("*")
            .eq("employee_id", session.employee.id)
        : Promise.resolve({ data: [] }),
      session.employee?.id
        ? supabaseAdmin
            .from("employee_memos")
            .select("*")
            .eq("employee_id", session.employee.id)
            .order("memo_date", { ascending: false })
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      session.employee?.id
        ? supabaseAdmin
            .from("employees")
            .select("*")
            .eq("id", session.employee.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from("onboarding_documents")
        .select("*")
        .order("doc_key", { ascending: true })
        .then((r) => (r.error ? { data: [] } : r)),
      session.employee?.id
        ? supabaseAdmin
            .from("employee_onboarding_signatures")
            .select("*")
            .eq("employee_id", session.employee.id)
            .order("signed_at", { ascending: false })
            .then((r) => (r.error ? { data: [] } : r))
        : Promise.resolve({ data: [] }),
      session.employee?.id
        ? supabaseAdmin
            .from("employee_onboarding_checklist")
            .select("*")
            .eq("employee_id", session.employee.id)
            .maybeSingle()
            .then((r) => (r.error ? { data: null } : r))
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from("portal_settings")
        .select("*")
        .eq("id", "default")
        .maybeSingle()
        .then((r) => (r.error ? { data: null } : r)),
    ]);

    const lunchDefaults = extractShiftLunchDefaults(
      normalizePortalSettings(
        empPortalSettingsRow as Record<string, unknown> | null
      )
    );

    const myAbsences = (myAbsenceRows || []) as Record<string, unknown>[];
    const pendingAbsenceCount = myAbsences.filter(
      (r) => String(r.status || "").toLowerCase() === "pending"
    ).length;

    const allPayslips = (allPayslipsData || []) as Record<string, unknown>[];
    const payslipCount = allPayslips.length;
    const recentPayslipsData = allPayslips.slice(0, 3);

    const myMemos = (myMemoRows || []) as Record<string, unknown>[];
    const myEmpRecord = (myEmpRow as Record<string, unknown> | null) || null;
    const myHireDate = myEmpRecord?.hire_date
      ? String(myEmpRecord.hire_date).slice(0, 10)
      : null;
    const mySchedule = resolveEmployeeSchedule(
      myEmpRecord,
      session.employee?.department || null,
      lunchDefaults
    );
    const missingGovIds = getMissingGovIds({
      sss_number: cleanGovIdValue(myEmpRecord?.sss_number),
      philhealth_number: cleanGovIdValue(myEmpRecord?.philhealth_number),
      tin_number: cleanGovIdValue(myEmpRecord?.tin_number),
      pagibig_number: cleanGovIdValue(myEmpRecord?.pagibig_number),
    });
    const absenceSummary = computeEmployeeAbsenceSummary(
      myAbsences,
      allPayslips,
      myMemos,
      myHireDate
    );

    const totalMemosCount = myMemos.length;
    const unacknowledgedMemos = myMemos
      .filter((m) => !m.acknowledged_at)
      .map((row) => ({
        id: String(row.id),
        employee_id: String(row.employee_id),
        biometric_id:
          row.biometric_id != null
            ? Number(row.biometric_id)
            : session.employee?.biometric_id
              ? Number(session.employee.biometric_id)
              : null,
        employee_name: session.employee?.name || session.displayName,
        department: session.employee?.department || null,
        title: String(row.title || "Employee Memo"),
        category: String(row.category || "Policy / Conduct"),
        offense_level: String(row.offense_level || "1st Offense"),
        offense_number: Number(row.offense_number || 1),
        memo_date: String(row.memo_date || ""),
        suspension_start_date: row.suspension_start_date
          ? String(row.suspension_start_date)
          : null,
        suspension_end_date: row.suspension_end_date
          ? String(row.suspension_end_date)
          : null,
        notes: (row.notes as string) || null,
        attachment_url: (row.attachment_url as string) || null,
        issued_by: (row.issued_by as string) || null,
        acknowledged_at: null,
        acknowledged_typed_name: null,
        acknowledged_signature_data_url: null,
        created_at: String(row.created_at || ""),
      }))
      .reverse(); // Oldest unacknowledged memo first
    const unacknowledgedMemosCount = unacknowledgedMemos.length;
    const latestOffense =
      myMemos.length > 0 ? String(myMemos[0].offense_level || "") : null;

    const myOt = ((otRows || []) as Record<string, unknown>[]).map(
      (row, idx: number) => ({
        id: (row.id as string) ?? `legacy-${idx}`,
        biometric_id: row.biometric_id,
        employee_name: (row.employee_name as string) || session.displayName,
        overtime_date: String(row.overtime_date || ""),
        overtime_hours: Number(row.overtime_hours) || 0,
        overtime_type: (row.overtime_type as string) || "Regular Day Overtime",
        ot_multiplier: Number(row.ot_multiplier) || 1.25,
        reason: (row.reason as string) || null,
        status: normalizeStatus(row.status),
        reviewer_note: (row.reviewer_note as string) || null,
        created_at:
          (row.created_at as string) || (row.overtime_date as string) || null,
      })
    );

    myOt.sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || ""))
    );

    let pendingOtCount = 0;
    let approvedOtCount = 0;
    let rejectedOtCount = 0;
    let approvedOtHours = 0;

    myOt.forEach((row) => {
      if (row.status === "pending") pendingOtCount++;
      else if (row.status === "approved") {
        approvedOtCount++;
        approvedOtHours += row.overtime_hours;
      } else {
        rejectedOtCount++;
      }
    });

    const recentPayslips = (
      (recentPayslipsData || []) as Record<string, unknown>[]
    ).map((p) => ({
      id: String(p.id ?? ""),
      date_range: String(p.date_range || "Pay Period"),
      net_pay:
        Math.round((Number(p.net_pay || 0) + Number.EPSILON) * 100) / 100,
      created_at: String(p.created_at || ""),
    }));

    const recentFilings = [
      ...myOt.map((row) => ({
        id: `ot-${row.id}`,
        kind: "overtime" as const,
        date_label: row.overtime_date,
        title: `${row.overtime_hours}h Overtime (${row.overtime_type})`,
        subtitle: row.reason || null,
        status: row.status,
        created_at: String(row.created_at || row.overtime_date || ""),
      })),
      ...myAbsences.map((row, idx) => {
        const sDate = String(row.start_date || "");
        const eDate = String(row.end_date || sDate);
        const days = Number(row.total_days || 1);
        return {
          id: `abs-${String(row.id ?? idx)}`,
          kind: "absence" as const,
          date_label: sDate === eDate ? sDate : `${sDate} → ${eDate}`,
          title: `${String(row.reason_category || "Absence")} (${days} ${days === 1 ? "day" : "days"})`,
          subtitle: row.reason_details ? String(row.reason_details) : null,
          status: normalizeStatus(row.status),
          created_at: String(row.created_at || sDate || ""),
        };
      }),
    ]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 3);

    const myOnboardingDocs = (onboardingDocsRows || []) as Array<
      Record<string, unknown>
    >;
    const myOnboardingSigs = (myOnboardingSigRows || []) as Array<
      Record<string, unknown>
    >;
    const signedDocKeyVersions = new Set(
      myOnboardingSigs
        .filter((s) => s.kind === "nda" || s.kind === "handbook")
        .map((s) => `${String(s.kind)}_v${Number(s.document_version || 1)}`)
    );
    const pendingOnboardingDocs = myOnboardingDocs.filter((d) => {
      const key = `${String(d.doc_key)}_v${Number(d.version || 1)}`;
      return !signedDocKeyVersions.has(key);
    });

    const checklistRow = myOnboardingChecklistRow as Record<
      string,
      unknown
    > | null;
    const pendingPpeItems = Array.isArray(
      checklistRow?.confirmation_requested_items
    )
      ? checklistRow.confirmation_requested_items
      : [];
    const pendingPpeConfirmation =
      checklistRow?.confirmation_requested_at && pendingPpeItems.length > 0
        ? {
            requested_at: String(checklistRow.confirmation_requested_at),
            items: pendingPpeItems,
          }
        : null;

    const onboardingSignatures = myOnboardingSigs.map((row) => ({
      ...row,
      employee_name: session.employee?.name || session.displayName,
      biometric_id: session.employee?.biometric_id
        ? Number(session.employee.biometric_id)
        : null,
      department: session.employee?.department || null,
      items_snapshot: Array.isArray(row.items_snapshot)
        ? row.items_snapshot
        : [],
    }));

    return NextResponse.json({
      session,
      stats: {
        pendingOtCount,
        pendingAbsenceCount,
        totalMemosCount,
        unacknowledgedMemosCount,
        latestOffense,
        approvedOtCount,
        rejectedOtCount,
        approvedOtHours: Number(approvedOtHours.toFixed(2)),
        payslipCount: payslipCount || 0,
      },
      absenceSummary,
      schedule: mySchedule,
      lunchDefaults,
      missingGovIds,
      unacknowledgedMemos,
      pendingOnboardingDocs,
      pendingPpeConfirmation,
      onboardingSignatures,
      recentOtRequests: myOt.slice(0, 5),
      recentFilings,
      recentPayslips,
      needsMigration: false,
    });
  } catch (error: unknown) {
    console.error("PORTAL ME API ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load portal profile.",
      },
      { status: 500 }
    );
  }
}

