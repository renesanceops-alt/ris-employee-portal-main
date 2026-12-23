import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractBiometricId, extractEmployeeName } from "@/lib/portal-auth";
import { getManilaTodayDateString } from "@/lib/absence-types";
import {
  ALLOWED_MEMO_MIME_TYPES,
  MAX_MEMO_BYTES,
  suggestNextOffense,
} from "@/lib/memo-types";

function verifyWebhookAuth(request: Request): boolean {
  const expectedSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) {
    // Fail closed when N8N_WEBHOOK_SECRET is not configured
    return false;
  }
  const headerSecret =
    request.headers.get("x-webhook-secret")?.trim() ||
    request.headers
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "")
      .trim();
  if (!headerSecret) return false;

  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  const actualBuf = Buffer.from(headerSecret, "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
}

async function resolveEmployee(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  params: {
    employee_id?: string | null;
    biometric_id?: string | number | null;
    username?: string | null;
    employee_name?: string | null;
  }
) {
  const { data: employees, error } = await supabaseAdmin
    .from("employees")
    .select("*");
  if (error || !employees) return null;

  const list = employees as Record<string, unknown>[];
  const empId = String(params.employee_id || "").trim();
  if (empId) {
    const byId = list.find((e) => String(e.id) === empId);
    if (byId) return byId;
  }

  const bioId = String(params.biometric_id ?? "").trim();
  if (bioId) {
    const byBio = list.find(
      (e) => extractBiometricId(e).toLowerCase() === bioId.toLowerCase()
    );
    if (byBio) return byBio;
  }

  const uname = String(params.username || "")
    .trim()
    .toLowerCase();
  if (uname) {
    const byUser = list.find(
      (e) => String(e.username || "").trim().toLowerCase() === uname
    );
    if (byUser) return byUser;
  }

  const empName = String(params.employee_name || "")
    .trim()
    .toLowerCase();
  if (empName) {
    const byExactName = list.find(
      (e) => extractEmployeeName(e).toLowerCase() === empName
    );
    if (byExactName) return byExactName;

    const byPartialName = list.find((e) =>
      extractEmployeeName(e).toLowerCase().includes(empName)
    );
    if (byPartialName) return byPartialName;
  }

  return null;
}

/**
 * GET /api/webhooks/n8n-memo?biometric_id=12&category=Tardiness
 * Allows n8n (or an AI node inside n8n) to check an employee's existing offense count
 * and prior memo history BEFORE generating the memo letter.
 */
