"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Save,
  ShieldCheck,
  User,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import SelectMenu from "@/components/ui/SelectMenu";
import OnboardingCertificateModal from "@/components/portal/OnboardingCertificateModal";
import { useToast } from "@/components/ui/ToastProvider";
import type { PortalSession } from "@/lib/portal-auth";
import {
  BANK_OPTIONS,
  GOV_ID_FIELDS,
  type GovIdNumbers,
  type ShiftLunchDefaults,
} from "@/lib/portal-settings";
import {
  ONBOARDING_DOC_META,
  formatPhDateTime,
  type OnboardingSignatureRecord,
} from "@/lib/onboarding-types";
import {
  DAY_SHORT_LABELS,
  WEEKDAY_ORDER_MON_FIRST,
  formatTimeRange12h,
  getPresetDefaults,
  scheduleToWeeklyMap,
  type ShiftScheduleConfig,
} from "@/lib/shift-schedules";

interface EmployeeProfileResponse {
  session: PortalSession;
  profile: {
    id: string;
    biometric_id: number | null;
    employee_name: string;
    username: string;
    department: string | null;
    hire_date: string | null;
    regular_employee: "Yes" | "No";
    sss_number: string | null;
    philhealth_number: string | null;
    tin_number: string | null;
    pagibig_number: string | null;
    missing_gov_ids: string[];
    bank_name: string | null;
    bank_account_number: string | null;
  };
  schedule: ShiftScheduleConfig;
  lunchDefaults?: ShiftLunchDefaults;
  onboardingSignatures: OnboardingSignatureRecord[];
}

