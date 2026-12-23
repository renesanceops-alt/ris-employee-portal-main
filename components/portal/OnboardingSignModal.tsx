"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  ONBOARDING_DOC_META,
  type OnboardingDocumentRecord,
  type OnboardingSignatureRecord,
  type PendingPpeConfirmation,
} from "@/lib/onboarding-types";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import SignaturePad from "@/components/portal/SignaturePad";

interface OnboardingSignModalProps {
  mode: "doc" | "ppe";
  doc?: OnboardingDocumentRecord | null;
  ppe?: PendingPpeConfirmation | null;
  employeeName: string;
  mandatory?: boolean;
  queueIndex?: number;
  queueTotal?: number;
  onClose?: () => void;
  onSignOut?: () => void;
  onSigned: (signature: OnboardingSignatureRecord) => void;
}

export default function OnboardingSignModal({
  mode,
  doc = null,
  ppe = null,
  employeeName,
  mandatory = false,
  queueIndex = 0,
  queueTotal = 1,
  onClose,
  onSignOut,
  onSigned,
}: OnboardingSignModalProps) {
  const isOpen = (mode === "doc" && Boolean(doc)) || (mode === "ppe" && Boolean(ppe));
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [openedPdf, setOpenedPdf] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [typedName, setTypedName] = useState(employeeName);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemKey = mode === "doc" ? doc?.doc_key : ppe?.requested_at;

  useEffect(() => {
    setConfirmed(false);
    setTypedName(employeeName);
    setSignatureDataUrl(null);
    setError(null);
    setOpenedPdf(false);
    setPdfUrl(null);

    if (mode !== "doc" || !doc) return;
    let cancelled = false;
    setLoadingPdf(true);
    fetch(`/api/onboarding/documents/${doc.doc_key}/file`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load PDF.");
        if (!cancelled) setPdfUrl(data.url);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load PDF.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, doc, itemKey, employeeName]);

  useModalBehavior(isOpen, () => onClose?.(), {
    disabled: mandatory || submitting,
  });

  if (!isOpen) return null;

  const docMeta =
    mode === "doc" && doc ? ONBOARDING_DOC_META[doc.doc_key] : null;

  const canSubmit =
    !submitting &&
    confirmed &&
    typedName.trim().length >= 2 &&
    Boolean(signatureDataUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: mode === "doc" ? doc!.doc_key : "ppe_receipt",
          typed_name: typedName.trim(),
          signature_data_url: signatureDataUrl,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit signature.");
      }
      onSigned(data.signature as OnboardingSignatureRecord);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to submit signature."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!mandatory && !submitting && e.target === e.currentTarget) {
          onClose?.();
        }
      }}
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-2 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-2xl max-h-[94vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        {mandatory && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#8B1111] px-4 py-2.5 text-white">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Action Required: Review and sign to continue
                {queueTotal > 1 ? ` (${queueIndex + 1} of ${queueTotal})` : ""}.
              </span>
            </div>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25 transition cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {mode === "doc"
                  ? docMeta?.title
                  : "Confirm PPE & Shop Orientation Receipt"}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              {mode === "doc"
                ? `${doc?.file_name || "Document"} · Version ${doc?.version || 1} · Issued by Mikhaela Pachico (Owner)`
                : "Please review the items checked off by Admin and sign below to confirm receipt."}
            </p>
          </div>
          {!mandatory && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === "doc" && doc && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-800/60">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-neutral-200 truncate">
                    {doc.file_name}
                  </span>
                </div>
                {pdfUrl && (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpenedPdf(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Full PDF</span>
                  </a>
                )}
              </div>

              {loadingPdf ? (
                <div className="h-56 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-500 dark:border-white/10 dark:bg-neutral-800/40">
                  Loading PDF document…
                </div>
              ) : pdfUrl ? (
                <div className="hidden sm:block rounded-lg border border-slate-200 overflow-hidden bg-slate-100 dark:border-white/10">
                  <iframe
                    src={pdfUrl}
                    title={doc.title}
                    onLoad={() => setOpenedPdf(true)}
                    className="w-full h-72"
                  />
                </div>
              ) : null}

              {!openedPdf && (
                <p className="sm:hidden text-[11px] text-amber-700 dark:text-amber-400">
                  Tap <strong>Open Full PDF</strong> above to read the document before signing.
                </p>
              )}
            </div>
          )}

          {mode === "ppe" && ppe && (
            <div className="space-y-2">
              {ppe.items.map((item, idx) => (
                <div
                  key={`${item.key}-${idx}`}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-neutral-800/50"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.label}
                    </div>
                    {item.description && (
                      <div className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                        {item.description}
                      </div>
                    )}
                    {item.note && (
                      <div className="text-xs font-medium text-blue-700 dark:text-blue-400 mt-1">
                        Admin Note: {item.note}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Typed Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
              Full Name (Typed) *
            </label>
            <input
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder="Enter your full name"
              required
              className="w-full h-11 sm:h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
            />
          </div>

          {/* Draw Signature Pad */}
          <SignaturePad
            key={itemKey || "pad"}
            onChange={setSignatureDataUrl}
            disabled={submitting}
          />

          {/* Legal Attestation Checkbox */}
          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-200 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
            />
            <span className="leading-relaxed">
              {mode === "doc"
                ? docMeta?.attestation
                : "I confirm that I have received the PPE items and/or completed the shop orientation listed above. I understand this electronic signature and timestamp will be stored as an official company record."}
            </span>
          </label>

          {/* Submit */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
            {!mandatory && onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-neutral-800 cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {submitting ? "Signing & Recording…" : "Acknowledge & Sign"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
