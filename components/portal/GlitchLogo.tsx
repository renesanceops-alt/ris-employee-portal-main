"use client";

import React from "react";
import Image from "next/image";
import risLogo from "@/app/icon.png";

interface GlitchLogoProps {
  size?: number;
  intense?: boolean;
  className?: string;
}

export default function GlitchLogo({
  size = 36,
  intense = false,
  className = "",
}: GlitchLogoProps) {
  return (
    <span
      className={`relative inline-block shrink-0 rounded-full overflow-hidden select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Crisp Base Logo */}
      <Image
        src={risLogo}
        alt="RIS Logo"
        width={size}
        height={size}
        priority={intense}
        className="relative z-10 h-full w-full rounded-full object-cover"
      />

      {/* Sliced Cyan RGB Glitch Layer */}
      <Image
        src={risLogo}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className={`pointer-events-none absolute inset-0 z-20 h-full w-full rounded-full object-cover mix-blend-screen ${
          intense ? "cyber-slice-fast-a" : "cyber-slice-a"
        }`}
        style={{
          filter: "drop-shadow(2px 0 0 #00F5D4) hue-rotate(15deg) saturate(2)",
        }}
      />

      {/* Sliced Magenta/Blue RGB Glitch Layer */}
      <Image
        src={risLogo}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className={`pointer-events-none absolute inset-0 z-20 h-full w-full rounded-full object-cover mix-blend-screen ${
          intense ? "cyber-slice-fast-b" : "cyber-slice-b"
        }`}
        style={{
          filter: "drop-shadow(-2px 0 0 #FF2A85) contrast(1.4) saturate(1.8)",
        }}
      />

      {/* Micro Electric Thunderbolt Spark Overlay */}
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        className="pointer-events-none absolute inset-0 z-30 h-full w-full cyber-spark"
      >
        <path
          d="M23 3 L14 19 L21 19 L16 37 L29 17 L21 17 Z"
          fill="none"
          stroke="#60A5FA"
          strokeWidth="1.6"
          style={{ filter: "drop-shadow(0 0 3px #00F5D4)" }}
        />
      </svg>
    </span>
  );
}
