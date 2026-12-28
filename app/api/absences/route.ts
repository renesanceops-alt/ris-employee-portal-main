import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBiometricId,
  extractEmployeeName,
  getPortalSession,
} from "@/lib/portal-auth";
import {
  ABSENCE_REASON_CATEGORIES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  computeInclusiveDays,
  computeIsLateNotice,
  computeTotalAbsenceDays,
  getDurationLabel,
  isMedCertRequired,
  type AbsenceDurationType,
  type AbsenceReasonCategory,
  type AbsenceStatus,
} from "@/lib/absence-types";
import { notifyDiscordNewAbsence } from "@/lib/notifications/discord";
import { notifyAdmins } from "@/lib/notifications/portal-notifications";

function normalizeStatus(raw: unknown): AbsenceStatus {
  const s = String(raw || "pending").toLowerCase().trim();
  if (s === "approved" || s === "rejected") return s;
  return "pending";
}

function isMissingTableError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  const code = String(error?.code || "");
  const msg = String(error?.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
}

export async function GET(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const statusFilter = (searchParams.get("status") || "all").toLowerCase();
    const lateOnly = searchParams.get("late_only") === "true";

    const supabaseAdmin = createAdminClient();

    if (session.role === "admin") {
      const [{ data: employees, error: empErr }, { data: rows, error: absErr }] =
        await Promise.all([
          supabaseAdmin.from("employees").select("*"),
          supabaseAdmin
            .from("absence_requests")
            .select("*")
            .order("created_at", { ascending: false }),
        ]);

      if (empErr) {
        return NextResponse.json({ error: empErr.message }, { status: 500 });
      }
      if (absErr) {
        if (isMissingTableError(absErr)) {
          return NextResponse.json({
            role: "admin",
            requests: [],
            counts: {
              all: 0,
              pending: 0,
              approved: 0,
              rejected: 0,
              lateNotice: 0,
            },
            needsMigration: true,
          });
        }
        return NextResponse.json({ error: absErr.message }, { status: 500 });
      }

      const empById = new Map<
        string,
        { name: string; department: string | null; biometric_id: string }
      >();
      ((employees || []) as Record<string, unknown>[]).forEach((emp) => {
        const id = String(emp.id ?? "");
        if (id) {
          empById.set(id, {
            name: extractEmployeeName(emp),
            department: (emp.department || emp.dept || null) as string | null,
            biometric_id: extractBiometricId(emp),
          });
        }
      });

      const allEnriched = ((rows || []) as Record<string, unknown>[]).map(
        (row) => {
          const empInfo = empById.get(String(row.employee_id ?? ""));
          return {
            id: String(row.id),
            employee_id: String(row.employee_id),
            biometric_id:
              row.biometric_id != null
                ? Number(row.biometric_id)
                : empInfo?.biometric_id
                  ? Number(empInfo.biometric_id)
                  : null,
            employee_name: empInfo?.name || "Unknown Employee",
            department: empInfo?.department || null,
            start_date: String(row.start_date || ""),
            end_date: String(row.end_date || ""),
            duration_type: String(row.duration_type || "whole_day") as AbsenceDurationType,
            total_days: Number(row.total_days) || 1,
            reason_category: String(row.reason_category || "Others") as AbsenceReasonCategory,
            reason_details: (row.reason_details as string) || null,
            attachment_url: (row.attachment_url as string) || null,
            is_late_notice: Boolean(row.is_late_notice),
            policy_acknowledged: Boolean(row.policy_acknowledged),
            status: normalizeStatus(row.status),
            is_paid: Boolean(row.is_paid),
            admin_notes: (row.admin_notes as string) || null,
            reviewed_by: (row.reviewed_by as string) || null,
            reviewed_at: (row.reviewed_at as string) || null,
            created_at: String(row.created_at || ""),
          };
        }
      );

      const counts = {
        all: allEnriched.length,
        pending: allEnriched.filter((r) => r.status === "pending").length,
        approved: allEnriched.filter((r) => r.status === "approved").length,
        rejected: allEnriched.filter((r) => r.status === "rejected").length,
        lateNotice: allEnriched.filter((r) => r.is_late_notice).length,
      };

      const filtered = allEnriched.filter((r) => {
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (lateOnly && !r.is_late_notice) return false;
        return true;
      });

      const employeeOptions = Array.from(empById.entries())
        .map(([id, info]) => ({
          id,
          biometric_id: info.biometric_id,
          name: info.name,
          department: info.department,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

      return NextResponse.json({
        role: "admin",
        requests: filtered,
        employees: employeeOptions,
        counts,
        needsMigration: false,
      });
    }

    // Employee view
    if (!session.employee?.id) {
      return NextResponse.json(
        {
          error: `No employee record found for username "${session.username}". Ask HR to link your account.`,
        },
        { status: 404 }
      );
    }

    const { data: rows, error: absErr } = await supabaseAdmin
      .from("absence_requests")
      .select("*")
      .eq("employee_id", session.employee.id)
      .order("created_at", { ascending: false });

    if (absErr) {
      if (isMissingTableError(absErr)) {
        return NextResponse.json({
          role: "employee",
          employee: session.employee,
          requests: [],
          counts: { all: 0, pending: 0, approved: 0, rejected: 0 },
          needsMigration: true,
        });
      }
      return NextResponse.json({ error: absErr.message }, { status: 500 });
    }

    const allMine = ((rows || []) as Record<string, unknown>[]).map((row) => ({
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
      start_date: String(row.start_date || ""),
      end_date: String(row.end_date || ""),
      duration_type: String(row.duration_type || "whole_day") as AbsenceDurationType,
      total_days: Number(row.total_days) || 1,
      reason_category: String(row.reason_category || "Others") as AbsenceReasonCategory,
      reason_details: (row.reason_details as string) || null,
      attachment_url: (row.attachment_url as string) || null,
      is_late_notice: Boolean(row.is_late_notice),
      policy_acknowledged: Boolean(row.policy_acknowledged),
      status: normalizeStatus(row.status),
      is_paid: Boolean(row.is_paid),
      admin_notes: (row.admin_notes as string) || null,
      reviewed_by: (row.reviewed_by as string) || null,
      reviewed_at: (row.reviewed_at as string) || null,
      created_at: String(row.created_at || ""),
    }));

    const counts = {
      all: allMine.length,
      pending: allMine.filter((r) => r.status === "pending").length,
      approved: allMine.filter((r) => r.status === "approved").length,
      rejected: allMine.filter((r) => r.status === "rejected").length,
    };

    const filtered =
      statusFilter === "all"
        ? allMine
        : allMine.filter((r) => r.status === statusFilter);

    return NextResponse.json({
      role: "employee",
      employee: session.employee,
      requests: filtered,
      counts,
      needsMigration: false,
    });
  } catch (error: unknown) {
    console.error("GET /api/absences ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load absence requests.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const isAdmin = session.role === "admin";
    if (!isAdmin && !session.employee?.id) {
      return NextResponse.json(
        {
          error:
            "Only employee accounts linked to the employees directory can file an absence request.",
        },
        { status: 403 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let targetEmployeeId = session.employee?.id || "";
    let startDate = "";
    let endDate = "";
    let rawDurationType = "whole_day";
    let reasonCategory = "";
    let reasonDetails = "";
    let policyAcknowledged = false;
    let autoApprove = false;
    let isPaid = false;
    let adminNotes = "";
    let file: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      if (isAdmin) {
        targetEmployeeId = String(formData.get("employee_id") || "").trim();
        autoApprove = String(formData.get("auto_approve") || "") === "true";
        isPaid = String(formData.get("is_paid") || "") === "true";
        adminNotes = String(formData.get("admin_notes") || "").trim();
      }
      startDate = String(formData.get("start_date") || "").trim();
      endDate = String(formData.get("end_date") || "").trim();
      rawDurationType = String(
        formData.get("duration_type") || "whole_day"
      ).trim();
      reasonCategory = String(formData.get("reason_category") || "").trim();
      reasonDetails = String(formData.get("reason_details") || "").trim();
      policyAcknowledged =
        String(formData.get("policy_acknowledged") || "") === "true";
      const uploaded = formData.get("attachment");
      if (uploaded instanceof File && uploaded.size > 0) {
        file = uploaded;
      }
    } else {
      const body = await request.json();
      if (isAdmin) {
        targetEmployeeId = String(body.employee_id || "").trim();
        autoApprove = Boolean(body.auto_approve);
        isPaid = Boolean(body.is_paid);
        adminNotes = String(body.admin_notes || "").trim();
      }
      startDate = String(body.start_date || "").trim();
      endDate = String(body.end_date || "").trim();
      rawDurationType = String(body.duration_type || "whole_day").trim();
      reasonCategory = String(body.reason_category || "").trim();
      reasonDetails = String(body.reason_details || "").trim();
      policyAcknowledged = Boolean(body.policy_acknowledged);
    }

    if (isAdmin && !targetEmployeeId) {
      return NextResponse.json(
        { error: "Please select an employee." },
        { status: 400 }
      );
    }

    // 1. Validate dates & duration rules
    const inclusiveDays = computeInclusiveDays(startDate, endDate);
    if (inclusiveDays === null) {
      return NextResponse.json(
        {
          error:
            "Please select valid Start and End dates (End Date must be on or after Start Date).",
        },
        { status: 400 }
      );
    }

    const validDurations: AbsenceDurationType[] = [
      "whole_day",
      "half_day_am",
      "half_day_pm",
    ];
    let durationType: AbsenceDurationType = validDurations.includes(
      rawDurationType as AbsenceDurationType
    )
      ? (rawDurationType as AbsenceDurationType)
      : "whole_day";

    // Multi-day ranges always lock to whole_day
    if (inclusiveDays > 1) {
      durationType = "whole_day";
    }

    const totalDays = computeTotalAbsenceDays(startDate, endDate, durationType);
    if (totalDays === null || totalDays <= 0) {
      return NextResponse.json(
        { error: "Unable to calculate total absence days." },
        { status: 400 }
      );
    }

    // 2. Validate reason category & conditional details
    if (
      !ABSENCE_REASON_CATEGORIES.includes(
        reasonCategory as AbsenceReasonCategory
      )
    ) {
      return NextResponse.json(
        { error: "Please select a valid absence reason category." },
        { status: 400 }
      );
    }

    if (!isAdmin && reasonCategory === "Others" && reasonDetails.length < 3) {
      return NextResponse.json(
        {
          error:
            'Please provide details in "Please explain further" when selecting Others.',
        },
        { status: 400 }
      );
    }

    // 3. Validate policy acknowledgment (employee self-filing only)
    if (!isAdmin && !policyAcknowledged) {
      return NextResponse.json(
        {
          error:
            "Please agree to the company's absence policies before submitting.",
        },
        { status: 400 }
      );
    }

    // 4. Validate medical certificate rule (employee self-filing only)
    if (!isAdmin && isMedCertRequired(reasonCategory, totalDays) && !file) {
      return NextResponse.json(
        {
          error:
            "A Medical Certificate attachment is required for Personal Illness absences of 2 or more consecutive days.",
        },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    let targetBioIdStr = session.employee?.biometric_id || "";
    let targetEmpName = session.employee?.name || session.displayName;
    let targetEmpDept: string | null = session.employee?.department || null;
    if (isAdmin) {
      const { data: targetEmp, error: empLookupErr } = await supabaseAdmin
        .from("employees")
        .select("*")
        .eq("id", targetEmployeeId)
        .maybeSingle();
      if (empLookupErr || !targetEmp) {
        return NextResponse.json(
          { error: "Selected employee not found." },
          { status: 404 }
        );
      }
      const empRec = targetEmp as Record<string, unknown>;
      targetBioIdStr = extractBiometricId(empRec);
      targetEmpName = extractEmployeeName(empRec);
      targetEmpDept = (empRec.department || empRec.dept || null) as string | null;
    }

    let attachmentPath: string | null = null;

    if (file) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        return NextResponse.json(
          { error: "Attachment exceeds the 5 MB file size limit." },
          { status: 400 }
        );
      }
      if (
        !(ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(
          file.type
        )
      ) {
        return NextResponse.json(
          {
            error:
              "Unsupported file type. Please upload a JPEG, PNG, WebP image, or PDF.",
          },
          { status: 400 }
        );
      }

      const safeName = sanitizeFilename(file.name || "attachment");
      const objectPath = `${targetEmployeeId}/${Date.now()}-${safeName}`;
      const arrayBuffer = await file.arrayBuffer();

      const { error: uploadErr } = await supabaseAdmin.storage
        .from("absence-attachments")
        .upload(objectPath, arrayBuffer, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadErr) {
        console.error("Storage upload error:", uploadErr);
        return NextResponse.json(
          {
            error: `Failed to upload medical certificate: ${uploadErr.message}`,
          },
          { status: 500 }
        );
      }
      attachmentPath = objectPath;
    }

    // 5. Compute 3-day advance notice flag (exempting Personal Illness & Family Emergency)
    const isLateNotice = isAdmin
      ? false
      : computeIsLateNotice(startDate, reasonCategory);

    const bioIdNum = /^\d+$/.test(targetBioIdStr) ? Number(targetBioIdStr) : null;
    const finalStatus: AbsenceStatus = isAdmin && autoApprove ? "approved" : "pending";

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("absence_requests")
      .insert({
        employee_id: targetEmployeeId,
        biometric_id: bioIdNum,
        start_date: startDate,
        end_date: endDate,
        duration_type: durationType,
        total_days: totalDays,
        reason_category: reasonCategory,
        reason_details: reasonDetails || (isAdmin ? "Logged by HR/Admin" : null),
        attachment_url: attachmentPath,
        is_late_notice: isLateNotice,
        policy_acknowledged: true,
        status: finalStatus,
        is_paid: finalStatus === "approved" ? isPaid : false,
        admin_notes: isAdmin ? adminNotes || null : null,
        reviewed_by: finalStatus === "approved" ? session.email : null,
        reviewed_at: finalStatus === "approved" ? new Date().toISOString() : null,
      })
      .select("*")
      .single();

    if (insertErr) {
      // Clean up uploaded file if DB insert failed
      if (attachmentPath) {
        await supabaseAdmin.storage
          .from("absence-attachments")
          .remove([attachmentPath]);
      }
      console.error("INSERT absence_requests error:", insertErr);
      if (isMissingTableError(insertErr)) {
        return NextResponse.json(
          {
            error:
              "Database migration required. Please run supabase/migrations/20261120_absences_and_employees.sql in Supabase SQL Editor.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    // 6. Trigger Discord webhook notification (graceful fail)
    const configuredBase = process.env.NEXT_PUBLIC_APP_URL?.trim();
    const vercelBase = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "";
    const requestOrigin = (() => {
      try {
        return new URL(request.url).origin;
      } catch {
        return "";
      }
    })();
    const baseUrl = (configuredBase || vercelBase || requestOrigin).replace(
      /\/+$/,
      ""
    );
    const reviewUrl = baseUrl ? `${baseUrl}/absences/admin` : undefined;

    if (!isAdmin || !autoApprove) {
      await Promise.all([
        notifyDiscordNewAbsence({
          employeeName: targetEmpName,
          biometricId: bioIdNum,
          department: targetEmpDept,
          startDate,
          endDate,
          durationLabel: getDurationLabel(durationType),
          totalDays,
          reasonCategory,
          reasonDetails: reasonDetails || null,
          hasAttachment: Boolean(attachmentPath),
          isLateNotice,
          reviewUrl,
        }),
        notifyAdmins({
          category: "absence",
          title: "New Absence Notice",
          body: `${targetEmpName} filed ${reasonCategory} (${startDate}${endDate && endDate !== startDate ? ` to ${endDate}` : ""}).`,
          href: "/absences/admin",
        }),
      ]);
    }

    return NextResponse.json({ request: inserted }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/absences ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to submit absence request.",
      },
      { status: 500 }
    );
  }
}
