import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal-auth";
import type { MemoPurpose } from "@/lib/memo-types";
import { BRANDING } from "@/lib/branding";

export interface GenerateMemoDraftRequest {
  recipientName: string;
  purpose: MemoPurpose;
  memoDate: string;
  issuedBy?: string;
  // Branch 1: Disciplinary Action
  bypassPenaltyCalculator?: boolean;
  manualReason?: string;
  ruleViolated?: string;
  incidentDate?: string;
  incidentRemarks?: string;
  previousInfractions?: string;
  offenseOrdinal?: string; // e.g. "1st Offense"
  penaltyText?: string; // e.g. "Written Reprimand", "1-Day Suspension"
  disciplinaryAction?: string; // "Written Warning" | "Suspension" | "Final Warning" | "Termination"
  suspensionStartDate?: string;
  suspensionEndDate?: string;
  // Branch 2: Policy Update
  policyName?: string;
  policyEffectiveDate?: string;
  policyWhatIsChanging?: string;
  policyWhy?: string;
  policyActionRequired?: string;
  // Branch 3: Process Change
  processName?: string;
  processEffectiveDate?: string;
  processSteps?: string;
  processBenefits?: string;
  processTools?: string;
  processContact?: string;
  // Branch 4: Policy Reminder
  reminderTopic?: string;
  reminderDetails?: string;
}

