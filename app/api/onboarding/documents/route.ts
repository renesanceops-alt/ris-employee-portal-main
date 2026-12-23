import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import {
  ONBOARDING_DOC_META,
  type OnboardingDocKey,
} from "@/lib/onboarding-types";

const BUCKET = "onboarding-docs";
const MAX_BYTES = 15 * 1024 * 1024; // 15MB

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
    const { data, error } = await supabaseAdmin
      .from("onboarding_documents")
      .select("*")
      .order("doc_key", { ascending: true });

    if (error) {
      if (
        error.message.toLowerCase().includes("does not exist") ||
        error.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json({ documents: [], needsMigration: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ documents: data || [], needsMigration: false });
  } catch (error: unknown) {
    console.error("GET /api/onboarding/documents ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load onboarding documents.",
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

    const formData = await request.formData();
    const rawKey = String(formData.get("doc_key") || "")
      .trim()
      .toLowerCase();
    if (rawKey !== "nda" && rawKey !== "handbook") {
      return NextResponse.json(
        { error: "Invalid document type. Expected 'nda' or 'handbook'." },
        { status: 400 }
      );
    }
    const docKey = rawKey as OnboardingDocKey;

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Please select a PDF file to upload." },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "PDF file must be 15MB or smaller." },
        { status: 400 }
      );
    }

    const originalName = file.name || `${docKey}.pdf`;
    if (
      !originalName.toLowerCase().endsWith(".pdf") &&
      file.type !== "application/pdf"
    ) {
      return NextResponse.json(
        { error: "Only PDF files (.pdf) are supported for legal documents." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileSha256 = crypto.createHash("sha256").update(buffer).digest("hex");

    const supabaseAdmin = createAdminClient();

    // Check existing version
    const { data: existing, error: existingErr } = await supabaseAdmin
      .from("onboarding_documents")
      .select("version")
      .eq("doc_key", docKey)
      .maybeSingle();

    if (existingErr) {
      if (
        existingErr.message.toLowerCase().includes("does not exist") ||
        existingErr.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261201_onboarding_system.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: existingErr.message }, { status: 500 });
    }

    const nextVersion = Number(existing?.version || 0) + 1;
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${docKey}/v${nextVersion}-${Date.now()}-${safeName}`;

    // Ensure storage bucket exists
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    if (!buckets?.some((b) => b.id === BUCKET)) {
      await supabaseAdmin.storage.createBucket(BUCKET, {
        public: false,
        fileSizeLimit: MAX_BYTES,
      });
    }

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(filePath, buffer, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 500 });
    }

    const meta = ONBOARDING_DOC_META[docKey];
    const nowIso = new Date().toISOString();

    const { data: saved, error: upsertErr } = await supabaseAdmin
      .from("onboarding_documents")
      .upsert(
        {
          doc_key: docKey,
          title: meta.title,
          description: meta.description,
          file_path: filePath,
          file_name: originalName,
          file_sha256: fileSha256,
          version: nextVersion,
          uploaded_by: session.displayName || session.email || "Admin",
          updated_at: nowIso,
        },
        { onConflict: "doc_key" }
      )
      .select("*")
      .single();

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ document: saved });
  } catch (error: unknown) {
    console.error("POST /api/onboarding/documents ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to upload onboarding document.",
      },
      { status: 500 }
    );
  }
}
