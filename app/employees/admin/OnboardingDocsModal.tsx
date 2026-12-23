"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  ONBOARDING_DOC_META,
  formatPhDateTime,
  type OnboardingDocKey,
  type OnboardingDocumentRecord,
} from "@/lib/onboarding-types";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface OnboardingDocsModalProps {
  open: boolean;
  onClose: () => void;
}

const DOC_KEYS: OnboardingDocKey[] = ["nda", "handbook"];

export default function OnboardingDocsModal({
  open,
  onClose,
}: OnboardingDocsModalProps) {
  const toast = useToast();
  const [docs, setDocs] = useState<OnboardingDocumentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<OnboardingDocKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  useModalBehavior(open, onClose, { disabled: Boolean(uploadingKey) });

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding/documents", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load documents.");
      setDocs(data.documents || []);
      setNeedsMigration(Boolean(data.needsMigration));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) loadDocs();
  }, [open, loadDocs]);

  if (!open) return null;

  const handleUpload = async (docKey: OnboardingDocKey, file: File | null) => {
    if (!file) return;
    setUploadingKey(docKey);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("doc_key", docKey);
      fd.append("file", file);
      const res = await fetch("/api/onboarding/documents", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload PDF.");
      toast.success(
        `Uploaded ${ONBOARDING_DOC_META[docKey].shortLabel} v${data.document?.version || 1}. All employees will be prompted to sign on login.`
      );
      await loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to upload PDF.");
    } finally {
      setUploadingKey(null);
    }
  };

  const handlePreview = async (docKey: OnboardingDocKey) => {
    try {
      const res = await fetch(`/api/onboarding/documents/${docKey}/file`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to open PDF.");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to open PDF.");
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!uploadingKey && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Onboarding Legal Documents
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              Upload your official NDA and RIS Handbook PDFs. All employees must review and e-sign on login.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(uploadingKey)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {needsMigration && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Run <code className="font-mono">supabase/migrations/20261201_onboarding_system.sql</code> in Supabase SQL Editor first to enable onboarding documents.
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Loading onboarding documents…
            </div>
          ) : (
            <div className="space-y-3">
              {DOC_KEYS.map((docKey) => {
                const meta = ONBOARDING_DOC_META[docKey];
                const existing = docs.find((d) => d.doc_key === docKey);
                const isUploading = uploadingKey === docKey;
                return (
                  <div
                    key={docKey}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/50 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {meta.title}
                          </span>
                          {existing ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Active · v{existing.version}
                            </span>
                          ) : (
                            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-400">
                              Not Uploaded
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                          {meta.description}
                        </p>
                      </div>
                    </div>

                    {existing && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-neutral-900">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-neutral-200 truncate">
                            <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="truncate">{existing.file_name}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Updated {formatPhDateTime(existing.updated_at)}
                            {existing.uploaded_by ? ` by ${existing.uploaded_by}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePreview(docKey)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Preview</span>
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        PDF only (max 15MB). Replacing bumps version &amp; re-prompts sign-off.
                      </span>
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer shrink-0">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {isUploading
                            ? "Uploading…"
                            : existing
                              ? "Replace PDF"
                              : "Upload PDF"}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          disabled={Boolean(uploadingKey)}
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            e.target.value = "";
                            handleUpload(docKey, f);
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
