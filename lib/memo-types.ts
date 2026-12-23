import { BRANDING } from "@/lib/branding";

export const MEMO_ISSUERS = [
  BRANDING.ownerName,
  BRANDING.secondaryOwnerName,
] as const;

export type MemoIssuer = (typeof MEMO_ISSUERS)[number];

export const MEMO_PURPOSES = [
  "Disciplinary Action",
  "Policy Update",
  "Process Change",
  "Policy Reminder",
] as const;

export type MemoPurpose = (typeof MEMO_PURPOSES)[number];

export const MEMO_CATEGORIES = [
  "Disciplinary Action",
  "Policy Update",
  "Process Change",
  "Policy Reminder",
  "Tardiness / Late",
  "Unexcused Absence / AWOL",
  "Late Notice",
  "Policy / Conduct",
  "Performance",
  "Others",
] as const;

export type MemoCategory = (typeof MEMO_CATEGORIES)[number];

export const OFFENSE_LEVELS = [
  "1st Offense",
  "2nd Offense",
  "3rd Offense",
  "4th Offense",
  "5th Offense",
  "6th Offense",
  "7th Offense",
  "8th Offense",
  "Final Warning",
  "Suspension",
  "Policy Memo",
] as const;

export type OffenseLevel = (typeof OFFENSE_LEVELS)[number];

export const DISCIPLINARY_ACTION_TYPES = [
  "Verbal / Oral Reprimand",
  "Written Warning / Reprimand",
  "Suspension",
  "Final Warning",
  "Termination / Dismissal",
] as const;

export type DisciplinaryActionType = (typeof DISCIPLINARY_ACTION_TYPES)[number];

export interface HandbookRule {
  code: string;
  label: string;
  shortTitle: string;
  /** Penalties for 1st, 2nd, 3rd, 4th, 5th, 6th, 7th, 8th+ offense */
  penalties: string[];
}

