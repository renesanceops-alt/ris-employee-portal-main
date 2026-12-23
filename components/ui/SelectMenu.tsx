"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export interface SelectMenuOption {
  value: string;
  label: string;
  description?: string;
}

interface SelectMenuProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
}

export default function SelectMenu({
  value,
  onChange,
  options,
  placeholder = "Select…",
  disabled = false,
  compact = false,
  searchable = false,
  searchPlaceholder = "Search…",
  className = "",
  menuClassName = "",
  ariaLabel,
}: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.description || "").toLowerCase().includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }

    // Decide whether to open upward if near bottom of viewport
    if (rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUp(spaceBelow < 250 && rect.top > 250);
    }

    if (searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }

    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, searchable]);

  const triggerBase = compact
    ? "inline-flex items-center justify-between gap-1.5 bg-transparent text-xs font-semibold text-slate-800 dark:text-white outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    : "w-full h-11 sm:h-10 flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 text-left outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:focus:border-blue-500 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

  return (
    <div ref={rootRef} className={`relative ${compact ? "inline-block" : "w-full"}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`${triggerBase} ${className}`}
      >
        <span
          className={`truncate ${
            selected ? "" : "text-slate-400 dark:text-neutral-500"
          }`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180 text-blue-600 dark:text-blue-400" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute left-0 z-[110] ${
            openUp ? "bottom-full mb-1.5" : "top-full mt-1.5"
          } ${
            compact ? "min-w-[190px]" : "w-full min-w-[200px]"
          } rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/15 dark:bg-neutral-900 overflow-hidden ${menuClassName}`}
        >
          {searchable && (
            <div className="p-2 border-b border-slate-100 dark:border-white/10">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full h-8 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400 dark:text-neutral-500">
                No matching options
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 text-blue-700 font-semibold dark:bg-blue-500/15 dark:text-blue-300"
                        : "text-slate-700 hover:bg-slate-50 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate leading-snug">{opt.label}</div>
                      {opt.description && (
                        <div className="truncate text-[11px] font-normal text-slate-400 dark:text-neutral-500 mt-0.5">
                          {opt.description}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
