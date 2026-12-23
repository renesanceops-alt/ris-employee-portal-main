"use client";

import React, { useState } from "react";
import { Lock, MessageSquarePlus, Send, ShieldCheck, UserCheck, X } from "lucide-react";
import {
  SUGGESTION_CATEGORIES,
  type SuggestionCategory,
} from "@/lib/suggestion-types";
import SelectMenu from "@/components/ui/SelectMenu";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface SuggestionBoxModalProps {
  open: boolean;
  onClose: () => void;
  employeeName?: string;
}

export default function SuggestionBoxModal({
  open,
  onClose,
  employeeName,
}: SuggestionBoxModalProps) {
  const toast = useToast();
  const [category, setCategory] = useState<SuggestionCategory>("General");
  const [message, setMessage] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useModalBehavior(open, onClose, { disabled: submitting });

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 5) {
      toast.error("Please write at least a short sentence for your suggestion.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          message: message.trim(),
          is_anonymous: isAnonymous,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit suggestion.");

      toast.success(
        isAnonymous
          ? "Anonymous suggestion submitted. Thank you!"
          : "Suggestion submitted with your name. Thank you!"
      );
      setMessage("");
      setCategory("General");
      setIsAnonymous(true);
      onClose();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to submit suggestion."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!submitting && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 rounded-lg bg-blue-50 p-2 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <MessageSquarePlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Suggestion Box
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                Share ideas, feedback, or concerns directly with management.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
              Category
            </label>
            <SelectMenu
              ariaLabel="Suggestion category"
              value={category}
              onChange={(v) => setCategory(v as SuggestionCategory)}
              options={SUGGESTION_CATEGORIES.map((c) => ({
                value: c,
                label: c,
              }))}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
              Your Suggestion or Feedback <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              required
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="What can we improve in the workplace, schedule, tools, or processes?"
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
            />
            <div className="mt-1 flex justify-end text-[11px] text-slate-400 dark:text-neutral-500">
              {message.length} / 2000
            </div>
          </div>

          {/* 100% Anonymous Toggle */}
          <label
            className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition select-none ${
              isAnonymous
                ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-500/40 dark:bg-emerald-500/10"
                : "border-slate-200 bg-slate-50/70 dark:border-white/10 dark:bg-neutral-800/50"
            }`}
          >
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 cursor-pointer"
            />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                {isAnonymous ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Submit 100% Anonymously</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      Include My Name ({employeeName || "Employee"})
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-neutral-400">
                {isAnonymous ? (
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3 shrink-0" />
                    Your name and account ID are never stored in the database.
                  </span>
                ) : (
                  "Management will see your name so they can follow up with you directly."
                )}
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-10 sm:h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || message.trim().length < 5}
              className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? "Submitting…" : "Submit Suggestion"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
