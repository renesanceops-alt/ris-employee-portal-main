"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LogOut,
  Printer,
  ShieldCheck,
  X,
} from "lucide-react";
import type { MemoAcknowledgePayload, MemoRecord } from "@/lib/memo-types";
import { BRANDING } from "@/lib/branding";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import SignaturePad from "@/components/portal/SignaturePad";

interface MemoLetterheadModalProps {
  memo: MemoRecord | null;
  onClose: () => void;
  onAcknowledge?: (memo: MemoRecord, payload: MemoAcknowledgePayload) => void;
  acknowledging?: boolean;
  mandatory?: boolean;
  queueIndex?: number;
  queueTotal?: number;
  onSignOut?: () => void;
}

export default function MemoLetterheadModal({
  memo,
  onClose,
  onAcknowledge,
  acknowledging = false,
  mandatory = false,
  queueIndex = 0,
  queueTotal = 1,
  onSignOut,
}: MemoLetterheadModalProps) {
  const [confirmedRead, setConfirmedRead] = useState(false);
  const [typedName, setTypedName] = useState(memo?.employee_name || "");
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);

  useEffect(() => {
    setConfirmedRead(false);
    setTypedName(memo?.employee_name || "");
    setSignatureDataUrl(null);
  }, [memo?.id, memo?.employee_name]);

  useModalBehavior(Boolean(memo), onClose, {
    disabled: mandatory || acknowledging,
  });

  if (!memo) return null;

  const isSecondaryOwner =
    String(memo.issued_by || "").trim().toLowerCase() ===
    BRANDING.secondaryOwnerName.toLowerCase();
  const issuerName = isSecondaryOwner
    ? BRANDING.secondaryOwnerName
    : BRANDING.ownerName;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      onClick={(e) => {
        if (!mandatory && !acknowledging && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-2 sm:p-6 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block"
    >
      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col rounded-xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden print:max-w-none print:max-h-none print:border-none print:shadow-none print:bg-white">
        {mandatory && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#8B1111] px-4 py-2.5 text-white print:hidden">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Action Required: Review and acknowledge this memorandum to continue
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

        {/* Top Action Bar (Hidden when printing) */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-neutral-900 print:hidden">
          <div className="min-w-0 pr-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Memorandum: {memo.employee_name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400 truncate">
              {memo.category} · {memo.offense_level}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
            {!mandatory && (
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
        </div>

        {/* Scrollable Document Area */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 print:p-0 print:overflow-visible">
          {/* White Letterhead Sheet */}
          <div className="mx-auto max-w-[740px] rounded-lg bg-white text-slate-900 shadow-md border border-slate-200 px-6 py-8 sm:px-12 sm:py-10 print:shadow-none print:border-none print:px-8 print:py-6 flex flex-col justify-between min-h-[780px]">
            <div>
              {/* Official Company Letterhead Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
                <div className="flex items-center gap-3.5">
                  {BRANDING.logoSrc ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={BRANDING.logoSrc}
                      alt={`${BRANDING.letterheadPrimary} Logo`}
                      className="h-16 w-16 sm:h-20 sm:w-20 rounded-full object-contain shrink-0"
                    />
                  ) : (
                    <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-[#8B1111] text-white flex items-center justify-center font-black text-lg tracking-tight shrink-0">
                      {BRANDING.shortCode}
                    </div>
                  )}
                  <div>
                    <div className="text-xl sm:text-2xl font-black tracking-tight text-[#8B1111] uppercase leading-none">
                      {BRANDING.letterheadPrimary}
                    </div>
                    <div className="mt-1 text-xs sm:text-sm font-extrabold tracking-wide text-slate-800 uppercase">
                      {BRANDING.letterheadSecondary}
                    </div>
                  </div>
                </div>

                <div className="text-left sm:text-right text-[11px] leading-relaxed text-slate-600">
                  <div className="font-bold text-slate-900">
                    Head Office &amp; Distribution
                  </div>
                  <div>{BRANDING.addressLine1}</div>
                  <div>{BRANDING.addressLine2}</div>
                  <div>
                    <span className="font-bold text-slate-900">Email:</span>{" "}
                    {BRANDING.email}
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Web:</span>{" "}
                    {BRANDING.web}
                  </div>
                </div>
              </div>

              {/* Deep Red Horizontal Rule */}
              <div className="h-1.5 w-full bg-[#8B1111] mb-6" />

              {/* Memorandum Metadata Table */}
              <div className="mb-6 space-y-1.5 text-xs sm:text-sm border-b border-slate-200 pb-5">
                <div className="text-xs font-extrabold uppercase tracking-widest text-[#8B1111] mb-2">
                  OFFICIAL MEMORANDUM
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-2">
                  <span className="font-bold text-slate-600">TO:</span>
                  <span className="font-bold text-slate-900">
                    {memo.employee_name}
                    {memo.biometric_id ? ` (ID #${memo.biometric_id})` : ""}
                    {memo.department ? ` (${memo.department})` : ""}
                  </span>
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-2">
                  <span className="font-bold text-slate-600">FROM:</span>
                  <span className="text-slate-800">
                    {issuerName} (Owner)
                  </span>
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-2">
                  <span className="font-bold text-slate-600">DATE:</span>
                  <span className="font-mono text-slate-800">
                    {memo.memo_date}
                  </span>
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-2">
                  <span className="font-bold text-slate-600">SUBJECT:</span>
                  <span className="font-bold text-slate-900">{memo.title}</span>
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-2">
                  <span className="font-bold text-slate-600">ACTION:</span>
                  <span className="font-semibold text-[#8B1111]">
                    {memo.offense_level} ({memo.category})
                    {memo.suspension_start_date
                      ? ` · Suspension: ${memo.suspension_start_date}${
                          memo.suspension_end_date &&
                          memo.suspension_end_date !==
                            memo.suspension_start_date
                            ? ` → Return: ${memo.suspension_end_date}`
                            : ""
                        }`
                      : ""}
                  </span>
                </div>
              </div>

              {/* Memorandum Body */}
              <div className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap font-sans min-h-[220px]">
                {memo.notes ||
                  `Dear ${memo.employee_name},\n\nPlease see the official memorandum details regarding "${memo.title}" (${memo.offense_level}).\n\nMangyaring basahin at i-acknowledge ang memorandum na ito sa ating RIS Portal.`}
              </div>

              {/* Official Closure: Owner Signature Block */}
              <div className="mt-10 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-8 items-end">
                <div>
                  <div className="text-xs text-slate-500 mb-1">Issued by:</div>
                  {isSecondaryOwner ? (
                    <>
                      <div className="text-sm font-bold text-slate-900 mt-1">
                        {BRANDING.secondaryOwnerName}
                      </div>
                      <div className="text-xs font-medium text-slate-600 mt-0.5">
                        Owner
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-52">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={BRANDING.ownerSignatureSrc}
                          alt={`${BRANDING.ownerName} Signature`}
                          className="h-14 w-auto object-contain -mb-2 ml-1 mix-blend-multiply select-none pointer-events-none"
                        />
                        <div className="border-b border-slate-400 pb-1">
                          <div className="text-sm font-bold text-slate-900">
                            {BRANDING.ownerName}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs font-medium text-slate-600 mt-1">
                        Owner
                      </div>
                    </>
                  )}
                </div>

                {/* Employee Digital Receipt Acknowledgment Block */}
                <div>
                  <div className="text-xs text-slate-500 mb-1">
                    Employee Receipt Acknowledgment:
                  </div>
                  {memo.acknowledged_at ? (
                    memo.acknowledged_signature_data_url ? (
                      <div>
                        <div className="w-56">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={memo.acknowledged_signature_data_url}
                            alt={`${memo.acknowledged_typed_name || memo.employee_name} Signature`}
                            className="h-14 w-auto object-contain -mb-2 ml-1 mix-blend-multiply select-none pointer-events-none"
                          />
                          <div className="border-b border-slate-400 pb-1">
                            <div className="text-sm font-bold text-slate-900">
                              {memo.acknowledged_typed_name || memo.employee_name}
                            </div>
                          </div>
                        </div>
                        <div className="text-xs font-medium text-emerald-700 mt-1 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          <span>Digitally Signed via RIS Portal</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {new Date(memo.acknowledged_at).toLocaleString()}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 mt-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>
                            Digitally Acknowledged by {memo.employee_name}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-emerald-700 mt-1">
                          Verified via RIS Portal •{" "}
                          {new Date(memo.acknowledged_at).toLocaleString()}
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 mt-1">
                      <div className="font-bold">
                        Pending Signature ({memo.employee_name})
                      </div>
                      <div className="text-[11px] text-amber-700 mt-0.5">
                        {onAcknowledge
                          ? "Scroll below to type your name and draw your signature."
                          : "Employee has not yet signed this memorandum in the portal."}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Official Confidential Footer */}
            <div className="mt-12 pt-4 border-t border-slate-200 text-center text-[11px] text-slate-400">
              Bright Rooster Consumer Goods &amp; Trading • Confidential &amp;
              Proprietary Document
            </div>
          </div>

          {/* Employee E-Signature Acknowledgment Card (Hidden when printing) */}
          {!memo.acknowledged_at && onAcknowledge && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  acknowledging ||
                  !confirmedRead ||
                  typedName.trim().length < 2 ||
                  !signatureDataUrl
                ) {
                  return;
                }
                onAcknowledge(memo, {
                  typed_name: typedName.trim(),
                  signature_data_url: signatureDataUrl,
                  confirmed: true,
                });
              }}
              className="mx-auto mt-4 max-w-[740px] rounded-lg border border-slate-200 bg-white p-5 sm:p-6 shadow-md space-y-4 dark:border-white/10 dark:bg-neutral-900 print:hidden"
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Employee E-Signature Acknowledgment
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                    Type your full name, draw your signature, and confirm below to acknowledge receipt of this memorandum.
                  </p>
                </div>
              </div>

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
                  disabled={acknowledging}
                  className="w-full h-11 sm:h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                />
              </div>

              <SignaturePad
                key={memo.id}
                onChange={setSignatureDataUrl}
                disabled={acknowledging}
              />

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmedRead}
                  onChange={(e) => setConfirmedRead(e.target.checked)}
                  disabled={acknowledging}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                />
                <span className="leading-relaxed">
                  I confirm that I have read, understood, and received a copy of this memorandum. I understand this electronic signature and timestamp will be stored as an official company record.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                {!mandatory && (
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={acknowledging}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-neutral-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={
                    acknowledging ||
                    !confirmedRead ||
                    typedName.trim().length < 2 ||
                    !signatureDataUrl
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {acknowledging ? "Signing & Recording…" : "Acknowledge & Sign"}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
