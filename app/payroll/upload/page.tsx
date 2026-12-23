"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { parseSpreadsheetFile } from "../../../lib/xls-parser";
import type { AttendanceRecord } from "../../../lib/xls-parser";
import {
  evaluateAttendanceWithSupabase,
  evaluateDailyPunchesWithSchedule,
  calculatePayrollMoneyFromSupabase,
  calculateOtTiersPay,
  formatOtTiersCompact,
  getLogStatusLabel,
  round2,
} from "../../../lib/attendance-evaluator";
import type { EmployeeSummary, OtDecision, OtTier, PayrollResult } from "../../../lib/attendance-evaluator";
import {
  DAY_SHORT_LABELS,
  formatRestDaysLabel,
  formatShiftShortLabel,
  getDayOverridesList,
  getPresetDefaults,
  normalizeShiftPreset,
  resolveEmployeeSchedule,
  type ShiftPreset,
} from "../../../lib/shift-schedules";
import PortalShell from "@/components/portal/PortalShell";
import BpiExportModal from "@/components/portal/BpiExportModal";
import ThirteenthMonthPayslipContent from "@/components/portal/ThirteenthMonthPayslipContent";
import type { BpiExportCandidate } from "@/lib/bpi-export";
import ReconcileModal from "./ReconcileModal";
import EditPublishedPayslipModal from "./EditPublishedPayslipModal";
import ThirteenthMonthTab from "./ThirteenthMonthTab";
import { isThirteenthMonthPayslip } from "@/lib/thirteenth-month";
import { computeProbationMilestone } from "@/lib/employee-milestones";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";
import type {
  AdjustmentRequestItem,
  ExtraDeduction,
  ExtraEarning,
  PayrollRow,
} from "./ReconcileModal";

interface OtOverrideState {
  status: OtDecision;
  hours: number;
  multiplier: number;
  tiers?: OtTier[];
}

