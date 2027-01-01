"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import risLogo from "@/app/icon.png";
import { BRANDING } from "@/lib/branding";

const SPLASH_SESSION_KEY = "ris_pwa_splash_seen_v1";
const HOLD_MS = 1050;
const FADE_MS = 350;

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export default function PwaSplashScreen() {
  const [phase, setPhase] = useState<"hidden" | "show" | "fade">("hidden");
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (!isStandaloneMode()) return;

    try {
      if (sessionStorage.getItem(SPLASH_SESSION_KEY)) return;
      sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
    } catch {
      // Proceed even if sessionStorage is unavailable.
    }

    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setReducedMotion(prefersReduced);
    setPhase("show");

    const fadeTimer = window.setTimeout(
      () => setPhase("fade"),
      prefersReduced ? 350 : HOLD_MS
    );
    const hideTimer = window.setTimeout(
      () => setPhase("hidden"),
      (prefersReduced ? 350 : HOLD_MS) + FADE_MS
    );

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#090514] transition-opacity duration-300 ease-out ${
        phase === "fade" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Subtle ambient radial glow */}
      <div
        className={`pointer-events-none absolute h-72 w-72 rounded-full bg-gradient-to-tr from-blue-600/25 via-cyan-400/20 to-indigo-500/20 blur-3xl ${
          reducedMotion ? "" : "animate-pulse"
        }`}
      />

      {/* Logo with smooth pulse ring */}
      <div
        className={`relative flex items-center justify-center transition-all duration-500 ease-out ${
          phase === "fade"
            ? "scale-105 opacity-0"
            : "scale-100 opacity-100"
        }`}
      >
        {!reducedMotion && (
          <>
            <span className="pointer-events-none absolute -inset-4 rounded-full border border-cyan-400/25 animate-ping [animation-duration:1.8s]" />
            <span className="pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-tr from-blue-500/35 via-cyan-400/25 to-transparent blur-md" />
          </>
        )}
        <div className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-full shadow-[0_0_40px_rgba(37,99,235,0.35)]">
          <Image
            src={risLogo}
            alt={BRANDING.portalName}
            width={128}
            height={128}
            priority
            className="h-full w-full rounded-full object-contain"
          />
        </div>
      </div>

      {/* Subtle brand wordmark */}
      <div className="relative mt-7 flex flex-col items-center gap-1.5 text-center">
        <p className="text-sm font-semibold tracking-[0.2em] uppercase text-white/90">
          {BRANDING.portalName}
        </p>
        {!reducedMotion && (
          <div className="h-0.5 w-20 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 animate-splash-charge" />
          </div>
        )}
      </div>
    </div>
  );
}
