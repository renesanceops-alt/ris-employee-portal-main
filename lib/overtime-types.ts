export interface OvertimeTypeOption {
  value: string;
  label: string;
  shortLabel: string;
  multiplier: number;
  description: string;
}

export const OVERTIME_TYPES: OvertimeTypeOption[] = [
  {
    value: "Regular Day Overtime",
    label: "Regular Day Overtime",
    shortLabel: "Regular OT",
    multiplier: 1.25,
    description: "Standard overtime beyond regular 8-hour shift",
  },
  {
    value: "Rest Day / Special Holiday",
    label: "Rest Day / Special Holiday (First 8h)",
    shortLabel: "Rest / Special",
    multiplier: 1.3,
    description: "Work rendered on a rest day or special non-working holiday",
  },
  {
    value: "Rest Day / Special Holiday OT",
    label: "Rest Day / Special Holiday (Over 8h)",
    shortLabel: "Rest / Special (Over 8h)",
    multiplier: 1.69,
    description: "Overtime beyond 8 hours on a rest day or special holiday",
  },
  {
    value: "Regular Holiday",
    label: "Regular Holiday (First 8h)",
    shortLabel: "Reg. Holiday (First 8h)",
    multiplier: 2.0,
    description: "Work rendered on a regular holiday",
  },
  {
    value: "Regular Holiday OT",
    label: "Regular Holiday (Over 8h)",
    shortLabel: "Reg. Holiday (Over 8h)",
    multiplier: 2.6,
    description: "Overtime beyond 8 hours on a regular holiday",
  },
  {
    value: "Night Shift Differential OT",
    label: "Night Shift Differential (10PM onwards)",
    shortLabel: "Night Diff (10PM+)",
    multiplier: 1.375,
    description: "Overtime rendered between 10:00 PM and 6:00 AM",
  },
];

export type OvertimeRequestStatus = "pending" | "approved" | "rejected";

export interface OvertimeRequestRecord {
  id: string;
  biometric_id: string | number;
  employee_name: string | null;
  department?: string | null;
  overtime_date: string;
  overtime_hours: number;
  overtime_type: string | null;
  ot_multiplier: number;
  reason: string | null;
  status: OvertimeRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_note: string | null;
  created_at: string;
}

export function getMultiplierForOvertimeType(overtimeType: string): number {
  const match = OVERTIME_TYPES.find(
    (opt) => opt.value.toLowerCase() === overtimeType.trim().toLowerCase()
  );
  return match ? match.multiplier : 1.25;
}

