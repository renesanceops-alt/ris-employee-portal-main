"use client";

import React, { useEffect, useState } from "react";
import { Calendar } from "lucide-react";
import SelectMenu from "@/components/ui/SelectMenu";
import {
  DATE_RANGE_OPTIONS,
  getDateRangeBounds,
  getManilaTodayDateString,
  type DateRangePreset,
} from "@/lib/date-ranges";

interface DateRangeFilterProps {
  preset: DateRangePreset;
  onPresetChange: (next: DateRangePreset) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (v: string) => void;
  onCustomToChange: (v: string) => void;
}

export default function DateRangeFilter({
  preset,
  onPresetChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
}: DateRangeFilterProps) {
  const [todayYmd, setTodayYmd] = useState("");
  useEffect(() => {
    setTodayYmd(getManilaTodayDateString());
  }, []);
  const bounds = getDateRangeBounds(preset, customFrom, customTo, todayYmd);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 h-9 dark:border-white/10 dark:bg-neutral-800">
        <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
        <SelectMenu
          compact
          ariaLabel="Date range"
          value={preset}
          onChange={(v) => onPresetChange(v as DateRangePreset)}
          options={DATE_RANGE_OPTIONS.map((opt) => ({
            value: opt.id,
            label: opt.label,
          }))}
        />
        {preset !== "custom" && preset !== "all" && bounds.label && (
          <span className="hidden sm:inline text-[11px] font-mono text-slate-500 dark:text-neutral-400 border-l border-slate-200 dark:border-white/10 pl-2">
            {bounds.label}
          </span>
        )}
      </div>

      {preset === "custom" && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={customFrom}
            onChange={(e) => onCustomFromChange(e.target.value)}
            aria-label="From date"
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
          />
          <span className="text-xs text-slate-400">–</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => onCustomToChange(e.target.value)}
            aria-label="To date"
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
          />
        </div>
      )}
    </div>
  );
}
