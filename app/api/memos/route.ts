import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  extractBiometricId,
  extractEmployeeName,
  getPortalSession,
} from "@/lib/portal-auth";
import {
  ALLOWED_MEMO_MIME_TYPES,
  MAX_MEMO_BYTES,
  suggestNextOffense,
  type EmployeeMemoSummary,
  type MemoRecord,
} from "@/lib/memo-types";
import { getManilaTodayDateString } from "@/lib/absence-types";
import { BRANDING } from "@/lib/branding";
import {
  notifyEmployee,
  notifyEmployees,
} from "@/lib/notifications/portal-notifications";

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
        { data: employees, error: empErr },
        { data: memoRows, error: memoErr },
      ] = await Promise.all([
        supabaseAdmin
          .from("employees")
          .select("*")
          .order("employee_name", { ascending: true }),
        supabaseAdmin
          .from("employee_memos")
          .select("*")
          .order("memo_date", { ascending: false })
          .order("created_at", { ascending: false }),
      ]);

      if (empErr) {
        return NextResponse.json({ error: empErr.message }, { status: 500 });
      }
      if (memoErr) {
        if (isMissingTableError(memoErr)) {
          return NextResponse.json({
            role: "admin",
            memos: [],
            employeeSummaries: [],
            counts: { total: 0, unacknowledged: 0, employeesWithMemos: 0 },
            needsMigration: true,
          });
        }
        return NextResponse.json({ error: memoErr.message }, { status: 500 });
      }

      const empById = new Map<
        string,
        {
          id: string;
          biometric_id: number;
          name: string;
          department: string | null;
        }
      >();

      ((employees || []) as Record<string, unknown>[]).forEach((emp) => {
        const id = String(emp.id ?? "");
        if (id) {
          empById.set(id, {
            id,
            biometric_id: Number(extractBiometricId(emp) || 0),
            name: extractEmployeeName(emp),
            department: (emp.department || emp.dept || null) as string | null,
          });
        }
      });

      const memos: MemoRecord[] = (
        (memoRows || []) as Record<string, unknown>[]
      ).map((row) => {
        const empInfo = empById.get(String(row.employee_id ?? ""));
        return {
          id: String(row.id),
          employee_id: String(row.employee_id),
          biometric_id:
            row.biometric_id != null
              ? Number(row.biometric_id)
              : empInfo?.biometric_id ?? null,
          employee_name: empInfo?.name || "Unknown Employee",
          department: empInfo?.department || null,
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
          acknowledged_at: (row.acknowledged_at as string) || null,
          acknowledged_typed_name:
            (row.acknowledged_typed_name as string) || null,
          acknowledged_signature_data_url:
            (row.acknowledged_signature_data_url as string) || null,
          acknowledged_ip: (row.acknowledged_ip as string) || null,
          acknowledged_user_agent:
            (row.acknowledged_user_agent as string) || null,
          created_at: String(row.created_at || ""),
        };
      });

      // Build per-employee cumulative memo summaries
      const memosByEmp = new Map<string, MemoRecord[]>();
      memos.forEach((m) => {
        const list = memosByEmp.get(m.employee_id) || [];
        list.push(m);
        memosByEmp.set(m.employee_id, list);
      });

      const employeeSummaries: EmployeeMemoSummary[] = Array.from(
        empById.values()
      ).map((emp) => {
        const list = memosByEmp.get(emp.id) || [];
        const latest = list[0] || null;
        return {
          employee_id: emp.id,
          biometric_id: emp.biometric_id,
          employee_name: emp.name,
          department: emp.department,
          total_memos: list.length,
          unacknowledged_memos: list.filter((m) => !m.acknowledged_at).length,
          latest_offense: latest ? latest.offense_level : null,
          latest_memo_date: latest ? latest.memo_date : null,
          next_offense: suggestNextOffense(list.length),
        };
      });

      employeeSummaries.sort(
        (a, b) =>
          b.total_memos - a.total_memos ||
          a.employee_name.localeCompare(b.employee_name)
      );

      return NextResponse.json({
        role: "admin",
        memos,
        employeeSummaries,
        counts: {
          total: memos.length,
          unacknowledged: memos.filter((m) => !m.acknowledged_at).length,
          employeesWithMemos: employeeSummaries.filter(
            (e) => e.total_memos > 0
          ).length,
        },
        needsMigration: false,
      });
    }

    // Employee view
    if (!session.employee?.id) {
      return NextResponse.json(
        {
          error: `No employee record found for username "${session.username}".`,
        },
        { status: 404 }
      );
    }

    const { data: memoRows, error: memoErr } = await supabaseAdmin
      .from("employee_memos")
      .select("*")
      .eq("employee_id", session.employee.id)
      .order("memo_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (memoErr) {
      if (isMissingTableError(memoErr)) {
        return NextResponse.json({
          role: "employee",
          memos: [],
          counts: { total: 0, unacknowledged: 0, latestOffense: null },
          needsMigration: true,
        });
      }
      return NextResponse.json({ error: memoErr.message }, { status: 500 });
    }

    const memos: MemoRecord[] = (
      (memoRows || []) as Record<string, unknown>[]
    ).map((row) => ({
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
      acknowledged_at: (row.acknowledged_at as string) || null,
      acknowledged_typed_name: (row.acknowledged_typed_name as string) || null,
      acknowledged_signature_data_url:
        (row.acknowledged_signature_data_url as string) || null,
      acknowledged_ip: (row.acknowledged_ip as string) || null,
      acknowledged_user_agent: (row.acknowledged_user_agent as string) || null,
      created_at: String(row.created_at || ""),
    }));

    return NextResponse.json({
      role: "employee",
      memos,
      counts: {
        total: memos.length,
        unacknowledged: memos.filter((m) => !m.acknowledged_at).length,
        latestOffense: memos[0]?.offense_level || null,
      },
      needsMigration: false,
    });
  } catch (error: unknown) {
    console.error("GET /api/memos ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load memos.",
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
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let employeeId = "";
    let title = "";
    let category = "Policy / Conduct";
    let offenseLevel = "";
    let memoDate = getManilaTodayDateString();
    let suspensionStartDate: string | null = null;
    let suspensionEndDate: string | null = null;
    let notes = "";
    let issuedBy = BRANDING.ownerName;
    let file: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      employeeId = String(formData.get("employee_id") || "").trim();
      title = String(formData.get("title") || "").trim();
      category = String(formData.get("category") || "Policy / Conduct").trim();
      offenseLevel = String(formData.get("offense_level") || "").trim();
      memoDate =
        String(formData.get("memo_date") || "").trim() ||
        getManilaTodayDateString();
      suspensionStartDate =
        String(formData.get("suspension_start_date") || "").trim() || null;
      suspensionEndDate =
        String(formData.get("suspension_end_date") || "").trim() || null;
      notes = String(formData.get("notes") || "").trim();
      issuedBy =
        String(formData.get("issued_by") || "").trim() || BRANDING.ownerName;
      const uploaded = formData.get("attachment");
      if (uploaded instanceof File && uploaded.size > 0) {
        file = uploaded;
      }
    } else {
      const body = await request.json();
      employeeId = String(body.employee_id || "").trim();
      title = String(body.title || "").trim();
      category = String(body.category || "Policy / Conduct").trim();
      offenseLevel = String(body.offense_level || "").trim();
      memoDate =
        String(body.memo_date || "").trim() || getManilaTodayDateString();
      suspensionStartDate =
        String(body.suspension_start_date || "").trim() || null;
      suspensionEndDate =
        String(body.suspension_end_date || "").trim() || null;
      notes = String(body.notes || "").trim();
      issuedBy = String(body.issued_by || "").trim() || BRANDING.ownerName;
    }

    if (!employeeId) {
      return NextResponse.json(
        { error: "Please select an employee." },
        { status: 400 }
      );
    }
    if (!title || title.length < 3) {
      return NextResponse.json(
        { error: "Please enter a memo title / subject." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();

    // Support broadcasting to "ALL" ("Everyone") as well as a single employee
    if (employeeId === "ALL") {
      const { data: allEmployees, error: allEmpErr } = await supabaseAdmin
        .from("employees")
        .select("id, biometric_id")
        .order("employee_name", { ascending: true });

      if (allEmpErr || !allEmployees || allEmployees.length === 0) {
        return NextResponse.json(
          { error: "No employees found to broadcast memo." },
          { status: 404 }
        );
      }

      let sharedAttachmentPath: string | null = null;
      if (file) {
        if (file.size > MAX_MEMO_BYTES) {
          return NextResponse.json(
            { error: "File exceeds the 10 MB size limit." },
            { status: 400 }
          );
        }
        if (
          !(ALLOWED_MEMO_MIME_TYPES as readonly string[]).includes(file.type)
        ) {
          return NextResponse.json(
            {
              error:
                "Unsupported file type. Please upload a PDF, JPEG, PNG, or WebP.",
            },
            { status: 400 }
          );
        }
        const safeName = sanitizeFilename(file.name || "memo.pdf");
        const objectPath = `broadcast/${Date.now()}-${safeName}`;
        const arrayBuffer = await file.arrayBuffer();
        const { error: uploadErr } = await supabaseAdmin.storage
          .from("memo-attachments")
          .upload(objectPath, arrayBuffer, {
            contentType: file.type,
            upsert: false,
          });
        if (uploadErr) {
          return NextResponse.json(
            { error: `Failed to upload memo document: ${uploadErr.message}` },
            { status: 500 }
          );
        }
        sharedAttachmentPath = objectPath;
      }

      const rowsToInsert = allEmployees.map((emp) => ({
        employee_id: String(emp.id),
        biometric_id:
          emp.biometric_id != null ? Number(emp.biometric_id) : null,
        title,
        category,
        offense_level: offenseLevel || "Policy Memo",
        offense_number: 1,
        memo_date: memoDate,
        notes: notes || null,
        attachment_url: sharedAttachmentPath,
        issued_by: issuedBy,
      }));

      const { data: insertedRows, error: broadcastErr } = await supabaseAdmin
        .from("employee_memos")
        .insert(rowsToInsert)
        .select("*");

      if (broadcastErr) {
        return NextResponse.json(
          { error: broadcastErr.message },
          { status: 500 }
        );
      }

      await notifyEmployees(
        allEmployees.map((emp) => String(emp.id)),
        {
          category: "memo",
          title: "New Company Memo",
          body: `${title} — please review and sign in the portal.`,
          href: "/memos",
        }
      );

      return NextResponse.json(
        { memos: insertedRows, broadcastCount: (insertedRows || []).length },
        { status: 201 }
      );
    }

    const [{ data: empRow, error: empErr }, { count: existingCount }] =
      await Promise.all([
        supabaseAdmin
          .from("employees")
          .select("id, biometric_id")
          .eq("id", employeeId)
          .maybeSingle(),
        supabaseAdmin
          .from("employee_memos")
          .select("*", { count: "exact", head: true })
          .eq("employee_id", employeeId),
      ]);

    if (empErr || !empRow) {
      return NextResponse.json(
        { error: "Selected employee not found." },
        { status: 404 }
      );
    }

    const prevCount = existingCount || 0;
    const nextNumber = prevCount + 1;
    const finalOffenseLevel = offenseLevel || suggestNextOffense(prevCount);

    let attachmentPath: string | null = null;
    if (file) {
      if (file.size > MAX_MEMO_BYTES) {
        return NextResponse.json(
          { error: "File exceeds the 10 MB size limit." },
          { status: 400 }
        );
      }
      if (
        !(ALLOWED_MEMO_MIME_TYPES as readonly string[]).includes(file.type)
      ) {
        return NextResponse.json(
          {
            error:
              "Unsupported file type. Please upload a PDF, JPEG, PNG, or WebP.",
          },
          { status: 400 }
        );
      }

      const safeName = sanitizeFilename(file.name || "memo.pdf");
      const objectPath = `${employeeId}/${Date.now()}-${safeName}`;
      const arrayBuffer = await file.arrayBuffer();

      const { error: uploadErr } = await supabaseAdmin.storage
        .from("memo-attachments")
        .upload(objectPath, arrayBuffer, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json(
          { error: `Failed to upload memo document: ${uploadErr.message}` },
          { status: 500 }
        );
      }
      attachmentPath = objectPath;
    }

    const basePayload: Record<string, unknown> = {
      employee_id: employeeId,
      biometric_id:
        empRow.biometric_id != null ? Number(empRow.biometric_id) : null,
      title,
      category,
      offense_level: finalOffenseLevel,
      offense_number: nextNumber,
      memo_date: memoDate,
      notes: notes || null,
      attachment_url: attachmentPath,
      issued_by: issuedBy,
    };

    if (suspensionStartDate) {
      basePayload.suspension_start_date = suspensionStartDate;
      basePayload.suspension_end_date = suspensionEndDate || suspensionStartDate;
    }

    const { data: inserted, error: insErr } = await supabaseAdmin
      .from("employee_memos")
      .insert(basePayload)
      .select("*")
      .single();

    if (insErr) {
      if (attachmentPath) {
        await supabaseAdmin.storage
          .from("memo-attachments")
          .remove([attachmentPath]);
      }
      if (isMissingTableError(insErr)) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261124_memos.sql in Supabase SQL Editor first.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    await notifyEmployee(employeeId, {
      category: "memo",
      title: "New Memo Issued",
      body: `${title} (${finalOffenseLevel}) — tap to review and sign.`,
      href: "/memos",
    });

    return NextResponse.json({ memo: inserted }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/memos ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to issue memo.",
      },
      { status: 500 }
    );
  }
}
