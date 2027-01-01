"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  BarChart3,
  Bell,
  BellOff,
  ChevronDown,
  ClipboardList,
  Download,
  FileWarning,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Newspaper,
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
import NotificationBell from "@/components/portal/NotificationBell";
import { useWebPush } from "@/lib/notifications/use-web-push";
import { usePwaInstall } from "@/lib/pwa/use-pwa-install";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";
import { BRANDING, DEMO_ACCOUNTS, IS_DEMO_MODE } from "@/lib/branding";

export type ActiveMiniApp =
  | "hub"
  | "community"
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

function AccountDropdown({
  variant,
  session,
  showProfileLink = false,
  activeProfile = false,
  onChangePassword,
  onLogout,
  onNavigate,
}: {
  variant: "topbar" | "sidebar";
  session: PortalSession | null;
  showProfileLink?: boolean;
  activeProfile?: boolean;
  onChangePassword: () => void;
  onLogout: () => void;
  onNavigate?: () => void;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const toast = useToast();
  const push = useWebPush();
  const pwa = usePwaInstall();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const isDark = mounted && resolvedTheme === "dark";
  const displayName = session?.displayName || (variant === "sidebar" ? "Admin" : "Account");
  const subtitle =
    variant === "sidebar"
      ? session?.email || ""
      : session?.employee?.biometric_id
        ? `ID #${session.employee.biometric_id}`
        : session?.email || "";

  return (
    <div ref={rootRef} className="relative">
      {variant === "sidebar" ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex w-full items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:bg-slate-100 dark:border-white/10 dark:bg-neutral-800/70 dark:hover:bg-neutral-800 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {displayName}
              </div>
              {subtitle && (
                <div className="truncate text-[11px] text-slate-500 dark:text-neutral-400">
                  {subtitle}
                </div>
              )}
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          className={`inline-flex h-10 md:h-9 items-center gap-2 rounded-lg border px-2.5 sm:px-3 transition cursor-pointer ${
            open || activeProfile
              ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          }`}
          title="Account & Settings"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-500/25 dark:text-blue-300 shrink-0">
            <User className="h-3.5 w-3.5" />
          </span>
          <span className="hidden sm:inline text-xs font-semibold max-w-[130px] truncate">
            {displayName}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      )}

      {open && (
        <div
          role="menu"
          className={`absolute z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-white/15 dark:bg-[#1B1B22] ${
            variant === "sidebar"
              ? "bottom-full left-0 right-0 w-full mb-2"
              : "right-0 top-full mt-2"
          }`}
        >
          {variant === "topbar" && (
            <div className="px-2.5 py-2 border-b border-slate-100 dark:border-white/10 mb-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {displayName}
              </div>
              {subtitle && (
                <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                  {subtitle}
                </div>
              )}
            </div>
          )}

          {showProfileLink && (
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                activeProfile
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                  : "text-slate-700 hover:bg-slate-100 dark:text-neutral-200 dark:hover:bg-white/10"
              }`}
            >
              <User className="h-4 w-4 text-slate-400" />
              <span>My Profile</span>
            </Link>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (!mounted) return;
              setTheme(isDark ? "light" : "dark");
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-neutral-200 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-400" />
              )}
              <span>{isDark ? "Light Mode" : "Dark Mode"}</span>
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-neutral-500">
              {isDark ? "Dark" : "Light"}
            </span>
          </button>

          {push.configured && (push.supported || push.isIosNeedsInstall) && (
            <button
              type="button"
              role="menuitem"
              disabled={push.busy}
              onClick={async () => {
                if (push.subscribed) {
                  const res = await push.disablePush();
                  if (res.ok) toast.success("Push notifications turned off.");
                  else if (res.error) toast.error(res.error);
                } else {
                  const res = await push.enablePush();
                  if (res.ok) toast.success("Push notifications enabled!");
                  else if (res.error) toast.error(res.error);
                }
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-neutral-200 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                {push.subscribed ? (
                  <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                ) : (
                  <BellOff className="h-4 w-4 text-slate-400" />
                )}
                <span>Push Alerts</span>
              </span>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide ${
                  push.subscribed
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-400 dark:text-neutral-500"
                }`}
              >
                {push.busy ? "…" : push.subscribed ? "On" : "Off"}
              </span>
            </button>
          )}

          {!pwa.isStandalone && (pwa.canInstall || pwa.isIosInstallable) && (
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                setOpen(false);
                if (pwa.canInstall) {
                  const outcome = await pwa.promptInstall();
                  if (outcome === "accepted") {
                    toast.success(`${BRANDING.shortCode} Portal installed!`);
                  }
                } else {
                  toast.info(
                    "On iPhone/iPad, tap Share → Add to Home Screen to install the app."
                  );
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/15 transition cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Install App</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onChangePassword();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-neutral-200 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <KeyRound className="h-4 w-4 text-slate-400" />
            <span>Change Password</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-white/10" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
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
  // ADMIN VIEW SHELL: Clean Left Sidebar + Consolidated Navigation
  // =========================================================================
  if (role === "admin") {
    const combinedRequestsBadge = pendingCount + pendingAbsenceCount;
    const adminGroups = [
      {
        title: "Daily",
        items: [
          {
            id: "hub",
            label: "Dashboard",
            href: "/portal",
            icon: LayoutDashboard,
            badge: 0,
            isActive: activeApp === "hub",
          },
          {
            id: "community",
            label: "Community",
            href: "/community/admin",
            icon: Newspaper,
            badge: 0,
            isActive: activeApp === "community" || activeApp === "suggestions",
          },
          {
            id: "requests",
            label: "Requests",
            href: "/overtime/admin",
            icon: ClipboardList,
            badge: combinedRequestsBadge,
            isActive: activeApp === "overtime" || activeApp === "absences",
          },
          {
            id: "memos",
            label: "Memos",
            href: "/memos/admin",
            icon: FileWarning,
            badge: unacknowledgedMemosCount,
            isActive: activeApp === "memos",
          },
        ],
      },
      {
        title: "Management",
        items: [
          {
            id: "employees",
            label: "Employees",
            href: "/employees/admin",
            icon: Users,
            badge: 0,
            isActive: activeApp === "employees",
          },
          {
            id: "payroll",
            label: "Payroll",
            href: "/payroll/upload",
            icon: Receipt,
            badge: 0,
            isActive: activeApp === "payroll",
          },
          {
            id: "analytics",
            label: "Analytics",
            href: "/analytics",
            icon: BarChart3,
            badge: 0,
            isActive: activeApp === "analytics",
          },
        ],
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
          <div className="flex items-center gap-1.5">
            <div className="hidden lg:block">
              <NotificationBell align="left" />
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Links (Branching Tree Layout) */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {adminGroups.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-500 flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-neutral-600" />
                <span>{group.title}</span>
              </p>
              <nav className="relative ml-3 pl-3 border-l border-slate-200 dark:border-white/10 space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.id} className="relative flex items-center">
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute -left-3 top-1/2 h-px w-2.5 -translate-y-1/2 transition-colors ${
                          item.isActive
                            ? "bg-blue-500 dark:bg-blue-400"
                            : "bg-slate-200 dark:bg-white/10"
                        }`}
                      />
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex flex-1 items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                          item.isActive
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.badge > 0 && (
                          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    </div>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        {/* Sidebar Footer: Consolidated Account & Settings Menu */}
        <div className="border-t border-slate-200 dark:border-white/10 p-3">
          <AccountDropdown
            variant="sidebar"
            session={session}
            onChangePassword={() => {
              setMobileMenuOpen(false);
              setPasswordModalOpen(true);
            }}
            onLogout={handleLogout}
          />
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
            <div className="flex items-center gap-2">
              <NotificationBell align="right" />
              <AccountDropdown
                variant="topbar"
                session={session}
                onChangePassword={() => setPasswordModalOpen(true)}
                onLogout={handleLogout}
              />
            </div>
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
  // EMPLOYEE VIEW SHELL: Clean 4-Tab Navigation + Single Account Menu
  // =========================================================================
  const empRequestsBadge = pendingCount + pendingAbsenceCount;
  const empLinks = [
    {
      id: "hub",
      label: "Home",
      mobileLabel: "Home",
      href: "/portal",
      icon: Home,
      badge: 0,
      isActive: activeApp === "hub",
    },
    {
      id: "requests",
      label: "Requests",
      mobileLabel: "Requests",
      href: "/overtime",
      icon: ClipboardList,
      badge: empRequestsBadge,
      isActive: activeApp === "overtime" || activeApp === "absences",
    },
    {
      id: "memos",
      label: "Memos",
      mobileLabel: "Memos",
      href: "/memos",
      icon: FileWarning,
      badge: unacknowledgedMemosCount,
      isActive: activeApp === "memos",
    },
    {
      id: "payroll",
      label: "Payslips",
      mobileLabel: "Payslips",
      href: "/my-payslips",
      icon: Receipt,
      badge: 0,
      isActive: activeApp === "payroll",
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
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    item.isActive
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

          {/* Right: Notification Bell + Account & Settings Dropdown */}
          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell align="right" />
            <AccountDropdown
              variant="topbar"
              session={session}
              showProfileLink
              activeProfile={activeApp === "profile"}
              onChangePassword={() => setPasswordModalOpen(true)}
              onLogout={handleLogout}
            />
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
        <div className="grid grid-cols-4 h-16">
          {empLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-1 px-1 transition ${
                  item.isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
                }`}
              >
                {item.isActive && (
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

