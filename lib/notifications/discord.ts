export interface DiscordOvertimePayload {
  employeeName: string;
  biometricId: string | number;
  department?: string | null;
  overtimeDate: string;
  overtimeHours: number;
  overtimeType: string;
  otMultiplier: number;
  reason: string;
  reviewUrl?: string;
}

export async function notifyDiscordNewOvertime(
  payload: DiscordOvertimePayload
): Promise<void> {
  const webhookUrl = process.env.DISCORD_OT_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return;
  }

  const employeeLine = payload.department
    ? `${payload.employeeName} (#${payload.biometricId} · ${payload.department})`
    : `${payload.employeeName} (#${payload.biometricId})`;

  const reviewLinkField = payload.reviewUrl
    ? [
        {
          name: "Review Action",
          value: `[Open Overtime Approvals →](${payload.reviewUrl})`,
          inline: false,
        },
      ]
    : [];

  const body = {
    username: "RIS Portal",
    content: `@everyone New overtime request from **${payload.employeeName}**`,
    allowed_mentions: {
      parse: ["everyone"],
    },
    embeds: [
      {
        title: "New Overtime Request",
        url: payload.reviewUrl || undefined,
        color: 0x2563eb, // Royal Blue matching RIS Portal
        fields: [
          {
            name: "Employee",
            value: employeeLine,
            inline: false,
          },
          {
            name: "Date of Overtime",
            value: payload.overtimeDate,
            inline: true,
          },
          {
            name: "Total Hours",
            value: `${payload.overtimeHours}h`,
            inline: true,
          },
          {
            name: "Overtime Type",
            value: `${payload.overtimeType} (${payload.otMultiplier}×)`,
            inline: true,
          },
          {
            name: "Reason",
            value: payload.reason.slice(0, 1000),
            inline: false,
          },
          ...reviewLinkField,
        ],
        footer: {
          text: "RIS Portal · Overtime Approvals",
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(
        `Discord webhook failed (${res.status}):`,
        errText.slice(0, 200)
      );
    }
  } catch (err) {
    // Never fail an employee's OT submission if Discord is unreachable
    console.error("Discord webhook notification error:", err);
  }
}

export interface DiscordAbsencePayload {
  employeeName: string;
  biometricId: string | number | null;
  department?: string | null;
  startDate: string;
  endDate: string;
  durationLabel: string;
  totalDays: number;
  reasonCategory: string;
  reasonDetails?: string | null;
  hasAttachment: boolean;
  isLateNotice: boolean;
  reviewUrl?: string;
}

export async function notifyDiscordNewAbsence(
  payload: DiscordAbsencePayload
): Promise<void> {
  const webhookUrl = (
    process.env.DISCORD_ABSENCE_WEBHOOK_URL ||
    process.env.DISCORD_WEBHOOK_URL ||
    ""
  ).trim();

  if (!webhookUrl) {
    return;
  }

  const bioPart =
    payload.biometricId !== null && payload.biometricId !== ""
      ? `Biometric ID #${payload.biometricId}`
      : "No Biometric ID";

  const dateRange =
    payload.startDate === payload.endDate
      ? payload.startDate
      : `${payload.startDate} → ${payload.endDate}`;

  const dayWord = payload.totalDays === 1 ? "day" : "days";
  const reasonText = payload.reasonDetails?.trim()
    ? `${payload.reasonCategory}\n${payload.reasonDetails.trim().slice(0, 800)}`
    : payload.reasonCategory;

  const reviewLinkField = payload.reviewUrl
    ? [
        {
          name: "Review Action",
          value: `[Open Absence Approvals →](${payload.reviewUrl})`,
          inline: false,
        },
      ]
    : [];

  const body = {
    username: "RIS Portal",
    content: payload.isLateNotice
      ? `@everyone ⚠️ Late-notice absence request from **${payload.employeeName}**`
      : `@everyone 📋 New absence request from **${payload.employeeName}**`,
    allowed_mentions: {
      parse: ["everyone"],
    },
    embeds: [
      {
        title: payload.isLateNotice
          ? "⚠️ New Absence Request [LATE NOTICE]"
          : "📋 New Absence Request",
        url: payload.reviewUrl || undefined,
        color: payload.isLateNotice ? 0xef4444 : 0x2563eb,
        fields: [
          {
            name: "Employee",
            value: `${payload.employeeName} (${bioPart})`,
            inline: true,
          },
          {
            name: "Department",
            value: payload.department || "Unassigned",
            inline: true,
          },
          {
            name: "Date(s) & Duration",
            value: `${dateRange} · ${payload.durationLabel} (${payload.totalDays} ${dayWord})`,
            inline: false,
          },
          {
            name: "Reason",
            value: reasonText,
            inline: false,
          },
          {
            name: "Medical Certificate",
            value: payload.hasAttachment ? "Attached" : "None",
            inline: true,
          },
          ...reviewLinkField,
        ],
        footer: {
          text: "RIS Portal · Absence Approvals",
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(
        `Discord absence webhook failed (${res.status}):`,
        errText.slice(0, 200)
      );
    }
  } catch (err) {
    // Fail gracefully without affecting the employee's submission
    console.error("Discord absence webhook error:", err);
  }
}
