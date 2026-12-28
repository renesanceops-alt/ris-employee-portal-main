import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBiometricId,
  extractEmployeeName,
  getPortalSession,
} from "@/lib/portal-auth";
import { getMultiplierForOvertimeType } from "@/lib/overtime-types";
import { notifyDiscordNewOvertime } from "@/lib/notifications/discord";
import { notifyAdmins } from "@/lib/notifications/portal-notifications";

function normalizeStatus(raw: unknown): "pending" | "approved" | "rejected" {
  const s = String(raw || "approved").toLowerCase().trim();
  if (s === "pending" || s === "rejected") return s;
  return "approved";
}

function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  const code = String(error?.code || "");
  const msg = String(error?.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("column") ||
    msg.includes("schema cache")
  );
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

    const supabaseAdmin = createAdminClient();

    if (session.role === "admin") {
      const [{ data: employees, error: empErr }, { data: rows, error: otErr }] =
        await Promise.all([
          supabaseAdmin.from("employees").select("*"),
          supabaseAdmin.from("overtime_requests").select("*"),
        ]);

      if (empErr) {
        return NextResponse.json({ error: empErr.message }, { status: 500 });
      }
      if (otErr) {
        return NextResponse.json({ error: otErr.message }, { status: 500 });
      }

      const empMap = new Map<
        string,
        { biometric_id: string; name: string; department: string | null }
      >();
      const employeeOptions: {
        biometric_id: string;
        name: string;
        department: string | null;
      }[] = [];

      ((employees || []) as Record<string, unknown>[]).forEach((emp) => {
        const bioId = extractBiometricId(emp);
        const name = extractEmployeeName(emp);
        const department = (emp.department || emp.dept || null) as
          | string
          | null;
        if (bioId) {
          empMap.set(bioId, { biometric_id: bioId, name, department });
          employeeOptions.push({ biometric_id: bioId, name, department });
        }
      });

      employeeOptions.sort((a, b) => a.name.localeCompare(b.name));

      const allEnriched = ((rows || []) as Record<string, unknown>[]).map(
        (row, idx: number) => {
          const bioKey = String(row.biometric_id ?? "").trim();
          const empInfo = empMap.get(bioKey);
          return {
            id: (row.id as string) ?? null,
            _fallbackKey: (row.id as string) ?? `legacy-${idx}`,
            biometric_id: row.biometric_id,
            employee_name:
              (row.employee_name as string) ||
              empInfo?.name ||
              `Employee #${bioKey}`,
            department: empInfo?.department || null,
            overtime_date: String(row.overtime_date || ""),
            overtime_hours: Number(row.overtime_hours) || 0,
            overtime_type:
              (row.overtime_type as string) || "Regular Day Overtime",
            ot_multiplier: Number(row.ot_multiplier) || 1.25,
            reason: (row.reason as string) || "",
            status: normalizeStatus(row.status),
            reviewed_by: (row.reviewed_by as string) || null,
            reviewed_at: (row.reviewed_at as string) || null,
            reviewer_note: (row.reviewer_note as string) || null,
            created_at:
              (row.created_at as string) || (row.overtime_date as string) || "",
          };
        }
      );

      allEnriched.sort((a, b) => {
        const dateCmp = String(b.created_at || "").localeCompare(
          String(a.created_at || "")
        );
        if (dateCmp !== 0) return dateCmp;
        return String(b.overtime_date || "").localeCompare(
          String(a.overtime_date || "")
        );
      });

      const needsMigration = allEnriched.some((r) => !r.id);

      const counts = {
        all: allEnriched.length,
        pending: allEnriched.filter((r) => r.status === "pending").length,
        approved: allEnriched.filter((r) => r.status === "approved").length,
        rejected: allEnriched.filter((r) => r.status === "rejected").length,
        approvedHours: Number(
          allEnriched
            .filter((r) => r.status === "approved")
            .reduce((sum, r) => sum + r.overtime_hours, 0)
            .toFixed(2)
        ),
      };

      const filtered =
        statusFilter === "all"
          ? allEnriched
          : allEnriched.filter((r) => r.status === statusFilter);

      return NextResponse.json({
        role: "admin",
        requests: filtered,
        counts,
        employees: employeeOptions,
        needsMigration,
      });
    }

    // Employee view: only their own requests
    const bioId = session.employee?.biometric_id;
    if (!bioId) {
      return NextResponse.json(
        {
          error: `No employee record found for username "${session.username}". Ask HR to link your account.`,
        },
        { status: 404 }
      );
    }

    const { data: rows, error: otErr } = await supabaseAdmin
      .from("overtime_requests")
      .select("*")
      .eq("biometric_id", bioId);

    if (otErr) {
      return NextResponse.json({ error: otErr.message }, { status: 500 });
    }

    const allMine = ((rows || []) as Record<string, unknown>[]).map(
      (row, idx: number) => ({
        id: (row.id as string) ?? null,
        _fallbackKey: (row.id as string) ?? `legacy-${idx}`,
        biometric_id: row.biometric_id,
        employee_name: (row.employee_name as string) || session.displayName,
        department: session.employee?.department || null,
        overtime_date: String(row.overtime_date || ""),
        overtime_hours: Number(row.overtime_hours) || 0,
        overtime_type: (row.overtime_type as string) || "Regular Day Overtime",
        ot_multiplier: Number(row.ot_multiplier) || 1.25,
        reason: (row.reason as string) || "",
        status: normalizeStatus(row.status),
        reviewed_by: (row.reviewed_by as string) || null,
        reviewed_at: (row.reviewed_at as string) || null,
        reviewer_note: (row.reviewer_note as string) || null,
        created_at:
          (row.created_at as string) || (row.overtime_date as string) || "",
      })
    );

    allMine.sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || ""))
    );

    const counts = {
      all: allMine.length,
      pending: allMine.filter((r) => r.status === "pending").length,
      approved: allMine.filter((r) => r.status === "approved").length,
      rejected: allMine.filter((r) => r.status === "rejected").length,
      approvedHours: Number(
        allMine
          .filter((r) => r.status === "approved")
          .reduce((sum, r) => sum + r.overtime_hours, 0)
          .toFixed(2)
      ),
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
    });
  } catch (error: unknown) {
    console.error("GET /api/overtime ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load overtime requests.",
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

    const body = await request.json();
    const overtimeDate = String(body.overtime_date || "").trim();
    const overtimeHours = Number(body.overtime_hours);
    const overtimeType = String(
      body.overtime_type || "Regular Day Overtime"
    ).trim();
    const reason = String(body.reason || "").trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(overtimeDate)) {
      return NextResponse.json(
        { error: "Please select a valid Date of Overtime (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(overtimeHours) ||
      overtimeHours <= 0 ||
      overtimeHours > 24
    ) {
      return NextResponse.json(
        { error: "Total Overtime Hours must be a number between 0.5 and 24." },
        { status: 400 }
      );
    }

    if (!reason || reason.length < 3) {
      return NextResponse.json(
        { error: "Please provide a brief reason for your overtime." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();

    let targetBiometricId = "";
    let targetEmployeeName = "";
    let initialStatus: "pending" | "approved" = "pending";
    let multiplier = getMultiplierForOvertimeType(overtimeType);
    let reviewedBy: string | null = null;
    let reviewedAt: string | null = null;

    if (session.role === "admin" && body.biometric_id) {
      targetBiometricId = String(body.biometric_id).trim();
      const { data: empRow } = await supabaseAdmin
        .from("employees")
        .select("*")
        .eq("biometric_id", targetBiometricId)
        .maybeSingle();

      targetEmployeeName =
        String(body.employee_name || "").trim() ||
        extractEmployeeName(empRow) ||
        `Employee #${targetBiometricId}`;

      if (body.ot_multiplier != null && Number(body.ot_multiplier) > 0) {
        multiplier = Number(body.ot_multiplier);
      }
      if (body.auto_approve === true) {
        initialStatus = "approved";
        reviewedBy = session.email;
        reviewedAt = new Date().toISOString();
      }
    } else {
      if (!session.employee?.biometric_id) {
        return NextResponse.json(
          {
            error: `Employee profile not found for username "${session.username}". Ask HR to link your biometric ID.`,
          },
          { status: 404 }
        );
      }
      targetBiometricId = session.employee.biometric_id;
      targetEmployeeName = session.employee.name;
    }

    const bioIdPayload = /^\d+$/.test(targetBiometricId)
      ? Number(targetBiometricId)
      : targetBiometricId;

    const insertPayload: Record<string, unknown> = {
      biometric_id: bioIdPayload,
      employee_name: targetEmployeeName,
      overtime_date: overtimeDate,
      overtime_hours: overtimeHours,
      overtime_type: overtimeType,
      ot_multiplier: multiplier,
      reason,
      status: initialStatus,
      reviewed_by: reviewedBy,
      reviewed_at: reviewedAt,
    };

    const { data, error } = await supabaseAdmin
      .from("overtime_requests")
      .insert(insertPayload)
      .select("*")
      .single();

    if (error) {
      console.error("INSERT overtime_requests error:", error);
      if (isMissingColumnError(error)) {
        return NextResponse.json(
          {
            error:
              "Database schema needs a one-time update. Please run supabase/migrations/20261119_overtime_portal.sql in your Supabase SQL Editor.",
            code: "MIGRATION_REQUIRED",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Notify HR/Admin via Discord on new employee overtime submissions
    if (session.role === "employee") {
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
      const reviewUrl = baseUrl ? `${baseUrl}/overtime/admin` : undefined;

      await Promise.all([
        notifyDiscordNewOvertime({
          employeeName: targetEmployeeName,
          biometricId: targetBiometricId,
          department: session.employee?.department || null,
          overtimeDate,
          overtimeHours,
          overtimeType,
          otMultiplier: multiplier,
          reason,
          reviewUrl,
        }),
        notifyAdmins({
          category: "overtime",
          title: "New Overtime Request",
          body: `${targetEmployeeName} requested ${overtimeHours}h OT on ${overtimeDate}.`,
          href: "/overtime/admin",
        }),
      ]);
    }

    return NextResponse.json({ request: data }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/overtime ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to submit overtime request.",
      },
      { status: 500 }
    );
  }
}

