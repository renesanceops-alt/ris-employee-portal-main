import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

const BUCKET = "onboarding-docs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ docKey: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const { docKey } = await context.params;
    const normalized = String(docKey || "").trim().toLowerCase();
    if (normalized !== "nda" && normalized !== "handbook") {
      return NextResponse.json({ error: "Invalid document." }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();
    const { data: doc, error } = await supabaseAdmin
      .from("onboarding_documents")
      .select("*")
      .eq("doc_key", normalized)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!doc || !doc.file_path) {
      return NextResponse.json(
        { error: "Document has not been uploaded yet." },
        { status: 404 }
      );
    }

    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUrl(String(doc.file_path), 600);

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json(
        { error: signErr?.message || "Failed to generate document link." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      url: signed.signedUrl,
      fileName: String(doc.file_name || `${normalized}.pdf`),
      version: Number(doc.version || 1),
      fileSha256: String(doc.file_sha256 || ""),
    });
  } catch (error: unknown) {
    console.error("GET /api/onboarding/documents/[docKey]/file ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load document.",
      },
      { status: 500 }
    );
  }
}
