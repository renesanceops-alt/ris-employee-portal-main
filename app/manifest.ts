import type { MetadataRoute } from "next";
import { BRANDING } from "@/lib/branding";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/portal",
    name: BRANDING.portalName,
    short_name: `${BRANDING.shortCode} Portal`,
    description: `Employee self-service and workforce management portal for ${BRANDING.companyShort}.`,
    start_url: "/portal",
    scope: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#2563EB",
    categories: ["business", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Portal Home",
        short_name: "Home",
        description: "Open your dashboard and announcements",
        url: "/portal",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Requests",
        short_name: "Requests",
        description: "Submit overtime or absence requests",
        url: "/overtime",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "My Payslips",
        short_name: "Payslips",
        description: "View your published payslips",
        url: "/my-payslips",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Memos",
        short_name: "Memos",
        description: "Read and acknowledge company memos",
        url: "/memos",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
