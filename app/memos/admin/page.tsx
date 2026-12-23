"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FileWarning,
  Paperclip,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import MemoLetterheadModal from "@/components/portal/MemoLetterheadModal";
import DateRangeFilter from "@/components/ui/DateRangeFilter";
import { useToast } from "@/components/ui/ToastProvider";
import {
  getDateRangeBounds,
  isDateInRange,
  isValidDateRangePreset,
  type DateRangePreset,
} from "@/lib/date-ranges";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import {
  ALLOWED_MEMO_MIME_TYPES,
  HANDBOOK_RULES,
  MAX_MEMO_BYTES,
  MEMO_ISSUERS,
  MEMO_PURPOSES,
  computeHandbookPenalty,
  formatOrdinalOffense,
  type EmployeeMemoSummary,
  type MemoIssuer,
  type MemoPurpose,
  type MemoRecord,
} from "@/lib/memo-types";
import { getManilaTodayDateString } from "@/lib/absence-types";
import { BRANDING } from "@/lib/branding";

const INPUT_CLASS =
  "w-full h-12 sm:h-10 rounded-lg border border-slate-300 bg-white px-3.5 sm:px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder:text-neutral-500 transition";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white p-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white resize-none";

function offenseBadgeClass(level: string): string {
  const lower = level.toLowerCase();
  if (lower.includes("policy") || lower.includes("process") || lower.includes("reminder")) {
    return "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300";
  }
  if (lower.includes("1st") || lower.includes("oral") || lower.includes("verbal")) {
    return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300";
  }
  if (lower.includes("2nd") || lower.includes("written")) {
    return "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300";
  }
  return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300";
}

