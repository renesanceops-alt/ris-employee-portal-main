import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { round2 } from "@/lib/attendance-evaluator";
import {
  cleanBankAccountNumber,
  DEFAULT_PORTAL_SETTINGS,
  normalizePortalSettings,
} from "@/lib/portal-settings";

export async function GET() {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from("portal_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      if (
        error.message.toLowerCase().includes("does not exist") ||
        error.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json({
          settings: DEFAULT_PORTAL_SETTINGS,
          needsMigration: true,
        });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      settings: normalizePortalSettings(data as Record<string, unknown> | null),
      needsMigration: false,
    });
  } catch (error: unknown) {
    console.error("GET /api/portal/settings ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load portal settings.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Admin access required." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const minWage = round2(Number(body.min_wage_daily_rate));
    const sss = round2(Number(body.default_sss_contribution));
    const philhealth = round2(Number(body.default_philhealth_contribution));
    const pagibig = round2(Number(body.default_pagibig_contribution));
    const tax = round2(Number(body.default_withholding_tax));
    const bpiFundingAccount =
      body.bpi_funding_account !== undefined
        ? cleanBankAccountNumber(body.bpi_funding_account)
        : undefined;
    const validHhMm = (val: unknown, fb: string) => {
      const s = String(val ?? "").trim();
      return /^\d{2}:\d{2}$/.test(s) ? s : fb;
    };
    const regularLunchStart = validHhMm(
      body.regular_lunch_start,
      DEFAULT_PORTAL_SETTINGS.regular_lunch_start
    );
    const regularLunchEnd = validHhMm(
      body.regular_lunch_end,
      DEFAULT_PORTAL_SETTINGS.regular_lunch_end
    );
    const morningLunchStart = validHhMm(
      body.morning_lunch_start,
      DEFAULT_PORTAL_SETTINGS.morning_lunch_start
    );
    const morningLunchEnd = validHhMm(
      body.morning_lunch_end,
      DEFAULT_PORTAL_SETTINGS.morning_lunch_end
    );
    const midLunchStart = validHhMm(
      body.mid_lunch_start,
      DEFAULT_PORTAL_SETTINGS.mid_lunch_start
    );
    const midLunchEnd = validHhMm(
      body.mid_lunch_end,
      DEFAULT_PORTAL_SETTINGS.mid_lunch_end
    );

    if (!Number.isFinite(minWage) || minWage < 0) {
      return NextResponse.json(
        { error: "Minimum wage daily rate must be 0 or greater." },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(sss) ||
      sss < 0 ||
      !Number.isFinite(philhealth) ||
      philhealth < 0 ||
      !Number.isFinite(pagibig) ||
      pagibig < 0 ||
      !Number.isFinite(tax) ||
      tax < 0
    ) {
      return NextResponse.json(
        { error: "Government contribution defaults must be 0 or greater." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const upsertPayload: Record<string, unknown> = {
      id: "default",
      min_wage_daily_rate: minWage,
      default_sss_contribution: sss,
      default_philhealth_contribution: philhealth,
      default_pagibig_contribution: pagibig,
      default_withholding_tax: tax,
      regular_lunch_start: regularLunchStart,
      regular_lunch_end: regularLunchEnd,
      morning_lunch_start: morningLunchStart,
      morning_lunch_end: morningLunchEnd,
      mid_lunch_start: midLunchStart,
      mid_lunch_end: midLunchEnd,
      updated_by: session.displayName || session.email || "Admin",
      updated_at: new Date().toISOString(),
    };
    if (bpiFundingAccount !== undefined) {
      upsertPayload.bpi_funding_account = bpiFundingAccount;
    }

    let { data, error } = await supabaseAdmin
      .from("portal_settings")
      .upsert(upsertPayload, { onConflict: "id" })
      .select("*")
      .single();

    if (
      error &&
      (error.message.toLowerCase().includes("bpi_funding_account") ||
        error.message.toLowerCase().includes("_lunch_"))
    ) {
      if (error.message.toLowerCase().includes("bpi_funding_account")) {
        delete upsertPayload.bpi_funding_account;
      }
      if (error.message.toLowerCase().includes("_lunch_")) {
        delete upsertPayload.regular_lunch_start;
        delete upsertPayload.regular_lunch_end;
        delete upsertPayload.morning_lunch_start;
        delete upsertPayload.morning_lunch_end;
        delete upsertPayload.mid_lunch_start;
        delete upsertPayload.mid_lunch_end;
      }
      const retry = await supabaseAdmin
        .from("portal_settings")
        .upsert(upsertPayload, { onConflict: "id" })
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (
        error.message.toLowerCase().includes("does not exist") ||
        error.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261203_gov_ids_and_payroll_defaults.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      settings: normalizePortalSettings(data as Record<string, unknown>),
    });
  } catch (error: unknown) {
    console.error("PATCH /api/portal/settings ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save portal settings.",
      },
      { status: 500 }
    );
  }
}
