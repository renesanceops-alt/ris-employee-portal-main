"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  BarChart3,
  CalendarOff,
  Clock,
  FileWarning,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquarePlus,
  Moon,
  Receipt,
  ShieldCheck,
  Sun,
  User,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { PortalSession } from "@/lib/portal-auth";
import type { PortalRole } from "@/lib/portal-apps";
import type { MemoAcknowledgePayload, MemoRecord } from "@/lib/memo-types";
import type { OnboardingDocumentRecord } from "@/lib/onboarding-types";
import GlitchLogo from "@/components/portal/GlitchLogo";
import ChangePasswordModal from "@/components/portal/ChangePasswordModal";
import MemoLetterheadModal from "@/components/portal/MemoLetterheadModal";
import OnboardingSignModal from "@/components/portal/OnboardingSignModal";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";
import { BRANDING, DEMO_ACCOUNTS, IS_DEMO_MODE } from "@/lib/branding";

export type ActiveMiniApp =
  | "hub"
  | "analytics"
  | "overtime"
  | "absences"
  | "memos"
  | "payroll"
  | "employees"
  | "suggestions"
  | "profile";

interface PortalShellProps {
  activeApp: ActiveMiniApp;
  session?: PortalSession | null;
  defaultRole?: PortalRole;
  pendingOtCount?: number;
  pendingAbsenceCount?: number;
  unacknowledgedMemosCount?: number;
  fullWidth?: boolean;
  children: React.ReactNode;
}

function ThemeToggleButton({ compact = false }: { compact?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div
        className={
          compact
            ? "h-9 w-9 rounded-lg border border-slate-200 dark:border-white/10"
            : "h-9 w-full rounded-lg border border-slate-200 dark:border-white/10"
        }
      />
    );
  }

  const isDark = resolvedTheme === "dark";

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => setTheme(isDark ? "light" : "dark")}
        className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white transition cursor-pointer"
        title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        aria-label="Toggle theme"
      >
        {isDark ? <Sun className="h-5 w-5 sm:h-4 sm:w-4" /> : <Moon className="h-5 w-5 sm:h-4 sm:w-4" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-800/80 dark:text-neutral-300 dark:hover:bg-neutral-800 transition cursor-pointer"
    >
      <span className="inline-flex items-center gap-2">
        {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        <span>{isDark ? "Light Mode" : "Dark Mode"}</span>
      </span>
      <span className="text-[11px] text-slate-400 dark:text-neutral-500">
        {isDark ? "Dark" : "Light"}
      </span>
    </button>
  );
}

const cachedShellState: {
  session: PortalSession | null;
  pendingOtCount: number;
  pendingAbsenceCount: number;
  unacknowledgedMemosCount: number;
  unacknowledgedMemos: MemoRecord[];
  unacknowledgedMemosLoaded: boolean;
  pendingOnboardingDocs: OnboardingDocumentRecord[];
  onboardingDocsLoaded: boolean;
} = {
  session: null,
  pendingOtCount: 0,
  pendingAbsenceCount: 0,
  unacknowledgedMemosCount: 0,
  unacknowledgedMemos: [],
  unacknowledgedMemosLoaded: false,
  pendingOnboardingDocs: [],
  onboardingDocsLoaded: false,
};

