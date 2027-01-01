"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarOff,
  CheckCheck,
  Clock,
  FileWarning,
  Megaphone,
  MessageSquarePlus,
  Receipt,
} from "lucide-react";
import type {
  NotificationCategory,
  PortalNotificationRecord,
} from "@/lib/notifications/portal-notifications";

function formatRelativeTime(iso: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return dt.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
}

function CategoryIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case "memo":
      return <FileWarning className="h-4 w-4 text-rose-600 dark:text-rose-400" />;
    case "overtime":
      return <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
    case "absence":
      return <CalendarOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    case "payslip":
      return <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
    case "feed":
      return <Megaphone className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />;
    case "suggestion":
      return (
        <MessageSquarePlus className="h-4 w-4 text-purple-600 dark:text-purple-400" />
      );
    default:
      return <Bell className="h-4 w-4 text-slate-500 dark:text-neutral-400" />;
  }
}

interface NotificationBellProps {
  align?: "right" | "left";
}

export default function NotificationBell({
  align = "right",
}: NotificationBellProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [mobileTop, setMobileTop] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<PortalNotificationRecord[]>(
    []
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(
        Array.isArray(data.notifications) ? data.notifications : []
      );
      setUnreadCount(Number(data.unreadCount || 0));
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadNotifications();
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) {
      setMobileTop(null);
      return;
    }

    const updatePosition = () => {
      if (window.innerWidth < 640 && rootRef.current) {
        const rect = rootRef.current.getBoundingClientRect();
        setMobileTop(Math.max(8, Math.round(rect.bottom + 8)));
      } else {
        setMobileTop(null);
      }
    };

    updatePosition();
    setLoading(true);
    loadNotifications().finally(() => setLoading(false));

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (rootRef.current && rootRef.current.contains(target)) ||
        (panelRef.current && panelRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, loadNotifications]);

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
    } catch {
      // Non-blocking
    }
  };

  const handleClickItem = async (item: PortalNotificationRecord) => {
    setOpen(false);
    if (!item.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      }).catch(() => {});
    }
    router.push(item.href || "/portal");
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        aria-expanded={open}
        className={`relative inline-flex h-10 w-10 md:h-9 md:w-9 items-center justify-center rounded-lg border transition cursor-pointer ${
          open
            ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
        }`}
        title="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (() => {
        const panelContent = (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Notifications
                </h3>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            <div
              className="overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]"
              style={{
                maxHeight:
                  mobileTop !== null
                    ? `calc(100dvh - ${mobileTop}px - 4.75rem)`
                    : "24rem",
              }}
            >
              {loading && notifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-neutral-400">
                  Loading notifications…
                </div>
              ) : notifications.length === 0 ? (
                <div className="p-8 text-center space-y-1">
                  <Bell className="h-6 w-6 mx-auto text-slate-300 dark:text-neutral-600" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    All caught up
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                    You&apos;ll see memo, approval, and payslip updates here.
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleClickItem(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition cursor-pointer ${
                      item.is_read
                        ? "hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                        : "bg-blue-50/50 hover:bg-blue-50 dark:bg-blue-500/[0.08] dark:hover:bg-blue-500/[0.14]"
                    }`}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-neutral-800">
                      <CategoryIcon category={item.category} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                          {item.title}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-neutral-500 shrink-0">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-neutral-300 mt-0.5 line-clamp-2 leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                    {!item.is_read && (
                      <span className="mt-2 h-2 w-2 rounded-full bg-blue-600 shrink-0" />
                    )}
                  </button>
                ))
              )}
            </div>
          </>
        );

        if (mobileTop !== null && typeof document !== "undefined") {
          return createPortal(
            <>
              <div
                aria-hidden="true"
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-[1px]"
              />
              <div
                ref={panelRef}
                role="dialog"
                aria-label="Notifications"
                style={{ top: mobileTop }}
                className="fixed left-3 right-3 z-[60] rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-[#1B1B22] overflow-hidden"
              >
                {panelContent}
              </div>
            </>,
            document.body
          );
        }

        return (
          <div
            ref={panelRef}
            className={`hidden sm:block absolute z-50 mt-2 w-96 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-[#1B1B22] overflow-hidden ${
              align === "left" ? "left-0" : "right-0"
            }`}
          >
            {panelContent}
          </div>
        );
      })()}
    </div>
  );
}
