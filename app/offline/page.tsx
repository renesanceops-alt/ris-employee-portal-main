"use client";

import { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { BRANDING } from "@/lib/branding";

export default function OfflinePage() {
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      window.location.href = "/portal";
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

  const handleRetry = () => {
    setRetrying(true);
    window.location.href = "/portal";
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#E8EDF3] px-4 py-12 text-slate-900 dark:bg-[#09090B] dark:text-neutral-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg dark:border-white/10 dark:bg-[#16161b]">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
          <WifiOff className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          You&apos;re offline
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-neutral-400 leading-relaxed">
          {BRANDING.portalName} couldn&apos;t reach the server. Check your
          internet connection and try again.
        </p>
        <button
          type="button"
          onClick={handleRetry}
          disabled={retrying}
          className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} />
          <span>{retrying ? "Reconnecting…" : "Try Again"}</span>
        </button>
      </div>
    </div>
  );
}