export async function GET(request: Request) {
  try {
    if (!verifyWebhookAuth(request)) {
      return NextResponse.json(
        { error: "Unauthorized webhook request. Check x-webhook-secret." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const supabaseAdmin = createAdminClient();
    const empRow = await resolveEmployee(supabaseAdmin, {
      employee_id: searchParams.get("employee_id"),
      biometric_id: searchParams.get("biometric_id"),
      username: searchParams.get("username"),
      employee_name: searchParams.get("employee_name"),
    });

    if (!empRow) {
      return NextResponse.json(
        {
          error:
            "Employee not found. Provide biometric_id, username, employee_name, or employee_id.",
        },
        { status: 404 }
      );
    }

    const employeeId = String(empRow.id);
    const categoryQuery = (searchParams.get("category") || "")
      .trim()
      .toLowerCase();

    const { data: memos } = await supabaseAdmin
      .from("employee_memos")
      .select("*")
      .eq("employee_id", employeeId)
      .order("memo_date", { ascending: false })
      .order("created_at", { ascending: false });

    const allMemos = (memos || []) as Record<string, unknown>[];
    const categoryMemos = categoryQuery
      ? allMemos.filter((m) =>
          String(m.category || "")
            .toLowerCase()
            .includes(categoryQuery)
        )
      : allMemos;

    return NextResponse.json({
      employee: {
        id: employeeId,
        biometric_id: Number(extractBiometricId(empRow) || 0),
        employee_name: extractEmployeeName(empRow),
        username: empRow.username ? String(empRow.username) : null,
        department: empRow.department ? String(empRow.department) : null,
      },
      total_memos: allMemos.length,
      category_memos: categoryMemos.length,
      suggested_next_offense_overall: suggestNextOffense(allMemos.length),
      suggested_next_offense_in_category: suggestNextOffense(
        categoryMemos.length
      ),
      next_offense_number_overall: allMemos.length + 1,
      next_offense_number_in_category: categoryMemos.length + 1,
      prior_memos: allMemos.map((m) => ({
        id: m.id,
        title: m.title,
        category: m.category,
        offense_level: m.offense_level,
        offense_number: m.offense_number,
        memo_date: m.memo_date,
        acknowledged_at: m.acknowledged_at,
      })),
    });
  } catch (error: unknown) {
    console.error("GET /api/webhooks/n8n-memo ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to query employee offense history.",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/webhooks/n8n-memo
 * Receives a generated memo from n8n (JSON or multipart/form-data) and publishes it
 * directly to the employee's portal account.
 */
export async function POST(request: Request) {
  try {
    if (!verifyWebhookAuth(request)) {
      return NextResponse.json(
        { error: "Unauthorized webhook request. Check x-webhook-secret." },
        { status: 401 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let employeeIdInput = "";
    let biometricIdInput = "";
    let usernameInput = "";
    let employeeNameInput = "";
    let title = "";
    let category = "Policy / Conduct";
    let offenseLevel = "";
    let countByCategory = false;
    let memoDate = getManilaTodayDateString();
    let suspensionStartDate: string | null = null;
    let suspensionEndDate: string | null = null;
    let notes = "";
    let fileBuffer: ArrayBuffer | null = null;
    let fileMimeType = "application/pdf";
    let fileName = "memo.pdf";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      employeeIdInput = String(formData.get("employee_id") || "").trim();
      biometricIdInput = String(formData.get("biometric_id") || "").trim();
      usernameInput = String(formData.get("username") || "").trim();
      employeeNameInput = String(formData.get("employee_name") || "").trim();
      title = String(formData.get("title") || "").trim();
      category =
        String(formData.get("category") || "").trim() || "Policy / Conduct";
      offenseLevel = String(formData.get("offense_level") || "").trim();
      countByCategory =
        String(formData.get("count_by_category") || "").toLowerCase() ===
        "true";
      memoDate =
        String(formData.get("memo_date") || "").trim() ||
        getManilaTodayDateString();
      suspensionStartDate =
        String(formData.get("suspension_start_date") || "").trim() || null;
      suspensionEndDate =
        String(formData.get("suspension_end_date") || "").trim() || null;
      notes = String(formData.get("notes") || "").trim();

      const uploaded = formData.get("attachment") || formData.get("file");
      if (uploaded instanceof File && uploaded.size > 0) {
        fileBuffer = await uploaded.arrayBuffer();
        fileMimeType = uploaded.type || "application/pdf";
        fileName = uploaded.name || "memo.pdf";
      }
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      employeeIdInput = String(body.employee_id || "").trim();
      biometricIdInput = String(body.biometric_id ?? "").trim();
      usernameInput = String(body.username || "").trim();
      employeeNameInput = String(body.employee_name || "").trim();
      title = String(body.title || "").trim();
      category = String(body.category || "").trim() || "Policy / Conduct";
      offenseLevel = String(body.offense_level || "").trim();
      countByCategory = Boolean(body.count_by_category);
      memoDate =
        String(body.memo_date || "").trim() || getManilaTodayDateString();
      suspensionStartDate =
        String(body.suspension_start_date || "").trim() || null;
      suspensionEndDate =
        String(body.suspension_end_date || "").trim() || null;
      notes = String(body.notes || "").trim();

      if (typeof body.file_base64 === "string" && body.file_base64.trim()) {
        const cleanBase64 = body.file_base64
          .trim()
          .replace(/^data:[^;]+;base64,/, "");
        const buf = Buffer.from(cleanBase64, "base64");
        fileBuffer = buf.buffer.slice(
          buf.byteOffset,
          buf.byteOffset + buf.byteLength
        );
        fileMimeType =
          typeof body.file_mime_type === "string" && body.file_mime_type.trim()
            ? body.file_mime_type.trim()
            : "application/pdf";
        fileName =
          typeof body.file_name === "string" && body.file_name.trim()
            ? body.file_name.trim()
            : "memo.pdf";
      } else if (typeof body.file_url === "string" && body.file_url.trim()) {
        return NextResponse.json(
          {
            error:
              "Remote file_url fetching is disabled for security. Send file_base64 or multipart/form-data instead.",
          },
          { status: 400 }
        );
      }
    }

    if (!title) {
      return NextResponse.json(
        { error: "Memo title is required." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const empRow = await resolveEmployee(supabaseAdmin, {
      employee_id: employeeIdInput,
      biometric_id: biometricIdInput,
      username: usernameInput,
      employee_name: employeeNameInput,
    });

    if (!empRow) {
      return NextResponse.json(
        {
          error:
            "Matching employee not found. Pass biometric_id, username, employee_name, or employee_id.",
        },
        { status: 404 }
      );
    }

    const employeeId = String(empRow.id);

    const { data: priorMemos } = await supabaseAdmin
      .from("employee_memos")
      .select("id, category")
      .eq("employee_id", employeeId);

    const allPrior = (priorMemos || []) as Record<string, unknown>[];
    const relevantCount = countByCategory
      ? allPrior.filter(
          (m) =>
            String(m.category || "").toLowerCase() === category.toLowerCase()
        ).length
      : allPrior.length;

    const nextNumber = relevantCount + 1;
    const finalOffenseLevel =
      offenseLevel || suggestNextOffense(relevantCount);

    let attachmentPath: string | null = null;
    if (fileBuffer) {
      if (fileBuffer.byteLength > MAX_MEMO_BYTES) {
        return NextResponse.json(
          { error: "Attachment exceeds 10 MB limit." },
          { status: 400 }
        );
      }
      const normalizedMime = (
        ALLOWED_MEMO_MIME_TYPES as readonly string[]
      ).includes(fileMimeType)
        ? fileMimeType
        : "application/pdf";

      const safeName = sanitizeFilename(fileName);
      const objectPath = `${employeeId}/${Date.now()}-${safeName}`;
      const { error: uploadErr } = await supabaseAdmin.storage
        .from("memo-attachments")
        .upload(objectPath, fileBuffer, {
          contentType: normalizedMime,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json(
          { error: `Failed to store memo attachment: ${uploadErr.message}` },
          { status: 500 }
        );
      }
      attachmentPath = objectPath;
    }

    const payload: Record<string, unknown> = {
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
      issued_by: "n8n-automation",
    };

    if (suspensionStartDate) {
      payload.suspension_start_date = suspensionStartDate;
      payload.suspension_end_date = suspensionEndDate || suspensionStartDate;
    }

    let { data: inserted, error: insErr } = await supabaseAdmin
      .from("employee_memos")
      .insert(payload)
      .select("*")
      .single();

    if (
      insErr &&
      String(insErr.message || "").toLowerCase().includes("suspension_")
    ) {
      delete payload.suspension_start_date;
      delete payload.suspension_end_date;
      const retry = await supabaseAdmin
        .from("employee_memos")
        .insert(payload)
        .select("*")
        .single();
      inserted = retry.data;
      insErr = retry.error;
    }

    if (insErr) {
      if (attachmentPath) {
        await supabaseAdmin.storage
          .from("memo-attachments")
          .remove([attachmentPath]);
      }
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        ok: true,
        memo: inserted,
        employee: {
          id: employeeId,
          biometric_id: Number(extractBiometricId(empRow) || 0),
          employee_name: extractEmployeeName(empRow),
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error("POST /api/webhooks/n8n-memo ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to process n8n memo webhook.",
      },
      { status: 500 }
    );
  }
}
