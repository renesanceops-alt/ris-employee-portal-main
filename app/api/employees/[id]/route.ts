import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { round2 } from "@/lib/attendance-evaluator";
import { diffEmployeeAuditChanges, recordAuditLog } from "@/lib/audit-logger";
import {
  cleanBankAccountNumber,
  cleanBankName,
  cleanGovIdValue,
} from "@/lib/portal-settings";
import {
  getPresetDefaults,
  normalizeDayShiftOverrides,
  normalizeRestDays,
  normalizeShiftPreset,
  type ShiftPreset,
} from "@/lib/shift-schedules";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    const body = await request.json();
    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("employees")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: fetchErr?.message || "Employee not found." },
        { status: 404 }
      );
    }

    const updates: Record<string, unknown> = {};

    if (body.employee_name !== undefined) {
      const name = String(body.employee_name).trim();
      if (name.length < 2) {
        return NextResponse.json(
          { error: "Full Name is required." },
          { status: 400 }
        );
      }
      updates.employee_name = name;
    }

    if (body.nickname !== undefined) {
      updates.nickname = String(body.nickname).trim() || null;
    }

    if (body.biometric_id !== undefined) {
      const bioId = Number(body.biometric_id);
      if (!Number.isInteger(bioId) || bioId <= 0) {
        return NextResponse.json(
          { error: "Biometric ID must be a positive whole number." },
          { status: 400 }
        );
      }
      if (bioId !== Number(existing.biometric_id)) {
        const { data: dupBio } = await supabaseAdmin
          .from("employees")
          .select("id, employee_name")
          .eq("biometric_id", bioId)
          .neq("id", id)
          .maybeSingle();
        if (dupBio) {
          return NextResponse.json(
            {
              error: `Biometric ID #${bioId} is already assigned to ${dupBio.employee_name}.`,
            },
            { status: 409 }
          );
        }
      }
      updates.biometric_id = bioId;
    }

    if (body.department !== undefined) {
      updates.department = String(body.department).trim() || null;
    }

    if (body.hire_date !== undefined) {
      updates.hire_date = String(body.hire_date).trim() || null;
    }

    if (body.regular_employee !== undefined) {
      updates.regular_employee =
        body.regular_employee === true ||
        String(body.regular_employee).toLowerCase() === "yes" ||
        String(body.regular_employee).toLowerCase() === "regular"
          ? "Yes"
          : "No";
    }

    if (body.daily_rate !== undefined) {
      const daily = round2(Number(body.daily_rate));
      if (!Number.isFinite(daily) || daily < 0) {
        return NextResponse.json(
          { error: "Daily Rate must be 0 or greater." },
          { status: 400 }
        );
      }
      updates.daily_rate = daily;
      updates.hourly_rate = round2(daily / 8);
    }

    if (body.sss_contribution !== undefined) {
      updates.sss_contribution = round2(Number(body.sss_contribution || 0));
    }
    if (body.philhealth_contribution !== undefined) {
      updates.philhealth_contribution = round2(
        Number(body.philhealth_contribution || 0)
      );
    }
    if (body.pagibig_contribution !== undefined) {
      updates.pagibig_contribution = round2(
        Number(body.pagibig_contribution || 0)
      );
    }
    if (body.withholding_tax !== undefined) {
      updates.withholding_tax = Math.round(Number(body.withholding_tax || 0));
    }

    if (body.sss_number !== undefined) {
      updates.sss_number = cleanGovIdValue(body.sss_number);
    }
    if (body.philhealth_number !== undefined) {
      updates.philhealth_number = cleanGovIdValue(body.philhealth_number);
    }
    if (body.tin_number !== undefined) {
      updates.tin_number = cleanGovIdValue(body.tin_number);
    }
    if (body.pagibig_number !== undefined) {
      updates.pagibig_number = cleanGovIdValue(body.pagibig_number);
    }
    if (body.bank_name !== undefined) {
      updates.bank_name = cleanBankName(body.bank_name);
    }
    if (body.bank_account_number !== undefined) {
      updates.bank_account_number = cleanBankAccountNumber(
        body.bank_account_number
      );
    }

    if (body.shift_preset !== undefined) {
      const preset: ShiftPreset = normalizeShiftPreset(body.shift_preset);
      const def = getPresetDefaults(preset);
      updates.shift_preset = preset;
      updates.shift_start =
        preset === "custom"
          ? String(body.shift_start || def.shift_start).slice(0, 5)
          : def.shift_start;
      updates.shift_end =
        preset === "custom"
          ? String(body.shift_end || def.shift_end).slice(0, 5)
          : def.shift_end;
      updates.lunch_start =
        preset === "custom"
          ? String(body.lunch_start || def.lunch_start).slice(0, 5)
          : def.lunch_start;
      updates.lunch_end =
        preset === "custom"
          ? String(body.lunch_end || def.lunch_end).slice(0, 5)
          : def.lunch_end;
    }

    if (body.rest_days !== undefined) {
      updates.rest_days = normalizeRestDays(body.rest_days);
    }

    if (body.day_shift_overrides !== undefined) {
      updates.day_shift_overrides = normalizeDayShiftOverrides(
        body.day_shift_overrides
      );
    }

    if (body.probation_3m_reviewed === true) {
      updates.probation_3m_reviewed_at = new Date().toISOString();
    }

    // Helper to look up the employee's Supabase Auth user by <username>@rispayroll.local
    const findEmployeeAuthUser = async () => {
      const empUsername = String(existing.username || "").toLowerCase();
      if (!empUsername) return null;
      const targetEmail = `${empUsername}@rispayroll.local`;
      const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
        perPage: 1000,
      });
      return (
        listData?.users.find((u) => u.email?.toLowerCase() === targetEmail) ||
        null
      );
    };

    if (body.is_active !== undefined) {
      const nextActive = Boolean(body.is_active);
      updates.is_active = nextActive;
      if (!nextActive) {
        updates.deactivated_at = new Date().toISOString();
        updates.deactivation_reason =
          String(body.deactivation_reason || "").trim() || null;
      } else {
        updates.deactivated_at = null;
        updates.deactivation_reason = null;
      }

      const matchedAuth = await findEmployeeAuthUser();
      if (matchedAuth) {
        await supabaseAdmin.auth.admin.updateUserById(matchedAuth.id, {
          ban_duration: nextActive ? "none" : "876000h",
        });
      }
    }

    // Optional password reset in Supabase Auth
    const newPassword = String(body.new_password || "").trim();
    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: "New Password must be at least 6 characters." },
          { status: 400 }
        );
      }
      const matchedAuth = await findEmployeeAuthUser();
      if (matchedAuth) {
        const { error: pwErr } =
          await supabaseAdmin.auth.admin.updateUserById(matchedAuth.id, {
            password: newPassword,
          });
        if (pwErr) {
          return NextResponse.json({ error: pwErr.message }, { status: 500 });
        }
      }
    }

    let { data: updated, error: updErr } = await supabaseAdmin
      .from("employees")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (
      updErr &&
      (updErr.message.toLowerCase().includes("shift_") ||
        updErr.message.toLowerCase().includes("lunch_") ||
        updErr.message.toLowerCase().includes("rest_days") ||
        updErr.message.toLowerCase().includes("day_shift_overrides") ||
        updErr.message.toLowerCase().includes("bank_"))
    ) {
      if (updErr.message.toLowerCase().includes("bank_")) {
        delete updates.bank_name;
        delete updates.bank_account_number;
      } else if (updErr.message.toLowerCase().includes("day_shift_overrides")) {
        delete updates.day_shift_overrides;
      } else {
        delete updates.shift_preset;
        delete updates.shift_start;
        delete updates.shift_end;
        delete updates.lunch_start;
        delete updates.lunch_end;
        delete updates.rest_days;
        delete updates.day_shift_overrides;
      }
      const retry = await supabaseAdmin
        .from("employees")
        .update(updates)
        .eq("id", id)
        .select("*")
        .single();
      updated = retry.data;
      updErr = retry.error;
    }

    if (updErr) {
      const msg = updErr.message.toLowerCase();
      if (
        msg.includes("is_active") ||
        msg.includes("deactivated_at") ||
        msg.includes("probation_3m_reviewed_at")
      ) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261203_employee_lifecycle_and_milestones.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    if (updated) {
      const diff = diffEmployeeAuditChanges(
        existing as Record<string, unknown>,
        updated as Record<string, unknown>,
        { passwordReset: Boolean(newPassword) }
      );
      if (diff.changed) {
        await recordAuditLog({
          session,
          action:
            body.is_active === false
              ? "employee.deactivated"
              : body.is_active === true
                ? "employee.reactivated"
                : "employee.updated",
          entityType: "employee",
          entityId: String(id),
          entityLabel: String(updated.employee_name || existing.employee_name || ""),
          summary: diff.summary,
          before: diff.beforeDiff,
          after: diff.afterDiff,
        });
      }
    }

    return NextResponse.json({ employee: updated });
  } catch (error: unknown) {
    console.error("PATCH /api/employees/[id] ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to update employee.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getPortalSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }
    if (session.role !== "admin" || !session.isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden. Only SuperAdmin can permanently delete employees." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const supabaseAdmin = createAdminClient();

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("employees")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: fetchErr?.message || "Employee not found." },
        { status: 404 }
      );
    }

    if (existing.is_active !== false) {
      return NextResponse.json(
        {
          error:
            "Please deactivate the employee first before permanently deleting.",
        },
        { status: 400 }
      );
    }

    // Delete Supabase Auth account if present
    const empUsername = String(existing.username || "").toLowerCase();
    if (empUsername) {
      const targetEmail = `${empUsername}@rispayroll.local`;
      const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
        perPage: 1000,
      });
      const matchedAuth = listData?.users.find(
        (u) => u.email?.toLowerCase() === targetEmail
      );
      if (matchedAuth) {
        await supabaseAdmin.auth.admin.deleteUser(matchedAuth.id);
      }
    }

    const { error: delErr } = await supabaseAdmin
      .from("employees")
      .delete()
      .eq("id", id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    await recordAuditLog({
      session,
      action: "employee.deleted",
      entityType: "employee",
      entityId: String(id),
      entityLabel: String(existing.employee_name || ""),
      summary: `Permanently deleted inactive employee ${String(existing.employee_name || id)} (#${String(existing.biometric_id || "")})`,
      before: {
        employee_name: existing.employee_name,
        biometric_id: existing.biometric_id,
        department: existing.department,
        daily_rate: existing.daily_rate,
      },
      after: null,
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error: unknown) {
    console.error("DELETE /api/employees/[id] ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete employee.",
      },
      { status: 500 }
    );
  }
}