export default function AdminMemosPage() {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [memos, setMemos] = useState<MemoRecord[]>([]);
  const [employeeSummaries, setEmployeeSummaries] = useState<
    EmployeeMemoSummary[]
  >([]);
  const [counts, setCounts] = useState({
    total: 0,
    unacknowledged: 0,
    employeesWithMemos: 0,
  });
  const [needsMigration, setNeedsMigration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewTab, setViewTab] = useState<"summary" | "history">("summary");
  const [showAllEmployees, setShowAllEmployees] = useState(false);
  const [ackFilter, setAckFilter] = useState<"pending" | "acknowledged" | "all">("pending");
  const [dateRangePreset, setDateRangePreset] =
    useState<DateRangePreset>("current_cutoff");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(25);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [todayYmd, setTodayYmd] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Official Memo Generator Modal (1:1 Google Form + Handbook Matrix + Gemini Crafter)
  const [showModal, setShowModal] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState(""); // "" | "ALL" | employee_id
  const [issuedBy, setIssuedBy] = useState<MemoIssuer>(BRANDING.ownerName);
  const [purpose, setPurpose] = useState<MemoPurpose>("Disciplinary Action");
  const [memoDate, setMemoDate] = useState("");

  // Branch 1: Disciplinary / Suspension Details
  const [bypassPenaltyCalculator, setBypassPenaltyCalculator] = useState(false);
  const [manualReason, setManualReason] = useState("");
  const [ruleCode, setRuleCode] = useState(HANDBOOK_RULES[0].code);
  const [incidentDate, setIncidentDate] = useState("");
  const [incidentRemarks, setIncidentRemarks] = useState("");
  const [previousInfractions, setPreviousInfractions] = useState("");
  const [previousInfractionsEdited, setPreviousInfractionsEdited] =
    useState(false);
  const [offenseNumber, setOffenseNumber] = useState<number>(1);
  const [offenseNumberEdited, setOffenseNumberEdited] = useState(false);
  const [disciplinaryAction, setDisciplinaryAction] = useState<
    "Written Warning" | "Suspension" | "Final Warning" | "Termination"
  >("Written Warning");
  const [disciplinaryActionEdited, setDisciplinaryActionEdited] =
    useState(false);
  const [suspensionStartDate, setSuspensionStartDate] = useState("");
  const [suspensionEndDate, setSuspensionEndDate] = useState("");

  // Branch 2: Policy Update Details
  const [policyName, setPolicyName] = useState("");
  const [policyEffectiveDate, setPolicyEffectiveDate] = useState("");
  const [policyWhatIsChanging, setPolicyWhatIsChanging] = useState("");
  const [policyWhy, setPolicyWhy] = useState("");
  const [policyActionRequired, setPolicyActionRequired] = useState("");

  // Branch 3: Process Change Details
  const [processName, setProcessName] = useState("");
  const [processEffectiveDate, setProcessEffectiveDate] = useState("");
  const [processSteps, setProcessSteps] = useState("");
  const [processBenefits, setProcessBenefits] = useState("");
  const [processTools, setProcessTools] = useState("");
  const [processContact, setProcessContact] = useState("");

  // Branch 4: Policy Reminder Details
  const [reminderTopic, setReminderTopic] = useState("");
  const [reminderDetails, setReminderDetails] = useState("");

  // Final Stage: Crafted Subject & Memo Body + Optional Attachment
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [craftingAi, setCraftingAi] = useState(false);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Official Letterhead Modal & Attachment Preview Modal
  const [letterheadMemo, setLetterheadMemo] = useState<MemoRecord | null>(null);
  const [preview, setPreview] = useState<{
    url: string;
    isPdf: boolean;
    title: string;
  } | null>(null);

  useEffect(() => {
    const today = getManilaTodayDateString();
    setTodayYmd(today);
    setMemoDate((prev) => prev || today);
    setIncidentDate((prev) => prev || today);
    setPolicyEffectiveDate((prev) => prev || today);
    setProcessEffectiveDate((prev) => prev || today);

    const params = new URLSearchParams(window.location.search);
    const v = params.get("view");
    if (v === "summary" || v === "history") setViewTab(v);
    const a = params.get("ack");
    if (a === "pending" || a === "acknowledged" || a === "all") setAckFilter(a);
    const r = params.get("range");
    if (isValidDateRangePreset(r)) setDateRangePreset(r);
    setUrlHydrated(true);
  }, []);

  useEffect(() => {
    if (!urlHydrated) return;
    const params = new URLSearchParams(window.location.search);
    params.set("view", viewTab);
    if (viewTab === "history") {
      params.set("ack", ackFilter);
      if (ackFilter === "pending") {
        params.delete("range");
      } else {
        params.set("range", dateRangePreset);
      }
    } else {
      params.delete("ack");
      params.delete("range");
    }
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    );
    setVisibleLimit(25);
  }, [viewTab, ackFilter, dateRangePreset, urlHydrated]);

  const closeIssueModal = useCallback(() => {
    if (saving || craftingAi) return;
    const isDirty = Boolean(
      title.trim() || notes.trim() || incidentRemarks.trim() || manualReason.trim()
    );
    if (isDirty && !window.confirm("Discard memo draft?")) return;
    setShowModal(false);
  }, [saving, craftingAi, title, notes, incidentRemarks, manualReason]);

  useModalBehavior(showModal, closeIssueModal, { disabled: saving || craftingAi });
  useModalBehavior(Boolean(preview), () => setPreview(null));

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/memos", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load memos.");
      if (data.role !== "admin") {
        router.replace("/memos");
        return;
      }
      setMemos(data.memos || []);
      setEmployeeSummaries(data.employeeSummaries || []);
      setCounts(
        data.counts || { total: 0, unacknowledged: 0, employeesWithMemos: 0 }
      );
      setNeedsMigration(Boolean(data.needsMigration));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load memos.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Selected Employee summary
  const selectedEmpSummary = useMemo(
    () =>
      employeeSummaries.find((e) => e.employee_id === selectedEmpId) || null,
    [employeeSummaries, selectedEmpId]
  );

  // Selected Handbook Rule object
  const selectedRule = useMemo(
    () =>
      HANDBOOK_RULES.find((r) => r.code === ruleCode) || HANDBOOK_RULES[0],
    [ruleCode]
  );

  // Prior memos for this employee matching the selected Handbook Rule Code (e.g. "[ATT-01]")
  const priorRuleMemos = useMemo(() => {
    if (!selectedEmpId || selectedEmpId === "ALL") return [];
    const codeTag = `[${selectedRule.code}]`.toLowerCase();
    const shortLower = selectedRule.shortTitle.toLowerCase();
    return memos.filter((m) => {
      if (m.employee_id !== selectedEmpId) return false;
      const t = `${m.title} ${m.category} ${m.notes || ""}`.toLowerCase();
      return t.includes(codeTag) || t.includes(shortLower);
    });
  }, [memos, selectedEmpId, selectedRule]);

  // All prior disciplinary memos for this employee
  const priorEmployeeMemos = useMemo(() => {
    if (!selectedEmpId || selectedEmpId === "ALL") return [];
    return memos.filter((m) => m.employee_id === selectedEmpId);
  }, [memos, selectedEmpId]);

  // Automatically compute Offense Count & Handbook Penalty when Employee or Rule changes
  useEffect(() => {
    if (purpose !== "Disciplinary Action") return;
    if (!offenseNumberEdited) {
      setOffenseNumber(priorRuleMemos.length + 1);
    }
    if (!previousInfractionsEdited) {
      if (priorRuleMemos.length > 0) {
        const summaryStr = priorRuleMemos
          .map((m) => `${m.memo_date}: ${m.offense_level} (${m.title})`)
          .join("; ");
        setPreviousInfractions(summaryStr);
      } else {
        setPreviousInfractions("");
      }
    }
  }, [
    purpose,
    priorRuleMemos,
    offenseNumberEdited,
    previousInfractionsEdited,
  ]);

  // Computed Handbook Penalty for current Rule + Offense Number
  const computedPenalty = useMemo(
    () => computeHandbookPenalty(selectedRule.code, offenseNumber),
    [selectedRule, offenseNumber]
  );

  // Sync specific disciplinary action radio when computedPenalty changes (unless manually overridden)
  useEffect(() => {
    if (!disciplinaryActionEdited) {
      setDisciplinaryAction(computedPenalty.actionCategory);
    }
  }, [computedPenalty, disciplinaryActionEdited]);

  const openIssueModal = (preselectEmpId = "") => {
    const today = getManilaTodayDateString();
    setSelectedEmpId(preselectEmpId);
    setIssuedBy(BRANDING.ownerName);
    setPurpose("Disciplinary Action");
    setMemoDate(today);
    setBypassPenaltyCalculator(false);
    setManualReason("");
    setRuleCode(HANDBOOK_RULES[0].code);
    setIncidentDate(today);
    setIncidentRemarks("");
    setPreviousInfractions("");
    setPreviousInfractionsEdited(false);
    setOffenseNumber(1);
    setOffenseNumberEdited(false);
    setDisciplinaryAction("Written Warning");
    setDisciplinaryActionEdited(false);
    setSuspensionStartDate("");
    setSuspensionEndDate("");

    setPolicyName("");
    setPolicyEffectiveDate(today);
    setPolicyWhatIsChanging("");
    setPolicyWhy("");
    setPolicyActionRequired("");

    setProcessName("");
    setProcessEffectiveDate(today);
    setProcessSteps("");
    setProcessBenefits("");
    setProcessTools("");
    setProcessContact("");

    setReminderTopic("");
    setReminderDetails("");

    setTitle("");
    setNotes("");
    setAttachment(null);
    setModalError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setShowModal(true);
  };

  const recipientDisplayName = useMemo(() => {
    if (selectedEmpId === "ALL") return "All Employees";
    return selectedEmpSummary?.employee_name || "Employee";
  }, [selectedEmpId, selectedEmpSummary]);

  const handleCraftWithGemini = async () => {
    setCraftingAi(true);
    setModalError(null);
    try {
      const offenseOrdinal = formatOrdinalOffense(offenseNumber);
      const res = await fetch("/api/memos/generate-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientName: recipientDisplayName,
          purpose,
          memoDate,
          issuedBy,
          bypassPenaltyCalculator,
          manualReason,
          ruleViolated: selectedRule.label,
          incidentDate,
          incidentRemarks,
          previousInfractions,
          offenseOrdinal,
          penaltyText: computedPenalty.penalty,
          disciplinaryAction,
          suspensionStartDate,
          suspensionEndDate,
          policyName,
          policyEffectiveDate,
          policyWhatIsChanging,
          policyWhy,
          policyActionRequired,
          processName,
          processEffectiveDate,
          processSteps,
          processBenefits,
          processTools,
          processContact,
          reminderTopic,
          reminderDetails,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate draft.");
      if (data.subject) setTitle(data.subject);
      if (data.body) setNotes(data.body);
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Failed to craft memo letter."
      );
    } finally {
      setCraftingAi(false);
    }
  };

  const handleFileChange = (file: File | null) => {
    setModalError(null);
    if (!file) {
      setAttachment(null);
      return;
    }
    if (file.size > MAX_MEMO_BYTES) {
      setModalError("File exceeds 10 MB limit.");
      return;
    }
    if (
      !(ALLOWED_MEMO_MIME_TYPES as readonly string[]).includes(file.type)
    ) {
      setModalError("Unsupported format. Allowed: PDF, JPEG, PNG, or WebP.");
      return;
    }
    setAttachment(file);
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      if (!selectedEmpId) {
        throw new Error("Please select an intended recipient.");
      }

      // Compute default subject & offense label if Admin didn't click Craft with Gemini yet
      let finalTitle = title.trim();
      let finalCategory: string = purpose;
      let finalOffenseLevel = "Policy Memo";

      if (purpose === "Disciplinary Action" && bypassPenaltyCalculator) {
        finalCategory = "Disciplinary Action";
        finalOffenseLevel = suspensionStartDate
          ? "Suspension"
          : "Disciplinary Notice";
        if (!finalTitle) {
          finalTitle = suspensionStartDate
            ? "Suspension Notice"
            : "Disciplinary Notice";
        }
      } else if (purpose === "Disciplinary Action") {
        const ordinal = formatOrdinalOffense(offenseNumber);
        finalCategory = `[${selectedRule.code}] ${selectedRule.shortTitle}`;
        finalOffenseLevel = `${ordinal}: ${computedPenalty.penalty}`;
        if (!finalTitle) {
          finalTitle = `${selectedRule.label} (${ordinal})`;
        }
      } else if (purpose === "Policy Update") {
        finalOffenseLevel = "Policy Update";
        if (!finalTitle) {
          finalTitle = `POLICY UPDATE: ${policyName.trim() || "Company Policy"}`;
        }
      } else if (purpose === "Process Change") {
        finalOffenseLevel = "Process Change";
        if (!finalTitle) {
          finalTitle = `PROCESS CHANGE: ${processName.trim() || "Workflow Update"}`;
        }
      } else {
        finalOffenseLevel = "Policy Reminder";
        if (!finalTitle) {
          finalTitle = `POLICY REMINDER: ${reminderTopic.trim() || "Workplace Standards"}`;
        }
      }

      const formData = new FormData();
      formData.append("employee_id", selectedEmpId);
      formData.append("title", finalTitle);
      formData.append("category", finalCategory);
      formData.append("offense_level", finalOffenseLevel);
      formData.append("memo_date", memoDate);
      formData.append("issued_by", issuedBy);

      const isSusp =
        purpose === "Disciplinary Action" &&
        (bypassPenaltyCalculator ||
          disciplinaryAction === "Suspension" ||
          computedPenalty.isSuspension);
      if (isSusp && suspensionStartDate) {
        formData.append("suspension_start_date", suspensionStartDate);
        formData.append(
          "suspension_end_date",
          suspensionEndDate || suspensionStartDate
        );
      }

      const finalNotes =
        notes.trim() ||
        (purpose === "Disciplinary Action" && bypassPenaltyCalculator
          ? manualReason.trim()
          : "");
      formData.append("notes", finalNotes);
      if (attachment) {
        formData.append("attachment", attachment);
      }

      const res = await fetch("/api/memos", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to issue memo.");

      setShowModal(false);
      toast.success("Official memo issued.");
      await loadData();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Failed to issue memo."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (memo: MemoRecord) => {
    if (
      !window.confirm(`Delete memo "${memo.title}" for ${memo.employee_name}?`)
    )
      return;
    try {
      const res = await fetch(`/api/memos/${memo.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      toast.success("Memo deleted.");
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleOpenAttachment = async (memo: MemoRecord) => {
    try {
      const res = await fetch(`/api/memos/${memo.id}/attachment`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to open document.");
      setPreview({
        url: data.url,
        isPdf: Boolean(data.isPdf),
        title: `${memo.employee_name}: ${memo.title}`,
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Unable to open document.");
    }
  };

  const dateBounds = useMemo(
    () => getDateRangeBounds(dateRangePreset, customFrom, customTo, todayYmd),
    [dateRangePreset, customFrom, customTo, todayYmd]
  );

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employeeSummaries.filter((e) => {
      if (!showAllEmployees && !q && e.total_memos === 0) return false;
      if (!q) return true;
      return (
        e.employee_name.toLowerCase().includes(q) ||
        String(e.biometric_id).includes(q) ||
        (e.department || "").toLowerCase().includes(q)
      );
    });
  }, [employeeSummaries, searchQuery, showAllEmployees]);

  const filteredMemos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memos.filter((m) => {
      if (ackFilter === "pending" && m.acknowledged_at) return false;
      if (ackFilter === "acknowledged" && !m.acknowledged_at) return false;
      if (ackFilter !== "pending" && !isDateInRange(m.memo_date, dateBounds)) {
        return false;
      }
      if (!q) return true;
      return (
        m.employee_name.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.offense_level.toLowerCase().includes(q)
      );
    });
  }, [memos, searchQuery, ackFilter, dateBounds]);

  const displayedMemos = useMemo(
    () => filteredMemos.slice(0, visibleLimit),
    [filteredMemos, visibleLimit]
  );

  const showSuspensionDates =
    purpose === "Disciplinary Action" &&
    (disciplinaryAction === "Suspension" || computedPenalty.isSuspension);

  return (
    <PortalShell
      activeApp="memos"
      defaultRole="admin"
      unacknowledgedMemosCount={loading ? undefined : counts.unacknowledged}
      fullWidth
    >
      <div className="space-y-6 print:hidden">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Memos &amp; Offenses
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              Official Memo Generator with automatic repeat-offense handbook penalties and Bright Rooster letterhead.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openIssueModal("")}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition shadow-xs cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Official Memo Generator</span>
          </button>
        </div>

        {needsMigration && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-300">
                One-time database migration required
              </p>
              <p className="text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                Run{" "}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-mono text-amber-900 dark:bg-black/30 dark:text-amber-200">
                  supabase/migrations/20261124_memos.sql
                </code>{" "}
                in your Supabase SQL Editor to create{" "}
                <code className="font-mono text-xs">employee_memos</code> and{" "}
                <code className="font-mono text-xs">memo-attachments</code>.
              </p>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 truncate">
              Total Memos
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
              {counts.total}
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 truncate">
              Staff w/ Memos
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
              {counts.employeesWithMemos}
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 truncate">
              Pending Ack
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">
              {counts.unacknowledged}
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-800">
              <button
                type="button"
                onClick={() => setViewTab("summary")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  viewTab === "summary"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                }`}
              >
                Employees w/ Memos ({counts.employeesWithMemos})
              </button>
              <button
                type="button"
                onClick={() => setViewTab("history")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  viewTab === "history"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                }`}
              >
                Memo History ({memos.length})
              </button>
            </div>

            {viewTab === "summary" ? (
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 h-9 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAllEmployees}
                  onChange={(e) => setShowAllEmployees(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Show all employees ({employeeSummaries.length})</span>
              </label>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-800">
                  {(
                    [
                      { id: "pending", label: `Pending Ack (${counts.unacknowledged})` },
                      {
                        id: "acknowledged",
                        label: `Acknowledged (${counts.total - counts.unacknowledged})`,
                      },
                      { id: "all", label: `All (${counts.total})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAckFilter(t.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                        ackFilter === t.id
                          ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                          : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {ackFilter !== "pending" && (
                  <DateRangeFilter
                    preset={dateRangePreset}
                    onPresetChange={setDateRangePreset}
                    customFrom={customFrom}
                    customTo={customTo}
                    onCustomFromChange={setCustomFrom}
                    onCustomToChange={setCustomTo}
                  />
                )}
              </div>
            )}
          </div>

          <div className="relative flex-1 lg:max-w-xs">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee, title, code..."
              className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* VIEW 1: Summary by Employee */}
        {viewTab === "summary" ? (
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-sm text-slate-500 dark:text-neutral-400">
                Loading summary…
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-white/5">
                  {filteredSummaries.map((emp) => (
                    <div key={emp.employee_id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-sm text-slate-900 dark:text-white">
                            {emp.employee_name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                            #{emp.biometric_id}
                            {emp.department ? ` · ${emp.department}` : ""}
                          </div>
                        </div>
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {emp.total_memos} memo{emp.total_memos === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        {emp.latest_offense ? (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${offenseBadgeClass(
                              emp.latest_offense
                            )}`}
                          >
                            Latest: {emp.latest_offense}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Clean record
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openIssueModal(emp.employee_id)}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                        >
                          + Issue Memo
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:bg-neutral-800/70 dark:text-neutral-400 dark:border-white/10">
                      <tr>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Total Memos</th>
                        <th className="px-4 py-3">Latest Action / Offense</th>
                        <th className="px-4 py-3">Pending Ack</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {filteredSummaries.map((emp) => (
                        <tr
                          key={emp.employee_id}
                          className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-sm text-slate-900 dark:text-white">
                              {emp.employee_name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                              #{emp.biometric_id}
                              {emp.department ? ` · ${emp.department}` : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
                            {emp.total_memos}
                          </td>
                          <td className="px-4 py-3.5">
                            {emp.latest_offense ? (
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${offenseBadgeClass(
                                  emp.latest_offense
                                )}`}
                              >
                                {emp.latest_offense}
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-neutral-500">
                                None (Clean)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono">
                            {emp.unacknowledged_memos > 0 ? (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                {emp.unacknowledged_memos} pending
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-neutral-500">
                                0
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => openIssueModal(emp.employee_id)}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Create Memo</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        ) : (
          /* VIEW 2: All Memos History */
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            {filteredMemos.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                {ackFilter === "pending" && !searchQuery ? (
                  <>
                    <p className="text-sm font-semibold text-slate-800 dark:text-white">
                      All memos acknowledged 🎉
                    </p>
                    <p className="text-xs text-slate-500 dark:text-neutral-400">
                      No memos are waiting for employee acknowledgment.
                    </p>
                    {memos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAckFilter("all")}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                      >
                        <span>View memo history ({dateBounds.label}) →</span>
                      </button>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-neutral-400">
                    No matching memos found for this filter.
                  </p>
                )}
              </div>
            ) : (
              <>
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {displayedMemos.map((memo) => (
                  <div
                    key={memo.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {memo.employee_name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${offenseBadgeClass(
                            memo.offense_level
                          )}`}
                        >
                          <FileWarning className="h-3 w-3" />
                          {memo.offense_level}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {memo.category}
                        </span>
                        <span className="font-mono text-xs text-slate-400">
                          {memo.memo_date}
                        </span>
                        {memo.suspension_start_date && (
                          <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-mono font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                            Suspended: {memo.suspension_start_date}
                            {memo.suspension_end_date &&
                            memo.suspension_end_date !==
                              memo.suspension_start_date
                              ? ` → ${memo.suspension_end_date}`
                              : ""}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-medium text-slate-800 dark:text-neutral-200">
                        {memo.title}
                      </div>
                      {memo.notes && (
                        <p className="text-xs text-slate-500 dark:text-neutral-400 line-clamp-2">
                          {memo.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {memo.acknowledged_at ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Acknowledged
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                          Pending Ack
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => setLetterheadMemo(memo)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#8B1111] dark:text-rose-400" />
                        <span>Official Letter</span>
                      </button>

                      {memo.attachment_url && (
                        <button
                          type="button"
                          onClick={() => handleOpenAttachment(memo)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:border-white/10 dark:bg-neutral-800 dark:text-blue-400 cursor-pointer"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <span>Attached File</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDelete(memo)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 cursor-pointer"
                        title="Delete memo"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {filteredMemos.length > displayedMemos.length && (
                <div className="border-t border-slate-100 dark:border-white/5 px-4 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 25)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                  >
                    Show more ({filteredMemos.length - displayedMemos.length} remaining)
                  </button>
                </div>
              )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Modal: Official Memo Generator (1:1 Google Form + Handbook Matrix + Gemini Crafter) */}
      {showModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeIssueModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-2.5 sm:p-4"
        >
          <div className="w-full max-w-3xl max-h-[93vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3.5 mb-5">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/bright-rooster-logo.jpg"
                  alt="Bright Rooster"
                  className="h-10 w-10 rounded-full object-contain border border-slate-200"
                />
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Official Memo Generator
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Fill out the details below, auto-compute handbook penalties, and craft the Taglish memo letter.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {modalError}
              </div>
            )}

            <form onSubmit={handleIssueSubmit} className="space-y-5">
              {/* STEP 1: Recipient, Issued By & Memo Date */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Who is the intended recipient?{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedEmpId}
                    onChange={(e) => {
                      setSelectedEmpId(e.target.value);
                      setOffenseNumberEdited(false);
                      setPreviousInfractionsEdited(false);
                      setDisciplinaryActionEdited(false);
                    }}
                    required
                    className={INPUT_CLASS}
                  >
                    <option value="">Choose recipient…</option>
                    <option value="ALL">Everyone (All Active Employees)</option>
                    {employeeSummaries.map((emp) => (
                      <option key={emp.employee_id} value={emp.employee_id}>
                        {emp.employee_name} (#{emp.biometric_id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Issued By <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={issuedBy}
                    onChange={(e) => setIssuedBy(e.target.value as MemoIssuer)}
                    required
                    className={INPUT_CLASS}
                  >
                    {MEMO_ISSUERS.map((issuer) => (
                      <option key={issuer} value={issuer}>
                        {issuer}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                    Memo Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={memoDate}
                    onChange={(e) => setMemoDate(e.target.value)}
                    required
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>

              {/* STEP 2: What is the primary purpose of this memo? */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                  What is the primary purpose of this memo?{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MEMO_PURPOSES.map((p) => {
                    const active = purpose === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPurpose(p)}
                        className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-400"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300"
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ========================================================= */}
              {/* CONDITIONAL BRANCH 1: DISCIPLINARY / SUSPENSION DETAILS   */}
              {/* ========================================================= */}
              {purpose === "Disciplinary Action" && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-300">
                      Disciplinary / Suspension Details
                    </h3>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={bypassPenaltyCalculator}
                        onChange={(e) =>
                          setBypassPenaltyCalculator(e.target.checked)
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                      />
                      <span>Bypass Penalty Calculator (Manual Override)</span>
                    </label>
                  </div>

                  {bypassPenaltyCalculator ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                          Reason
                        </label>
                        <textarea
                          rows={3}
                          value={manualReason}
                          onChange={(e) => setManualReason(e.target.value)}
                          placeholder="Describe the reason for this disciplinary notice or suspension..."
                          className={TEXTAREA_CLASS}
                        />
                      </div>

                      <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3.5 dark:border-rose-500/30 dark:bg-rose-500/10 space-y-3">
                        <div>
                          <div className="text-xs font-bold text-rose-800 dark:text-rose-300">
                            Suspension Dates (Optional)
                          </div>
                          <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
                            Leave blank for a general Disciplinary Notice. If filled, these dates will be included in the memo, excluded from regular Absence totals, and marked as &ldquo;Suspended&rdquo; in Payroll.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                              Suspension Start Date
                            </label>
                            <input
                              type="date"
                              value={suspensionStartDate}
                              onChange={(e) => {
                                const v = e.target.value;
                                setSuspensionStartDate(v);
                                if (!v) {
                                  setSuspensionEndDate("");
                                } else if (
                                  !suspensionEndDate ||
                                  v >= suspensionEndDate
                                ) {
                                  const [y, m, d] = v.split("-").map(Number);
                                  const nextDay = new Date(
                                    Date.UTC(y, m - 1, d) + 86_400_000
                                  )
                                    .toISOString()
                                    .slice(0, 10);
                                  setSuspensionEndDate(nextDay);
                                }
                              }}
                              className={`${INPUT_CLASS} font-mono`}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                              Return to Work Date
                            </label>
                            <input
                              type="date"
                              min={suspensionStartDate || undefined}
                              value={suspensionEndDate}
                              onChange={(e) =>
                                setSuspensionEndDate(e.target.value)
                              }
                              className={`${INPUT_CLASS} font-mono`}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Rule / Policy Violated (43 Handbook Codes) */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                            What specific rule, policy, or expectation was violated?{" "}
                            <span className="text-rose-500">*</span>
                          </label>
                          <select
                            value={ruleCode}
                            onChange={(e) => {
                              setRuleCode(e.target.value);
                              setOffenseNumberEdited(false);
                              setPreviousInfractionsEdited(false);
                              setDisciplinaryActionEdited(false);
                            }}
                            className={INPUT_CLASS}
                          >
                            {HANDBOOK_RULES.map((rule) => (
                              <option key={rule.code} value={rule.code}>
                                {rule.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                            Date(s) of the incident / violation
                          </label>
                          <input
                            type="date"
                            value={incidentDate}
                            onChange={(e) => setIncidentDate(e.target.value)}
                            className={`${INPUT_CLASS} font-mono`}
                          />
                        </div>
                      </div>

                      {/* Live Repeat-Offense & Handbook Penalty Calculator Box */}
                      <div className="rounded-xl border border-blue-200 bg-white p-4 dark:border-blue-500/30 dark:bg-neutral-900 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              Handbook Repeat-Offense &amp; Penalty Calculator
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                              {selectedEmpId && selectedEmpId !== "ALL" ? (
                                <>
                                  Found{" "}
                                  <strong className="font-mono text-slate-900 dark:text-white">
                                    {priorRuleMemos.length}
                                  </strong>{" "}
                                  prior memo(s) for{" "}
                                  <strong className="font-mono">
                                    [{selectedRule.code}]
                                  </strong>{" "}
                                  ({priorEmployeeMemos.length} total memos across all rules)
                                </>
                              ) : (
                                "Select an employee above to auto-check their prior offense history."
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                              Penalty: {computedPenalty.penalty}
                            </span>
                          </div>
                        </div>

                        {/* Progression Ladder for Selected Rule */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {selectedRule.penalties.map((pen, idx) => {
                            const stepNum = idx + 1;
                            const isCurrent =
                              offenseNumber === stepNum ||
                              (stepNum === selectedRule.penalties.length &&
                                offenseNumber >= stepNum);
                            return (
                              <button
                                key={stepNum}
                                type="button"
                                onClick={() => {
                                  setOffenseNumberEdited(true);
                                  setOffenseNumber(stepNum);
                                  setDisciplinaryActionEdited(false);
                                }}
                                className={`rounded-md border px-2.5 py-1 font-medium transition cursor-pointer ${
                                  isCurrent
                                    ? "border-blue-600 bg-blue-600 text-white font-bold shadow-xs"
                                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-400"
                                }`}
                              >
                                {formatOrdinalOffense(stepNum)}: {pen}
                              </button>
                            );
                          })}
                        </div>

                        {/* Specific Disciplinary Action Taken (From Google Form) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                              Offense Count (Auto-computed, click to override)
                            </label>
                            <select
                              value={offenseNumber}
                              onChange={(e) => {
                                setOffenseNumberEdited(true);
                                setOffenseNumber(Number(e.target.value));
                                setDisciplinaryActionEdited(false);
                              }}
                              className={INPUT_CLASS}
                            >
                              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                <option key={n} value={n}>
                                  {formatOrdinalOffense(n)}:{" "}
                                  {computeHandbookPenalty(selectedRule.code, n).penalty}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                              What is the specific disciplinary action being taken?
                            </label>
                            <select
                              value={disciplinaryAction}
                              onChange={(e) => {
                                setDisciplinaryActionEdited(true);
                                setDisciplinaryAction(
                                  e.target.value as
                                    | "Written Warning"
                                    | "Suspension"
                                    | "Final Warning"
                                    | "Termination"
                                );
                              }}
                              className={INPUT_CLASS}
                            >
                              <option value="Written Warning">Written Warning</option>
                              <option value="Suspension">Suspension</option>
                              <option value="Final Warning">Final Warning</option>
                              <option value="Termination">Termination</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Are there previous warnings or related infractions? */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                            Are there previous warnings or related infractions?
                          </label>
                          <textarea
                            rows={2}
                            value={previousInfractions}
                            onChange={(e) => {
                              setPreviousInfractionsEdited(true);
                              setPreviousInfractions(e.target.value);
                            }}
                            placeholder="Auto-filled from portal history, or type older infractions..."
                            className={TEXTAREA_CLASS}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                            Incident Details / Specific Remarks (Optional)
                          </label>
                          <textarea
                            rows={2}
                            value={incidentRemarks}
                            onChange={(e) => setIncidentRemarks(e.target.value)}
                            placeholder="e.g. Late 7 times this cutoff totaling 135 minutes..."
                            className={TEXTAREA_CLASS}
                          />
                        </div>
                      </div>

                      {/* Start date & Return to work date of suspension */}
                      {showSuspensionDates && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3.5 dark:border-rose-500/30 dark:bg-rose-500/10 space-y-3">
                          <div>
                            <div className="text-xs font-bold text-rose-800 dark:text-rose-300">
                              Suspension Dates ({computedPenalty.penalty})
                            </div>
                            <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
                              These dates will be included in the memo letter, excluded from regular Absence totals, and marked as &ldquo;Suspended&rdquo; in Payroll.
                            </p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                                Suspension Start Date <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="date"
                                value={suspensionStartDate}
                                required
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setSuspensionStartDate(v);
                                  if (v && (!suspensionEndDate || v >= suspensionEndDate)) {
                                    const [y, m, d] = v.split("-").map(Number);
                                    const nextDay = new Date(Date.UTC(y, m - 1, d) + 86_400_000)
                                      .toISOString()
                                      .slice(0, 10);
                                    setSuspensionEndDate(nextDay);
                                  }
                                }}
                                className={`${INPUT_CLASS} font-mono`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                                Return to Work Date <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="date"
                                min={suspensionStartDate || undefined}
                                value={suspensionEndDate}
                                required
                                onChange={(e) =>
                                  setSuspensionEndDate(e.target.value)
                                }
                                className={`${INPUT_CLASS} font-mono`}
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ========================================================= */}
              {/* CONDITIONAL BRANCH 2: POLICY UPDATE DETAILS               */}
              {/* ========================================================= */}
              {purpose === "Policy Update" && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40 space-y-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-300 border-b border-slate-200 dark:border-white/10 pb-2">
                    Policy Update Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        What is the name or subject of the policy?{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={policyName}
                        onChange={(e) => setPolicyName(e.target.value)}
                        placeholder="e.g. Updated Attendance & Half-Day Policy"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Effective Date <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={policyEffectiveDate}
                        onChange={(e) => setPolicyEffectiveDate(e.target.value)}
                        required
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                      What exactly is changing?{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      rows={2}
                      value={policyWhatIsChanging}
                      onChange={(e) => setPolicyWhatIsChanging(e.target.value)}
                      required
                      placeholder="Explain the new or updated policy rule..."
                      className={TEXTAREA_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Why is this policy being implemented or changed?
                      </label>
                      <textarea
                        rows={2}
                        value={policyWhy}
                        onChange={(e) => setPolicyWhy(e.target.value)}
                        placeholder="Optional context..."
                        className={TEXTAREA_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Is there any action required from the employees?
                      </label>
                      <textarea
                        rows={2}
                        value={policyActionRequired}
                        onChange={(e) =>
                          setPolicyActionRequired(e.target.value)
                        }
                        placeholder="Optional required action..."
                        className={TEXTAREA_CLASS}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* CONDITIONAL BRANCH 3: PROCESS CHANGE DETAILS              */}
              {/* ========================================================= */}
              {purpose === "Process Change" && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40 space-y-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-300 border-b border-slate-200 dark:border-white/10 pb-2">
                    Process Change Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        What specific process or workflow is changing?{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={processName}
                        onChange={(e) => setProcessName(e.target.value)}
                        placeholder="e.g. Overtime & Absence Filing via RIS Portal"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Effective Date of the change
                      </label>
                      <input
                        type="date"
                        value={processEffectiveDate}
                        onChange={(e) =>
                          setProcessEffectiveDate(e.target.value)
                        }
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                      Describe the new process steps
                    </label>
                    <textarea
                      rows={2}
                      value={processSteps}
                      onChange={(e) => setProcessSteps(e.target.value)}
                      placeholder="Step-by-step instructions..."
                      className={TEXTAREA_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Main benefits of this change
                      </label>
                      <textarea
                        rows={2}
                        value={processBenefits}
                        onChange={(e) => setProcessBenefits(e.target.value)}
                        className={TEXTAREA_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        New tools, software, or forms
                      </label>
                      <textarea
                        rows={2}
                        value={processTools}
                        onChange={(e) => setProcessTools(e.target.value)}
                        className={TEXTAREA_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Who to contact for questions
                      </label>
                      <textarea
                        rows={2}
                        value={processContact}
                        onChange={(e) => setProcessContact(e.target.value)}
                        placeholder="e.g. Dexter Dolor / HR"
                        className={TEXTAREA_CLASS}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* CONDITIONAL BRANCH 4: POLICY REMINDER DETAILS             */}
              {/* ========================================================= */}
              {purpose === "Policy Reminder" && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40 space-y-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-300 border-b border-slate-200 dark:border-white/10 pb-2">
                    Policy Reminder Details
                  </h3>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                      Policy or Topic Being Reminded{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={reminderTopic}
                      onChange={(e) => setReminderTopic(e.target.value)}
                      placeholder="e.g. Proper Uniform, PPE & Punctuality"
                      required
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                      Key Reminder Points
                    </label>
                    <textarea
                      rows={3}
                      value={reminderDetails}
                      onChange={(e) => setReminderDetails(e.target.value)}
                      placeholder="Specific points you want emphasized in the Taglish memo..."
                      className={TEXTAREA_CLASS}
                    />
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* FINAL STAGE: CRAFT LETTER WITH GEMINI & EDITABLE PREVIEW  */}
              {/* ========================================================= */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                      Memo Letter Content (Tagalog &amp; English)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                      Automatically formatted on the Bright Rooster letterhead with e-signature by Mikhaela Pachico, Owner.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCraftWithGemini}
                    disabled={craftingAi}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#8B1111] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#700d0d] transition cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {craftingAi
                        ? "Crafting Memo…"
                        : "Craft Memo Letter with Gemini"}
                    </span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Memo Subject / Title{" "}
                    <span className="font-normal text-slate-400">
                      (auto-generated or editable)
                    </span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Click 'Craft Memo Letter with Gemini' or type subject..."
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Official Memo Body{" "}
                    <span className="font-normal text-slate-400">
                      (editable before publishing)
                    </span>
                  </label>
                  <textarea
                    rows={7}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Click 'Craft Memo Letter with Gemini' above to generate the Taglish memo letter, or type/edit here..."
                    className={TEXTAREA_CLASS}
                  />
                </div>

                {/* Optional Supporting File Attachment */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                    Optional Supporting File Attachment (PDF or Image, max 10 MB)
                  </label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-3 text-center hover:border-blue-400 dark:border-white/15 dark:bg-neutral-800/50 cursor-pointer"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(e) =>
                        handleFileChange(e.target.files?.[0] || null)
                      }
                      className="hidden"
                    />
                    {attachment ? (
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {attachment.name}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleFileChange(null);
                            if (fileInputRef.current)
                              fileInputRef.current.value = "";
                          }}
                          className="text-rose-600 font-semibold ml-2"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
                        <Upload className="h-4 w-4" />
                        <span>
                          Optional: Attach a scanned document or photo
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="h-11 sm:h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm sm:text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-11 sm:h-10 rounded-lg bg-blue-600 px-5 text-sm sm:text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer disabled:opacity-50"
                >
                  {saving
                    ? "Publishing…"
                    : selectedEmpId === "ALL"
                      ? "Publish Memo to Everyone"
                      : "Issue Official Memo"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Bright Rooster Letterhead Modal */}
      <MemoLetterheadModal
        memo={letterheadMemo}
        onClose={() => setLetterheadMemo(null)}
      />

      {/* Uploaded Attachment Preview Modal */}
      {preview && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreview(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6"
        >
          <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-4 py-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate pr-4">
                {preview.title}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-slate-50 dark:border-white/15 dark:text-blue-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Open / Save</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-50 dark:bg-neutral-950 p-3">
              {preview.isPdf ? (
                <iframe
                  src={preview.url}
                  title={preview.title}
                  className="w-full h-[70vh] rounded border border-slate-200 dark:border-white/10"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={preview.url}
                  alt={preview.title}
                  className="max-h-[75vh] mx-auto object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
