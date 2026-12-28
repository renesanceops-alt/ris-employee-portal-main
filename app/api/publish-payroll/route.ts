import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { recordAuditLog } from "@/lib/audit-logger";
import { getManilaTodayDateString } from "@/lib/absence-types";
import { computeProbationMilestone } from "@/lib/employee-milestones";
import { notifyEmployees } from "@/lib/notifications/portal-notifications";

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

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("payslips")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ payslips: data || [] });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch published payrolls.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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
    const { payslips } = body;

    if (!payslips || !Array.isArray(payslips) || payslips.length === 0) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const supabase = createAdminClient();

    // Block publishing if there are pending payroll adjustment requests for this cutoff
    const dateRange = String(payslips[0]?.date_range || "").trim();
    if (dateRange) {
      const { count: pendingAdjCount, error: adjErr } = await supabase
        .from("payroll_adjustment_requests")
        .select("*", { count: "exact", head: true })
        .eq("date_range", dateRange)
        .eq("status", "pending");

      if (!adjErr && (pendingAdjCount || 0) > 0) {
        return NextResponse.json(
          {
            error: `Cannot publish payroll yet: there ${pendingAdjCount === 1 ? "is" : "are"} ${pendingAdjCount} pending payroll adjustment request(s) awaiting SuperAdmin approval.`,
          },
          { status: 400 }
        );
      }
    }

    const empIds = Array.from(
      new Set(
        payslips
          .map((p: Record<string, unknown>) => String(p.employee_id || "").trim())
          .filter(Boolean)
      )
    );

    // Hard-block publishing regular cutoff payroll if any included active employee has a due/overdue 3-month probation review
    const isThirteenth = dateRange.toLowerCase().includes("13th");
    if (!isThirteenth && empIds.length > 0) {
      const { data: empRows } = await supabase
        .from("employees")
        .select(
          "biometric_id, employee_name, hire_date, regular_employee, is_active, probation_3m_reviewed_at"
        );
      if (Array.isArray(empRows)) {
        const empIdSet = new Set(empIds);
        const todayPh = getManilaTodayDateString();
        const due3mNames: string[] = [];
        for (const emp of empRows as Array<Record<string, unknown>>) {
          const bio = String(emp.biometric_id ?? "").trim();
          if (!bio || !empIdSet.has(bio)) continue;
          const rawReg = emp.regular_employee;
          const isRegular =
            rawReg === true ||
            String(rawReg || "").toLowerCase() === "yes" ||
            String(rawReg || "").toLowerCase() === "true";
          const milestone = computeProbationMilestone(
            {
              hire_date: emp.hire_date ? String(emp.hire_date) : null,
              regular_employee: isRegular,
              is_active: emp.is_active !== false,
              probation_3m_reviewed_at: emp.probation_3m_reviewed_at
                ? String(emp.probation_3m_reviewed_at)
                : null,
            },
            todayPh,
            30
          );
          if (
            milestone &&
            milestone.stage === "3m_review" &&
            milestone.daysRemaining <= 0
          ) {
            due3mNames.push(String(emp.employee_name || `#${bio}`));
          }
        }
        if (due3mNames.length > 0) {
          return NextResponse.json(
            {
              error: `Publish Blocked: Pending 3-Month Probation Review for ${due3mNames.join(", ")}. Please approve their 3-month review and daily rate update in Employees before publishing.`,
            },
            { status: 400 }
          );
        }
      }
    }

    // Prefer single-transaction Postgres RPC; gracefully fallback if migration is pending
    const { error: rpcErr } = await supabase.rpc("publish_payroll_atomic", {
      p_date_range: dateRange,
      p_emp_ids: empIds,
      p_payslips: payslips,
    });

    if (rpcErr) {
      const rpcMsg = String(rpcErr.message || "").toLowerCase();
      const missingRpc =
        rpcMsg.includes("publish_payroll_atomic") ||
        rpcMsg.includes("could not find the function");

      if (!missingRpc) {
        console.error("Atomic publish RPC error:", rpcErr);
        return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      }

      if (dateRange && empIds.length > 0) {
        await supabase
          .from("payslips")
          .delete()
          .eq("date_range", dateRange)
          .in("employee_id", empIds);
      }

      const { error: insertErr } = await supabase
        .from("payslips")
        .insert(payslips);
      if (insertErr) {
        console.error("Supabase insert error:", insertErr);
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }
    }

    // Stamp paid_in_period on all approved OT requests that were paid in this published payroll
    // so late/retro OTs are never double-paid in future cutoffs
    if (dateRange) {
      const paidOtPairs: Array<{ bioId: string; date: string }> = [];
      for (const slip of payslips as Array<Record<string, unknown>>) {
        const bioId = String(slip.employee_id || "").trim();
        const logs = Array.isArray(slip.daily_logs)
          ? (slip.daily_logs as Array<Record<string, unknown>>)
          : [];
        if (!bioId) continue;
        for (const l of logs) {
          const otStatus = String(l.otStatus || "").toLowerCase();
          const payableOt = Number(l.payableOtHours || 0);
          const logDate = String(l.date || "").slice(0, 10);
          if (
            otStatus === "approved" &&
            payableOt > 0 &&
            /^\d{4}-\d{2}-\d{2}$/.test(logDate)
          ) {
            paidOtPairs.push({ bioId, date: logDate });
          }
        }
      }

      if (paidOtPairs.length > 0) {
        await Promise.all(
          paidOtPairs.map(({ bioId, date }) =>
            supabase
              .from("overtime_requests")
              .update({ paid_in_period: dateRange })
              .eq("biometric_id", bioId)
              .eq("overtime_date", date)
              .eq("status", "approved")
              .is("paid_in_period", null)
          )
        ).catch(() => {
          // Non-blocking if column hasn't been added yet
        });
      }
    }

    // Clear shared active draft after publishing
    await supabase.from("payroll_drafts").delete().eq("id", "active");

    const totalNet = Math.round(
      payslips.reduce(
        (sum: number, p: Record<string, unknown>) =>
          sum + Number(p.net_pay || 0),
        0
      ) * 100
    ) / 100;

    await recordAuditLog({
      session,
      action: "payroll.published",
      entityType: "payroll_publish",
      entityId: dateRange || "unknown",
      entityLabel: dateRange || "Payroll Run",
      summary: `Published ${payslips.length} payslips for ${dateRange || "cutoff"} (Total Net: ₱${totalNet.toFixed(2)})`,
      after: {
        date_range: dateRange,
        employee_count: payslips.length,
        total_net_pay: totalNet,
      },
    });

    if (empIds.length > 0) {
      const { data: matchedEmps } = await supabase
        .from("employees")
        .select("id, biometric_id");
      if (Array.isArray(matchedEmps)) {
        const bioSet = new Set(empIds);
        const targetUuids = (
          matchedEmps as Array<{ id?: string; biometric_id?: unknown }>
        )
          .filter(
            (e) =>
              e.id &&
              e.biometric_id != null &&
              bioSet.has(String(e.biometric_id).trim())
          )
          .map((e) => String(e.id));

        await notifyEmployees(targetUuids, {
          category: "payslip",
          title: isThirteenth
            ? "13th Month Payslip Ready"
            : "New Payslip Available",
          body: `Your payslip for ${dateRange || "the latest cutoff"} is now ready to view.`,
          href: "/my-payslips",
        });
      }
    }

    return NextResponse.json({ success: true, count: payslips.length });
  } catch (error: unknown) {
    console.error("Publish error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Publish failed." },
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
    if (session.role !== "admin" || !session.isSuperAdmin) {
      return NextResponse.json(
        { error: "Forbidden. Only SuperAdmin can edit published payslips." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const id = String(body?.id || "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Payslip ID is required." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const { data: beforeSlip } = await supabase
      .from("payslips")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    const updatePayload: Record<string, unknown> = {};
    if (body.daily_rate !== undefined) {
      updatePayload.daily_rate = Number(body.daily_rate) || 0;
    }
    if (body.hourly_rate !== undefined) {
      updatePayload.hourly_rate = Number(body.hourly_rate) || 0;
    }
    if (body.basic_pay !== undefined)
      updatePayload.basic_pay = Number(body.basic_pay) || 0;
    if (body.ot_pay !== undefined)
      updatePayload.ot_pay = Number(body.ot_pay) || 0;
    if (body.attendance_deductions !== undefined) {
      updatePayload.attendance_deductions =
        Number(body.attendance_deductions) || 0;
    }
    if (body.net_pay !== undefined)
      updatePayload.net_pay = Number(body.net_pay) || 0;
    if (Array.isArray(body.daily_logs))
      updatePayload.daily_logs = body.daily_logs;
    if (Array.isArray(body.additional_earnings)) {
      updatePayload.additional_earnings = body.additional_earnings;
    }
    if (Array.isArray(body.additional_deductions)) {
      updatePayload.additional_deductions = body.additional_deductions;
    }

    const { data, error } = await supabase
      .from("payslips")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (data) {
      const prevNet = Number(beforeSlip?.net_pay ?? 0).toFixed(2);
      const nextNet = Number(data.net_pay ?? 0).toFixed(2);
      await recordAuditLog({
        session,
        action: "payslip.edited",
        entityType: "payslip",
        entityId: String(data.id),
        entityLabel: `${String(data.employee_name || "")} (${String(data.date_range || "")})`,
        summary: `Edited published payslip for ${String(data.employee_name || "")} (${String(data.date_range || "")}): Net Pay ₱${prevNet} → ₱${nextNet}`,
        before: beforeSlip
          ? {
              daily_rate: beforeSlip.daily_rate,
              hourly_rate: beforeSlip.hourly_rate,
              basic_pay: beforeSlip.basic_pay,
              ot_pay: beforeSlip.ot_pay,
              attendance_deductions: beforeSlip.attendance_deductions,
              net_pay: beforeSlip.net_pay,
            }
          : null,
        after: {
          daily_rate: data.daily_rate,
          hourly_rate: data.hourly_rate,
          basic_pay: data.basic_pay,
          ot_pay: data.ot_pay,
          attendance_deductions: data.attendance_deductions,
          net_pay: data.net_pay,
        },
      });
    }

    return NextResponse.json({ success: true, payslip: data });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to update payslip.",
      },
      { status: 500 }
    );
  }
}