export const HANDBOOK_RULES: HandbookRule[] = [
  {
    code: "ATT-01",
    label: "[ATT-01] Excessive Tardiness (Over 6x or 120 mins/month)",
    shortTitle: "Excessive Tardiness",
    penalties: [
      "Oral Reprimand",
      "Written Reprimand",
      "1-Day Suspension",
      "2-Day Suspension",
      "4-Day Suspension",
      "8-Day Suspension",
      "15-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "ATT-02",
    label: "[ATT-02] Unapproved Absence / Half-Day Absence (Updated Policy)",
    shortTitle: "Unapproved Absence / Half-Day",
    penalties: [
      "1-Day Suspension",
      "2-Day Suspension",
      "5-Day Suspension",
      "7-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "ATT-03",
    label: "[ATT-03] Failure to Submit Medical / Fit-to-Work Certificate",
    shortTitle: "Missing Med Cert / Fit-to-Work",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "ATT-04",
    label: "[ATT-04] Leaving Work Area or Premises Without Permission",
    shortTitle: "Leaving Work/Premises Unapproved",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "PER-01",
    label: "[PER-01] Inflicting or Attempting Bodily Harm",
    shortTitle: "Inflicting or Attempting Bodily Harm",
    penalties: ["Dismissal"],
  },
  {
    code: "PER-02",
    label: "[PER-02] Threats, Intimidation, or Coercion Against Co-Employees",
    shortTitle: "Threats / Coercion vs. Co-Worker",
    penalties: ["15-Day Suspension", "30-Day Suspension", "Dismissal"],
  },
  {
    code: "PER-03",
    label: "[PER-03] Bringing Outsiders to Inflict Harm or Damage",
    shortTitle: "Bringing Outsiders to Inflict Harm",
    penalties: ["Dismissal"],
  },
  {
    code: "PER-04",
    label: "[PER-04] Threats or Intimidation Against Company Authority",
    shortTitle: "Threats to Company Authority",
    penalties: ["Dismissal"],
  },
  {
    code: "PRO-01",
    label: "[PRO-01] Willful or Negligent Damage to Property",
    shortTitle: "Property Damage",
    penalties: ["15-Day Suspension", "30-Day Suspension", "Dismissal"],
  },
  {
    code: "PRO-02",
    label: "[PRO-02] Theft or Robbery Within Company Premises",
    shortTitle: "Theft or Robbery",
    penalties: ["Dismissal"],
  },
  {
    code: "PRO-03",
    label: "[PRO-03] Malversation of Company or Trust Funds",
    shortTitle: "Malversation of Funds",
    penalties: ["Dismissal"],
  },
  {
    code: "PRO-04",
    label: "[PRO-04] Unauthorized Use of Company Time, Materials, or Equipment",
    shortTitle: "Unauthorized Use of Time/Equipment",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "PRO-05",
    label: "[PRO-05] Substituting Company Materials with Inferior Quality",
    shortTitle: "Inferior Material Substitution",
    penalties: ["15-Day Suspension", "30-Day Suspension", "Dismissal"],
  },
  {
    code: "PRO-06",
    label: "[PRO-06] Fraudulent Orders or Collusion for Supplies",
    shortTitle: "Fraudulent Orders / Collusion",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-01",
    label: "[POL-01] Falsification of Personnel Documents or Records",
    shortTitle: "Falsification of Personnel Documents",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-02",
    label: "[POL-02] Timecard / Attendance Fraud for Another Employee",
    shortTitle: "Timecard / Attendance Fraud",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-03",
    label: "[POL-03] Bribery or Extortion for Job or Favorable Conditions",
    shortTitle: "Bribery or Extortion",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-04",
    label: "[POL-04] Unauthorized Lending of Company ID or Allowing Illegal Entry",
    shortTitle: "Unauthorized Lending of ID / Illegal Entry",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-05",
    label: "[POL-05] Improper Uniform, Dress Code, or PPE Violation",
    shortTitle: "Uniform / Attire / PPE Violation",
    penalties: [
      "Verbal Warning",
      "Written Reprimand",
      "1-Day Suspension",
      "2-Day Suspension",
      "5-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "POL-06",
    label: "[POL-06] Insubordination / Refusal to Follow Orders or Assigned Work",
    shortTitle: "Insubordination / Refusal to Follow Orders",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "POL-07",
    label: "[POL-07] False Testimony or Concealing Facts in Investigation",
    shortTitle: "False Testimony in Investigation",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-08",
    label: "[POL-08] Loitering, Wasting Time, or Extended Breaks",
    shortTitle: "Loitering / Wasting Time / Extended Breaks",
    penalties: ["Written Reprimand", "15-Day Suspension", "Dismissal"],
  },
  {
    code: "POL-09",
    label: "[POL-09] Sleeping While on Duty",
    shortTitle: "Sleeping on Duty",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "POL-10",
    label: "[POL-10] Malingering / Pretending Illness to Avoid Work",
    shortTitle: "Malingering / Pretending Illness",
    penalties: ["Written Reprimand", "15-Day Suspension", "Dismissal"],
  },
  {
    code: "POL-11",
    label: "[POL-11] Breach of Confidentiality / Divulging Trade Secrets",
    shortTitle: "Breach of Confidentiality",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-12",
    label: "[POL-12] Failure to Report Personal Injury or Property Damage",
    shortTitle: "Failure to Report Injury or Damage",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "POL-13",
    label: "[POL-13] Accepting Unauthorized Commissions or Bribes",
    shortTitle: "Accepting Unauthorized Commissions/Bribes",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-14",
    label: "[POL-14] Falsification of Travel Expense Reports or Receipts",
    shortTitle: "Falsification of Expense Reports/Receipts",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-15",
    label: "[POL-15] Unauthorized Use or Lending of Company Vehicles/Equipment",
    shortTitle: "Unauthorized Vehicle/Equipment Use",
    penalties: ["15-Day Suspension", "30-Day Suspension", "Dismissal"],
  },
  {
    code: "POL-16",
    label: "[POL-16] Binding the Company in Contracts/Transactions Without Authority",
    shortTitle: "Unauthorized Binding of Company",
    penalties: ["15-Day Suspension", "Dismissal"],
  },
  {
    code: "POL-17",
    label: "[POL-17] Driving Company Vehicle Unlicensed, Intoxicated, or Recklessly",
    shortTitle: "Unlicensed / DUI / Reckless Driving",
    penalties: ["Dismissal"],
  },
  {
    code: "POL-18",
    label: "[POL-18] Concealing or Failing to Report Offenses Committed by Others",
    shortTitle: "Concealing Offenses of Others",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "POL-19",
    label: "[POL-19] Deliberate Slowdown of Work or Production Output",
    shortTitle: "Deliberate Slowdown of Work",
    penalties: ["15-Day Suspension", "30-Day Suspension", "Dismissal"],
  },
  {
    code: "POL-20",
    label: "[POL-20] Poor Housekeeping / Disregard of Sanitary & Supply Directives",
    shortTitle: "Poor Housekeeping / Sanitary Violation",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "POL-21",
    label: "[POL-21] Underperforming During Charged Overtime Work",
    shortTitle: "Underperforming During Overtime",
    penalties: ["Written Reprimand", "15-Day Suspension", "Dismissal"],
  },
  {
    code: "POL-22",
    label: "[POL-22] Abuse of Supervisory Position for Personal Gain",
    shortTitle: "Abuse of Supervisory Position",
    penalties: ["Written Reprimand", "15-Day Suspension", "Dismissal"],
  },
  {
    code: "SEC-01",
    label: "[SEC-01] Refusal to Submit to Security Requirements",
    shortTitle: "Refusal of Security Requirements",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "SEC-02",
    label: "[SEC-02] Forcing Entry After Office Hours Without Authorization",
    shortTitle: "Forced Entry After Hours",
    penalties: ["Dismissal"],
  },
  {
    code: "SEC-03",
    label: "[SEC-03] Bringing Firearms, Explosives, or Deadly Weapons",
    shortTitle: "Bringing Weapons/Explosives",
    penalties: ["Dismissal"],
  },
  {
    code: "SEC-04",
    label: "[SEC-04] Conviction of a Crime Involving Moral Turpitude",
    shortTitle: "Crime Involving Moral Turpitude",
    penalties: ["Dismissal"],
  },
  {
    code: "SEC-05",
    label: "[SEC-05] Unauthorized Possession of Master Keys or Locker/Drawer Keys",
    shortTitle: "Unauthorized Master Key Possession",
    penalties: ["Dismissal"],
  },
  {
    code: "SEC-06",
    label: "[SEC-06] Inciting or Participating in Riots or Illegal Strikes",
    shortTitle: "Participating in Riots / Illegal Strikes",
    penalties: ["Dismissal"],
  },
  {
    code: "SEC-07",
    label: "[SEC-07] Entering Restricted Areas / Disregarding Safety Signs",
    shortTitle: "Entering Restricted Areas",
    penalties: ["Written Warning", "15-Day Suspension", "Dismissal"],
  },
  {
    code: "MOR-01",
    label: "[MOR-01] Drinking Liquor or Reporting Under the Influence of Alcohol",
    shortTitle: "Alcohol on Duty / Under Influence",
    penalties: ["15-Day Suspension", "30-Day Suspension", "Dismissal"],
  },
  {
    code: "MOR-02",
    label: "[MOR-02] Possession or Use of Prohibited Drugs on Premises",
    shortTitle: "Prohibited Drugs on Premises",
    penalties: ["Dismissal"],
  },
  {
    code: "MOR-03",
    label: "[MOR-03] Grossly Indecent Conduct or Profane Language",
    shortTitle: "Indecent Conduct / Profane Language",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "MOR-04",
    label: "[MOR-04] Exhibiting Pornographic Materials on Premises",
    shortTitle: "Pornographic Materials on Premises",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "MOR-05",
    label: "[MOR-05] Malicious Slander Against a Co-Employee",
    shortTitle: "Malicious Slander vs. Co-Employee",
    penalties: ["Written Reprimand", "15-Day Suspension", "Dismissal"],
  },
  {
    code: "MOR-06",
    label: "[MOR-06] Disrespect to the Philippine Flag or During Flag Ceremony",
    shortTitle: "Disrespect to the Philippine Flag",
    penalties: [
      "Written Reprimand",
      "15-Day Suspension",
      "30-Day Suspension",
      "Dismissal",
    ],
  },
  {
    code: "MOR-07",
    label: "[MOR-07] Gambling or Games of Chance During Company Time",
    shortTitle: "Gambling During Company Time",
    penalties: ["Written Reprimand", "15-Day Suspension", "Dismissal"],
  },
];

export function formatOrdinalOffense(num: number): string {
  const n = Math.max(1, Math.floor(num));
  if (n === 1) return "1st Offense";
  if (n === 2) return "2nd Offense";
  if (n === 3) return "3rd Offense";
  return `${n}th Offense`;
}

/**
 * Computes the exact handbook penalty for a given rule code and 1-based offense number.
 */
export function computeHandbookPenalty(
  ruleCodeOrLabel: string,
  offenseNumber: number
): {
  rule: HandbookRule | null;
  penalty: string;
  actionCategory: "Written Warning" | "Suspension" | "Final Warning" | "Termination";
  isSuspension: boolean;
  suspensionDays: number | null;
} {
  const codeMatch = ruleCodeOrLabel.match(/\[?([A-Z]{3}-\d{2})\]?/);
  const code = codeMatch ? codeMatch[1] : ruleCodeOrLabel.trim();
  const rule =
    HANDBOOK_RULES.find(
      (r) => r.code === code || r.label === ruleCodeOrLabel
    ) || null;

  const idx = Math.max(0, Math.floor(offenseNumber) - 1);
  const penalty = rule
    ? rule.penalties[Math.min(idx, rule.penalties.length - 1)]
    : offenseNumber === 1
      ? "Written Reprimand"
      : offenseNumber === 2
        ? "1-Day Suspension"
        : offenseNumber === 3
          ? "5-Day Suspension"
          : "Dismissal";

  const pLower = penalty.toLowerCase();
  const daysMatch = penalty.match(/(\d+)\s*-\s*day\s+suspension/i);
  const suspensionDays = daysMatch ? Number(daysMatch[1]) : null;
  const isSuspension = pLower.includes("suspension");

  let actionCategory:
    | "Written Warning"
    | "Suspension"
    | "Final Warning"
    | "Termination" = "Written Warning";
  if (pLower.includes("dismissal") || pLower.includes("termination")) {
    actionCategory = "Termination";
  } else if (isSuspension) {
    actionCategory = "Suspension";
  } else if (pLower.includes("final")) {
    actionCategory = "Final Warning";
  }

  return {
    rule,
    penalty,
    actionCategory,
    isSuspension,
    suspensionDays,
  };
}

export const MAX_MEMO_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_MEMO_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export interface MemoAcknowledgePayload {
  typed_name: string;
  signature_data_url: string;
  confirmed: boolean;
}

export interface MemoRecord {
  id: string;
  employee_id: string;
  biometric_id: number | null;
  employee_name: string;
  department: string | null;
  title: string;
  category: string;
  offense_level: string;
  offense_number: number;
  memo_date: string;
  suspension_start_date: string | null;
  suspension_end_date: string | null;
  notes: string | null;
  attachment_url: string | null;
  issued_by: string | null;
  acknowledged_at: string | null;
  acknowledged_typed_name?: string | null;
  acknowledged_signature_data_url?: string | null;
  acknowledged_ip?: string | null;
  acknowledged_user_agent?: string | null;
  created_at: string;
}

export interface EmployeeMemoSummary {
  employee_id: string;
  biometric_id: number;
  employee_name: string;
  department: string | null;
  total_memos: number;
  unacknowledged_memos: number;
  latest_offense: string | null;
  latest_memo_date: string | null;
  next_offense: OffenseLevel;
}

export function suggestNextOffense(existingCount: number): OffenseLevel {
  if (existingCount <= 0) return "1st Offense";
  if (existingCount === 1) return "2nd Offense";
  if (existingCount === 2) return "3rd Offense";
  if (existingCount === 3) return "4th Offense";
  return "5th Offense";
}
