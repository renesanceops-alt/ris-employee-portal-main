"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FileWarning,
  Paperclip,
  X,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import MemoLetterheadModal from "@/components/portal/MemoLetterheadModal";
import { useToast } from "@/components/ui/ToastProvider";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import type { MemoAcknowledgePayload, MemoRecord } from "@/lib/memo-types";

interface AttachmentPreview {
  url: string;
  isPdf: boolean;
  fileName: string;
  title: string;
}

function offenseBadgeClass(level: string): string {
  const lower = level.toLowerCase();
  if (lower.includes("1st")) {
    return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300";
  }
  if (lower.includes("2nd")) {
    return "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300";
  }
  return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300";
}

export default function EmployeeMemosPage() {
  const router = useRouter();
  const toast = useToast();
  const [memos, setMemos] = useState<MemoRecord[]>([]);
  const [counts, setCounts] = useState<{
    total: number;
    unacknowledged: number;
    latestOffense: string | null;
  }>({ total: 0, unacknowledged: 0, latestOffense: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsMigration, setNeedsMigration] = useState(false);

  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [letterheadMemo, setLetterheadMemo] = useState<MemoRecord | null>(null);
  const [preview, setPreview] = useState<AttachmentPreview | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  useModalBehavior(Boolean(preview), () => setPreview(null));

  const loadMemos = useCallback(async () => {
    try {
      const res = await fetch("/api/memos", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load memos.");
      if (data.role === "admin") {
        router.replace("/memos/admin");
        return;
      }
      setMemos(data.memos || []);
      setCounts(
        data.counts || { total: 0, unacknowledged: 0, latestOffense: null }
      );
      setNeedsMigration(Boolean(data.needsMigration));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load memos.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadMemos();
  }, [loadMemos]);

  const handleAcknowledge = async (
    memoId: string,
    payload: MemoAcknowledgePayload
  ) => {
    setAcknowledgingId(memoId);
    try {
      const res = await fetch(`/api/memos/${memoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acknowledge: true,
          typed_name: payload.typed_name,
          signature_data_url: payload.signature_data_url,
          confirmed: payload.confirmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to acknowledge memo.");
      await loadMemos();
      toast.success("Memo signed and acknowledged.");
      setLetterheadMemo((prev) =>
        prev && prev.id === memoId
          ? {
              ...prev,
              acknowledged_at:
                data.memo?.acknowledged_at || new Date().toISOString(),
              acknowledged_typed_name:
                data.memo?.acknowledged_typed_name || payload.typed_name,
              acknowledged_signature_data_url:
                data.memo?.acknowledged_signature_data_url ||
                payload.signature_data_url,
            }
          : prev
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to acknowledge memo.");
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleOpenDocument = async (memo: MemoRecord) => {
    setLoadingPreviewId(memo.id);
    try {
      const res = await fetch(`/api/memos/${memo.id}/attachment`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to open document.");
      setPreview({
        url: data.url,
        isPdf: Boolean(data.isPdf),
        fileName: data.fileName || "memo",
        title: memo.title,
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Unable to open document.");
    } finally {
      setLoadingPreviewId(null);
    }
  };

  return (
    <PortalShell
      activeApp="memos"
      defaultRole="employee"
      unacknowledgedMemosCount={loading ? undefined : counts.unacknowledged}
    >
      <div className="space-y-6 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Memos
          </h1>
          <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
            View memos issued to your record and acknowledge receipt.
          </p>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 truncate">
              Total Memos
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
              {counts.total}
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 truncate">
              Pending Ack
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">
              {counts.unacknowledged}
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 truncate">
              Latest Offense
            </div>
            <div className="mt-1 text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {counts.latestOffense || "None"}
            </div>
          </div>
        </div>

        {needsMigration && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            Memos have not been enabled in Supabase yet. Ask HR/Admin to run the memos migration.
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Memo List */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500 dark:text-neutral-400">
              Loading your memos…
            </div>
          ) : memos.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-500/70 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-neutral-200">
                Clean Record
              </p>
              <p className="text-xs text-slate-500 dark:text-neutral-400">
                No memos have been issued to your account.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {memos.map((memo) => (
                <div key={memo.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${offenseBadgeClass(
                            memo.offense_level
                          )}`}
                        >
                          <FileWarning className="h-3 w-3" />
                          {memo.offense_level}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {memo.category}
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        {memo.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          <span>Issued {memo.memo_date}</span>
                        </span>
                        {memo.suspension_start_date && (
                          <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                            Suspension: {memo.suspension_start_date}
                            {memo.suspension_end_date &&
                            memo.suspension_end_date !==
                              memo.suspension_start_date
                              ? ` → ${memo.suspension_end_date}`
                              : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    {memo.acknowledged_at ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Acknowledged{" "}
                        {new Date(memo.acknowledged_at).toLocaleDateString()}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
                        Action Needed
                      </span>
                    )}
                  </div>

                  {memo.notes && (
                    <p className="text-sm text-slate-600 dark:text-neutral-300 whitespace-pre-wrap">
                      {memo.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setLetterheadMemo(memo)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                    >
                      <FileText className="h-4 w-4 text-[#8B1111] dark:text-rose-400" />
                      <span>View Official Memo Letter</span>
                    </button>

                    {memo.attachment_url && (
                      <button
                        type="button"
                        onClick={() => handleOpenDocument(memo)}
                        disabled={loadingPreviewId === memo.id}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:border-white/10 dark:bg-neutral-800 dark:text-blue-400 cursor-pointer"
                      >
                        <Paperclip className="h-4 w-4" />
                        <span>
                          {loadingPreviewId === memo.id
                            ? "Opening…"
                            : "View Attached File"}
                        </span>
                      </button>
                    )}

                    {!memo.acknowledged_at && (
                      <button
                        type="button"
                        onClick={() => setLetterheadMemo(memo)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Review &amp; Sign Memo</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Official Bright Rooster Letterhead Modal */}
      <MemoLetterheadModal
        memo={letterheadMemo}
        onClose={() => setLetterheadMemo(null)}
        onAcknowledge={(m, payload) => handleAcknowledge(m.id, payload)}
        acknowledging={acknowledgingId === letterheadMemo?.id}
      />

      {/* Inline Document Viewer Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6">
          <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-4 py-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate pr-4">
                {preview.title}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-slate-50 dark:border-white/15 dark:text-blue-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Open / Save</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-50 dark:bg-neutral-950 p-3">
              {preview.isPdf ? (
                <iframe
                  src={preview.url}
                  title={preview.title}
                  className="w-full h-[70vh] rounded border border-slate-200 dark:border-white/10"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={preview.url}
                  alt={preview.title}
                  className="max-h-[75vh] mx-auto object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