function buildFallbackTaglishDraft(req: GenerateMemoDraftRequest): {
  subject: string;
  body: string;
} {
  const recipient = req.recipientName || "All Employees";

  if (req.purpose === "Disciplinary Action" && req.bypassPenaltyCalculator) {
    const reasonText = (req.manualReason || "").trim();
    const hasSuspension = Boolean(req.suspensionStartDate);
    const subject = hasSuspension
      ? "SUSPENSION MEMORANDUM"
      : "DISCIPLINARY NOTICE";

    const lines: string[] = [];
    lines.push(`Dear ${recipient},`);
    lines.push("");
    lines.push(
      `Ang memorandum na ito ay opisyal na abiso mula sa management kaugnay ng iyong work/conduct record.`
    );

    if (reasonText) {
      lines.push("");
      lines.push(`Detalye / Dahilan:\n${reasonText}`);
    }

    if (hasSuspension) {
      const suspSpan =
        req.suspensionStartDate && req.suspensionEndDate
          ? `simula ${req.suspensionStartDate} at ang iyong balik sa trabaho (Return to Work) ay sa ${req.suspensionEndDate}`
          : `simula ${req.suspensionStartDate}`;
      lines.push("");
      lines.push(
        `Bilang kaukulang aksyon ng management, ikaw ay pinapatawan ng suspension without pay ${suspSpan}.`
      );
    } else {
      lines.push("");
      lines.push(
        `Inaasahan ng management na agad mong itatama ang bagay na ito at susundin nang maayos ang mga patakaran ng kumpanya.`
      );
    }

    lines.push("");
    lines.push(
      `Mangyaring basahin at i-acknowledge ang memorandum na ito sa ating RIS Portal bilang patunay na natanggap at naintindihan mo ang nilalaman nito.`
    );

    return { subject, body: lines.join("\n") };
  }

  if (req.purpose === "Disciplinary Action") {
    const rule = req.ruleViolated || "Company Policy Violation";
    const offense = req.offenseOrdinal || "1st Offense";
    const penalty = req.penaltyText || req.disciplinaryAction || "Written Warning";
    const subject = `DISCIPLINARY MEMORANDUM: ${rule} (${offense}: ${penalty})`;

    const lines: string[] = [];
    lines.push(`Dear ${recipient},`);
    lines.push("");
    lines.push(
      `Ang memorandum na ito ay opisyal na abiso tungkol sa iyong paglabag sa ating Company Code of Conduct, partikular sa: ${rule}.`
    );

    if (req.incidentDate || req.incidentRemarks) {
      const datePart = req.incidentDate ? `Noong ${req.incidentDate}, naitala` : "Naitala";
      const remarksPart = req.incidentRemarks
        ? `: ${req.incidentRemarks.trim()}`
        : " ang nasabing insidente sa iyong attendance/work record.";
      lines.push("");
      lines.push(`${datePart} ng management ang sumusunod na detalye${remarksPart}`);
    }

    if (req.previousInfractions && req.previousInfractions.trim()) {
      lines.push("");
      lines.push(
        `Base sa ating HR records, mayroon ka nang naunang tala kaugnay nito (${req.previousInfractions.trim()}). Dahil dito, ito ay itinuturing na iyong ${offense}.`
      );
    } else {
      lines.push("");
      lines.push(
        `Base sa ating Company Handbook, ang paglabag na ito ay nakatala bilang iyong ${offense}.`
      );
    }

    if (
      penalty.toLowerCase().includes("suspension") ||
      req.disciplinaryAction === "Suspension"
    ) {
      const suspSpan =
        req.suspensionStartDate && req.suspensionEndDate
          ? `simula ${req.suspensionStartDate} at ang iyong balik sa trabaho (Return to Work) ay sa ${req.suspensionEndDate}`
          : req.suspensionStartDate
            ? `simula ${req.suspensionStartDate}`
            : "ayon sa itinakdang petsa ng management";
      lines.push("");
      lines.push(
        `Bilang kaukulang disciplinary action (${penalty}), ikaw ay pinapatawan ng suspension without pay ${suspSpan}.`
      );
    } else if (
      penalty.toLowerCase().includes("dismissal") ||
      req.disciplinaryAction === "Termination"
    ) {
      lines.push("");
      lines.push(
        `Alinsunod sa ating Company Code of Conduct, ang parusa para sa ${offense} ng paglabag na ito ay ${penalty}.`
      );
    } else {
      lines.push("");
      lines.push(
        `Bilang kaukulang aksyon, ikaw ay binibigyan ng ${penalty}. Inaasahan ng management na agad mong itatama ang bagay na ito.`
      );
    }

    lines.push("");
    lines.push(
      `Paalala na ang anumang susunod pang paglabag sa ating mga patakaran ay maaaring magresulta sa mas mabigat na parusa, kabilang ang suspension o tuluyang pagkakatanggal sa trabaho (Dismissal).`
    );
    lines.push("");
    lines.push(
      `Mangyaring basahin at i-acknowledge ang memorandum na ito sa ating RIS Portal bilang patunay na natanggap at naintindihan mo ang nilalaman nito.`
    );

    return { subject, body: lines.join("\n") };
  }

  if (req.purpose === "Policy Update") {
    const policy = req.policyName || "Company Policy Update";
    const subject = `POLICY UPDATE: ${policy}`;
    const lines: string[] = [];
    lines.push(`Dear ${recipient},`);
    lines.push("");
    lines.push(
      `Nais naming ipagbigay-alam sa lahat ang opisyal na update sa ating patakaran tungkol sa "${policy}", na magiging epektibo simula ${req.policyEffectiveDate || "agad-agad"}.`
    );
    if (req.policyWhatIsChanging) {
      lines.push("");
      lines.push(`Mga Pagbabago (What is Changing):\n${req.policyWhatIsChanging.trim()}`);
    }
    if (req.policyWhy) {
      lines.push("");
      lines.push(`Layunin ng Update (Reason for Change):\n${req.policyWhy.trim()}`);
    }
    if (req.policyActionRequired) {
      lines.push("");
      lines.push(
        `Inaasahang Hakbang mula sa Empleyado (Action Required):\n${req.policyActionRequired.trim()}`
      );
    }
    lines.push("");
    lines.push(
      `Inaasahan ang mahigpit na pagsunod at kooperasyon ng bawat isa. Paki-acknowledge ang memo na ito sa ating portal.`
    );
    return { subject, body: lines.join("\n") };
  }

  if (req.purpose === "Process Change") {
    const proc = req.processName || "Workflow / Process Change";
    const subject = `PROCESS CHANGE: ${proc}`;
    const lines: string[] = [];
    lines.push(`Dear ${recipient},`);
    lines.push("");
    lines.push(
      `Para sa mas maayos na operasyon, ipatutupad natin ang pagbabago sa proseso ng "${proc}" simula ${req.processEffectiveDate || "ngayong araw"}.`
    );
    if (req.processSteps) {
      lines.push("");
      lines.push(`Bagong Proseso (New Process Steps):\n${req.processSteps.trim()}`);
    }
    if (req.processBenefits) {
      lines.push("");
      lines.push(`Benepisyo ng Pagbabago:\n${req.processBenefits.trim()}`);
    }
    if (req.processTools) {
      lines.push("");
      lines.push(`Mga Gagamiting Tools / Forms:\n${req.processTools.trim()}`);
    }
    if (req.processContact) {
      lines.push("");
      lines.push(
        `Kung may katanungan o kailangan ng tulong, maaaring makipag-ugnayan kay: ${req.processContact.trim()}.`
      );
    }
    lines.push("");
    lines.push(
      `Maraming salamat sa inyong kooperasyon. Mangyaring i-acknowledge ang memo na ito sa ating portal.`
    );
    return { subject, body: lines.join("\n") };
  }

  // Policy Reminder
  const topic = req.reminderTopic || "Company Policy & Workplace Standards";
  const subject = `POLICY REMINDER: ${topic}`;
  const lines: string[] = [];
  lines.push(`Dear ${recipient},`);
  lines.push("");
  lines.push(
    `Ito ay isang opisyal na paalala (Policy Reminder) para sa lahat tungkol sa ating patakaran sa: ${topic}.`
  );
  if (req.reminderDetails && req.reminderDetails.trim()) {
    lines.push("");
    lines.push(req.reminderDetails.trim());
  } else {
    lines.push("");
    lines.push(
      `Inaasahan ng management na patuloy nating susundin ang mga alituntunin ng kumpanya upang mapanatili ang disiplina, kaligtasan, at maayos na takbo ng ating trabaho araw-araw.`
    );
  }
  lines.push("");
  lines.push(
    `Ang hindi pagsunod sa ating mga patakaran ay maaaring mapatawan ng kaukulang disciplinary action. Paki-acknowledge ang memo na ito sa ating portal.`
  );
  return { subject, body: lines.join("\n") };
}