export default function PortalShell({
  activeApp,
  session: externalSession,
  defaultRole = "employee",
  pendingOtCount: externalPendingCount,
  pendingAbsenceCount: externalPendingAbsenceCount,
  unacknowledgedMemosCount: externalUnacknowledgedMemosCount,
  fullWidth = false,
  children,
}: PortalShellProps) {
  const [session, setSession] = useState<PortalSession | null>(
    externalSession ?? cachedShellState.session
  );
  const [pendingCount, setPendingCount] = useState<number>(
    externalPendingCount ?? cachedShellState.pendingOtCount
  );
  const [pendingAbsenceCount, setPendingAbsenceCount] = useState<number>(
    externalPendingAbsenceCount ?? cachedShellState.pendingAbsenceCount
  );
  const [unacknowledgedMemosCount, setUnacknowledgedMemosCount] =
    useState<number>(
      externalUnacknowledgedMemosCount ??
        cachedShellState.unacknowledgedMemosCount
    );
  const [mandatoryMemos, setMandatoryMemos] = useState<MemoRecord[]>(
    cachedShellState.unacknowledgedMemos
  );
  const [mandatoryOnboardingDocs, setMandatoryOnboardingDocs] = useState<
    OnboardingDocumentRecord[]
  >(cachedShellState.pendingOnboardingDocs);
  const [acknowledgingMandatory, setAcknowledgingMandatory] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const supabase = createClient();

  useModalBehavior(mobileMenuOpen, () => setMobileMenuOpen(false));

  useEffect(() => {
    if (externalSession !== undefined) {
      cachedShellState.session = externalSession;
      setSession(externalSession);
    }
  }, [externalSession]);

  useEffect(() => {
    if (externalPendingCount !== undefined) {
      cachedShellState.pendingOtCount = externalPendingCount;
      setPendingCount(externalPendingCount);
    }
  }, [externalPendingCount]);

  useEffect(() => {
    if (externalPendingAbsenceCount !== undefined) {
      cachedShellState.pendingAbsenceCount = externalPendingAbsenceCount;
      setPendingAbsenceCount(externalPendingAbsenceCount);
    }
  }, [externalPendingAbsenceCount]);

  useEffect(() => {
    if (externalUnacknowledgedMemosCount !== undefined) {
      cachedShellState.unacknowledgedMemosCount =
        externalUnacknowledgedMemosCount;
      setUnacknowledgedMemosCount(externalUnacknowledgedMemosCount);
    }
  }, [externalUnacknowledgedMemosCount]);

  useEffect(() => {
    const effectiveRole = externalSession?.role ?? session?.role ?? defaultRole;
    const needsMandatoryCheck =
      effectiveRole === "employee" &&
      (!cachedShellState.unacknowledgedMemosLoaded ||
        !cachedShellState.onboardingDocsLoaded ||
        (externalUnacknowledgedMemosCount !== undefined &&
          externalUnacknowledgedMemosCount > cachedShellState.unacknowledgedMemos.length));

    if (
      !needsMandatoryCheck &&
      externalSession !== undefined &&
      externalPendingCount !== undefined &&
      externalPendingAbsenceCount !== undefined &&
      externalUnacknowledgedMemosCount !== undefined
    ) {
      return;
    }

    let cancelled = false;
    fetch("/api/portal/me", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/");
          return null;
        }
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (cancelled || !data) return;
        if (externalSession === undefined && data.session) {
          cachedShellState.session = data.session;
          setSession(data.session);
        }
        if (
          externalPendingCount === undefined &&
          typeof data.stats?.pendingOtCount === "number"
        ) {
          cachedShellState.pendingOtCount = data.stats.pendingOtCount;
          setPendingCount(data.stats.pendingOtCount);
        }
        if (
          externalPendingAbsenceCount === undefined &&
          typeof data.stats?.pendingAbsenceCount === "number"
        ) {
          cachedShellState.pendingAbsenceCount = data.stats.pendingAbsenceCount;
          setPendingAbsenceCount(data.stats.pendingAbsenceCount);
        }
        if (
          externalUnacknowledgedMemosCount === undefined &&
          typeof data.stats?.unacknowledgedMemosCount === "number"
        ) {
          cachedShellState.unacknowledgedMemosCount =
            data.stats.unacknowledgedMemosCount;
          setUnacknowledgedMemosCount(data.stats.unacknowledgedMemosCount);
        }
        if (data.session?.role === "employee" && Array.isArray(data.unacknowledgedMemos)) {
          cachedShellState.unacknowledgedMemos = data.unacknowledgedMemos;
          cachedShellState.unacknowledgedMemosLoaded = true;
          setMandatoryMemos(data.unacknowledgedMemos);
        }
        if (data.session?.role === "employee" && Array.isArray(data.pendingOnboardingDocs)) {
          cachedShellState.pendingOnboardingDocs = data.pendingOnboardingDocs;
          cachedShellState.onboardingDocsLoaded = true;
          setMandatoryOnboardingDocs(data.pendingOnboardingDocs);
        }
      })
      .catch(() => {
        // Non-blocking
      });

    return () => {
      cancelled = true;
    };
  }, [
    externalSession,
    externalPendingCount,
    externalPendingAbsenceCount,
    externalUnacknowledgedMemosCount,
    defaultRole,
    session?.role,
    router,
  ]);

  const handleAcknowledgeMandatory = async (
    memo: MemoRecord,
    payload: MemoAcknowledgePayload
  ) => {
    setAcknowledgingMandatory(true);
    try {
      const res = await fetch(`/api/memos/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acknowledge: true,
          typed_name: payload.typed_name,
          signature_data_url: payload.signature_data_url,
          confirmed: payload.confirmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to acknowledge memo.");
      const remaining = mandatoryMemos.filter((m) => m.id !== memo.id);
      cachedShellState.unacknowledgedMemos = remaining;
      cachedShellState.unacknowledgedMemosCount = remaining.length;
      setMandatoryMemos(remaining);
      setUnacknowledgedMemosCount(remaining.length);
      toast.success("Memo signed and acknowledged.");
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to acknowledge memo.");
    } finally {
      setAcknowledgingMandatory(false);
    }
  };

  const [switchingDemoRole, setSwitchingDemoRole] = useState(false);
  const role: PortalRole = session?.role ?? defaultRole;

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  const handleSwitchDemoRole = async () => {
    if (!IS_DEMO_MODE || switchingDemoRole) return;
    setSwitchingDemoRole(true);
    try {
      const target = role === "admin" ? "employee" : "superadmin";
      const creds = DEMO_ACCOUNTS[target];
      cachedShellState.session = null;
      cachedShellState.unacknowledgedMemos = [];
      cachedShellState.unacknowledgedMemosLoaded = false;
      cachedShellState.pendingOnboardingDocs = [];
      cachedShellState.onboardingDocsLoaded = false;
      await supabase.auth.signOut();
      const { error } = await supabase.auth.signInWithPassword({
        email: creds.email,
        password: creds.password,
      });
      if (error) throw error;
      window.location.href = "/portal";
    } catch {
      toast.error("Unable to switch demo role.");
      setSwitchingDemoRole(false);
    }
  };

  const demoBanner = IS_DEMO_MODE ? (
    <div className="bg-indigo-600 text-white px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
      <div className="flex items-center gap-2 font-medium">
        <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
          Demo Mode
        </span>
        <span className="text-indigo-100">
          Portfolio sandbox with sample data only.
        </span>
      </div>
      <button
        type="button"
        disabled={switchingDemoRole}
        onClick={handleSwitchDemoRole}
        className="rounded-md bg-white/15 hover:bg-white/25 border border-white/25 px-2.5 py-1 text-[11px] font-semibold text-white transition cursor-pointer disabled:opacity-50"
      >
        {switchingDemoRole
          ? "Switching…"
          : role === "admin"
            ? "Switch to Employee View →"
            : "Switch to SuperAdmin View →"}
      </button>
    </div>
  ) : null;

  // =========================================================================
  // ADMIN VIEW SHELL: Clean Left Sidebar + Top Utility Bar
  // =========================================================================
  if (role === "admin") {
    const adminLinks = [
      {
        id: "hub" as const,
        label: "Dashboard",
        href: "/portal",
        icon: LayoutDashboard,
        badge: 0,
      },
      {
        id: "analytics" as const,
        label: "Analytics",
        href: "/analytics",
        icon: BarChart3,
        badge: 0,
      },
      {
        id: "overtime" as const,
        label: "Overtime Approvals",
        href: "/overtime/admin",
        icon: Clock,
        badge: pendingCount,
      },
      {
        id: "absences" as const,
        label: "Absence Approvals",
        href: "/absences/admin",
        icon: CalendarOff,
        badge: pendingAbsenceCount,
      },
      {
        id: "memos" as const,
        label: "Memos & Offenses",
        href: "/memos/admin",
        icon: FileWarning,
        badge: unacknowledgedMemosCount,
      },
      {
        id: "payroll" as const,
        label: "Payroll",
        href: "/payroll/upload",
        icon: Receipt,
        badge: 0,
      },
      {
        id: "employees" as const,
        label: "Employees",
        href: "/employees/admin",
        icon: Users,
        badge: 0,
      },
      {
        id: "suggestions" as const,
        label: "Suggestion Box",
        href: "/suggestions/admin",
        icon: MessageSquarePlus,
        badge: 0,
      },
    ];

    const renderSidebarContent = () => (
      <div className="flex h-full flex-col">
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-white/10 px-5">
          <Link
            href="/portal"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5"
          >
            <GlitchLogo size={36} className="shadow-sm" />
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                {BRANDING.shortCode} Portal
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                {session?.isSuperAdmin ? "SuperAdmin Console" : "Admin Console"}
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
              Workspace
            </p>
            <nav className="space-y-1">
              {adminLinks.map((item) => {
                const Icon = item.icon;
                const isActive = activeApp === item.id;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between rounded-lg px-3.5 py-3 lg:px-3 lg:py-2.5 text-base lg:text-sm font-medium transition ${
                      isActive
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-3 lg:gap-2.5">
                      <Icon className="h-5 w-5 lg:h-4 lg:w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge > 0 && (
                      <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Sidebar Footer */}
        <div className="border-t border-slate-200 dark:border-white/10 p-3 space-y-2.5">
          <ThemeToggleButton />

          {session && (
            <div className="flex items-center gap-2.5 rounded-lg bg-slate-50 dark:bg-neutral-800/60 px-3 py-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {session.displayName}
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-neutral-400">
                  {session.email}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setPasswordModalOpen(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800/80 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white transition cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Change Password</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );

    return (
      <div className="min-h-screen w-full overflow-x-clip flex bg-[#E8EDF3] text-slate-900 dark:bg-[#09090B] dark:text-neutral-100 print:bg-white print:text-black print:block print:min-h-0">
        {/* Desktop Fixed Sidebar */}
        <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-slate-300/80 bg-white dark:border-white/[0.12] dark:bg-[#141418] print:hidden">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden print:hidden">
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-300/80 bg-white dark:border-white/[0.12] dark:bg-[#141418] shadow-xl">
              {renderSidebarContent()}
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 w-full flex-1 flex-col lg:pl-64 print:pl-0">
          {demoBanner}
          {/* Mobile Top Header */}
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-300/80 bg-white/95 px-4 backdrop-blur-sm dark:border-white/[0.12] dark:bg-[#141418]/95 lg:hidden print:hidden">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link href="/portal" className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <GlitchLogo size={30} />
                <span>
                  {BRANDING.shortCode} Portal{" "}
                  <span className="font-normal text-slate-400">Admin</span>
                </span>
              </Link>
            </div>
            <ThemeToggleButton compact />
          </header>

          <main
            className={`portal-canvas min-w-0 flex-1 w-full mx-auto ${
              fullWidth ? "max-w-[1520px]" : "max-w-6xl"
            } px-4 sm:px-6 lg:px-8 py-6 sm:py-8 print:p-0 print:max-w-none`}
          >
            {children}
          </main>
        </div>

        <ChangePasswordModal
          open={passwordModalOpen}
          onClose={() => setPasswordModalOpen(false)}
        />
      </div>
    );
  }

  // =========================================================================
  // EMPLOYEE VIEW SHELL: Clean, Calm Top Navigation Bar
  // =========================================================================
  const empLinks = [
    {
      id: "hub" as const,
      label: "Home",
      mobileLabel: "Home",
      href: "/portal",
      icon: Home,
      badge: 0,
    },
    {
      id: "overtime" as const,
      label: "Overtime",
      mobileLabel: "OT",
      href: "/overtime",
      icon: Clock,
      badge: pendingCount,
    },
    {
      id: "absences" as const,
      label: "Absences",
      mobileLabel: "Absence",
      href: "/absences",
      icon: CalendarOff,
      badge: pendingAbsenceCount,
    },
    {
      id: "memos" as const,
      label: "Memos",
      mobileLabel: "Memos",
      href: "/memos",
      icon: FileWarning,
      badge: unacknowledgedMemosCount,
    },
    {
      id: "payroll" as const,
      label: "Payslips",
      mobileLabel: "Payslips",
      href: "/my-payslips",
      icon: Receipt,
      badge: 0,
    },
  ];

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-[#E8EDF3] text-slate-900 dark:bg-[#09090B] dark:text-neutral-100 print:bg-white print:text-black print:min-h-0">
      {demoBanner}
      <header className="sticky top-0 z-30 border-b border-slate-300/80 bg-white/95 backdrop-blur-sm dark:border-white/[0.12] dark:bg-[#141418]/95 print:hidden">
        <div className="max-w-5xl mx-auto px-4 md:px-6 h-14 md:h-16 flex items-center justify-between gap-4">
          {/* Left: Brand */}
          <Link href="/portal" className="flex items-center gap-2.5 shrink-0">
            <GlitchLogo size={34} className="shadow-sm" />
            <span className="text-base md:text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              {BRANDING.shortCode} Portal
            </span>
          </Link>

          {/* Center: Clean Tabs (Desktop md+) */}
          <nav
            aria-label="Employee navigation"
            className="hidden md:flex items-center gap-1"
          >
            {empLinks.map((item) => {
              const Icon = item.icon;
              const isActive = activeApp === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge > 0 && (
                    <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-amber-100 px-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Theme Toggle, Change Password, Employee Chip, Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton compact />

            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white transition cursor-pointer"
              title="Change Password"
              aria-label="Change Password"
            >
              <KeyRound className="h-4 w-4" />
            </button>

            <Link
              href="/profile"
              className={`inline-flex lg:hidden h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border transition ${
                activeApp === "profile"
                  ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-400"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white"
              }`}
              title="My Profile"
              aria-label="My Profile"
            >
              <User className="h-4 w-4" />
            </Link>

            {session && (
              <Link
                href="/profile"
                className={`hidden lg:flex items-center gap-2 rounded-lg border px-3 py-1.5 transition ${
                  activeApp === "profile"
                    ? "border-blue-300 bg-blue-50 dark:border-blue-500/40 dark:bg-blue-500/15"
                    : "border-slate-200 bg-slate-50 hover:border-blue-300 hover:bg-blue-50/40 dark:border-white/10 dark:bg-neutral-800/70 dark:hover:border-blue-500/40"
                }`}
                title="Open My Profile"
              >
                <User className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <div className="leading-tight">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white max-w-[130px] truncate">
                    {session.displayName}
                  </div>
                  {session.employee?.biometric_id && (
                    <div className="text-[10px] text-slate-500 dark:text-neutral-400">
                      ID #{session.employee.biometric_id} · Profile
                    </div>
                  )}
                </div>
              </Link>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-10 md:h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm md:text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white transition cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4 md:h-3.5 md:w-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="portal-canvas flex-1 w-full max-w-5xl mx-auto px-4 md:px-6 pt-5 pb-24 md:py-8 print:p-0 print:max-w-none">
        {children}
      </main>

      {/* Fixed Bottom Navigation Bar (Mobile & Small Tablet Employee View) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 inset-x-0 z-30 md:hidden border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.4)] print:hidden"
      >
        <div className="grid grid-cols-5 h-16">
          {empLinks.map((item) => {
            const Icon = item.icon;
            const isActive = activeApp === item.id;
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-1 px-1 transition ${
                  isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                )}
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-[16px] h-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white shadow-xs">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span className="text-[11px] font-semibold leading-none truncate max-w-full">
                  {item.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />

      {/* Mandatory Blocking Onboarding Legal Docs Overlay (NDA & RIS Handbook) */}
      {mandatoryOnboardingDocs.length > 0 && (
        <OnboardingSignModal
          mode="doc"
          doc={mandatoryOnboardingDocs[0]}
          employeeName={session?.employee?.name || session?.displayName || ""}
          mandatory
          queueIndex={0}
          queueTotal={mandatoryOnboardingDocs.length}
          onSignOut={handleLogout}
          onSigned={() => {
            const remaining = mandatoryOnboardingDocs.slice(1);
            cachedShellState.pendingOnboardingDocs = remaining;
            setMandatoryOnboardingDocs(remaining);
            toast.success("Signed and recorded successfully.");
          }}
        />
      )}

      {/* Mandatory Blocking Memo Acknowledgment Overlay (Employees Only) */}
      {mandatoryOnboardingDocs.length === 0 && mandatoryMemos.length > 0 && (
        <MemoLetterheadModal
          memo={mandatoryMemos[0]}
          mandatory
          queueIndex={0}
          queueTotal={mandatoryMemos.length}
          onClose={() => {}}
          onAcknowledge={handleAcknowledgeMandatory}
          acknowledging={acknowledgingMandatory}
          onSignOut={handleLogout}
        />
      )}
    </div>
  );
}

