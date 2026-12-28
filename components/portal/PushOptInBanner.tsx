"use client";

import React, { useEffect, useState } from "react";
import { BellRing, Share, X } from "lucide-react";
import { useWebPush } from "@/lib/notifications/use-web-push";
import { useToast } from "@/components/ui/ToastProvider";

const DISMISS_KEY = "ris_push_optin_dismissed_v1";

export default function PushOptInBanner() {
  const toast = useToast();
  const {
    supported,
    configured,
    subscribed,
    permission,
    isIosNeedsInstall,
    busy,
    enablePush,
  } = useWebPush();
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      setDismissed(Boolean(localStorage.getItem(DISMISS_KEY)));
    } catch {
      setDismissed(false);
    }
  }, []);

  if (dismissed || !configured || subscribed || permission === "denied") {
    return null;
  }

  if (!supported && !isIosNeedsInstall) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  };

  const handleEnable = async () => {
    const res = await enablePush();
    if (res.ok) {
      toast.success("Push notifications enabled on this device!");
    } else if (res.error) {
      toast.error(res.error);
    }
  };

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 dark:border-blue-500/30 dark:bg-blue-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
          <BellRing className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            Get instant alerts on your phone
          </p>
          {isIosNeedsInstall ? (
            <p className="text-xs text-slate-600 dark:text-neutral-300 mt-0.5">
              On iPhone, tap{" "}
              <span className="inline-flex items-center gap-0.5 font-semibold">
                <Share className="h-3 w-3 inline" /> Share
              </span>{" "}
              → <strong>Add to Home Screen</strong>, then open the app to turn on push notifications.
            </p>
          ) : (
            <p className="text-xs text-slate-600 dark:text-neutral-300 mt-0.5">
              Turn on push notifications for new memos, payslips, and approval updates.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        {!isIosNeedsInstall && (
          <button
            type="button"
            disabled={busy}
            onClick={handleEnable}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition cursor-pointer"
          >
            {busy ? "Enabling…" : "Turn On"}
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss notification prompt"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-blue-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
