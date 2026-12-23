import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractEmployeeName, getPortalSession } from "@/lib/portal-auth";
import {
  ONBOARDING_DOC_META,
  ONBOARDING_OWNER_NAME,
  formatPhDateTime,
  type OnboardingSnapshotItem,
} from "@/lib/onboarding-types";
import { BRANDING, IS_DEMO_MODE } from "@/lib/branding";

const BUCKET = "onboarding-docs";

/** Sanitize strings to WinAnsi-safe ASCII for pdf-lib StandardFonts */
function safePdfText(input: string): string {
  return String(input || "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022|\u00B7/g, "-")
    .replace(/\u20B1/g, "PHP ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const clean = safePdfText(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Handle very long unbroken tokens (like SHA-256 hashes)
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = "";
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const supabaseAdmin = createAdminClient();

    const { data: sig, error: sigErr } = await supabaseAdmin
      .from("employee_onboarding_signatures")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (sigErr) {
      return NextResponse.json({ error: sigErr.message }, { status: 500 });
    }
    if (!sig) {
      return NextResponse.json(
        { error: "Signed record not found." },
        { status: 404 }
      );
    }

    if (
      session.role !== "admin" &&
      String(sig.employee_id) !== session.employee?.id
    ) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { data: empRow } = await supabaseAdmin
      .from("employees")
      .select("*")
      .eq("id", sig.employee_id)
      .maybeSingle();

    const empName = empRow
      ? extractEmployeeName(empRow as Record<string, unknown>)
      : String(sig.typed_name || "Employee");
    const empBioId =
      empRow && (empRow as Record<string, unknown>).biometric_id != null
        ? Number((empRow as Record<string, unknown>).biometric_id)
        : null;
    const empDept =
      empRow && (empRow as Record<string, unknown>).department
        ? String((empRow as Record<string, unknown>).department)
        : null;

    const kind = String(sig.kind || "ppe_receipt");
    const isLegalDoc = kind === "nda" || kind === "handbook";

    // 1. Load source PDF (if NDA or Handbook), else create fresh PDF
    let pdfDoc: PDFDocument | null = null;
    if (isLegalDoc) {
      let sourcePath: string | null = null;
      const { data: currentDoc } = await supabaseAdmin
        .from("onboarding_documents")
        .select("file_path, version, file_sha256")
        .eq("doc_key", kind)
        .maybeSingle();

      if (
        currentDoc?.file_path &&
        (Number(currentDoc.version) === Number(sig.document_version) ||
          (sig.document_file_sha256 &&
            currentDoc.file_sha256 === sig.document_file_sha256))
      ) {
        sourcePath = String(currentDoc.file_path);
      } else {
        // Fallback: look up matching version file in storage folder
        const { data: files } = await supabaseAdmin.storage
          .from(BUCKET)
          .list(kind, { limit: 100 });
        const prefix = `v${Number(sig.document_version || 1)}-`;
        const matched = (files || []).find((f) => f.name.startsWith(prefix));
        if (matched) {
          sourcePath = `${kind}/${matched.name}`;
        } else if (currentDoc?.file_path) {
          sourcePath = String(currentDoc.file_path);
        }
      }

      if (sourcePath) {
        const { data: blob } = await supabaseAdmin.storage
          .from(BUCKET)
          .download(sourcePath);
        if (blob) {
          try {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
          } catch (loadErr) {
            console.warn("Could not load source PDF, falling back to certificate-only:", loadErr);
          }
        }
      }
    }

    if (!pdfDoc) {
      pdfDoc = await PDFDocument.create();
    }

    // 2. Append Official Bright Rooster Signed Certificate Page (US Letter 612 x 792)
    const page = pdfDoc.addPage([612, 792]);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

    const marginX = 48;
    const contentWidth = 612 - marginX * 2;
    const redBrand = rgb(0.545, 0.067, 0.067); // #8B1111
    const slate900 = rgb(0.06, 0.09, 0.16);
    const slate600 = rgb(0.28, 0.33, 0.41);
    const slate400 = rgb(0.58, 0.64, 0.72);
    const borderGray = rgb(0.85, 0.88, 0.91);
    const bgLight = rgb(0.97, 0.98, 0.99);
    const emerald = rgb(0.02, 0.59, 0.41);

    let y = 746;

    // Logo + Company Header
    let textStartX = marginX;
    try {
      const logoPath = path.join(
        process.cwd(),
        "public",
        "bright-rooster-logo.jpg"
      );
      const logoBytes = await fs.readFile(logoPath);
      const logoImg = await pdfDoc.embedJpg(logoBytes);
      page.drawImage(logoImg, {
        x: marginX,
        y: y - 42,
        width: 48,
        height: 48,
      });
      textStartX = marginX + 58;
    } catch {
      // Optional logo fallback
    }

    page.drawText("BRIGHT ROOSTER", {
      x: textStartX,
      y: y - 14,
      size: 16,
      font: fontBold,
      color: redBrand,
    });
    page.drawText("CONSUMER GOODS & TRADING", {
      x: textStartX,
      y: y - 30,
      size: 9.5,
      font: fontBold,
      color: slate900,
    });

    const rightLines = [
      "Head Office & Distribution",
      "457 Sampaguita St. Maribel Subd. Brgy. Canlalay",
      "Binan, Laguna, Philippines, 4024",
      "Email: renesanceops@gmail.com",
      "Web: renesancetech.com",
    ];
    let rightY = y - 2;
    rightLines.forEach((line, idx) => {
      const f = idx === 0 ? fontBold : fontRegular;
      const w = f.widthOfTextAtSize(line, 7.5);
      page.drawText(line, {
        x: 612 - marginX - w,
        y: rightY,
        size: 7.5,
        font: f,
        color: idx === 0 ? slate900 : slate600,
      });
      rightY -= 10;
    });

    // Red horizontal rule
    y -= 56;
    page.drawRectangle({
      x: marginX,
      y,
      width: contentWidth,
      height: 3.5,
      color: redBrand,
    });

    // Title
    y -= 24;
    page.drawText("ELECTRONIC ACKNOWLEDGMENT CERTIFICATE", {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: redBrand,
    });

    const docTitle =
      kind === "nda"
        ? ONBOARDING_DOC_META.nda.title
        : kind === "handbook"
          ? ONBOARDING_DOC_META.handbook.title
          : "PPE & Shop Orientation Acknowledgment Receipt";

    // Metadata rows
    y -= 20;
    const metaRows: Array<[string, string]> = [
      ["DOCUMENT:", docTitle],
      [
        "EMPLOYEE:",
        `${empName}${empBioId ? ` (ID #${empBioId})` : ""}${empDept ? ` - ${empDept}` : ""}`,
      ],
      [
        "ISSUED BY:",
        `${String(sig.owner_name || ONBOARDING_OWNER_NAME)} - Owner`,
      ],
      ["SIGNED DATE:", `${formatPhDateTime(String(sig.signed_at))} (PHT)`],
    ];
    if (isLegalDoc && sig.document_file_name) {
      metaRows.push([
        "SOURCE FILE:",
        `${String(sig.document_file_name)} (v${Number(sig.document_version || 1)})`,
      ]);
    }

    for (const [label, val] of metaRows) {
      page.drawText(label, {
        x: marginX,
        y,
        size: 8.5,
        font: fontBold,
        color: slate600,
      });
      const valLines = wrapText(val, fontBold, 8.5, contentWidth - 95);
      valLines.forEach((vl, i) => {
        page.drawText(vl, {
          x: marginX + 95,
          y: y - i * 12,
          size: 8.5,
          font: i === 0 ? fontBold : fontRegular,
          color: slate900,
        });
      });
      y -= Math.max(1, valLines.length) * 12 + 4;
    }

    // Divider
    y -= 6;
    page.drawLine({
      start: { x: marginX, y },
      end: { x: 612 - marginX, y },
      thickness: 0.75,
      color: borderGray,
    });

    // Acknowledged Items Section
    y -= 20;
    page.drawText("ACKNOWLEDGED ITEMS & ATTESTATION", {
      x: marginX,
      y,
      size: 8.5,
      font: fontBold,
      color: slate600,
    });
    y -= 14;

    const snapshotItems: OnboardingSnapshotItem[] = Array.isArray(
      sig.items_snapshot
    )
      ? (sig.items_snapshot as OnboardingSnapshotItem[])
      : [];

    for (const item of snapshotItems) {
      const descLines = item.description
        ? wrapText(item.description, fontRegular, 8.5, contentWidth - 28)
        : [];
      const noteLines = item.note
        ? wrapText(`Note: ${item.note}`, fontBold, 8, contentWidth - 28)
        : [];
      const boxHeight =
        24 + descLines.length * 11 + (noteLines.length > 0 ? noteLines.length * 11 + 3 : 0);

      page.drawRectangle({
        x: marginX,
        y: y - boxHeight + 10,
        width: contentWidth,
        height: boxHeight,
        color: bgLight,
        borderColor: borderGray,
        borderWidth: 0.75,
      });

      page.drawText("[X]", {
        x: marginX + 10,
        y: y - 4,
        size: 8.5,
        font: fontBold,
        color: emerald,
      });
      page.drawText(safePdfText(item.label), {
        x: marginX + 28,
        y: y - 4,
        size: 9.5,
        font: fontBold,
        color: slate900,
      });

      let innerY = y - 16;
      for (const dl of descLines) {
        page.drawText(dl, {
          x: marginX + 28,
          y: innerY,
          size: 8.5,
          font: fontRegular,
          color: slate600,
        });
        innerY -= 11;
      }
      if (noteLines.length > 0) {
        innerY -= 2;
        for (const nl of noteLines) {
          page.drawText(nl, {
            x: marginX + 28,
            y: innerY,
            size: 8,
            font: fontBold,
            color: rgb(0.11, 0.31, 0.85),
          });
          innerY -= 11;
        }
      }

      y -= boxHeight + 8;
    }

    // Signatures Section (pinned comfortably above audit box)
    const sigSectionTop = Math.min(y - 12, 315);
    const colWidth = (contentWidth - 28) / 2;
    const rightColX = marginX + colWidth + 28;

    page.drawText("EMPLOYEE ELECTRONIC SIGNATURE", {
      x: marginX,
      y: sigSectionTop,
      size: 8,
      font: fontBold,
      color: slate600,
    });
    page.drawText("COMPANY REPRESENTATIVE", {
      x: rightColX,
      y: sigSectionTop,
      size: 8,
      font: fontBold,
      color: slate600,
    });

    // Signature box on left
    const sigBoxY = sigSectionTop - 86;
    page.drawRectangle({
      x: marginX,
      y: sigBoxY,
      width: colWidth,
      height: 76,
      color: rgb(1, 1, 1),
      borderColor: borderGray,
      borderWidth: 0.75,
    });

    const sigDataUrl = String(sig.signature_data_url || "");
    if (sigDataUrl.startsWith("data:image/png;base64,")) {
      try {
        const b64 = sigDataUrl.slice("data:image/png;base64,".length);
        const pngBytes = Buffer.from(b64, "base64");
        const pngImg = await pdfDoc.embedPng(pngBytes);
        const maxW = colWidth - 16;
        const maxH = 64;
        const scale = Math.min(maxW / pngImg.width, maxH / pngImg.height, 1);
        const drawW = pngImg.width * scale;
        const drawH = pngImg.height * scale;
        page.drawImage(pngImg, {
          x: marginX + (colWidth - drawW) / 2,
          y: sigBoxY + (76 - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      } catch {
        // Ignore malformed signature image
      }
    }

    // Company Representative signature box on right (Mikhaela Pachico e-signature)
    page.drawRectangle({
      x: rightColX,
      y: sigBoxY,
      width: colWidth,
      height: 76,
      color: rgb(1, 1, 1),
      borderColor: borderGray,
      borderWidth: 0.75,
    });

    let drewOwnerSig = false;
    if (!IS_DEMO_MODE) {
      try {
        const ownerSigPath = path.join(
          process.cwd(),
          "public",
          "mikhaela-pachico-esign.jpg"
        );
        const ownerSigBytes = await fs.readFile(ownerSigPath);
        const ownerSigImg = await pdfDoc.embedJpg(ownerSigBytes);
        const maxW = colWidth - 20;
        const maxH = 60;
        const scale = Math.min(
          maxW / ownerSigImg.width,
          maxH / ownerSigImg.height,
          1
        );
        const drawW = ownerSigImg.width * scale;
        const drawH = ownerSigImg.height * scale;
        page.drawImage(ownerSigImg, {
          x: rightColX + (colWidth - drawW) / 2,
          y: sigBoxY + (76 - drawH) / 2,
          width: drawW,
          height: drawH,
        });
        drewOwnerSig = true;
      } catch {
        // Fallback below if signature asset is unavailable
      }
    }

    if (!drewOwnerSig) {
      page.drawText(`Verified via ${BRANDING.portalName}`, {
        x: rightColX + 12,
        y: sigBoxY + 34,
        size: 9,
        font: fontRegular,
        color: slate400,
      });
    }

    // Signature lines + names
    const lineY = sigBoxY - 12;
    page.drawLine({
      start: { x: marginX, y: lineY },
      end: { x: marginX + colWidth, y: lineY },
      thickness: 0.75,
      color: slate400,
    });
    page.drawLine({
      start: { x: rightColX, y: lineY },
      end: { x: rightColX + colWidth, y: lineY },
      thickness: 0.75,
      color: slate400,
    });

    page.drawText(safePdfText(String(sig.typed_name || empName)), {
      x: marginX,
      y: lineY - 14,
      size: 10,
      font: fontBold,
      color: slate900,
    });
    page.drawText(`Signed ${safePdfText(formatPhDateTime(String(sig.signed_at)))}`, {
      x: marginX,
      y: lineY - 26,
      size: 7.5,
      font: fontRegular,
      color: slate600,
    });

    page.drawText(safePdfText(String(sig.owner_name || ONBOARDING_OWNER_NAME)), {
      x: rightColX,
      y: lineY - 14,
      size: 10,
      font: fontBold,
      color: slate900,
    });
    page.drawText("Owner - Bright Rooster Consumer Goods & Trading", {
      x: rightColX,
      y: lineY - 26,
      size: 7.5,
      font: fontRegular,
      color: slate600,
    });

    // Tamper-Evident Legal Audit Trail Box at bottom
    const auditBoxY = 52;
    const auditBoxH = 104;
    page.drawRectangle({
      x: marginX,
      y: auditBoxY,
      width: contentWidth,
      height: auditBoxH,
      color: bgLight,
      borderColor: borderGray,
      borderWidth: 0.75,
    });

    let auditY = auditBoxY + auditBoxH - 16;
    page.drawText(
      "TAMPER-EVIDENT AUDIT TRAIL (RA 8792 COMPLIANT E-SIGNATURE RECORD)",
      {
        x: marginX + 12,
        y: auditY,
        size: 7.5,
        font: fontBold,
        color: slate900,
      }
    );
    auditY -= 14;

    const auditLines = [
      `Record ID: ${String(sig.id)}`,
      `UTC Timestamp: ${String(sig.signed_at)} | Signer IP: ${String(sig.signer_ip || "unknown")}`,
      ...(sig.document_file_sha256
        ? [`Source PDF SHA-256: ${String(sig.document_file_sha256)}`]
        : []),
      `Certificate SHA-256: ${String(sig.content_sha256)}`,
    ];

    for (const al of auditLines) {
      const wrapped = wrapText(al, fontMono, 7, contentWidth - 24);
      for (const wl of wrapped) {
        page.drawText(wl, {
          x: marginX + 12,
          y: auditY,
          size: 7,
          font: fontMono,
          color: slate600,
        });
        auditY -= 11;
      }
    }

    const mergedBytes = await pdfDoc.save();
    const safeEmpSlug = safePdfText(empName).replace(/[^a-zA-Z0-9]+/g, "_");
    const kindPrefix =
      kind === "nda"
        ? "NDA_Signed"
        : kind === "handbook"
          ? "RIS_Handbook_Signed"
          : "PPE_Orientation_Receipt";
    const fileName = `${kindPrefix}_${safeEmpSlug}.pdf`;

    const url = new URL(request.url);
    const disposition = url.searchParams.get("view") === "1" ? "inline" : "attachment";

    return new NextResponse(Buffer.from(mergedBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    console.error("GET /api/onboarding/signatures/[id]/pdf ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate signed PDF.",
      },
      { status: 500 }
    );
  }
}
