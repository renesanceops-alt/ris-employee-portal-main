/**
 * Centralized portal branding with automatic Portfolio Demo Mode support.
 *
 * - Production (NEXT_PUBLIC_DEMO_MODE !== "true"): uses live company branding.
 * - Demo (NEXT_PUBLIC_DEMO_MODE === "true"): uses generic portfolio showcase branding
 *   with zero real company contact details, bank accounts, or personal e-signatures.
 */

export const IS_DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export const DEMO_ACCOUNTS = {
  superadmin: {
    email: "superadmin@rispayroll.local",
    username: "superadmin",
    password:
      process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD || "DemoAdmin2026!",
    label: "SuperAdmin (Owner / HR)",
  },
  employee: {
    email: "jdelacruz@rispayroll.local",
    username: "jdelacruz",
    password:
      process.env.NEXT_PUBLIC_DEMO_EMPLOYEE_PASSWORD || "DemoStaff2026!",
    label: "Employee (Juan Dela Cruz)",
  },
} as const;

export const BRANDING = IS_DEMO_MODE
  ? {
      shortCode: "APEX",
      hubBadge: "APEX.HUB // DEMO",
      portalName: "Apex Team Portal",
      portalTitle: "Apex Portal (Demo)",
      companyShort: "Apex",
      letterheadPrimary: "APEX",
      letterheadSecondary: "CONSUMER GOODS & TRADING",
      companyFullName: "Apex Consumer Goods & Trading",
      addressLine1: "123 Commerce Ave., Legazpi Village",
      addressLine2: "Makati City, Metro Manila, 1229",
      email: "hr@apexworkforce.demo",
      web: "apexworkforce.demo",
      ownerName: "Elena Reyes",
      secondaryOwnerName: "Carlos Reyes",
      ownerSignatureSrc: "/demo-owner-esign.svg",
      logoSrc: null as string | null,
      defaultFundingAccount: "0000123456",
      placeholderUsername: "e.g. jdelacruz",
    }
  : {
      shortCode: "RIS",
      hubBadge: "RIS.HUB // ONLINE",
      portalName: "RIS Team Portal",
      portalTitle: "RIS Portal",
      companyShort: "Renesance",
      letterheadPrimary: "BRIGHT ROOSTER",
      letterheadSecondary: "CONSUMER GOODS & TRADING",
      companyFullName: "Bright Rooster Consumer Goods & Trading",
      addressLine1: "457 Sampaguita St. Maribel Subd. Brgy. Canlalay",
      addressLine2: "Binan, Laguna, Philippines, 4024",
      email: "renesanceops@gmail.com",
      web: "renesancetech.com",
      ownerName: "Mikhaela Pachico",
      secondaryOwnerName: "Romeo Pachico",
      ownerSignatureSrc: "/mikhaela-pachico-esign.jpg",
      logoSrc: "/bright-rooster-logo.jpg" as string | null,
      defaultFundingAccount: "8249565785",
      placeholderUsername: "e.g. alawi",
    };
