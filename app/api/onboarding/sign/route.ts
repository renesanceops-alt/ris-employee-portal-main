import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import {
  ONBOARDING_DOC_META,
  ONBOARDING_OWNER_NAME,
  type OnboardingSignatureKind,
  type OnboardingSnapshotItem,
} from "@/lib/onboarding-types";

function extractClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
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
    if (session.role !== "employee" || !session.employee?.id) {
      return NextResponse.json(
        { error: "Only logged-in employees can submit onboarding sign-offs." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const rawKind = String(body.kind || "").trim().toLowerCase();
    if (
      rawKind !== "nda" &&
      rawKind !== "handbook" &&
      rawKind !== "ppe_receipt"
    ) {
      return NextResponse.json(
        { error: "Invalid onboarding sign-off type." },
        { status: 400 }
      );
    }
    const kind = rawKind as OnboardingSignatureKind;

    const typedName = String(body.typed_name || "").trim();
    const signatureDataUrl = String(body.signature_data_url || "").trim();
    const confirmed = body.confirmed === true;

    if (!confirmed) {
      return NextResponse.json(
        { error: "Please check the confirmation box before signing." },
        { status: 400 }
      );
    }
    if (typedName.length < 2) {
      return NextResponse.json(
        { error: "Please type your full name." },
        { status: 400 }
      );
    }
    if (
      !signatureDataUrl.startsWith("data:image/png;base64,") ||
      signatureDataUrl.length < 200 ||
      signatureDataUrl.length > 500_000
    ) {
      return NextResponse.json(
        { error: "Please draw your signature in the signature box." },
        { status: 400 }
      );
    }

    const employeeId = session.employee.id;
    const supabaseAdmin = createAdminClient();
    const signedAt = new Date().toISOString();
    const signerIp = extractClientIp(request);
    const signerUserAgent = (request.headers.get("user-agent") || "").slice(
      0,
      400
    );

    let documentVersion: number | null = null;
    let documentFileName: string | null = null;
    let documentFileSha256: string | null = null;
    let itemsSnapshot: OnboardingSnapshotItem[] = [];

    if (kind === "nda" || kind === "handbook") {
      const { data: doc, error: docErr } = await supabaseAdmin
        .from("onboarding_documents")
        .select("*")
        .eq("doc_key", kind)
        .maybeSingle();

      if (docErr) {
        return NextResponse.json({ error: docErr.message }, { status: 500 });
      }
      if (!doc) {
        return NextResponse.json(
          { error: "This onboarding document is not currently active." },
          { status: 404 }
        );
      }

      documentVersion = Number(doc.version || 1);
      documentFileName = String(doc.file_name || `${kind}.pdf`);
      documentFileSha256 = String(doc.file_sha256 || "");
      const meta = ONBOARDING_DOC_META[kind];
      itemsSnapshot = [
        {
          key: kind,
          label: meta.title,
          description: meta.attestation,
          note: `Document v${documentVersion} (${documentFileName})`,
        },
      ];
    } else {
      const { data: checklist, error: checkErr } = await supabaseAdmin
        .from("employee_onboarding_checklist")
        .select("confirmation_requested_at, confirmation_requested_items")
        .eq("employee_id", employeeId)
        .maybeSingle();

      if (checkErr) {
        return NextResponse.json({ error: checkErr.message }, { status: 500 });
      }
      const reqItems = Array.isArray(checklist?.confirmation_requested_items)
        ? (checklist.confirmation_requested_items as OnboardingSnapshotItem[])
        : [];
      if (!checklist?.confirmation_requested_at || reqItems.length === 0) {
        return NextResponse.json(
          { error: "No pending PPE / Orientation confirmation found." },
          { status: 400 }
        );
      }
      itemsSnapshot = reqItems;
    }

    const canonicalPayload = JSON.stringify({
      employee_id: employeeId,
      kind,
      document_version: documentVersion,
      document_file_sha256: documentFileSha256,
      items_snapshot: itemsSnapshot,
      typed_name: typedName,
      owner_name: ONBOARDING_OWNER_NAME,
      signed_at: signedAt,
    });
    const contentSha256 = crypto
      .createHash("sha256")
      .update(canonicalPayload)
      .digest("hex");

    const { data: savedSig, error: insertErr } = await supabaseAdmin
      .from("employee_onboarding_signatures")
      .insert({
        employee_id: employeeId,
        kind,
        document_version: documentVersion,
        document_file_name: documentFileName,
        document_file_sha256: documentFileSha256,
        items_snapshot: itemsSnapshot,
        typed_name: typedName,
        signature_data_url: signatureDataUrl,
        owner_name: ONBOARDING_OWNER_NAME,
        signed_at: signedAt,
        signer_ip: signerIp,
        signer_user_agent: signerUserAgent,
        content_sha256: contentSha256,
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    if (kind === "ppe_receipt") {
      await supabaseAdmin
        .from("employee_onboarding_checklist")
        .update({
          confirmation_requested_at: null,
          confirmation_requested_items: [],
          updated_at: signedAt,
        })
        .eq("employee_id", employeeId);
    }

    return NextResponse.json({
      signature: {
        ...savedSig,
        employee_name: session.employee.name || session.displayName,
        biometric_id: session.employee.biometric_id
          ? Number(session.employee.biometric_id)
          : null,
        department: session.employee.department || null,
      },
    });
  } catch (error: unknown) {
    console.error("POST /api/onboarding/sign ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to submit onboarding signature.",
      },
      { status: 500 }
    );
  }
}
