"use client";

import React from "react";
import { CheckCircle2, Download, Printer, ShieldCheck, X } from "lucide-react";
import {
  ONBOARDING_DOC_META,
  ONBOARDING_OWNER_NAME,
  formatPhDateTime,
  type OnboardingSignatureRecord,
} from "@/lib/onboarding-types";
import { BRANDING } from "@/lib/branding";
import { useModalBehavior } from "@/lib/use-modal-behavior";

interface OnboardingCertificateModalProps {
  signature: OnboardingSignatureRecord | null;
  onClose: () => void;
}

export default function OnboardingCertificateModal({
  signature,
  onClose,
}: OnboardingCertificateModalProps) {
  useModalBehavior(Boolean(signature), onClose);

  if (!signature) return null;

  const isLegalDoc = signature.kind === "nda" || signature.kind === "handbook";
  const docTitle =
    signature.kind === "nda"
      ? ONBOARDING_DOC_META.nda.title
      : signature.kind === "handbook"
        ? ONBOARDING_DOC_META.handbook.title
        : "PPE & Shop Orientation Acknowledgment Receipt";

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-2 sm:p-6 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block"
    >
      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col rounded-xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden print:max-w-none print:max-h-none print:border-none print:shadow-none print:bg-white">
        {/* Top Bar (Hidden when printing) */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-neutral-900 print:hidden">
          <div className="min-w-0 pr-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Signed Record: {signature.employee_name || signature.typed_name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400 truncate">
              {docTitle}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`/api/onboarding/signatures/${signature.id}/pdf`}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isLegalDoc ? "Download Signed PDF" : "Download PDF"}</span>
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Letterhead Sheet */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 print:p-0 print:overflow-visible">
          <div className="mx-auto max-w-[740px] rounded-lg bg-white text-slate-900 shadow-md border border-slate-200 px-6 py-8 sm:px-12 sm:py-10 print:shadow-none print:border-none print:px-8 print:py-6 space-y-6">
            {/* Official Company Header */}
            <div>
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
              <div className="h-1.5 w-full bg-[#8B1111]" />
            </div>

            {/* Metadata */}
            <div className="space-y-1.5 text-xs sm:text-sm border-b border-slate-200 pb-5">
              <div className="text-xs font-extrabold uppercase tracking-widest text-[#8B1111] mb-2">
                ELECTRONIC ACKNOWLEDGMENT CERTIFICATE
              </div>
              <div className="grid grid-cols-[120px_1fr] gap-2">
                <span className="font-bold text-slate-600">DOCUMENT:</span>
                <span className="font-bold text-slate-900">{docTitle}</span>
              </div>
              <div className="grid grid-cols-[120px_1fr] gap-2">
                <span className="font-bold text-slate-600">EMPLOYEE:</span>
                <span className="font-bold text-slate-900">
                  {signature.employee_name || signature.typed_name}
                  {signature.biometric_id ? ` (ID #${signature.biometric_id})` : ""}
                  {signature.department ? ` (${signature.department})` : ""}
                </span>
              </div>
              <div className="grid grid-cols-[120px_1fr] gap-2">
                <span className="font-bold text-slate-600">ISSUED BY:</span>
                <span className="text-slate-800">
                  {signature.owner_name || ONBOARDING_OWNER_NAME} (Owner)
                </span>
              </div>
              <div className="grid grid-cols-[120px_1fr] gap-2">
                <span className="font-bold text-slate-600">SIGNED DATE:</span>
                <span className="font-mono text-slate-800">
                  {formatPhDateTime(signature.signed_at)} (PHT)
                </span>
              </div>
              {isLegalDoc && signature.document_file_name && (
                <div className="grid grid-cols-[120px_1fr] gap-2">
                  <span className="font-bold text-slate-600">SOURCE FILE:</span>
                  <span className="font-mono text-xs text-slate-700 break-all">
                    {signature.document_file_name} (v{signature.document_version || 1})
                  </span>
                </div>
              )}
            </div>

            {/* Acknowledged Items */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Acknowledged Items &amp; Attestation
              </h4>
              <div className="space-y-2">
                {(signature.items_snapshot || []).map((item, idx) => (
                  <div
                    key={`${item.key}-${idx}`}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">
                        {item.label}
                      </div>
                      {item.description && (
                        <div className="text-xs text-slate-600 mt-0.5">
                          {item.description}
                        </div>
                      )}
                      {item.note && (
                        <div className="text-xs font-medium text-blue-700 mt-1">
                          Note: {item.note}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Signatures Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Employee Electronic Signature
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center min-h-[100px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={signature.signature_data_url}
                    alt="Employee Signature"
                    className="max-h-24 object-contain"
                  />
                </div>
                <div className="border-t border-slate-300 pt-1.5">
                  <div className="text-sm font-bold text-slate-900">
                    {signature.typed_name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Signed {formatPhDateTime(signature.signed_at)}
                  </div>
                </div>
              </div>

              <div className="space-y-2 flex flex-col justify-end">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Company Representative
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center min-h-[100px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={BRANDING.ownerSignatureSrc}
                    alt={`${BRANDING.ownerName} Signature`}
                    className="max-h-20 w-auto object-contain mix-blend-multiply select-none pointer-events-none"
                  />
                </div>
                <div className="border-t border-slate-300 pt-1.5">
                  <div className="text-sm font-bold text-slate-900">
                    {signature.owner_name || ONBOARDING_OWNER_NAME}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Owner, {BRANDING.companyFullName}
                  </div>
                </div>
              </div>
            </div>

            {/* Legal Audit Trail Footer */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] text-slate-600 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Tamper-Evident Audit Trail (RA 8792 Compliant E-Signature Record)</span>
              </div>
              <div className="font-mono break-all">
                Record ID: {signature.id}
              </div>
              <div className="font-mono break-all">
                UTC Timestamp: {signature.signed_at} · Signer IP: {signature.signer_ip || "—"}
              </div>
              {signature.document_file_sha256 && (
                <div className="font-mono break-all">
                  PDF SHA-256: {signature.document_file_sha256}
                </div>
              )}
              <div className="font-mono break-all">
                Certificate SHA-256: {signature.content_sha256}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