export async function POST(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as GenerateMemoDraftRequest;
    const fallback = buildFallbackTaglishDraft(body);

    const apiKey =
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json({
        subject: fallback.subject,
        body: fallback.body,
        usedAi: false,
      });
    }

    const issuerLabel = (body.issuedBy || BRANDING.ownerName).trim();

    const prompt = `You are writing an official company memorandum for "${BRANDING.companyFullName}".
Write ONLY the memo body paragraphs in a natural, clear, straightforward combination of Tagalog and English (Taglish) commonly used in Philippine workplace HR memos.
Do NOT include the TO/FROM/DATE/SUBJECT header lines and do NOT include the closing signature block ("${issuerLabel}, Owner") in the body, because the official letterhead template already renders the header and issuer block automatically.

Start with: "Dear ${body.recipientName || "Team"},"
Keep it direct, firm, professional, and easy for shop/production staff to understand (3 to 5 short paragraphs).

Memo Details:
- Primary Purpose: ${body.purpose}
- Memo Date: ${body.memoDate}
${
  body.purpose === "Disciplinary Action" && body.bypassPenaltyCalculator
    ? `- Manual Override Mode: Do NOT cite any handbook rule code or repeat-offense count.
- Reason / Details: ${body.manualReason || "N/A"}
- Suspension Start Date (if applicable): ${body.suspensionStartDate || "N/A"}
- Return to Work / End of Suspension Date (if applicable): ${body.suspensionEndDate || "N/A"}`
    : body.purpose === "Disciplinary Action"
      ? `- Rule Violated: ${body.ruleViolated || ""}
- Offense Count: ${body.offenseOrdinal || "1st Offense"}
- Computed Handbook Penalty: ${body.penaltyText || body.disciplinaryAction || ""}
- Specific Disciplinary Action: ${body.disciplinaryAction || ""}
- Date(s) of Incident/Violation: ${body.incidentDate || "N/A"}
- Incident Context / Remarks: ${body.incidentRemarks || "N/A"}
- Previous Warnings / Related Infractions: ${body.previousInfractions || "None"}
- Suspension Start Date (if applicable): ${body.suspensionStartDate || "N/A"}
- Return to Work / End of Suspension Date (if applicable): ${body.suspensionEndDate || "N/A"}`
    : body.purpose === "Policy Update"
      ? `- Policy Name/Subject: ${body.policyName || ""}
- Effective Date: ${body.policyEffectiveDate || ""}
- What is Changing: ${body.policyWhatIsChanging || ""}
- Reason for Implementation/Change: ${body.policyWhy || ""}
- Action Required from Employees: ${body.policyActionRequired || ""}`
      : body.purpose === "Process Change"
        ? `- Process/Workflow Changing: ${body.processName || ""}
- Effective Date: ${body.processEffectiveDate || ""}
- New Process Steps: ${body.processSteps || ""}
- Main Benefits: ${body.processBenefits || ""}
- New Tools/Software/Forms Involved: ${body.processTools || ""}
- Contact Person for Help/Questions: ${body.processContact || ""}`
        : `- Policy/Topic Being Reminded: ${body.reminderTopic || ""}
- Key Reminder Details: ${body.reminderDetails || ""}`
}

End with a sentence reminding the recipient to acknowledge receipt of the memo in the portal.`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return NextResponse.json({
        subject: fallback.subject,
        body: fallback.body,
        usedAi: false,
      });
    }

    const geminiJson = await geminiRes.json();
    const aiText =
      geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";

    if (!aiText) {
      return NextResponse.json({
        subject: fallback.subject,
        body: fallback.body,
        usedAi: false,
      });
    }

    return NextResponse.json({
      subject: fallback.subject,
      body: aiText,
      usedAi: true,
    });
  } catch (error: unknown) {
    console.error("POST /api/memos/generate-draft ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate memo draft.",
      },
      { status: 500 }
    );
  }
}
