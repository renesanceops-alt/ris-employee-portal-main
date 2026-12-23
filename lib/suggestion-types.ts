export const SUGGESTION_CATEGORIES = [
  "General",
  "Workplace & Safety",
  "Schedule & Operations",
  "Payroll & Benefits",
  "Equipment & Tools",
  "Culture & Team",
] as const;

export type SuggestionCategory = (typeof SUGGESTION_CATEGORIES)[number];

export type SuggestionStatus = "new" | "reviewed" | "addressed";

export interface EmployeeSuggestionRecord {
  id: string;
  category: string;
  message: string;
  is_anonymous: boolean;
  employee_id: string | null;
  author_name: string | null;
  author_department: string | null;
  status: SuggestionStatus;
  admin_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}
