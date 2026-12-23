"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminSuggestionsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/community/admin?tab=suggestions");
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-neutral-950 text-sm text-slate-500 dark:text-neutral-400">
      Opening Community → Suggestion Box…
    </div>
  );
}
