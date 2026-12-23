"use client";

import React from "react";
import Link from "next/link";
import { CalendarOff, Clock } from "lucide-react";

interface RequestsTabsProps {
  role: "admin" | "employee";
  active: "overtime" | "absences";
}

export default function RequestsTabs({ role, active }: RequestsTabsProps) {
  const otHref = role === "admin" ? "/overtime/admin" : "/overtime";
  const absHref = role === "admin" ? "/absences/admin" : "/absences";

  return (
    <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-white/10 dark:bg-neutral-900">
      <Link
        href={otHref}
        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition ${
          active === "overtime"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
        }`}
      >
        <Clock className="h-4 w-4" />
        <span>Overtime</span>
      </Link>
      <Link
        href={absHref}
        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition ${
          active === "absences"
            ? "bg-blue-600 text-white shadow-xs"
            : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
        }`}
      >
        <CalendarOff className="h-4 w-4" />
        <span>Absences</span>
      </Link>
    </div>
  );
}