export default function UploadAttendancePage() {
  const toast = useToast();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [fileMeta, setFileMeta] = useState<{ sheetName?: string; dateRange?: string; total?: number }>({});
  
  const [searchName, setSearchName] = useState("");
  const [baseSummaries, setBaseSummaries] = useState<EmployeeSummary[]>([]);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);

  // --- STEP 1: SETUP STATE ---
  const [dbEmployees, setDbEmployees] = useState<any[]>([]);
  // Temporary per-employee rest day & shift overrides for THIS cutoff only (keyed by biometric_id)
  const [restDays, setRestDays] = useState<Record<string, number[]>>({});
  const [empShiftOverrides, setEmpShiftOverrides] = useState<Record<string, ShiftPreset>>({});
  // Temporary per-day shift & rest-day overrides for THIS cutoff only (keyed by `${biometric_id}_${date}`)
  const [dailyShiftOverrides, setDailyShiftOverrides] = useState<Record<string, ShiftPreset>>({});
  const [dailyRestDayOverrides, setDailyRestDayOverrides] = useState<Record<string, boolean>>({});
  const [scheduleSearch, setScheduleSearch] = useState("");
  const [holidays, setHolidays] = useState<Record<string, 'regular' | 'special'>>({});
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayType, setNewHolidayType] = useState<'regular' | 'special'>('regular');

  // Expo State
  const [expoDates, setExpoDates] = useState<Record<string, string[]>>({}); 
  const [newExpoStartDate, setNewExpoStartDate] = useState("");
  const [newExpoEndDate, setNewExpoEndDate] = useState("");
  const [selectedExpoEmployees, setSelectedExpoEmployees] = useState<string[]>([]);
  const [expoSearch, setExpoSearch] = useState("");

  // --- STEP 2: RECONCILE STATE ---
  const [otDecisions, setOtDecisions] = useState<Record<string, OtOverrideState>>({});
  const [hourlyRateOverrides, setHourlyRateOverrides] = useState<Record<string, number>>({});
  const [daysCreditedOverrides, setDaysCreditedOverrides] = useState<Record<string, number>>({});
  const [dailyLateUtOverrides, setDailyLateUtOverrides] = useState<Record<string, number>>({}); 
  const [resolvedEmployees, setResolvedEmployees] = useState<Record<string, boolean>>({});
  
  // NEW: Additional Earnings & Deductions
  const [additionalDeductions, setAdditionalDeductions] = useState<Record<string, ExtraDeduction[]>>({});
  const [additionalEarnings, setAdditionalEarnings] = useState<Record<string, ExtraEarning[]>>({});
  
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'pending' | 'resolved'>('pending');

  // --- STEP 3: PAYROLL STATE ---
  const [isPublishing, setIsPublishing] = useState(false);
  const [payslipData, setPayslipData] = useState<{ payroll: PayrollRow, summary: EmployeeSummary, dateRangeLabel?: string } | null>(null);
  const [selectedThirteenthSlip, setSelectedThirteenthSlip] = useState<any | null>(null);

  useModalBehavior(Boolean(payslipData), () => setPayslipData(null));
  useModalBehavior(Boolean(selectedThirteenthSlip), () => setSelectedThirteenthSlip(null));

  // --- PUBLISHED PAYROLL HISTORY STATE ---
  const [savedPayslips, setSavedPayslips] = useState<any[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [selectedSavedPeriod, setSelectedSavedPeriod] = useState<string>("");
  const [editingPublishedSlip, setEditingPublishedSlip] = useState<any | null>(null);
  const [expandedSavedSlipId, setExpandedSavedSlipId] = useState<string | null>(null);
  const [bpiExportConfig, setBpiExportConfig] = useState<{
    title: string;
    fileNameBase: string;
    defaultRemarkSuffix?: string;
    candidates: BpiExportCandidate[];
  } | null>(null);

  // --- SUPERADMIN & ADJUSTMENT APPROVALS STATE ---
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [adjustmentRequests, setAdjustmentRequests] = useState<AdjustmentRequestItem[]>([]);
  const [adjFilter, setAdjFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [busyAdjId, setBusyAdjId] = useState<string | null>(null);
  const [draftUpdatedBy, setDraftUpdatedBy] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [todayPhYmd, setTodayPhYmd] = useState<string>("");

  const [activeTab, setActiveTab] = useState<'setup' | 'reconcile' | 'approvals' | 'payroll' | 'history' | 'thirteenth_month'>('setup');
  const [lastCutoffTab, setLastCutoffTab] = useState<'setup' | 'reconcile' | 'approvals' | 'payroll'>('setup');

  const selectCutoffTab = (tab: 'setup' | 'reconcile' | 'approvals' | 'payroll') => {
    setLastCutoffTab(tab);
    setActiveTab(tab);
  };

  const payrollMode: 'cutoff' | 'history' | 'thirteenth_month' =
    activeTab === 'history'
      ? 'history'
      : activeTab === 'thirteenth_month'
        ? 'thirteenth_month'
        : 'cutoff';

  // --- LOAD SHARED DRAFT FROM SUPABASE (FALLBACK TO LOCALSTORAGE) ---
  useEffect(() => {
    let cancelled = false;
    const defaultRest = {
      "PROD": [0],
      "PROD2": [3],
      "MAINT1": [3],
      "MAINT2": [0],
      "HK": [0],
    };

    fetch('/api/payroll-draft', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const remote = data?.draft;
        if (remote && Array.isArray(remote.records) && remote.records.length > 0) {
          const remoteMeta = remote.file_meta || {};
          setFileMeta({
            sheetName: remoteMeta.sheetName,
            dateRange: remoteMeta.dateRange,
            total: remoteMeta.total,
          });
          setEmpShiftOverrides(remote.emp_shift_overrides || remoteMeta.empShiftOverrides || {});
          setDailyShiftOverrides(remote.daily_shift_overrides || remoteMeta.dailyShiftOverrides || {});
          setDailyRestDayOverrides(remoteMeta.dailyRestDayOverrides || {});
          setRecords(remote.records);
          setHolidays(remote.holidays || {});
          setRestDays(remote.rest_days || {});
          setExpoDates(remote.expo_dates || {});
          setResolvedEmployees(remote.resolved_employees || {});
          setDraftUpdatedBy(remote.updated_by || null);
          setLastCutoffTab('reconcile');
          setActiveTab('reconcile');
        } else {
          const savedDraft = localStorage.getItem('payroll_draft');
          if (savedDraft) {
            try {
              const parsed = JSON.parse(savedDraft);
              if (parsed.fileMeta && parsed.records) {
                setFileMeta(parsed.fileMeta);
                setEmpShiftOverrides(parsed.empShiftOverrides || {});
                setDailyShiftOverrides(parsed.dailyShiftOverrides || {});
                setDailyRestDayOverrides(parsed.dailyRestDayOverrides || {});
                setRecords(parsed.records);
                setHolidays(parsed.holidays || {});
                setRestDays(parsed.restDays || {});
                setExpoDates(parsed.expoDates || {});
                setOtDecisions(parsed.otDecisions || {});
                setDaysCreditedOverrides(parsed.daysCreditedOverrides || {});
                setDailyLateUtOverrides(parsed.dailyLateUtOverrides || {});
                setResolvedEmployees(parsed.resolvedEmployees || {});
                setAdditionalDeductions(parsed.additionalDeductions || {});
                setAdditionalEarnings(parsed.additionalEarnings || {});
                setLastCutoffTab('reconcile');
                setActiveTab('reconcile');
              }
            } catch (e) {
              console.error("Failed to load local draft", e);
            }
          }
        }
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (!cancelled) setDraftReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // --- SAVE DRAFT TO LOCALSTORAGE & SHARED SUPABASE DRAFT ---
  useEffect(() => {
    if (!draftReady || records.length === 0) return;
    const draft = {
      fileMeta, records, holidays, restDays, expoDates,
      empShiftOverrides, dailyShiftOverrides, dailyRestDayOverrides,
      otDecisions, daysCreditedOverrides, dailyLateUtOverrides, resolvedEmployees,
      additionalDeductions, additionalEarnings
    };
    localStorage.setItem('payroll_draft', JSON.stringify(draft));

    const timer = setTimeout(() => {
      fetch('/api/payroll-draft', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileMeta: {
            ...fileMeta,
            empShiftOverrides,
            dailyShiftOverrides,
            dailyRestDayOverrides,
          },
          empShiftOverrides,
          dailyShiftOverrides,
          records,
          holidays,
          restDays,
          expoDates,
          resolvedEmployees,
        }),
      }).catch(() => {
        // Non-blocking
      });
    }, 700);

    return () => clearTimeout(timer);
  }, [draftReady, fileMeta, records, holidays, restDays, expoDates, empShiftOverrides, dailyShiftOverrides, dailyRestDayOverrides, otDecisions, daysCreditedOverrides, dailyLateUtOverrides, resolvedEmployees, additionalDeductions, additionalEarnings]);

  // --- LOAD PAYROLL ADJUSTMENT REQUESTS & APPLY APPROVED ONES ---
  const loadAdjustments = async (rangeOverride?: string) => {
    try {
      const targetRange = rangeOverride ?? fileMeta.dateRange ?? "";
      const qs = targetRange ? `?date_range=${encodeURIComponent(targetRange)}` : "";
      const res = await fetch(`/api/payroll-adjustments${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) return;
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      const list: AdjustmentRequestItem[] = Array.isArray(data.requests) ? data.requests : [];
      setAdjustmentRequests(list);

      // Apply all APPROVED adjustments cleanly so both Admin & SuperAdmin see identical reconciled numbers
      const nextDays: Record<string, number> = {};
      const nextLate: Record<string, number> = {};
      const nextOt: Record<string, OtOverrideState> = {};
      const nextEarn: Record<string, ExtraEarning[]> = {};
      const nextDed: Record<string, ExtraDeduction[]> = {};

      list
        .filter((r) => r.status === "approved")
        .reverse() // chronological order
        .forEach((r) => {
          const bio = String(r.biometric_id);
          if (r.field_type === "days_credited" && r.log_date) {
            nextDays[`${bio}_${r.log_date}`] = Number(r.proposed_value);
          } else if (r.field_type === "late_ut" && r.log_date) {
            nextLate[`${bio}_${r.log_date}`] = Number(r.proposed_value);
          } else if (r.field_type === "ot_action" && r.log_date && r.proposed_value) {
            const pvTiers: OtTier[] | undefined = Array.isArray(r.proposed_value.tiers)
              ? r.proposed_value.tiers.map((t: any) => ({
                  hours: Math.max(0, Number(t?.hours || 0)),
                  multiplier: Number(t?.multiplier || 1.25),
                  overtimeType: t?.overtimeType ? String(t.overtimeType) : undefined,
                }))
              : undefined;
            const calc = pvTiers ? calculateOtTiersPay(pvTiers, 1) : null;
            nextOt[`${bio}_${r.log_date}`] = {
              status: r.proposed_value.status,
              hours: calc ? calc.totalHours : Number(r.proposed_value.hours || 0),
              multiplier: calc ? calc.primaryMultiplier : Number(r.proposed_value.multiplier || 1.25),
              tiers: pvTiers,
            };
          } else if (r.field_type === "additional_earning" && r.proposed_value) {
            nextEarn[bio] = [
              ...(nextEarn[bio] || []),
              {
                id: r.id,
                name: String(r.proposed_value.name || r.label || "Earning"),
                amount: round2(Number(r.proposed_value.amount || 0)),
              },
            ];
          } else if (r.field_type === "additional_deduction" && r.proposed_value) {
            nextDed[bio] = [
              ...(nextDed[bio] || []),
              {
                id: r.id,
                name: String(r.proposed_value.name || r.label || "Deduction"),
                amount: round2(Number(r.proposed_value.amount || 0)),
              },
            ];
          }
        });

      setDaysCreditedOverrides(nextDays);
      setDailyLateUtOverrides(nextLate);
      setOtDecisions(nextOt);
      setAdditionalEarnings(nextEarn);
      setAdditionalDeductions(nextDed);
    } catch (err) {
      console.error("Failed to fetch payroll adjustments", err);
    }
  };

  useEffect(() => {
    loadAdjustments(fileMeta.dateRange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileMeta.dateRange]);

  const clearDraft = async () => {
    if (window.confirm("Are you sure you want to clear this shared draft and start a new payroll?")) {
      localStorage.removeItem('payroll_draft');
      await fetch('/api/payroll-draft', { method: 'DELETE' }).catch(() => {});
      window.location.reload();
    }
  };

  // --- FETCH DATABASE EMPLOYEES & PUBLISHED PAYROLL HISTORY ---
  const loadSavedPayrolls = async () => {
    setLoadingSaved(true);
    try {
      const res = await fetch('/api/publish-payroll', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.payslips)) {
        setSavedPayslips(data.payslips);
        if (data.payslips.length > 0) {
          setSelectedSavedPeriod((prev) => prev || String(data.payslips[0].date_range || "Unknown"));
        }
      }
    } catch (err) {
      console.error("Failed to fetch saved payroll history", err);
    } finally {
      setLoadingSaved(false);
    }
  };

  useEffect(() => {
    setTodayPhYmd(
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
        new Date()
      )
    );
    fetch('/api/payroll-data')
      .then(res => res.json())
      .then(data => {
        if (data.employees) setDbEmployees(data.employees);
      })
      .catch(err => console.error("Failed to fetch employees for Step 1", err));
    loadSavedPayrolls();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await parseSpreadsheetFile(arrayBuffer);
      
      const newMeta = {
        sheetName: result.sheetName,
        dateRange: result.dateRange,
        total: result.records.length
      };
      
      setFileMeta(newMeta);
      setRecords(result.records);
      
      setOtDecisions({});
      setHourlyRateOverrides({});
      setDaysCreditedOverrides({});
      setDailyLateUtOverrides({});
      setEmpShiftOverrides({});
      setDailyShiftOverrides({});
      setDailyRestDayOverrides({});
      setResolvedEmployees({});
      setAdditionalDeductions({});
      setAdditionalEarnings({});
      setLastCutoffTab('reconcile');
      setActiveTab('reconcile');
      
    } catch (error: unknown) {
      console.error("Error parsing spreadsheet:", error);
      const msg = error instanceof Error ? error.message : "Error parsing file.";
      toast.error(msg);
    }
  };

  // Evaluate all uploaded attendance records once (NOT on every search keystroke!)
  useEffect(() => {
    let cancelled = false;
    if (records.length === 0) {
      setBaseSummaries([]);
      return;
    }

    setIsEvaluating(true);
    evaluateAttendanceWithSupabase(records)
      .then((summaries) => {
        if (!cancelled) setBaseSummaries(Array.isArray(summaries) ? summaries : []);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setEvaluationError(error instanceof Error ? error.message : "Unable to evaluate attendance.");
      })
      .finally(() => {
        if (!cancelled) setIsEvaluating(false);
      });

    return () => { cancelled = true; };
  }, [records]);

  // Helpers for Dates
  const getDayOfWeek = (dateStr: string) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).getDay();
  };

  const getDatesInRange = (startStr: string, endStr: string) => {
    const result = [];
    const [sy, sm, sd] = startStr.split('-').map(Number);
    const [ey, em, ed] = endStr.split('-').map(Number);
    
    let current = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);
    
    while (current <= end) {
        const yyyy = current.getFullYear();
        const mm = String(current.getMonth() + 1).padStart(2, '0');
        const dd = String(current.getDate()).padStart(2, '0');
        result.push(`${yyyy}-${mm}-${dd}`);
        current.setDate(current.getDate() + 1);
    }
    return result;
  };

  const reconciledSummaries = useMemo(() => {
    return baseSummaries.map(emp => {
      const bioKey = String(emp.biometricId);
      const hasRateOverride = hourlyRateOverrides[bioKey] !== undefined;
      const effectiveHourlyRate = round2(hasRateOverride ? hourlyRateOverrides[bioKey] : emp.hourlyRate);
      const effectiveDailyRate = hasRateOverride ? round2(effectiveHourlyRate * 8) : round2(emp.dailyRate);

      let totalApprovedOtHours = 0;
      let totalApprovedOtPay = 0;
      let updatedTotalDays = 0;
      let updatedTotalLateUt = 0; 
      
      // Use temporary per-employee override if set for this cutoff, otherwise employee's permanent restDays
      const empRestDays = restDays[bioKey] ?? emp.restDays ?? [0];

      const updatedLogs = emp.dailyLogs.map(log => {
        const key = `${bioKey}_${log.date}`;
        const override = otDecisions[key];
        const overrideDays = daysCreditedOverrides[key];

        // Per-day shift override wins over per-employee cutoff override, which wins over that day's permanent schedule
        const basePreset: ShiftPreset = normalizeShiftPreset(
          log.shiftPreset || emp.shiftPreset || "regular"
        );
        const rawOverride = dailyShiftOverrides[key] ?? empShiftOverrides[bioKey];
        const activeOverridePreset: ShiftPreset | undefined = rawOverride
          ? normalizeShiftPreset(rawOverride)
          : undefined;
        const effectiveShiftPreset: ShiftPreset = activeOverridePreset ?? basePreset;
        const isShiftOverridden = Boolean(
          activeOverridePreset && activeOverridePreset !== basePreset
        );

        let workingLog = log;
        if (activeOverridePreset && activeOverridePreset !== basePreset) {
          const presetSchedule =
            activeOverridePreset === "custom"
              ? {
                  shift_start: emp.shiftStart || "09:00",
                  shift_end: emp.shiftEnd || "17:00",
                  lunch_start: emp.lunchStart || "12:00",
                  lunch_end: emp.lunchEnd || "12:45",
                }
              : getPresetDefaults(activeOverridePreset);

          const reeval = evaluateDailyPunchesWithSchedule({
            rawPunches: log.rawPunches,
            fallback: {
              timeIn: log.timeIn,
              lunchOut: log.lunchOut,
              lunchIn: log.lunchIn,
              timeOut: log.timeOut,
            },
            schedule: presetSchedule,
            isOtExempt: Boolean(emp.isOtExempt),
            formApprovedOtHours: log.formApprovedOtHours,
            formApprovedOtTiers: log.otTiers,
            otMultiplier: log.otMultiplier,
            hourlyRate: effectiveHourlyRate,
          });

          workingLog = {
            ...log,
            timeIn: reeval.timeIn,
            lunchOut: reeval.lunchOut,
            lunchIn: reeval.lunchIn,
            timeOut: reeval.timeOut,
            daysCredited: reeval.daysCredited,
            lateMins: reeval.lateMins,
            lateDeductionHours: reeval.lateDeductionHours,
            undertimeMins: reeval.undertimeMins,
            undertimeDeductionHours: reeval.undertimeDeductionHours,
            biometricOtHours: reeval.biometricOtHours,
            otStatus: reeval.otStatus,
            payableOtHours: reeval.payableOtHours,
            dailyOtPay: reeval.dailyOtPay,
            exceptions: reeval.exceptions,
          };
        }
        
        let finalDaysCredited = workingLog.daysCredited;
        let exceptions = [...workingLog.exceptions];
        let statusTag = "Normal";
        
        const holidayType = holidays[workingLog.date];
        const dayOfWeek = getDayOfWeek(workingLog.date);
        const defaultIsRestDay = empRestDays.includes(dayOfWeek);
        const restDayOverride = dailyRestDayOverrides[key];
        const isRestDay =
          restDayOverride !== undefined ? restDayOverride : defaultIsRestDay;
        const isRestDayOverridden =
          restDayOverride !== undefined && restDayOverride !== defaultIsRestDay;
        const isExpo = expoDates[workingLog.date]?.includes(bioKey);

        // --- RETRO OT (PRIOR CUTOFF) HARD OVERRIDE ---
        if (workingLog.isRetroOt || workingLog.statusTag === "Retro OT") {
           finalDaysCredited = 0;
           statusTag = "Retro OT";
           exceptions = workingLog.exceptions.filter((e: string) => !e.includes("Missing"));
        } else if (isExpo) {
           // --- EXPO HARD OVERRIDE ---
           exceptions = [];
           if (dayOfWeek === 0) {
             finalDaysCredited = 0;
             statusTag = "🛑 Expo (Sunday)";
           } else {
             finalDaysCredited = 1.0;
             statusTag = "🛑 Expo";
           }
        } else {
           const hasNoPunches = !workingLog.timeIn && !workingLog.timeOut;
           
           if (holidayType === 'regular') {
              if (hasNoPunches) {
                 finalDaysCredited = 1.0;
                 statusTag = "Regular Holiday";
                 exceptions = exceptions.filter((e: string) => !e.includes("Missing"));
              } else {
                 finalDaysCredited = 0;
                 statusTag = "Regular Holiday (Worked)";
              }
           } else if (holidayType === 'special') {
              finalDaysCredited = 0; 
              statusTag = hasNoPunches ? "Special Holiday" : "Special Holiday (Worked)";
              if (hasNoPunches) {
                 exceptions = exceptions.filter((e: string) => !e.includes("Missing"));
              }
           } else if (hasNoPunches) {
              exceptions = exceptions.filter((e: string) => !e.includes("Missing"));
              if (workingLog.isBeforeHireDate) {
                finalDaysCredited = 0;
                exceptions = [];
                statusTag = "Not Yet Hired";
              } else if (isRestDay) {
                finalDaysCredited = 0;
                statusTag = "Rest Day";
              } else if (workingLog.isSuspended) {
                finalDaysCredited = 0;
                exceptions = [];
                statusTag = "Suspended";
              } else if (workingLog.approvedAbsence) {
                exceptions = [];
                if (workingLog.approvedAbsence.isPaid) {
                  finalDaysCredited = workingLog.approvedAbsence.dayWeight;
                  statusTag = "Approved Leave (Paid)";
                } else {
                  finalDaysCredited = 0;
                  statusTag = "Approved Leave (Unpaid)";
                }
              } else {
                finalDaysCredited = 0;
                exceptions = ["Absent"];
                statusTag = "Absent";
              }
           } else {
              if (isRestDay) {
                // Clocked in on a Rest Day: 0 credited days (paid via OT hours, not regular shift)
                finalDaysCredited = 0;
                statusTag = "Rest Day (Worked)";
                exceptions = exceptions.filter((e: string) => !e.includes("Missing"));
              } else if (workingLog.approvedAbsence && workingLog.approvedAbsence.dayWeight === 0.5) {
                exceptions = exceptions.filter((e: string) => !e.includes("Missing Time-Out"));
                if (workingLog.approvedAbsence.isPaid) {
                  finalDaysCredited = Math.min(1.0, round2(finalDaysCredited + 0.5));
                  statusTag = "Half-Day Leave (Paid)";
                } else {
                  statusTag = "Half-Day Leave (Unpaid)";
                }
              } else {
                statusTag = "Normal";
              }
           }
        }

        if (overrideDays !== undefined) finalDaysCredited = overrideDays;

        const dailyLateUtKey = `${bioKey}_${workingLog.date}`;
        const overrideLateUt = dailyLateUtOverrides[dailyLateUtKey];
        
        const isRestDayWorked = statusTag === "Rest Day (Worked)";
        const isRetroRow = statusTag === "Retro OT";
        const baseDeduction =
          isExpo || isRestDayWorked || isRetroRow
            ? 0
            : workingLog.lateDeductionHours + workingLog.undertimeDeductionHours;
        const finalDeduction = overrideLateUt !== undefined ? overrideLateUt : baseDeduction;
        
        updatedTotalLateUt += finalDeduction;

        const otStatus: OtDecision = emp.isOtExempt ? 'rejected' : (override ? override.status : workingLog.otStatus);
        const activeTiers: OtTier[] = emp.isOtExempt
          ? []
          : override
            ? Array.isArray(override.tiers) && override.tiers.length > 0
              ? override.tiers
              : [{ hours: Math.max(0, Number(override.hours || 0)), multiplier: Number(override.multiplier || 1.25) }]
            : Array.isArray(workingLog.otTiers) && workingLog.otTiers.length > 0
              ? workingLog.otTiers
              : workingLog.formApprovedOtHours > 0
                ? [{ hours: workingLog.formApprovedOtHours, multiplier: workingLog.otMultiplier }]
                : [];
        const tierCalc = calculateOtTiersPay(activeTiers, effectiveHourlyRate);
        const multiplier = override
          ? (activeTiers[0]?.multiplier ?? override.multiplier)
          : (activeTiers[0]?.multiplier ?? workingLog.otMultiplier);
        const rawHours = emp.isOtExempt ? 0 : tierCalc.totalHours;
        const payableOtHours = !emp.isOtExempt && otStatus === 'approved' ? rawHours : 0;
        const dailyOtPay = !emp.isOtExempt && otStatus === 'approved' ? tierCalc.totalPay : 0;

        totalApprovedOtHours += payableOtHours;
        totalApprovedOtPay = round2(totalApprovedOtPay + dailyOtPay);
        updatedTotalDays += finalDaysCredited;

        return {
          ...workingLog,
          daysCredited: finalDaysCredited,
          exceptions,
          otStatus,
          otMultiplier: multiplier,
          otTiers: activeTiers.length > 0 ? activeTiers : undefined,
          payableOtHours,
          dailyOtPay,
          statusTag,
          finalLateUt: finalDeduction,
          inputHours: rawHours,
          effectiveShiftPreset,
          isShiftOverridden,
          isRestDayOverridden,
        };
      });

      return {
        ...emp,
        hourlyRate: effectiveHourlyRate,
        dailyRate: effectiveDailyRate,
        totalApprovedOtHours,
        totalApprovedOtPay,
        totalDays: updatedTotalDays,
        totalLateDeductionHours: updatedTotalLateUt,
        totalUndertimeDeductionHours: 0, 
        dailyLogs: updatedLogs
      };
    });
  }, [baseSummaries, otDecisions, hourlyRateOverrides, daysCreditedOverrides, dailyLateUtOverrides, holidays, restDays, expoDates, empShiftOverrides, dailyShiftOverrides, dailyRestDayOverrides]);

  const payrollResults = useMemo(() => {
    return calculatePayrollMoneyFromSupabase(reconciledSummaries)
      .map((r): PayrollRow => {
        const dedList = additionalDeductions[String(r.biometricId)] || [];
        const dedTotal = round2(dedList.reduce((sum, d) => sum + d.amount, 0));
        
        const earnList = additionalEarnings[String(r.biometricId)] || [];
        const earnTotal = round2(earnList.reduce((sum, e) => sum + e.amount, 0));

        // Add earnings to Net Pay
        const finalNetPay = round2(r.netPay - dedTotal + earnTotal);

        return { 
          ...r, 
          netPay: finalNetPay, 
          additionalDeductions: dedList, 
          additionalDeductionsTotal: dedTotal,
          additionalEarnings: earnList,
          additionalEarningsTotal: earnTotal
        };
      })
      .sort((a, b) => String(a.employeeName).localeCompare(String(b.employeeName), undefined, { sensitivity: 'base' }));
  }, [reconciledSummaries, additionalDeductions, additionalEarnings]);

  const groupedReconcile = useMemo(() => {
    const q = searchName.trim().toLowerCase();
    return reconciledSummaries
      .map(emp => {
        const activeLogs = emp.dailyLogs.filter(log => 
           log.otStatus === 'pending' || log.otStatus === 'approved' || log.otStatus === 'rejected' || 
           log.exceptions.length > 0 || log.statusTag === "Absent" || log.statusTag.includes("Holiday") || log.statusTag.includes("Expo") || log.finalLateUt > 0
        );
        return { ...emp, activeLogs };
      })
      .filter(emp => {
        if (emp.activeLogs.length === 0) return false;

        if (q) {
          const matchesName = String(emp.employeeName || "").toLowerCase().includes(q);
          const matchesId = String(emp.biometricId || "").toLowerCase().includes(q);
          const matchesDept = String(emp.department || "").toLowerCase().includes(q);
          if (!matchesName && !matchesId && !matchesDept) return false;
        }

        const isResolved = resolvedEmployees[String(emp.biometricId)];
        if (filterMode === 'pending' && isResolved) return false;
        if (filterMode === 'resolved' && !isResolved) return false;

        return true;
      })
      .sort((a, b) => String(a.employeeName).localeCompare(String(b.employeeName), undefined, { sensitivity: 'base' }));
  }, [reconciledSummaries, filterMode, resolvedEmployees, searchName]);

  const submitAdjustmentRequest = async (params: {
    biometricId: string | number;
    employeeName: string;
    logDate?: string | null;
    fieldType: AdjustmentRequestItem["field_type"];
    currentValue: unknown;
    proposedValue: unknown;
    label?: string;
  }) => {
    let reason: string | null = null;
    if (!isSuperAdmin) {
      const entered = window.prompt(
        `Submit proposed change (${params.label || params.fieldType}) for SuperAdmin approval.\nOptional reason:`
      );
      if (entered === null) return; // User cancelled prompt
      reason = entered.trim() || null;
    } else {
      // Optimistically apply SuperAdmin direct edits immediately for 0ms UI response
      const bio = String(params.biometricId);
      if (params.fieldType === "days_credited" && params.logDate) {
        setDaysCreditedOverrides((prev) => ({
          ...prev,
          [`${bio}_${params.logDate}`]: Number(params.proposedValue),
        }));
      } else if (params.fieldType === "late_ut" && params.logDate) {
        setDailyLateUtOverrides((prev) => ({
          ...prev,
          [`${bio}_${params.logDate}`]: Number(params.proposedValue),
        }));
      } else if (
        params.fieldType === "ot_action" &&
        params.logDate &&
        params.proposedValue &&
        typeof params.proposedValue === "object"
      ) {
        const pv = params.proposedValue as OtOverrideState;
        const pvTiers = Array.isArray(pv.tiers) && pv.tiers.length > 0 ? pv.tiers : undefined;
        const pvCalc = pvTiers ? calculateOtTiersPay(pvTiers, 1) : null;
        setOtDecisions((prev) => ({
          ...prev,
          [`${bio}_${params.logDate}`]: {
            status: pv.status,
            hours: pvCalc ? pvCalc.totalHours : Number(pv.hours || 0),
            multiplier: pvCalc ? pvCalc.primaryMultiplier : Number(pv.multiplier || 1.25),
            tiers: pvTiers,
          },
        }));
      }
    }

    try {
      const res = await fetch('/api/payroll-adjustments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date_range: fileMeta.dateRange || "Unknown",
          biometric_id: String(params.biometricId),
          employee_name: params.employeeName,
          log_date: params.logDate || null,
          field_type: params.fieldType,
          current_value: params.currentValue,
          proposed_value: params.proposedValue,
          label: params.label || null,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save adjustment.");
      // Only reload the full list for pending requests or additional earnings/deductions (which need DB UUIDs)
      if (
        !isSuperAdmin ||
        params.fieldType === "additional_earning" ||
        params.fieldType === "additional_deduction"
      ) {
        await loadAdjustments(fileMeta.dateRange);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save adjustment.");
      await loadAdjustments(fileMeta.dateRange);
    }
  };

  const handleApproveOrRejectAdj = async (
    id: string,
    status: "approved" | "rejected"
  ) => {
    setBusyAdjId(id);
    try {
      const res = await fetch(`/api/payroll-adjustments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update request.");
      toast.success(status === "approved" ? "Adjustment approved." : "Adjustment rejected.");
      await loadAdjustments(fileMeta.dateRange);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyAdjId(null);
    }
  };

  const handleDeleteAdj = async (id: string) => {
    setBusyAdjId(id);
    try {
      const res = await fetch(`/api/payroll-adjustments/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove item.");
      toast.success("Adjustment removed.");
      await loadAdjustments(fileMeta.dateRange);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to remove item.");
    } finally {
      setBusyAdjId(null);
    }
  };

  const pendingAdjustmentsCount = useMemo(
    () => adjustmentRequests.filter((r) => r.status === "pending").length,
    [adjustmentRequests]
  );

  // Hard-block reminder: active employees in this cutoff who have a due/overdue 3-month probation review
  const dueProbation3mReviews = useMemo(() => {
    if (!todayPhYmd || dbEmployees.length === 0 || payrollResults.length === 0) {
      return [] as Array<{ biometricId: string; name: string; dueDate: string }>;
    }
    const cutoffBioIds = new Set(
      payrollResults.map((r) => String(r.biometricId).trim())
    );
    const out: Array<{ biometricId: string; name: string; dueDate: string }> = [];
    for (const emp of dbEmployees) {
      const bio = String(emp.biometric_id ?? "").trim();
      if (!bio || !cutoffBioIds.has(bio)) continue;
      const rawReg = emp.regular_employee;
      const isRegular =
        rawReg === true ||
        String(rawReg || "").toLowerCase() === "yes" ||
        String(rawReg || "").toLowerCase() === "true";
      const milestone = computeProbationMilestone(
        {
          hire_date: emp.hire_date ? String(emp.hire_date) : null,
          regular_employee: isRegular,
          is_active: emp.is_active !== false,
          probation_3m_reviewed_at: emp.probation_3m_reviewed_at
            ? String(emp.probation_3m_reviewed_at)
            : null,
        },
        todayPhYmd,
        30
      );
      if (
        milestone &&
        milestone.stage === "3m_review" &&
        milestone.daysRemaining <= 0
      ) {
        out.push({
          biometricId: bio,
          name: String(emp.employee_name || emp.name || `#${bio}`),
          dueDate: milestone.dueDate,
        });
      }
    }
    return out;
  }, [todayPhYmd, dbEmployees, payrollResults]);

  const visibleAdjustments = useMemo(() => {
    if (adjFilter === "all") return adjustmentRequests;
    return adjustmentRequests.filter((r) => r.status === adjFilter);
  }, [adjustmentRequests, adjFilter]);

  const handleDecision = (
    biometricId: string | number,
    employeeName: string,
    date: string,
    status: OtDecision,
    hours: number,
    multiplier: number,
    currentVal: { status: OtDecision; hours: number; multiplier: number; tiers?: OtTier[] },
    tiers?: OtTier[]
  ) => {
    const cleanTiers =
      Array.isArray(tiers) && tiers.length > 0
        ? tiers.map((t) => ({
            hours: Math.max(0, Number(t.hours) || 0),
            multiplier: Math.max(0, Number(t.multiplier) || 1.25),
            overtimeType: t.overtimeType,
          }))
        : undefined;
    const calc = cleanTiers ? calculateOtTiersPay(cleanTiers, 1) : null;
    const cleanHours = calc ? calc.totalHours : Math.max(0, hours);
    const primaryMult = calc ? calc.primaryMultiplier : multiplier;
    submitAdjustmentRequest({
      biometricId,
      employeeName,
      logDate: date,
      fieldType: "ot_action",
      currentValue: currentVal,
      proposedValue: {
        status,
        hours: cleanHours,
        multiplier: primaryMult,
        ...(cleanTiers ? { tiers: cleanTiers } : {}),
      },
      label: `OT Action (${date})`,
    });
  };

  const handleDaysCreditedChange = (
    biometricId: string | number,
    employeeName: string,
    date: string,
    nextVal: number,
    currentVal: number
  ) => {
    if (nextVal === currentVal) return;
    submitAdjustmentRequest({
      biometricId,
      employeeName,
      logDate: date,
      fieldType: "days_credited",
      currentValue: currentVal,
      proposedValue: nextVal,
      label: `Credited Days (${date})`,
    });
  };

  const handleLateUtChange = (
    biometricId: string | number,
    employeeName: string,
    date: string,
    nextVal: number,
    currentVal: number
  ) => {
    if (nextVal === currentVal) return;
    submitAdjustmentRequest({
      biometricId,
      employeeName,
      logDate: date,
      fieldType: "late_ut",
      currentValue: currentVal,
      proposedValue: nextVal,
      label: `Late/UT Hours (${date})`,
    });
  };

  const addAdditionalDeduction = (
    biometricId: string | number,
    employeeName: string,
    name: string,
    amount: number
  ) => {
    submitAdjustmentRequest({
      biometricId,
      employeeName,
      logDate: null,
      fieldType: "additional_deduction",
      currentValue: null,
      proposedValue: { name, amount: round2(amount) },
      label: `Deduction: ${name}`,
    });
  };

  const removeAdditionalDeduction = (_biometricId: string | number, id: string) => {
    if (!isSuperAdmin) return;
    handleDeleteAdj(id);
  };

  const addAdditionalEarning = (
    biometricId: string | number,
    employeeName: string,
    name: string,
    amount: number
  ) => {
    submitAdjustmentRequest({
      biometricId,
      employeeName,
      logDate: null,
      fieldType: "additional_earning",
      currentValue: null,
      proposedValue: { name, amount: round2(amount) },
      label: `Earning: ${name}`,
    });
  };

  const removeAdditionalEarning = (_biometricId: string | number, id: string) => {
    if (!isSuperAdmin) return;
    handleDeleteAdj(id);
  };

  const handleBulkRejectPending = () => {
    if (!window.confirm("Are you sure you want to REJECT all pending Biometric OT?")) return;
    const newDecisions = { ...otDecisions };
    reconciledSummaries.forEach(emp => {
      if (emp.isOtExempt) return;
      emp.dailyLogs.forEach(item => {
        if (item.otStatus === 'pending' && item.biometricOtHours > 0 && !item.formApprovedOtHours) {
          const key = `${emp.biometricId}_${item.date}`;
          newDecisions[key] = { status: 'rejected', hours: 0, multiplier: 1.25 };
        }
      });
    });
    setOtDecisions(newDecisions);
  };

  const handleExportCSV = () => {
    const headers = ["Biometric ID", "Name", "Department", "Days Worked", "Basic Pay", "OT Pay", "Attendance Ded.", "Statutory/Tax", "Additional Ded.", "Additional Earn.", "Net Pay"];
    const rows = payrollResults.map(res => {
      const summary = reconciledSummaries.find(s => s.biometricId === res.biometricId);
      return [
        res.biometricId, `"${res.employeeName}"`, `"${summary?.department || 'N/A'}"`, res.totalDays,
        res.grossBasicPay.toFixed(2), res.totalApprovedOtPay.toFixed(2), res.totalAttendanceDeductionAmount.toFixed(2),
        res.totalStatutoryAndTaxDeductions.toFixed(2), res.additionalDeductionsTotal.toFixed(2), res.additionalEarningsTotal.toFixed(2), res.netPay.toFixed(2)
      ].join(",");
    });
    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Payroll_${(fileMeta.dateRange || "Period").replace(/\s+/g, '_').replace(/~/g, 'to')}.csv`;
    link.click();
  };

  const bankByBioId = useMemo(() => {
    const map = new Map<string, { bankName: string | null; bankAccountNumber: string | null }>();
    dbEmployees.forEach((emp: any) => {
      const bio = String(emp.biometric_id ?? emp.id ?? "").trim();
      if (!bio) return;
      map.set(bio, {
        bankName: emp.bank_name ? String(emp.bank_name) : null,
        bankAccountNumber: emp.bank_account_number ? String(emp.bank_account_number) : null,
      });
    });
    return map;
  }, [dbEmployees]);

  const openStep3BpiExport = () => {
    const candidates: BpiExportCandidate[] = payrollResults.map((res) => {
      const bio = String(res.biometricId).trim();
      const bank = bankByBioId.get(bio);
      return {
        biometricId: bio,
        employeeName: res.employeeName,
        netPay: res.netPay,
        bankName: bank?.bankName ?? null,
        bankAccountNumber: bank?.bankAccountNumber ?? null,
      };
    });
    setBpiExportConfig({
      title: `BPI Export (${fileMeta.dateRange || "Current Cutoff"})`,
      fileNameBase: (fileMeta.dateRange || "Cutoff").replace(/\s+/g, "_").replace(/~/g, "to"),
      defaultRemarkSuffix: "",
      candidates,
    });
  };

  const openSavedBpiExport = () => {
    if (!activeSavedGroup) return;
    const is13th = activeSavedGroup.date_range.toLowerCase().includes("13th");
    const candidates: BpiExportCandidate[] = activeSavedGroup.rows.map((p: any) => {
      const bio = String(p.employee_id || "").trim();
      const bank = bankByBioId.get(bio);
      return {
        biometricId: bio,
        employeeName: String(p.employee_name || "Employee"),
        netPay: Number(p.net_pay || 0),
        bankName: bank?.bankName ?? null,
        bankAccountNumber: bank?.bankAccountNumber ?? null,
      };
    });
    setBpiExportConfig({
      title: `BPI Export (${activeSavedGroup.date_range})`,
      fileNameBase: activeSavedGroup.date_range.replace(/\s+/g, "_").replace(/~/g, "to"),
      defaultRemarkSuffix: is13th ? "13th" : "",
      candidates,
    });
  };

  const handlePublishPayroll = async () => {
    if (!window.confirm("Publish payroll to employee portals?")) return;
    setIsPublishing(true);
    try {
      const payload = payrollResults.map(res => {
        const summary = reconciledSummaries.find(s => s.biometricId === res.biometricId);
        return {
          employee_id: String(res.biometricId), employee_name: res.employeeName, date_range: fileMeta.dateRange || "Unknown",
          department: summary?.department || "N/A", hourly_rate: round2(res.hourlyRate), daily_rate: round2(res.dailyRate),
          basic_pay: round2(res.grossBasicPay), ot_pay: round2(res.totalApprovedOtPay), attendance_deductions: round2(res.totalAttendanceDeductionAmount),
          sss: round2(res.sssContribution), philhealth: round2(res.philhealthContribution), pagibig: round2(res.pagibigContribution), tax: round2(res.withholdingTax),
          net_pay: round2(res.netPay), daily_logs: summary?.dailyLogs || [],
          additional_deductions: res.additionalDeductions,
          additional_earnings: res.additionalEarnings
        };
      });
      const res = await fetch('/api/publish-payroll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payslips: payload }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(`Successfully published ${data.count} payslips!`);
      localStorage.removeItem('payroll_draft');
      const publishedRange = fileMeta.dateRange || "Unknown";
      await loadSavedPayrolls();
      setSelectedSavedPeriod(publishedRange);
      setActiveTab('history');
    } catch (e: any) { toast.error(`Error: ${e.message}`); } finally { setIsPublishing(false); }
  };

  // Group saved payslips by date_range for the Published Payrolls History tab
  const savedPeriodGroups = useMemo(() => {
    const map = new Map<string, { date_range: string; created_at: string; rows: any[]; totalNetPay: number }>();
    savedPayslips.forEach((p) => {
      const range = String(p.date_range || "Unknown");
      const existing = map.get(range);
      const net = Number(p.net_pay || 0);
      if (!existing) {
        map.set(range, {
          date_range: range,
          created_at: String(p.created_at || ""),
          rows: [p],
          totalNetPay: round2(net),
        });
      } else {
        existing.rows.push(p);
        existing.totalNetPay = round2(existing.totalNetPay + net);
      }
    });
    map.forEach((group) => {
      group.rows.sort((a, b) =>
        String(a.employee_name || "").localeCompare(String(b.employee_name || ""), undefined, { sensitivity: "base" })
      );
    });
    return Array.from(map.values());
  }, [savedPayslips]);

  const activeSavedGroup = useMemo(() => {
    if (savedPeriodGroups.length === 0) return null;
    return (
      savedPeriodGroups.find((g) => g.date_range === selectedSavedPeriod) ||
      savedPeriodGroups[0]
    );
  }, [savedPeriodGroups, selectedSavedPeriod]);

  const openSavedPayslipModal = (slip: any) => {
    if (isThirteenthMonthPayslip(slip)) {
      setSelectedThirteenthSlip(slip);
      return;
    }
    const addEarn = Array.isArray(slip.additional_earnings) ? slip.additional_earnings : [];
    const addDed = Array.isArray(slip.additional_deductions) ? slip.additional_deductions : [];
    const addEarnTotal = round2(addEarn.reduce((s: number, e: any) => s + Number(e?.amount || 0), 0));
    const addDedTotal = round2(addDed.reduce((s: number, d: any) => s + Number(d?.amount || 0), 0));
    const logs = Array.isArray(slip.daily_logs) ? slip.daily_logs : [];
    const totalDays = round2(logs.reduce((s: number, l: any) => s + Number(l?.daysCredited || 0), 0));
    const totalOtHours = round2(logs.reduce((s: number, l: any) => s + Number(l?.payableOtHours || 0), 0));
    const sss = Number(slip.sss || 0);
    const philhealth = Number(slip.philhealth || 0);
    const pagibig = Number(slip.pagibig || 0);
    const tax = Number(slip.tax || 0);
    const statDed = round2((sss + philhealth + pagibig + tax) / 2);

    const payrollRow: PayrollRow = {
      biometricId: slip.employee_id,
      employeeName: slip.employee_name || "Employee",
      hourlyRate: Number(slip.hourly_rate || 0),
      dailyRate: Number(slip.daily_rate || round2(Number(slip.hourly_rate || 0) * 8)),
      grossBasicPay: Number(slip.basic_pay || 0),
      totalApprovedOtPay: Number(slip.ot_pay || 0),
      totalAttendanceDeductionAmount: Number(slip.attendance_deductions || 0),
      totalDeductionHours: 0,
      totalStatutoryAndTaxDeductions: statDed,
      netPay: Number(slip.net_pay || 0),
      totalDays,
      sssContribution: sss,
      philhealthContribution: philhealth,
      pagibigContribution: pagibig,
      withholdingTax: tax,
      totalApprovedOtHours: totalOtHours,
      additionalEarnings: addEarn,
      additionalEarningsTotal: addEarnTotal,
      additionalDeductions: addDed,
      additionalDeductionsTotal: addDedTotal,
    };

    const summaryObj: EmployeeSummary = {
      biometricId: slip.employee_id,
      employeeName: slip.employee_name || "Employee",
      department: slip.department || "N/A",
      restDays: [],
      shiftLabel: "",
      isRegularEmployee: true,
      hourlyRate: Number(slip.hourly_rate || 0),
      dailyRate: Number(slip.daily_rate || Number(slip.hourly_rate || 0) * 8),
      isMatchedInSupabase: true,
      totalDays,
      totalLateMins: 0,
      totalLateDeductionHours: 0,
      totalUndertimeMins: 0,
      totalUndertimeDeductionHours: 0,
      totalBiometricOtHours: 0,
      totalApprovedOtHours: totalOtHours,
      totalApprovedOtPay: Number(slip.ot_pay || 0),
      sssContribution: sss,
      philhealthContribution: philhealth,
      pagibigContribution: pagibig,
      withholdingTax: tax,
      dailyLogs: logs,
    };

    setPayslipData({
      payroll: payrollRow,
      summary: summaryObj,
      dateRangeLabel: String(slip.date_range || ""),
    });
  };

  const handleExportSavedCSV = () => {
    if (!activeSavedGroup) return;
    const headers = ["Biometric ID", "Name", "Department", "Basic Pay", "OT Pay", "Attendance Ded.", "Statutory/Tax (Cutoff)", "Net Pay"];
    const rows = activeSavedGroup.rows.map((p: any) => {
      const stat = round2((Number(p.sss || 0) + Number(p.philhealth || 0) + Number(p.pagibig || 0) + Number(p.tax || 0)) / 2);
      return [
        p.employee_id,
        `"${p.employee_name || ''}"`,
        `"${p.department || 'N/A'}"`,
        Number(p.basic_pay || 0).toFixed(2),
        Number(p.ot_pay || 0).toFixed(2),
        Number(p.attendance_deductions || 0).toFixed(2),
        stat.toFixed(2),
        Number(p.net_pay || 0).toFixed(2),
      ].join(",");
    });
    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Saved_Payroll_${activeSavedGroup.date_range.replace(/\s+/g, "_").replace(/~/g, "to")}.csv`;
    link.click();
  };

  const handleAddExpo = () => {
    if (!newExpoStartDate || !newExpoEndDate || selectedExpoEmployees.length === 0) return;
    if (newExpoStartDate > newExpoEndDate) {
       alert("End Date must be after Start Date.");
       return;
    }
    const datesToAdd = getDatesInRange(newExpoStartDate, newExpoEndDate);
    setExpoDates(prev => {
      const updated = { ...prev };
      datesToAdd.forEach(date => {
        const existing = updated[date] || [];
        updated[date] = Array.from(new Set([...existing, ...selectedExpoEmployees]));
      });
      return updated;
    });
    setNewExpoStartDate("");
    setNewExpoEndDate("");
    setSelectedExpoEmployees([]);
    setExpoSearch("");
  };

  const removeExpo = (date: string) => {
    setExpoDates(prev => {
      const copy = { ...prev };
      delete copy[date];
      return copy;
    });
  };

  const toggleExpoEmployee = (id: string) => {
    setSelectedExpoEmployees(prev => 
      prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]
    );
  };

  const filteredDbEmployees = dbEmployees
    .filter(e => 
      String(e.employee_name || e.name || "").toLowerCase().includes(expoSearch.toLowerCase())
    )
    .sort((a, b) =>
      String(a.employee_name || a.name || "").localeCompare(String(b.employee_name || b.name || ""), undefined, { sensitivity: 'base' })
    );

  return (
    <PortalShell activeApp="payroll" defaultRole="admin" fullWidth>
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Payroll Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
            Run semi-monthly cutoff payrolls, inspect published history, and compute annual 13th-month pay.
          </p>
        </div>
        {payrollMode === 'cutoff' && (
          <div className="flex gap-2">
            <button
              onClick={clearDraft}
              className="h-10 sm:h-9 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-900/30 dark:text-rose-300 dark:hover:bg-rose-900/50 transition cursor-pointer"
            >
              Clear Draft
            </button>
          </div>
        )}
      </div>

      {/* Level 1: Primary Payroll Mode Switcher */}
      <div className="space-y-2.5 print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs dark:border-white/10 dark:bg-neutral-900">
          <button
            type="button"
            onClick={() => selectCutoffTab(records.length > 0 ? lastCutoffTab : 'setup')}
            className={`h-10 rounded-lg px-3.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
              payrollMode === 'cutoff'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white'
            }`}
          >
            <span>Run Cutoff Payroll</span>
            {records.length > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  payrollMode === 'cutoff'
                    ? 'bg-blue-500 text-white'
                    : 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                }`}
              >
                Draft
              </span>
            )}
            {dueProbation3mReviews.length > 0 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 dark:border-rose-500/40 dark:bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold">
                  Publish Locked: Pending 3-Month Probation Review ({dueProbation3mReviews.length})
                </div>
                <div>
                  Approve the 3-month review first so their daily rate updates before publishing:{" "}
                  <strong>
                    {dueProbation3mReviews
                      .map((r) => `${r.name} (due ${r.dueDate})`)
                      .join(", ")}
                  </strong>
                  .
                </div>
              </div>
              <Link
                href="/employees/admin"
                className="inline-flex h-10 sm:h-9 items-center justify-center rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 shrink-0"
              >
                Approve in Employees →
              </Link>
            </div>
          )}

          {pendingAdjustmentsCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingAdjustmentsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`h-10 rounded-lg px-3.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
              payrollMode === 'history'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white'
            }`}
          >
            <span>Published Payrolls</span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                payrollMode === 'history'
                  ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300'
              }`}
            >
              {savedPeriodGroups.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('thirteenth_month')}
            className={`h-10 rounded-lg px-3.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
              payrollMode === 'thirteenth_month'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white'
            }`}
          >
            <span>13th-Month Pay</span>
          </button>
        </div>

        {/* Level 2: Cutoff Workflow Steps (only visible in Run Cutoff Payroll) */}
        {payrollMode === 'cutoff' && (
          <div className="flex flex-wrap rounded-xl border border-slate-200 bg-slate-100 p-1.5 gap-1.5 dark:border-white/10 dark:bg-neutral-900">
            <button
              type="button"
              onClick={() => selectCutoffTab('setup')}
              className={`flex-1 min-w-[115px] h-10 sm:h-9 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer ${
                activeTab === 'setup'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              1. Setup
            </button>
            <button
              type="button"
              onClick={() => selectCutoffTab('reconcile')}
              className={`flex-1 min-w-[115px] h-10 sm:h-9 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                activeTab === 'reconcile'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
              disabled={records.length === 0}
            >
              2. Reconcile
            </button>
            <button
              type="button"
              onClick={() => selectCutoffTab('approvals')}
              className={`flex-1 min-w-[120px] h-10 sm:h-9 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                activeTab === 'approvals'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <span>Approvals</span>
              {dueProbation3mReviews.length > 0 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 dark:border-rose-500/40 dark:bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold">
                  Publish Locked: Pending 3-Month Probation Review ({dueProbation3mReviews.length})
                </div>
                <div>
                  Approve the 3-month review first so their daily rate updates before publishing:{" "}
                  <strong>
                    {dueProbation3mReviews
                      .map((r) => `${r.name} (due ${r.dueDate})`)
                      .join(", ")}
                  </strong>
                  .
                </div>
              </div>
              <Link
                href="/employees/admin"
                className="inline-flex h-10 sm:h-9 items-center justify-center rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 shrink-0"
              >
                Approve in Employees →
              </Link>
            </div>
          )}

          {pendingAdjustmentsCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingAdjustmentsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => selectCutoffTab('payroll')}
              className={`flex-1 min-w-[130px] h-10 sm:h-9 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                activeTab === 'payroll'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
              disabled={records.length === 0}
            >
              3. Final Masterlist
            </button>
          </div>
        )}
      </div>

      {payrollMode === 'cutoff' && draftUpdatedBy && records.length > 0 && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2 text-xs text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span>
            Shared Active Draft: <strong>{fileMeta.dateRange || "Uploaded File"}</strong> (Last updated by <strong>{draftUpdatedBy}</strong>)
          </span>
          <span className="font-semibold">
            {isSuperAdmin ? "SuperAdmin Access" : "Admin Access (Proposed Edits require SuperAdmin Approval)"}
          </span>
        </div>
      )}

      <div className="print:hidden">
      {/* ================= STEP 1: SETUP ================= */}
      {activeTab === 'setup' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Holiday Manager */}
            <div className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10">
              <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">Holiday Manager</h2>
              <div className="flex flex-wrap gap-2 mb-4">
                <input
                  type="date"
                  value={newHolidayDate}
                  onChange={e => setNewHolidayDate(e.target.value)}
                  className="bg-white text-slate-900 px-3 py-2 rounded-lg border border-slate-300 text-sm dark:bg-neutral-800 dark:text-white dark:border-white/10"
                />
                <select
                  value={newHolidayType}
                  onChange={e => setNewHolidayType(e.target.value as any)}
                  className="bg-white text-slate-900 px-3 py-2 rounded-lg border border-slate-300 text-sm dark:bg-neutral-800 dark:text-white dark:border-white/10"
                >
                  <option value="regular">Regular (Paid)</option>
                  <option value="special">Special (Unpaid)</option>
                </select>
                <button
                  onClick={() => { if(newHolidayDate) { setHolidays(prev => ({...prev, [newHolidayDate]: newHolidayType})); setNewHolidayDate(""); } }}
                  className="bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer"
                >
                  Add
                </button>
              </div>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-neutral-300">
                {Object.entries(holidays).map(([date, type]) => (
                  <li key={date} className="flex justify-between items-center bg-slate-50 border border-slate-200 dark:bg-neutral-800 dark:border-white/5 px-3 py-2 rounded-lg">
                    <span>
                      <span className="font-mono">{date}</span> -{' '}
                      <span className={type === 'regular' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                        {type.toUpperCase()}
                      </span>
                    </span>
                    <button onClick={() => setHolidays(prev => { const n = {...prev}; delete n[date]; return n; })} className="text-rose-600 hover:text-rose-700 dark:text-rose-400 text-xs font-semibold cursor-pointer">Remove</button>
                  </li>
                ))}
                {Object.keys(holidays).length === 0 && <p className="text-slate-400 dark:text-neutral-500">No holidays added.</p>}
              </ul>
            </div>

            {/* Employee Schedule */}
            <div className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 flex flex-col">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Employee Schedule
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Loaded from each employee&apos;s profile. Adjust here for temporary one-cutoff overrides.
                  </p>
                </div>
                <Link
                  href="/employees/admin"
                  className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 shrink-0"
                >
                  Edit Permanent →
                </Link>
              </div>
              <input
                type="text"
                value={scheduleSearch}
                onChange={(e) => setScheduleSearch(e.target.value)}
                placeholder="Filter employee schedule..."
                className="mb-3 w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
              />
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                {dbEmployees
                  .filter((e) => {
                    const q = scheduleSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      String(e.employee_name || e.name || "").toLowerCase().includes(q) ||
                      String(e.biometric_id || "").includes(q) ||
                      String(e.department || "").toLowerCase().includes(q)
                    );
                  })
                  .sort((a, b) =>
                    String(a.employee_name || a.name || "").localeCompare(
                      String(b.employee_name || b.name || ""),
                      undefined,
                      { sensitivity: "base" }
                    )
                  )
                  .map((emp) => {
                    const bioKey = String(emp.biometric_id ?? emp.id);
                    const sched = resolveEmployeeSchedule(emp);
                    const isOverridden = restDays[bioKey] !== undefined;
                    const activeDays = isOverridden ? restDays[bioKey] : sched.rest_days;
                    const shiftOverride = empShiftOverrides[bioKey];
                    const activeShiftPreset: ShiftPreset = normalizeShiftPreset(
                      shiftOverride ?? sched.shift_preset
                    );
                    const isShiftOverridden = Boolean(
                      shiftOverride && normalizeShiftPreset(shiftOverride) !== sched.shift_preset
                    );
                    const dayOverrides = getDayOverridesList(sched.day_shift_overrides);
                    return (
                      <div
                        key={bioKey}
                        className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-white/10 dark:bg-neutral-800/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {emp.employee_name || emp.name}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              #{bioKey}
                            </span>
                            <select
                              value={activeShiftPreset}
                              onChange={(e) => {
                                const next = normalizeShiftPreset(e.target.value);
                                setEmpShiftOverrides((prev) => {
                                  const copy = { ...prev };
                                  if (next === sched.shift_preset) {
                                    delete copy[bioKey];
                                  } else {
                                    copy[bioKey] = next;
                                  }
                                  return copy;
                                });
                              }}
                              title="Temporary cutoff shift override (does not change permanent profile)"
                              className={`rounded border px-1.5 py-0.5 text-[11px] font-medium outline-none cursor-pointer ${
                                isShiftOverridden
                                  ? "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
                                  : "border-slate-200 bg-white text-blue-600 dark:border-white/10 dark:bg-neutral-900 dark:text-blue-400"
                              }`}
                            >
                              <option value="regular">Regular (9AM–5PM)</option>
                              <option value="morning">Morning (8AM–4PM)</option>
                              <option value="mid">Mid (12PM–8PM)</option>
                              {sched.shift_preset === "custom" && (
                                <option value="custom">
                                  {formatShiftShortLabel(sched)}
                                </option>
                              )}
                            </select>
                            {dayOverrides.map((ov) => (
                              <span
                                key={ov.day}
                                className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                              >
                                {ov.dayLabel}: {ov.shortLabel}
                              </span>
                            ))}
                          </div>
                          {isOverridden ? (
                            <button
                              type="button"
                              onClick={() =>
                                setRestDays((prev) => {
                                  const next = { ...prev };
                                  delete next[bioKey];
                                  return next;
                                })
                              }
                              className="text-[11px] font-semibold text-amber-600 hover:underline dark:text-amber-400 shrink-0 cursor-pointer"
                            >
                              Temp Override (Reset)
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400 shrink-0">
                              Default: {formatRestDaysLabel(sched.rest_days)}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {DAY_SHORT_LABELS.map((day, i) => {
                            const selected = activeDays.includes(i);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => {
                                  const nextDays = selected
                                    ? activeDays.filter((d) => d !== i)
                                    : [...activeDays, i].sort((a, b) => a - b);
                                  setRestDays((prev) => ({
                                    ...prev,
                                    [bioKey]: nextDays,
                                  }));
                                }}
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded transition cursor-pointer ${
                                  selected
                                    ? isOverridden
                                      ? "bg-amber-500 text-white"
                                      : "bg-blue-600 text-white"
                                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 dark:bg-neutral-800 dark:text-neutral-400 dark:border-white/10"
                                }`}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* EXPO MANAGER */}
          <div className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10">
             <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">Expo Manager</h2>
             
             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                   <div className="flex gap-2 items-center">
                      <div className="flex-1">
                         <label className="block text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-1">Start Date</label>
                         <input type="date" value={newExpoStartDate} onChange={e => setNewExpoStartDate(e.target.value)} className="w-full bg-white text-slate-900 px-3 py-2 rounded-lg border border-slate-300 text-sm dark:bg-neutral-800 dark:text-white dark:border-white/10" />
                      </div>
                      <span className="text-slate-400 dark:text-neutral-500 mt-5 text-xs">to</span>
                      <div className="flex-1">
                         <label className="block text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-1">End Date</label>
                         <input type="date" value={newExpoEndDate} onChange={e => setNewExpoEndDate(e.target.value)} className="w-full bg-white text-slate-900 px-3 py-2 rounded-lg border border-slate-300 text-sm dark:bg-neutral-800 dark:text-white dark:border-white/10" />
                      </div>
                   </div>

                   <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-neutral-400 mb-1">Select Employees</label>
                      <input type="text" placeholder="Search employee..." value={expoSearch} onChange={e => setExpoSearch(e.target.value)} className="w-full bg-white text-slate-900 px-3 py-2 rounded-t-lg border border-slate-300 border-b-0 text-sm dark:bg-neutral-800 dark:text-white dark:border-white/10" />
                      <div className="h-48 overflow-y-auto bg-slate-50 border border-slate-300 rounded-b-lg p-2 space-y-1 dark:bg-neutral-800 dark:border-white/10">
                         {filteredDbEmployees.map(emp => {
                            const id = String(emp.biometric_id || emp.id);
                            const name = emp.employee_name || emp.name || "Unknown";
                            return (
                               <label key={id} className="flex items-center gap-2 p-1.5 hover:bg-slate-200/60 dark:hover:bg-white/5 rounded cursor-pointer">
                                  <input type="checkbox" checked={selectedExpoEmployees.includes(id)} onChange={() => toggleExpoEmployee(id)} className="rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-white/20 dark:bg-neutral-900" />
                                  <span className="text-sm text-slate-800 dark:text-neutral-200">{name} <span className="text-slate-400 dark:text-neutral-500 text-xs">(#{id})</span></span>
                               </label>
                            );
                         })}
                      </div>
                      <div className="flex justify-between mt-2">
                         <button onClick={() => setSelectedExpoEmployees(dbEmployees.map(e => String(e.biometric_id || e.id)))} className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer">Select All</button>
                         <button onClick={() => setSelectedExpoEmployees([])} className="text-xs text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer">Clear</button>
                      </div>
                   </div>

                   <button onClick={handleAddExpo} disabled={!newExpoStartDate || !newExpoEndDate || selectedExpoEmployees.length === 0} className="w-full bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white font-semibold py-2.5 rounded-lg text-sm transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                      Add Expo Date Range
                   </button>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 overflow-y-auto max-h-[400px] dark:bg-neutral-800/50 dark:border-white/10">
                   <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Added Expo Dates</h3>
                   {Object.keys(expoDates).length === 0 ? (
                      <p className="text-slate-400 dark:text-neutral-500 text-sm">No expo dates added.</p>
                   ) : (
                      <ul className="space-y-2 text-sm text-slate-700 dark:text-neutral-300">
                         {Object.entries(expoDates).sort().map(([date, empIds]) => (
                            <li key={date} className="flex flex-col bg-white p-3 rounded-lg border border-slate-200 dark:bg-neutral-900 dark:border-white/5">
                               <div className="flex justify-between items-center mb-1">
                                  <span className="font-mono font-semibold text-slate-900 dark:text-white">{date}</span>
                                  <button onClick={() => removeExpo(date)} className="text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 text-xs font-semibold cursor-pointer">Remove</button>
                               </div>
                               <span className="text-xs text-slate-500 dark:text-neutral-400">{empIds.length} employee(s) tagged</span>
                            </li>
                         ))}
                      </ul>
                   )}
                </div>
             </div>
          </div>

          <div className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
             <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Upload Attendance File</h2>
                <p className="text-sm text-slate-500 dark:text-neutral-400">{records.length > 0 ? "A draft is currently loaded. Uploading a new file will replace the draft." : "Upload your biometric Excel file (.xls or .xlsx) to evaluate attendance."}</p>
             </div>
             <label className="cursor-pointer inline-flex items-center justify-center px-5 py-2.5 rounded-lg text-sm font-semibold bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white shadow-xs transition shrink-0">
                Choose File
                <input type="file" accept=".xls,.xlsx" className="hidden" onChange={handleFileUpload} />
             </label>
          </div>
        </div>
      )}

      {/* ================= STEP 2: RECONCILE ================= */}
      {activeTab === 'reconcile' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10">
             <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                <input type="text" placeholder="Search name..." value={searchName} onChange={e => setSearchName(e.target.value)} className="bg-slate-50 text-slate-900 px-3.5 py-2 rounded-lg border border-slate-200 text-sm w-full sm:w-64 focus:bg-white focus:border-blue-600 focus:outline-none dark:bg-neutral-800 dark:text-white dark:border-white/10" />
                <select value={filterMode} onChange={e => setFilterMode(e.target.value as any)} className="bg-slate-50 text-slate-900 px-3.5 py-2 rounded-lg border border-slate-200 text-sm focus:bg-white focus:border-blue-600 focus:outline-none dark:bg-neutral-800 dark:text-white dark:border-white/10">
                  <option value="all">Show All</option>
                  <option value="pending">Pending Review Only</option>
                  <option value="resolved">Resolved Only</option>
                </select>
             </div>
             <button onClick={handleBulkRejectPending} className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-600 hover:text-white dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30 dark:hover:bg-rose-600 dark:hover:text-white transition cursor-pointer">
               Reject All Pending Bio OT
             </button>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 overflow-hidden max-h-[70vh] overflow-y-auto">
             <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-white/10">
                   <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Dept</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                   </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                   {groupedReconcile.length === 0 ? (
                     <tr><td colSpan={4} className="text-center py-8 text-slate-400 dark:text-neutral-500">No records found for this filter.</td></tr>
                   ) : groupedReconcile.map((group: any) => {
                      const isResolved = resolvedEmployees[String(group.biometricId)];
                      
                      return (
                         <tr key={group.biometricId} className={`transition-colors ${isResolved ? 'bg-emerald-50/40 hover:bg-emerald-50/80 border-l-4 border-l-emerald-500 dark:bg-emerald-950/20 dark:hover:bg-emerald-900/30' : 'hover:bg-slate-50 border-l-4 border-l-transparent dark:bg-neutral-900/40 dark:hover:bg-white/5'}`}>
                            <td className="px-4 py-3.5 text-sm font-semibold text-slate-900 dark:text-white">{group.employeeName} <span className="text-slate-400 dark:text-neutral-500 font-normal text-xs font-mono">(#{group.biometricId})</span></td>
                            <td className="px-4 py-3.5 text-slate-600 dark:text-neutral-400">{group.department}</td>
                            <td className="px-4 py-3.5">
                               {isResolved ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                                     Resolved
                                  </span>
                               ) : (
                                  <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                                    Needs Review
                                  </span>
                               )}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                               <button onClick={() => setSelectedEmployeeId(String(group.biometricId))} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${isResolved ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700' : 'bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white'}`}>
                                  {isResolved ? 'Edit' : 'Review'}
                               </button>
                            </td>
                         </tr>
                      );
                   })}
                </tbody>
             </table>
          </div>
        </div>
      )}

      {/* ================= TAB: ADJUSTMENT APPROVALS ================= */}
      {activeTab === 'approvals' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Payroll Adjustment Approvals
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400">
                {isSuperAdmin
                  ? "Review proposed edits to Credited Days, Late/UT, OT Actions, and Additional Earnings/Deductions before publishing."
                  : "Track your proposed edits awaiting SuperAdmin approval. All pending items must be resolved before publishing."}
              </p>
            </div>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-800">
              {(["pending", "approved", "rejected", "all"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAdjFilter(t)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition cursor-pointer ${
                    adjFilter === t
                      ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                  }`}
                >
                  {t} ({t === "all" ? adjustmentRequests.length : adjustmentRequests.filter((r) => r.status === t).length})
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 overflow-hidden">
            {visibleAdjustments.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500 dark:text-neutral-400">
                No {adjFilter === "all" ? "" : adjFilter} payroll adjustment requests for this cutoff.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {visibleAdjustments.map((req) => {
                  const fieldLabel =
                    req.field_type === "days_credited"
                      ? "Credited Days"
                      : req.field_type === "late_ut"
                        ? "Late / Undertime"
                        : req.field_type === "ot_action"
                          ? "OT Action"
                          : req.field_type === "additional_earning"
                            ? "Additional Earning"
                            : "Additional Deduction";

                  const formatVal = (val: any) => {
                    if (val == null) return "—";
                    if (req.field_type === "ot_action" && typeof val === "object") {
                      if (Array.isArray(val.tiers) && val.tiers.length > 0) {
                        const summary = formatOtTiersCompact(val.tiers);
                        return `${String(val.status || "").toUpperCase()} (${summary || "0h"})`;
                      }
                      return `${String(val.status || "").toUpperCase()} (${val.hours ?? 0}h × ${val.multiplier ?? 1.25})`;
                    }
                    if (
                      (req.field_type === "additional_earning" ||
                        req.field_type === "additional_deduction") &&
                      typeof val === "object"
                    ) {
                      return `${val.name}: ₱${Number(val.amount || 0).toFixed(2)}`;
                    }
                    if (req.field_type === "late_ut") return `${val}h`;
                    return String(val);
                  };

                  return (
                    <div key={req.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            {req.employee_name}
                          </span>
                          <span className="font-mono text-xs text-slate-400">
                            #{req.biometric_id}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-neutral-800 dark:text-neutral-300">
                            {fieldLabel}
                          </span>
                          {req.log_date && (
                            <span className="font-mono text-xs text-slate-500 dark:text-neutral-400">
                              {req.log_date}
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              req.status === "approved"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400"
                                : req.status === "rejected"
                                  ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400"
                                  : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400"
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>

                        <div className="text-xs font-mono text-slate-700 dark:text-neutral-200">
                          {req.current_value != null && (
                            <>
                              <span className="text-slate-400 line-through">{formatVal(req.current_value)}</span>
                              <span className="mx-2 text-slate-400">→</span>
                            </>
                          )}
                          <strong className="text-blue-600 dark:text-blue-400">{formatVal(req.proposed_value)}</strong>
                        </div>

                        {req.reason && (
                          <div className="text-xs text-slate-600 dark:text-neutral-400">
                            Reason: {req.reason}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400">
                          Requested by <strong>{req.requested_by || "Admin"}</strong>
                          {req.reviewed_by ? ` · Reviewed by ${req.reviewed_by}` : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {records.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedEmployeeId(String(req.biometric_id))}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                          >
                            Inspect Punches
                          </button>
                        )}
                        {isSuperAdmin && req.status === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={busyAdjId === req.id}
                              onClick={() => handleApproveOrRejectAdj(req.id, "approved")}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyAdjId === req.id}
                              onClick={() => handleApproveOrRejectAdj(req.id, "rejected")}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-600 hover:text-white cursor-pointer disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {req.status === "pending" && !isSuperAdmin && (
                          <button
                            type="button"
                            disabled={busyAdjId === req.id}
                            onClick={() => handleDeleteAdj(req.id)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= STEP 3: PAYROLL ================= */}
      {activeTab === 'payroll' && (
        <div className="space-y-4">
          {dueProbation3mReviews.length > 0 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 dark:border-rose-500/40 dark:bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold">
                  Publish Locked: Pending 3-Month Probation Review ({dueProbation3mReviews.length})
                </div>
                <div>
                  Approve the 3-month review first so their daily rate updates before publishing:{" "}
                  <strong>
                    {dueProbation3mReviews
                      .map((r) => `${r.name} (due ${r.dueDate})`)
                      .join(", ")}
                  </strong>
                  .
                </div>
              </div>
              <Link
                href="/employees/admin"
                className="inline-flex h-10 sm:h-9 items-center justify-center rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 shrink-0"
              >
                Approve in Employees →
              </Link>
            </div>
          )}

          {pendingAdjustmentsCount > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-900 dark:text-amber-300">
                <strong>Publish Locked:</strong> There {pendingAdjustmentsCount === 1 ? "is" : "are"}{" "}
                <strong className="font-mono">{pendingAdjustmentsCount}</strong> proposed payroll adjustment(s) awaiting SuperAdmin approval.
              </div>
              <button
                type="button"
                onClick={() => selectCutoffTab('approvals')}
                className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer shrink-0"
              >
                Review Pending Adjustments →
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10">
            <div>
               <h2 className="text-base font-bold text-slate-900 dark:text-white">Final Masterlist</h2>
               <p className="text-xs text-slate-500 dark:text-neutral-400">
                 Review final amounts before publishing to employee portals ({payrollResults.length} employees).
               </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
               <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-right dark:border-emerald-500/30 dark:bg-emerald-500/10">
                 <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                   Total Net Pay
                 </div>
                 <div className="font-mono text-base font-bold text-emerald-800 dark:text-emerald-300">
                   ₱{round2(payrollResults.reduce((sum, r) => sum + r.netPay, 0)).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                 </div>
               </div>
               <div className="flex flex-wrap gap-2">
                 <button onClick={handleExportCSV} className="h-10 sm:h-9 px-3.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-800 dark:text-white dark:hover:bg-neutral-700 transition cursor-pointer">Export CSV</button>
                 <button type="button" onClick={openStep3BpiExport} disabled={payrollResults.length === 0} className="h-10 sm:h-9 px-3.5 rounded-lg text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 transition cursor-pointer disabled:opacity-50">BPI Export</button>
                 <button onClick={handlePublishPayroll} disabled={isPublishing || pendingAdjustmentsCount > 0 || dueProbation3mReviews.length > 0} className="h-10 sm:h-9 px-4 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">{isPublishing ? "Publishing…" : "Publish Payroll"}</button>
               </div>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 overflow-hidden max-h-[70vh] overflow-y-auto">
             <table className="w-full text-left text-sm border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-white/10">
                   <tr>
                      <th className="px-4 py-3">Biometric ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Basic Pay</th>
                      <th className="px-4 py-3 text-blue-600 dark:text-blue-400">OT Pay</th>
                      <th className="px-4 py-3 text-rose-600 dark:text-rose-400">Deductions</th>
                      <th className="px-4 py-3 text-emerald-700 dark:text-emerald-400">Net Pay</th>
                      <th className="px-4 py-3 text-right">Payslip</th>
                   </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                   {payrollResults.map(res => {
                      const summary = reconciledSummaries.find(s => String(s.biometricId) === String(res.biometricId));
                      return (
                        <tr key={res.biometricId} className="hover:bg-slate-50 dark:hover:bg-white/5">
                           <td className="px-4 py-3 text-slate-500 dark:text-neutral-400 font-mono text-xs">{res.biometricId}</td>
                           <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{res.employeeName}</td>
                           <td className="px-4 py-3 text-slate-700 dark:text-neutral-300 font-mono">₱{res.grossBasicPay.toFixed(2)}</td>
                           <td className="px-4 py-3 text-blue-600 dark:text-blue-400 font-mono">+₱{res.totalApprovedOtPay.toFixed(2)}</td>
                           <td className="px-4 py-3 text-rose-600 dark:text-rose-400 font-mono">-₱{(res.totalAttendanceDeductionAmount + res.totalStatutoryAndTaxDeductions + res.additionalDeductionsTotal).toFixed(2)}</td>
                           <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 font-bold font-mono">₱{res.netPay.toFixed(2)}</td>
                           <td className="px-4 py-3 text-right">
                             {summary && (
                               <button
                                 type="button"
                                 onClick={() => setPayslipData({ payroll: res, summary, dateRangeLabel: fileMeta.dateRange })}
                                 className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                               >
                                 View Basis
                               </button>
                             )}
                           </td>
                        </tr>
                      );
                   })}
                </tbody>
                {payrollResults.length > 0 && (
                  <tfoot className="sticky bottom-0 z-10 bg-slate-50 border-t-2 border-slate-200 font-bold dark:bg-neutral-900 dark:border-white/15">
                    <tr>
                      <td colSpan={2} className="px-4 py-3 text-xs uppercase tracking-wider text-slate-600 dark:text-neutral-300">
                        Grand Total ({payrollResults.length} Employees)
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-900 dark:text-white">
                        ₱{round2(payrollResults.reduce((s, r) => s + r.grossBasicPay, 0)).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 font-mono text-blue-600 dark:text-blue-400">
                        +₱{round2(payrollResults.reduce((s, r) => s + r.totalApprovedOtPay, 0)).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 font-mono text-rose-600 dark:text-rose-400">
                        -₱{round2(payrollResults.reduce((s, r) => s + r.totalAttendanceDeductionAmount + r.totalStatutoryAndTaxDeductions + r.additionalDeductionsTotal, 0)).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 font-mono text-emerald-700 dark:text-emerald-400 text-base">
                        ₱{round2(payrollResults.reduce((s, r) => s + r.netPay, 0)).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
             </table>
          </div>
        </div>
      )}

      {/* ================= TAB 4: PUBLISHED PAYROLLS HISTORY ================= */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Saved &amp; Published Final Payrolls
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400">
                Historical basis of every published payroll run, including daily attendance logs, absences, OT, and net pay.
              </p>
            </div>
            {activeSavedGroup && (
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={activeSavedGroup.date_range}
                  onChange={(e) => setSelectedSavedPeriod(e.target.value)}
                  className="h-10 sm:h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                >
                  {savedPeriodGroups.map((g) => (
                    <option key={g.date_range} value={g.date_range}>
                      {g.date_range} ({g.rows.length} staff)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleExportSavedCSV}
                  className="h-10 sm:h-9 px-3.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-white cursor-pointer"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={openSavedBpiExport}
                  className="h-10 sm:h-9 px-3.5 rounded-lg text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 cursor-pointer"
                >
                  BPI Export
                </button>
              </div>
            )}
          </div>

          {loadingSaved ? (
            <div className="rounded-xl bg-white border border-slate-200 p-12 text-center text-sm text-slate-500 dark:bg-neutral-900 dark:border-white/10">
              Loading saved payroll runs…
            </div>
          ) : !activeSavedGroup ? (
            <div className="rounded-xl bg-white border border-slate-200 p-12 text-center text-sm text-slate-500 dark:bg-neutral-900 dark:border-white/10">
              No published payrolls saved yet. Complete Step 3 and click &ldquo;Publish Payroll&rdquo; to save a final payroll run.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
                  <div className="text-xs text-slate-500 dark:text-neutral-400">Pay Period</div>
                  <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">{activeSavedGroup.date_range}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
                  <div className="text-xs text-slate-500 dark:text-neutral-400">Employees Included</div>
                  <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white">{activeSavedGroup.rows.length}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
                  <div className="text-xs text-slate-500 dark:text-neutral-400">Total Net Payout</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                    ₱{activeSavedGroup.totalNetPay.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              {/* Mobile Expandable Cards (< md) */}
              <div className="md:hidden rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 divide-y divide-slate-200/80 dark:divide-white/10 overflow-hidden">
                {activeSavedGroup.rows.map((slip: any) => {
                  const slipKey = String(slip.id);
                  const isExpanded = expandedSavedSlipId === slipKey;
                  return (
                    <div key={slipKey} className="bg-white dark:bg-neutral-900">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSavedSlipId((prev) =>
                            prev === slipKey ? null : slipKey
                          )
                        }
                        aria-expanded={isExpanded}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {slip.employee_name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                            #{slip.employee_id}
                            {slip.department ? ` · ${slip.department}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-[10px] uppercase tracking-wide text-slate-400 dark:text-neutral-500">
                              Net Pay
                            </div>
                            <div className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                              ₱{Number(slip.net_pay || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                          </div>
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-transform ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          >
                            ▾
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.03] space-y-3">
                          <div className="grid grid-cols-2 gap-2.5 text-xs">
                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-neutral-900">
                              <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                Basic Pay
                              </div>
                              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                                ₱{Number(slip.basic_pay || 0).toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-neutral-900">
                              <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                OT Pay
                              </div>
                              <div className="mt-0.5 font-mono font-semibold text-blue-600 dark:text-blue-400">
                                +₱{Number(slip.ot_pay || 0).toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-neutral-900">
                              <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                Attendance Ded.
                              </div>
                              <div className="mt-0.5 font-mono font-semibold text-rose-600 dark:text-rose-400">
                                -₱{Number(slip.attendance_deductions || 0).toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-neutral-900">
                              <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                Department
                              </div>
                              <div className="mt-0.5 font-semibold text-slate-800 dark:text-neutral-200 truncate">
                                {slip.department || "—"}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => openSavedPayslipModal(slip)}
                              className="flex-1 h-10 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
                            >
                              {isThirteenthMonthPayslip(slip)
                                ? "View 13th-Month Slip"
                                : "View Payslip & Logs"}
                            </button>
                            {isSuperAdmin && !isThirteenthMonthPayslip(slip) && (
                              <button
                                type="button"
                                onClick={() => setEditingPublishedSlip(slip)}
                                className="h-10 rounded-lg border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block rounded-xl bg-white border border-slate-200 shadow-xs dark:bg-neutral-900 dark:border-white/10 max-h-[70vh] overflow-x-auto overflow-y-auto">
                <table className="w-full min-w-[760px] text-left text-sm border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3">Biometric ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Dept</th>
                      <th className="px-4 py-3">Basic Pay</th>
                      <th className="px-4 py-3 text-blue-600 dark:text-blue-400">OT Pay</th>
                      <th className="px-4 py-3 text-rose-600 dark:text-rose-400">Attendance Ded.</th>
                      <th className="px-4 py-3 text-emerald-700 dark:text-emerald-400">Net Pay</th>
                      <th className="px-4 py-3 text-right">Basis &amp; Logs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {activeSavedGroup.rows.map((slip: any) => (
                      <tr key={slip.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                        <td className="px-4 py-3 text-slate-500 dark:text-neutral-400 font-mono text-xs">#{slip.employee_id}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{slip.employee_name}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-neutral-400">{slip.department || "—"}</td>
                        <td className="px-4 py-3 text-slate-700 dark:text-neutral-300 font-mono">₱{Number(slip.basic_pay || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-blue-600 dark:text-blue-400 font-mono">+₱{Number(slip.ot_pay || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-rose-600 dark:text-rose-400 font-mono">-₱{Number(slip.attendance_deductions || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 font-bold font-mono">₱{Number(slip.net_pay || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isSuperAdmin && !isThirteenthMonthPayslip(slip) && (
                              <button
                                type="button"
                                onClick={() => setEditingPublishedSlip(slip)}
                                className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openSavedPayslipModal(slip)}
                              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:border-white/15 dark:bg-neutral-800 dark:text-blue-400 cursor-pointer"
                            >
                              {isThirteenthMonthPayslip(slip)
                                ? "View 13th-Month Slip"
                                : "View Payslip & Logs"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= TAB: 13TH-MONTH PAY ================= */}
      {activeTab === 'thirteenth_month' && (
        <ThirteenthMonthTab
          onPublished={async (dateRangeLabel) => {
            await loadSavedPayrolls();
            setSelectedSavedPeriod(dateRangeLabel);
          }}
        />
      )}

      {/* ================= MODAL: STEP 2 (RECONCILE) ================= */}
      {selectedEmployeeId && (() => {
        const liveEmp = reconciledSummaries.find(e => String(e.biometricId) === selectedEmployeeId);
        if (!liveEmp) return null;
        return (
          <ReconcileModal
            emp={liveEmp}
            payroll={payrollResults.find(r => String(r.biometricId) === String(liveEmp.biometricId))}
            dateRange={fileMeta.dateRange}
            isSuperAdmin={isSuperAdmin}
            pendingRequests={adjustmentRequests}
            canEditMultiplier={true}
            onAddDeduction={(name: string, amount: number) => addAdditionalDeduction(liveEmp.biometricId, liveEmp.employeeName, name, amount)}
            onRemoveDeduction={(id: string) => removeAdditionalDeduction(liveEmp.biometricId, id)}
            onAddEarning={(name: string, amount: number) => addAdditionalEarning(liveEmp.biometricId, liveEmp.employeeName, name, amount)}
            onRemoveEarning={(id: string) => removeAdditionalEarning(liveEmp.biometricId, id)}
            onOpenPayslip={() => {
              const res = payrollResults.find(r => String(r.biometricId) === String(liveEmp.biometricId));
              if (res) setPayslipData({ payroll: res, summary: liveEmp, dateRangeLabel: fileMeta.dateRange });
            }}
            isResolved={!!resolvedEmployees[selectedEmployeeId]}
            onToggleResolved={() => setResolvedEmployees(prev => ({ ...prev, [selectedEmployeeId]: !prev[selectedEmployeeId] }))}
            onClose={() => setSelectedEmployeeId(null)}
            onDaysCredited={(date: string, v: number, currentVal: number) => handleDaysCreditedChange(liveEmp.biometricId, liveEmp.employeeName, date, v, currentVal)}
            onLateUt={(date: string, v: number, currentVal: number) => handleLateUtChange(liveEmp.biometricId, liveEmp.employeeName, date, v, currentVal)}
            onDayShiftChange={(date: string, preset: ShiftPreset) => {
              const bioKey = String(liveEmp.biometricId);
              const dayKey = `${bioKey}_${date}`;
              const rawLog = liveEmp.dailyLogs.find((l) => l.date === date);
              const basePreset = normalizeShiftPreset(
                empShiftOverrides[bioKey] ??
                  rawLog?.shiftPreset ??
                  liveEmp.shiftPreset ??
                  "regular"
              );
              const normalizedNext = normalizeShiftPreset(preset);
              setDailyShiftOverrides((prev) => {
                const next = { ...prev };
                if (normalizedNext === basePreset) {
                  delete next[dayKey];
                } else {
                  next[dayKey] = normalizedNext;
                }
                return next;
              });
            }}
            onDayRestDayToggle={(date: string, nextIsRestDay: boolean | null) => {
              const bioKey = String(liveEmp.biometricId);
              const dayKey = `${bioKey}_${date}`;
              const empRest = restDays[bioKey] ?? liveEmp.restDays ?? [0];
              const defaultRest = empRest.includes(getDayOfWeek(date));
              setDailyRestDayOverrides((prev) => {
                const next = { ...prev };
                if (nextIsRestDay === null || nextIsRestDay === defaultRest) {
                  delete next[dayKey];
                } else {
                  next[dayKey] = nextIsRestDay;
                }
                return next;
              });
            }}
            onDecision={(date: string, status: OtDecision, hours: number, mult: number, currentVal: { status: OtDecision; hours: number; multiplier: number; tiers?: OtTier[] }, tiers?: OtTier[]) => handleDecision(liveEmp.biometricId, liveEmp.employeeName, date, status, hours, mult, currentVal, tiers)}
          />
        );
      })()}
      </div>

      {/* ================= MODAL: BPI EXPORT ================= */}
      {bpiExportConfig && (
        <BpiExportModal
          open={Boolean(bpiExportConfig)}
          title={bpiExportConfig.title}
          fileNameBase={bpiExportConfig.fileNameBase}
          defaultRemarkSuffix={bpiExportConfig.defaultRemarkSuffix}
          candidates={bpiExportConfig.candidates}
          onClose={() => setBpiExportConfig(null)}
        />
      )}

      {/* ================= MODAL: EDIT PUBLISHED PAYSLIP ================= */}
      {editingPublishedSlip && (
        <EditPublishedPayslipModal
          slip={editingPublishedSlip}
          onClose={() => setEditingPublishedSlip(null)}
          onSaved={loadSavedPayrolls}
        />
      )}

      {/* ================= MODAL: PUBLISHED 13TH-MONTH PAYSLIP ================= */}
      {selectedThirteenthSlip && (() => {
        const dailyRate = Number(
          selectedThirteenthSlip.daily_rate ||
            Number(selectedThirteenthSlip.hourly_rate || 0) * 8 ||
            0
        );
        const hourlyRate = Number(
          selectedThirteenthSlip.hourly_rate || (dailyRate ? dailyRate / 8 : 0)
        );
        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedThirteenthSlip(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 print:bg-white print:p-0 print:block print:static print:w-full print:h-full"
          >
            <ThirteenthMonthPayslipContent
              employeeName={String(selectedThirteenthSlip.employee_name || "Employee")}
              biometricId={String(selectedThirteenthSlip.employee_id || "")}
              department={String(selectedThirteenthSlip.department || "N/A")}
              dailyRate={dailyRate}
              hourlyRate={hourlyRate}
              dateRangeLabel={String(selectedThirteenthSlip.date_range || "13th-Month Pay")}
              rawSlip={selectedThirteenthSlip}
              onClose={() => setSelectedThirteenthSlip(null)}
            />
          </div>
        );
      })()}

      {/* ================= MODAL: STEP 3 (PAYSLIP) ================= */}
      {payslipData && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPayslipData(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 print:bg-white print:p-0 print:block print:static print:w-full print:h-full"
        >
          <div className="bg-white text-black w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl shadow-2xl p-8 print:shadow-none print:max-h-none print:w-full print:max-w-none print:rounded-none">
            
            <div className="text-center border-b-2 border-black pb-4 mb-4">
              <h1 className="text-2xl font-bold uppercase tracking-widest">RIS Payroll</h1>
              <p className="text-sm font-semibold mt-1">Payslip for {payslipData.dateRangeLabel || fileMeta.dateRange}</p>
            </div>

            <div className="flex justify-between text-sm mb-6">
              <div>
                <p><strong>Employee Name:</strong> {payslipData.payroll.employeeName}</p>
                <p><strong>Biometric ID:</strong> {payslipData.payroll.biometricId}</p>
              </div>
              <div className="text-right">
                <p><strong>Department:</strong> {payslipData.summary.department}</p>
                <p><strong>Hourly Rate:</strong> ₱{payslipData.payroll.hourlyRate.toFixed(2)}</p>
                <p><strong>Daily Rate:</strong> ₱{(payslipData.payroll.dailyRate || payslipData.summary.dailyRate).toFixed(2)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 text-sm mb-6">
              <div className="border border-gray-300 p-3 rounded">
                <h3 className="font-bold border-b border-gray-300 pb-1 mb-2">Earnings</h3>
                <div className="flex justify-between mb-1"><span>Basic Pay ({payslipData.payroll.totalDays} days)</span><span>₱{payslipData.payroll.grossBasicPay.toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>Overtime Pay ({payslipData.payroll.totalApprovedOtHours}h)</span><span>₱{payslipData.payroll.totalApprovedOtPay.toFixed(2)}</span></div>
                
                {/* Render Additional Earnings */}
                {payslipData.payroll.additionalEarnings.map(e => (
                  <div key={e.id} className="flex justify-between mb-1 text-emerald-600"><span>{e.name}</span><span>₱{e.amount.toFixed(2)}</span></div>
                ))}

                <div className="flex justify-between font-bold mt-2 pt-2 border-t border-gray-300"><span>Gross Pay</span><span>₱{(payslipData.payroll.grossBasicPay + payslipData.payroll.totalApprovedOtPay + payslipData.payroll.additionalEarningsTotal).toFixed(2)}</span></div>
              </div>
              
              <div className="border border-gray-300 p-3 rounded">
                <h3 className="font-bold border-b border-gray-300 pb-1 mb-2">Deductions</h3>
                <div className="flex justify-between mb-1"><span>Attendance (Late/UT)</span><span>₱{payslipData.payroll.totalAttendanceDeductionAmount.toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>SSS</span><span>₱{(payslipData.payroll.sssContribution / 2).toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>PhilHealth</span><span>₱{(payslipData.payroll.philhealthContribution / 2).toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>Pag-IBIG</span><span>₱{(payslipData.payroll.pagibigContribution / 2).toFixed(2)}</span></div>
                <div className="flex justify-between mb-1"><span>Tax</span><span>₱{(payslipData.payroll.withholdingTax / 2).toFixed(2)}</span></div>
                
                {/* Render Additional Deductions */}
                {payslipData.payroll.additionalDeductions.map(d => (
                  <div key={d.id} className="flex justify-between mb-1 text-rose-600"><span>{d.name}</span><span>₱{d.amount.toFixed(2)}</span></div>
                ))}

                <div className="flex justify-between font-bold mt-2 pt-2 border-t border-gray-300"><span>Total Deductions</span><span>₱{(payslipData.payroll.totalAttendanceDeductionAmount + payslipData.payroll.totalStatutoryAndTaxDeductions + payslipData.payroll.additionalDeductionsTotal).toFixed(2)}</span></div>
              </div>
            </div>

            <div className="border-2 border-black p-4 text-center mb-8">
              <p className="text-sm font-bold uppercase">Net Pay</p>
              <p className="text-3xl font-extrabold mt-1">₱{payslipData.payroll.netPay.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </div>

            <div className="overflow-x-auto">
              <h3 className="font-bold text-sm border-b border-gray-300 pb-1 mb-2">Daily Attendance Logs</h3>
              <table className="w-full min-w-[680px] table-fixed text-xs border border-gray-300 [font-variant-numeric:tabular-nums]">
                <thead className="sticky top-0 z-10 bg-gray-100 shadow-sm">
                  <tr>
                    <th className="w-[13%] border border-gray-300 px-1.5 py-1.5 text-left">Date</th>
                    <th className="w-[7%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Day</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">In</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Lunch<br />Out</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Lunch<br />In</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Out</th>
                    <th className="w-[9%] border border-gray-300 px-1 py-1.5 text-center leading-tight">Credited</th>
                    <th className="w-[8.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight text-rose-600">Late/UT</th>
                    <th className="w-[7.5%] border border-gray-300 px-1 py-1.5 text-center leading-tight text-blue-600">OT</th>
                    <th className="w-[21%] border border-gray-300 px-1.5 py-1.5 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payslipData.summary.dailyLogs.map((log, i) => {
                    const credited = Number(log.daysCredited ?? 0);
                    const lateUt = Number(
                      (log as any).finalLateUt ??
                        (Number(log.lateDeductionHours || 0) + Number(log.undertimeDeductionHours || 0))
                    );
                    const shortDay =
                      log.date && /^\d{4}-\d{2}-\d{2}/.test(log.date)
                        ? DAY_SHORT_LABELS[getDayOfWeek(log.date.slice(0, 10))] || "—"
                        : "—";
                    return (
                      <tr key={i} className="even:bg-gray-50">
                        <td className="border border-gray-300 px-1.5 py-1 font-mono font-semibold">{log.date}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center text-gray-600">{shortDay}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.timeIn || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.lunchOut || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.lunchIn || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono">{log.timeOut || "—"}</td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono font-semibold">
                          {credited === 0 ? "0" : credited.toFixed(1)}
                        </td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono text-rose-600 font-bold">
                          {lateUt > 0 ? `${lateUt}h` : "—"}
                        </td>
                        <td className="border border-gray-300 px-1 py-1 text-center font-mono text-blue-600 font-bold">
                          {log.payableOtHours > 0 ? (
                            <div>
                              <div>{log.payableOtHours}h</div>
                              {Array.isArray(log.otTiers) && log.otTiers.length > 1 && (
                                <div className="text-[9px] font-normal text-blue-700 leading-tight">
                                  {formatOtTiersCompact(log.otTiers)}
                                </div>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="border border-gray-300 px-1.5 py-1 text-[10px] font-medium uppercase leading-tight">
                          {getLogStatusLabel(log as any)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-8 flex justify-end gap-4 print:hidden">
              <button onClick={() => setPayslipData(null)} className="px-4 py-2 border border-gray-400 rounded text-sm text-gray-700 hover:bg-gray-100 transition">Close</button>
              <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded text-sm font-bold hover:bg-blue-700 transition">🖨️ Print / Save as PDF</button>
            </div>

          </div>
        </div>
      )}
    </div>
    </PortalShell>
  );
}