export type PortalRole = "employee" | "admin";

export interface PortalMiniApp {
  id: "overtime" | "absences" | "memos" | "payroll" | "employees";
  name: string;
  employeeTitle: string;
  adminTitle: string;
  employeeDescription: string;
  adminDescription: string;
  employeeHref: string;
  adminHref: string;
  status: "live" | "coming_soon";
  adminOnly?: boolean;
  icon: "clock" | "receipt" | "calendar-off" | "users" | "file-warning";
}

export const PORTAL_MINI_APPS: PortalMiniApp[] = [
  {
    id: "overtime",
    name: "Overtime",
    employeeTitle: "Apply for Overtime",
    adminTitle: "Overtime Approvals",
    employeeDescription:
      "Submit overtime requests, select OT type, and track approval status.",
    adminDescription:
      "Review pending overtime requests, confirm multipliers, and auto-sync to payroll.",
    employeeHref: "/overtime",
    adminHref: "/overtime/admin",
    status: "live",
    icon: "clock",
  },
  {
    id: "absences",
    name: "Absences",
    employeeTitle: "Notice of Absence",
    adminTitle: "Absence Approvals",
    employeeDescription:
      "File sick leave, emergencies, planned absences, and track monthly/yearly totals.",
    adminDescription:
      "Review absence notices, verify medical certificates, and track team absences.",
    employeeHref: "/absences",
    adminHref: "/absences/admin",
    status: "live",
    icon: "calendar-off",
  },
  {
    id: "memos",
    name: "Memos",
    employeeTitle: "My Memos",
    adminTitle: "Memos & Offenses",
    employeeDescription:
      "View memos issued to your profile and acknowledge receipt.",
    adminDescription:
      "Upload employee memos, track 1st/2nd/3rd offenses, and monitor acknowledgments.",
    employeeHref: "/memos",
    adminHref: "/memos/admin",
    status: "live",
    icon: "file-warning",
  },
  {
    id: "payroll",
    name: "Payroll",
    employeeTitle: "My Payslips",
    adminTitle: "Payroll",
    employeeDescription:
      "View your pay history, check daily attendance logs, and print payslips.",
    adminDescription:
      "Upload biometric attendance, reconcile exceptions & OT, and publish payslips.",
    employeeHref: "/my-payslips",
    adminHref: "/payroll/upload",
    status: "live",
    icon: "receipt",
  },
  {
    id: "employees",
    name: "Employees",
    employeeTitle: "Employees",
    adminTitle: "Employees & Onboarding",
    employeeDescription: "Employee directory.",
    adminDescription:
      "Onboard new hires with portal logins, manage rates, absences, and memo summaries.",
    employeeHref: "/portal",
    adminHref: "/employees/admin",
    status: "live",
    adminOnly: true,
    icon: "users",
  },
];

export function getAppHrefForRole(app: PortalMiniApp, role: PortalRole): string {
  return role === "admin" ? app.adminHref : app.employeeHref;
}