export default function EmployeeProfilePage() {
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<EmployeeProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editable draft values for ONLY currently empty (unlocked) Gov't IDs
  const [draftIds, setDraftIds] = useState<Record<keyof GovIdNumbers, string>>({
    sss_number: "",
    philhealth_number: "",
    tin_number: "",
    pagibig_number: "",
  });
  const [savingIds, setSavingIds] = useState(false);
  const [draftBankName, setDraftBankName] = useState("BPI");
  const [draftBankAccount, setDraftBankAccount] = useState("");
  const [savingBank, setSavingBank] = useState(false);
  const [viewingCertificate, setViewingCertificate] =
    useState<OnboardingSignatureRecord | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/portal/profile", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (res.status === 403) {
        router.replace("/portal");
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load profile.");
      setData(json);
      setDraftIds({
        sss_number: json.profile?.sss_number || "",
        philhealth_number: json.profile?.philhealth_number || "",
        tin_number: json.profile?.tin_number || "",
        pagibig_number: json.profile?.pagibig_number || "",
      });
      setDraftBankName(
        json.profile?.bank_name && json.profile.bank_name !== "Cash"
          ? json.profile.bank_name
          : "BPI"
      );
      setDraftBankAccount(json.profile?.bank_account_number || "");
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const hasUnlockedPendingInput = data
    ? GOV_ID_FIELDS.some(
        (f) => !data.profile[f.key] && draftIds[f.key].trim().length > 0
      )
    : false;

  const allGovIdsLocked = data
    ? GOV_ID_FIELDS.every((f) => Boolean(data.profile[f.key]))
    : false;

  const handleSaveGovIds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !hasUnlockedPendingInput) return;
    setSavingIds(true);
    try {
      const payload: Record<string, string> = {};
      for (const f of GOV_ID_FIELDS) {
        if (!data.profile[f.key] && draftIds[f.key].trim()) {
          payload[f.key] = draftIds[f.key].trim();
        }
      }
      const res = await fetch("/api/portal/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save IDs.");
      toast.success("Government ID numbers saved and locked.");
      await loadProfile();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save Government IDs."
      );
    } finally {
      setSavingIds(false);
    }
  };

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || data.profile.bank_account_number) return;
    const cleanedAcct = draftBankAccount.replace(/[\s-]+/g, "").trim();
    if (!cleanedAcct) return;
    if (draftBankName === "BPI" && !/^\d{10}$/.test(cleanedAcct)) {
      toast.error("BPI account numbers must be exactly 10 digits.");
      return;
    }
    setSavingBank(true);
    try {
      const res = await fetch("/api/portal/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bank_name: draftBankName,
          bank_account_number: cleanedAcct,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save bank account.");
      toast.success("Bank account saved and locked.");
      await loadProfile();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save bank account."
      );
    } finally {
      setSavingBank(false);
    }
  };

  const weeklyMap = data?.schedule ? scheduleToWeeklyMap(data.schedule) : null;

  return (
    <PortalShell activeApp="profile" session={data?.session}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Profile
          </h1>
          <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
            Your employment details, government ID numbers, weekly schedule, and signed onboarding documents.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900">
            Loading your profile…
          </div>
        ) : (
          <>
            {/* 1. Employee Info */}
            <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Employee Information
                  </h2>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    data.profile.regular_employee === "Yes"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400"
                      : "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300"
                  }`}
                >
                  {data.profile.regular_employee === "Yes"
                    ? "Regular"
                    : "Probationary"}
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs sm:text-sm">
                <div className="flex justify-between gap-4 px-5 py-3">
                  <span className="text-slate-500 dark:text-neutral-400">
                    Full Name
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white text-right">
                    {data.profile.employee_name}
                  </span>
                </div>
                <div className="flex justify-between gap-4 px-5 py-3">
                  <span className="text-slate-500 dark:text-neutral-400">
                    Biometric ID
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    #{data.profile.biometric_id ?? "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-4 px-5 py-3">
                  <span className="text-slate-500 dark:text-neutral-400">
                    Portal Username
                  </span>
                  <span className="font-mono text-slate-800 dark:text-neutral-200">
                    @{data.profile.username || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-4 px-5 py-3">
                  <span className="text-slate-500 dark:text-neutral-400">
                    Department
                  </span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {data.profile.department || "Unassigned"}
                  </span>
                </div>
                <div className="flex justify-between gap-4 px-5 py-3">
                  <span className="text-slate-500 dark:text-neutral-400">
                    Hire Date
                  </span>
                  <span className="font-mono text-slate-800 dark:text-neutral-200">
                    {data.profile.hire_date || "Not set"}
                  </span>
                </div>
              </div>
            </section>

            {/* 2. Government ID Numbers (Editable while blank, locked once saved) */}
            <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Government ID Numbers
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                    {allGovIdsLocked
                      ? "All government IDs are on file and locked. Contact Admin if a correction is needed."
                      : "Enter any missing ID numbers below. Once saved, each field locks automatically."}
                  </p>
                </div>
                {allGovIdsLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Complete</span>
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveGovIds} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {GOV_ID_FIELDS.map((field) => {
                    const lockedValue = data.profile[field.key];
                    const isLocked = Boolean(lockedValue);
                    return (
                      <div key={field.key}>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                            {field.label}
                          </label>
                          {isLocked ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 dark:text-neutral-500">
                              <Lock className="h-3 w-3" />
                              <span>Locked</span>
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-orange-600 dark:text-orange-400">
                              Missing
                            </span>
                          )}
                        </div>
                        {isLocked ? (
                          <div className="h-11 sm:h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 flex items-center font-mono text-sm text-slate-800 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-200">
                            {lockedValue}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={draftIds[field.key]}
                            onChange={(e) =>
                              setDraftIds((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full h-11 sm:h-10 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {!allGovIdsLocked && (
                  <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-white/10">
                    <button
                      type="submit"
                      disabled={savingIds || !hasUnlockedPendingInput}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>
                        {savingIds ? "Saving…" : "Save Government IDs"}
                      </span>
                    </button>
                  </div>
                )}
              </form>
            </section>

            {/* 2b. Bank Account (Editable once if blank, locked once saved) */}
            <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Bank Account
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                    {data.profile.bank_account_number
                      ? "Your payout bank account is on file and locked. Contact Admin to update it."
                      : "Enter your bank account details below. Once saved, it locks automatically."}
                  </p>
                </div>
                {data.profile.bank_account_number && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400 shrink-0">
                    <Lock className="h-3 w-3" />
                    <span>Locked</span>
                  </span>
                )}
              </div>

              {data.profile.bank_account_number ? (
                <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs sm:text-sm">
                  <div className="flex justify-between gap-4 px-5 py-3">
                    <span className="text-slate-500 dark:text-neutral-400">
                      Bank
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {data.profile.bank_name || "BPI"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 px-5 py-3">
                    <span className="text-slate-500 dark:text-neutral-400">
                      Account Number
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {data.profile.bank_account_number}
                    </span>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveBankAccount} className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Bank
                      </label>
                      <SelectMenu
                        ariaLabel="Select Bank"
                        value={draftBankName}
                        onChange={setDraftBankName}
                        options={BANK_OPTIONS.filter((b) => b !== "Cash").map(
                          (b) => ({ value: b, label: b })
                        )}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                        Account Number
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draftBankAccount}
                        onChange={(e) =>
                          setDraftBankAccount(
                            e.target.value.replace(/[\s-]+/g, "")
                          )
                        }
                        placeholder={
                          draftBankName === "BPI"
                            ? "10-digit BPI account number"
                            : "Enter account number"
                        }
                        className="w-full h-11 sm:h-10 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-white/10">
                    <button
                      type="submit"
                      disabled={savingBank || !draftBankAccount.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>
                        {savingBank ? "Saving…" : "Save Bank Account"}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* 3. Weekly Schedule (Mon – Sun) */}
            {weeklyMap && (
              <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 px-5 py-4">
                  <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    My Weekly Schedule (Mon – Sun)
                  </h2>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs sm:text-sm">
                  {WEEKDAY_ORDER_MON_FIRST.map((dayIdx) => {
                    const val = weeklyMap[dayIdx] ?? "regular";
                    const isRest = val === "rest";
                    const def =
                      !isRest && val !== "custom"
                        ? getPresetDefaults(val, data.lunchDefaults)
                        : null;
                    const shiftText = isRest
                      ? "Rest Day"
                      : val === "custom"
                        ? `Custom (${formatTimeRange12h(
                            data.schedule.shift_start,
                            data.schedule.shift_end
                          )})`
                        : def!.shortLabel;
                    const lunchText = isRest
                      ? null
                      : val === "custom"
                        ? formatTimeRange12h(
                            data.schedule.lunch_start,
                            data.schedule.lunch_end
                          )
                        : formatTimeRange12h(def!.lunch_start, def!.lunch_end);
                    return (
                      <div
                        key={dayIdx}
                        className="flex items-center justify-between gap-3 px-5 py-2.5"
                      >
                        <span className="font-semibold text-slate-700 dark:text-neutral-300">
                          {DAY_SHORT_LABELS[dayIdx]}
                        </span>
                        <div className="text-right">
                          <span
                            className={
                              isRest
                                ? "text-slate-400 dark:text-neutral-500 font-medium"
                                : "font-semibold text-slate-900 dark:text-white"
                            }
                          >
                            {shiftText}
                          </span>
                          {lunchText && (
                            <span className="ml-2 text-xs text-slate-500 dark:text-neutral-400">
                              · Lunch {lunchText}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. Signed Onboarding Documents */}
            <section className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
              <div className="border-b border-slate-200 dark:border-white/10 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Signed Onboarding Documents
                </h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Your signed NDA, RIS Handbook, and PPE receipts.
                </p>
              </div>
              {data.onboardingSignatures.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-neutral-400">
                  No signed onboarding documents yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/5">
                  {data.onboardingSignatures.map((sig) => {
                    const label =
                      sig.kind === "nda"
                        ? ONBOARDING_DOC_META.nda.title
                        : sig.kind === "handbook"
                          ? ONBOARDING_DOC_META.handbook.title
                          : `PPE & Orientation Receipt (${(
                              sig.items_snapshot || []
                            )
                              .map((i) => i.label)
                              .join(", ")})`;
                    return (
                      <div
                        key={sig.id}
                        className="px-5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                            Signed {formatPhDateTime(sig.signed_at)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingCertificate(sig)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer shrink-0"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#8B1111] dark:text-rose-400" />
                          <span>View / PDF</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <OnboardingCertificateModal
        signature={viewingCertificate}
        onClose={() => setViewingCertificate(null)}
      />
    </PortalShell>
  );
}
