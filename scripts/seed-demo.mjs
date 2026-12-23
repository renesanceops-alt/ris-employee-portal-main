/**
 * Portfolio Demo Database Seeder (Idempotent & Safe)
 *
 * Usage:
 *   DEMO_SUPABASE_URL="https://xxxx.supabase.co" \
 *   DEMO_SUPABASE_SERVICE_ROLE_KEY="eyJ..." \
 *   node scripts/seed-demo.mjs
 *
 * Safety:
 *   - Uses DEMO_SUPABASE_URL / DEMO_SUPABASE_SERVICE_ROLE_KEY (never reads .env.local production URLs!)
 *   - Can be re-run anytime to reset the demo database to a clean showcase state.
 */

import { createClient } from "@supabase/supabase-js";

const DEMO_URL = process.env.DEMO_SUPABASE_URL?.trim();
const DEMO_KEY = process.env.DEMO_SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!DEMO_URL || !DEMO_KEY) {
  console.error(
    "Missing DEMO_SUPABASE_URL or DEMO_SUPABASE_SERVICE_ROLE_KEY.\n" +
      "Set both environment variables pointing to your NEW Demo Supabase project and re-run:\n" +
      '  $env:DEMO_SUPABASE_URL="https://your-demo-project.supabase.co"\n' +
      '  $env:DEMO_SUPABASE_SERVICE_ROLE_KEY="your-demo-service-role-key"\n' +
      "  node scripts/seed-demo.mjs"
  );
  process.exit(1);
}

const ADMIN_PASSWORD =
  process.env.DEMO_ADMIN_PASSWORD || "DemoAdmin2026!";
const EMPLOYEE_PASSWORD =
  process.env.DEMO_EMPLOYEE_PASSWORD || "DemoStaff2026!";

const supabase = createClient(DEMO_URL, DEMO_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEMO_EMPLOYEES = [
  {
    biometric_id: 101,
    employee_name: "Juan Dela Cruz",
    nickname: "Juan",
    username: "jdelacruz",
    department: "Production",
    hire_date: "2024-03-15",
    daily_rate: 720,
    regular_employee: true,
    sss_deduction: 725,
    philhealth_deduction: 363,
    pagibig_deduction: 200,
    tax_deduction: 0,
    shift_preset: "regular",
    rest_days: [0],
    bank_name: "BPI",
    bank_account_number: "0011223344",
    sss_number: "34-1234567-8",
    philhealth_number: "12-098765432-1",
    pagibig_number: "1234-5678-9012",
    tin_number: "123-456-789-000",
    prior_basic_2026: 162000,
  },
  {
    biometric_id: 102,
    employee_name: "Maria Santos",
    nickname: "Mia",
    username: "msantos",
    department: "Production",
    hire_date: "2024-06-01",
    daily_rate: 690,
    regular_employee: true,
    sss_deduction: 725,
    philhealth_deduction: 363,
    pagibig_deduction: 200,
    tax_deduction: 0,
    shift_preset: "morning",
    rest_days: [6],
    bank_name: "BPI",
    bank_account_number: "0011223355",
    sss_number: "34-2234567-9",
    philhealth_number: "12-198765432-2",
    pagibig_number: "2234-5678-9013",
    tin_number: "223-456-789-000",
    prior_basic_2026: 155250,
  },
  {
    biometric_id: 103,
    employee_name: "Paolo Mendoza",
    nickname: "Pao",
    username: "pmendoza",
    department: "Production",
    hire_date: "2025-01-10",
    daily_rate: 680,
    regular_employee: true,
    sss_deduction: 725,
    philhealth_deduction: 363,
    pagibig_deduction: 200,
    tax_deduction: 0,
    shift_preset: "mid",
    rest_days: [0],
    bank_name: "BPI",
    bank_account_number: "0011223366",
    sss_number: "34-3234567-0",
    philhealth_number: "12-298765432-3",
    pagibig_number: "3234-5678-9014",
    tin_number: "323-456-789-000",
    prior_basic_2026: 151000,
  },
  {
    biometric_id: 104,
    employee_name: "Camille Reyes",
    nickname: "Cams",
    username: "creyes",
    department: "Admin",
    hire_date: "2023-11-04",
    daily_rate: 780,
    regular_employee: true,
    sss_deduction: 725,
    philhealth_deduction: 363,
    pagibig_deduction: 200,
    tax_deduction: 0,
    shift_preset: "regular",
    rest_days: [0],
    bank_name: "BPI",
    bank_account_number: "0011223377",
    sss_number: "34-4234567-1",
    philhealth_number: "12-398765432-4",
    pagibig_number: "4234-5678-9015",
    tin_number: "423-456-789-000",
    prior_basic_2026: 176800,
  },
  {
    biometric_id: 105,
    employee_name: "Mark Villanueva",
    nickname: "Mark",
    username: "mvillanueva",
    department: "Warehouse",
    hire_date: "2025-05-12",
    daily_rate: 660,
    regular_employee: true,
    sss_deduction: 725,
    philhealth_deduction: 363,
    pagibig_deduction: 200,
    tax_deduction: 0,
    shift_preset: "regular",
    rest_days: [0],
    bank_name: "GoTyme",
    bank_account_number: "019988776655",
    sss_number: "34-5234567-2",
    philhealth_number: "12-498765432-5",
    pagibig_number: "5234-5678-9016",
    tin_number: null,
    prior_basic_2026: 147400,
  },
  {
    biometric_id: 106,
    employee_name: "Angela Bautista",
    nickname: "Gela",
    username: "abautista",
    department: "Warehouse",
    hire_date: "2026-06-28",
    daily_rate: 645,
    regular_employee: false,
    sss_deduction: 0,
    philhealth_deduction: 0,
    pagibig_deduction: 0,
    tax_deduction: 0,
    shift_preset: "morning",
    rest_days: [6],
    bank_name: "BPI",
    bank_account_number: "0011223388",
    sss_number: "34-6234567-3",
    philhealth_number: "12-598765432-6",
    pagibig_number: null,
    tin_number: null,
    prior_basic_2026: 74175,
  },
  {
    biometric_id: 107,
    employee_name: "Ramon Castillo",
    nickname: "Mon",
    username: "rcastillo",
    department: "Maintenance",
    hire_date: "2024-08-19",
    daily_rate: 710,
    regular_employee: true,
    sss_deduction: 725,
    philhealth_deduction: 363,
    pagibig_deduction: 200,
    tax_deduction: 0,
    shift_preset: "regular",
    rest_days: [0],
    bank_name: "BPI",
    bank_account_number: "0011223399",
    sss_number: "34-7234567-4",
    philhealth_number: "12-698765432-7",
    pagibig_number: "7234-5678-9018",
    tin_number: "723-456-789-000",
    prior_basic_2026: 159750,
  },
  {
    biometric_id: 108,
    employee_name: "Bianca Torres",
    nickname: "Bia",
    username: "btorres",
    department: "Production",
    hire_date: "2026-09-25",
    daily_rate: 580,
    regular_employee: false,
    sss_deduction: 0,
    philhealth_deduction: 0,
    pagibig_deduction: 0,
    tax_deduction: 0,
    shift_preset: "mid",
    rest_days: [0],
    bank_name: "Cash",
    bank_account_number: null,
    sss_number: null,
    philhealth_number: null,
    pagibig_number: null,
    tin_number: null,
    prior_basic_2026: 31900,
  },
];

async function upsertAuthUser(email, password, fullName) {
  const { data: listData } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  const existing = (listData?.users || []).find(
    (u) => (u.email || "").toLowerCase() === email.toLowerCase()
  );
  if (existing) {
    await supabase.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    return existing.id;
  }
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw new Error(`Auth user ${email}: ${error.message}`);
  return data.user.id;
}

function buildSampleDailyLogs(startDate, days, dailyRate, otDayIndex = -1) {
  const logs = [];
  const [y, m, d] = startDate.split("-").map(Number);
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const iso = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay();
    if (dow === 0) {
      logs.push({
        date: iso,
        status: "Rest Day",
        creditedDays: 0,
        lateMinutes: 0,
        undertimeMinutes: 0,
        payableOtHours: 0,
        otStatus: "none",
        punches: { in: null, lunchOut: null, lunchIn: null, out: null },
      });
      continue;
    }
    const isOt = i === otDayIndex;
    logs.push({
      date: iso,
      status: "Normal",
      creditedDays: 1,
      lateMinutes: i === 2 ? 8 : 0,
      undertimeMinutes: 0,
      payableOtHours: isOt ? 2 : 0,
      otMultiplier: isOt ? 1.25 : 1,
      otStatus: isOt ? "approved" : "none",
      punches: {
        in: i === 2 ? "09:08" : "08:56",
        lunchOut: "12:00",
        lunchIn: "12:44",
        out: isOt ? "19:02" : "17:03",
      },
      dailyRate,
    });
  }
  return logs;
}

async function main() {
  console.log("Seeding Portfolio Demo Supabase:", DEMO_URL);

  // 1. Auth Users (SuperAdmin + 8 Demo Employees)
  await upsertAuthUser(
    "superadmin@rispayroll.local",
    ADMIN_PASSWORD,
    "Elena Reyes (Demo SuperAdmin)"
  );
  await upsertAuthUser(
    "admin@rispayroll.local",
    ADMIN_PASSWORD,
    "HR Coordinator (Demo Admin)"
  );

  for (const emp of DEMO_EMPLOYEES) {
    await upsertAuthUser(
      `${emp.username}@rispayroll.local`,
      EMPLOYEE_PASSWORD,
      emp.employee_name
    );
  }
  console.log("✓ Auth accounts ready.");

  // 2. Admin Users table
  await supabase.from("admin_users").upsert(
    [
      {
        email: "superadmin@rispayroll.local",
        username: "superadmin",
        display_name: "Elena Reyes",
        role: "superadmin",
      },
      {
        email: "admin@rispayroll.local",
        username: "admin",
        display_name: "HR Coordinator",
        role: "admin",
      },
    ],
    { onConflict: "email" }
  );

  // 3. Portal Settings (dummy funding account + defaults)
  await supabase.from("portal_settings").upsert(
    {
      id: "default",
      min_wage_daily_rate: 645,
      default_sss_contribution: 725,
      default_philhealth_contribution: 363,
      default_pagibig_contribution: 200,
      default_withholding_tax: 0,
      bpi_funding_account: "0000123456",
      regular_lunch_start: "12:00",
      regular_lunch_end: "12:45",
      morning_lunch_start: "12:00",
      morning_lunch_end: "12:45",
      mid_lunch_start: "15:30",
      mid_lunch_end: "16:15",
      updated_by: "superadmin@rispayroll.local",
    },
    { onConflict: "id" }
  );

  // 4. Employees (upsert by biometric_id)
  const empIdByBio = new Map();
  for (const emp of DEMO_EMPLOYEES) {
    const hourlyRate = Math.round((emp.daily_rate / 8) * 100) / 100;
    const { data: existing } = await supabase
      .from("employees")
      .select("id")
      .eq("biometric_id", emp.biometric_id)
      .maybeSingle();

    const payload = {
      biometric_id: emp.biometric_id,
      employee_name: emp.employee_name,
      nickname: emp.nickname,
      username: emp.username,
      department: emp.department,
      hire_date: emp.hire_date,
      daily_rate: emp.daily_rate,
      hourly_rate: hourlyRate,
      regular_employee: emp.regular_employee,
      is_active: true,
      sss_deduction: emp.sss_deduction,
      philhealth_deduction: emp.philhealth_deduction,
      pagibig_deduction: emp.pagibig_deduction,
      tax_deduction: emp.tax_deduction,
      shift_preset: emp.shift_preset,
      rest_days: emp.rest_days,
      bank_name: emp.bank_name,
      bank_account_number: emp.bank_account_number,
      sss_number: emp.sss_number,
      philhealth_number: emp.philhealth_number,
      pagibig_number: emp.pagibig_number,
      tin_number: emp.tin_number,
    };

    if (existing?.id) {
      await supabase.from("employees").update(payload).eq("id", existing.id);
      empIdByBio.set(emp.biometric_id, existing.id);
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("employees")
        .insert(payload)
        .select("id")
        .single();
      if (insErr) throw insErr;
      empIdByBio.set(emp.biometric_id, inserted.id);
    }
  }
  console.log(`✓ Seeded ${DEMO_EMPLOYEES.length} demo employees.`);

  // 5. Clean & re-seed transactional demo tables so re-runs stay spotless
  await supabase.from("payslips").delete().neq("employee_id", "__none__");
  await supabase.from("overtime_requests").delete().neq("biometric_id", "__none__");
  await supabase.from("absence_requests").delete().neq("biometric_id", -1);
  await supabase.from("employee_memos").delete().neq("title", "__none__");
  await supabase.from("portal_announcements").delete().neq("title", "__none__");

  // 6. Published Payslips (2 full cutoffs)
  const cutoffs = [
    { range: "Nov 16 - Nov 30, 2026", start: "2026-11-16", days: 15 },
    { range: "Dec 01 - Dec 15, 2026", start: "2026-12-01", days: 15 },
  ];

  const payslipRows = [];
  for (const cutoff of cutoffs) {
    for (let idx = 0; idx < DEMO_EMPLOYEES.length; idx++) {
      const emp = DEMO_EMPLOYEES[idx];
      const hourly = Math.round((emp.daily_rate / 8) * 100) / 100;
      const logs = buildSampleDailyLogs(
        cutoff.start,
        cutoff.days,
        emp.daily_rate,
        idx % 2 === 0 ? 4 : -1
      );
      const workedDays = logs.filter((l) => l.creditedDays === 1).length;
      const basicPay = Math.round(workedDays * emp.daily_rate * 100) / 100;
      const otHours = logs.reduce((s, l) => s + (l.payableOtHours || 0), 0);
      const otPay = Math.round(otHours * hourly * 1.25 * 100) / 100;
      const lateMins = logs.reduce((s, l) => s + (l.lateMinutes || 0), 0);
      const attDed = Math.round((lateMins / 60) * hourly * 100) / 100;
      const sss = cutoff.range.startsWith("Dec") ? emp.sss_deduction : 0;
      const ph = cutoff.range.startsWith("Dec") ? emp.philhealth_deduction : 0;
      const pi = cutoff.range.startsWith("Dec") ? emp.pagibig_deduction : 0;
      const netPay =
        Math.round((basicPay + otPay - attDed - sss - ph - pi) * 100) / 100;

      payslipRows.push({
        employee_id: String(emp.biometric_id),
        employee_name: emp.employee_name,
        date_range: cutoff.range,
        department: emp.department,
        hourly_rate: hourly,
        daily_rate: emp.daily_rate,
        basic_pay: basicPay,
        ot_pay: otPay,
        attendance_deductions: attDed,
        sss,
        philhealth: ph,
        pagibig: pi,
        tax: 0,
        net_pay: netPay,
        daily_logs: logs,
        additional_deductions: [],
        additional_earnings: [],
      });
    }
  }
  const { error: slipErr } = await supabase.from("payslips").insert(payslipRows);
  if (slipErr) throw slipErr;
  console.log(`✓ Seeded ${payslipRows.length} published payslips across 2 cutoffs.`);

  // 7. 13th-Month Pay Ledger Adjustments (2026)
  for (const emp of DEMO_EMPLOYEES) {
    const uuid = empIdByBio.get(emp.biometric_id);
    if (!uuid) continue;
    await supabase.from("thirteenth_month_adjustments").upsert(
      {
        employee_id: uuid,
        year: 2026,
        prior_basic_earned: emp.prior_basic_2026,
        prior_basic_note: "Jan - Nov 2026 payroll ledger",
        adjustment_amount: 0,
        updated_by: "superadmin@rispayroll.local",
      },
      { onConflict: "employee_id,year" }
    );
  }
  console.log("✓ Seeded 13th-month pay baseline.");

  // 8. Overtime Requests (2 pending, 2 approved)
  await supabase.from("overtime_requests").insert([
    {
      biometric_id: "101",
      employee_name: "Juan Dela Cruz",
      overtime_date: "2026-12-16",
      hours_requested: 2.5,
      ot_multiplier: 1.25,
      overtime_type: "Regular Day Overtime",
      reason: "Rush batch packaging for client dispatch",
      status: "pending",
    },
    {
      biometric_id: "103",
      employee_name: "Paolo Mendoza",
      overtime_date: "2026-12-16",
      hours_requested: 2.0,
      ot_multiplier: 1.375,
      overtime_type: "Night Differential Overtime (10PM onwards)",
      reason: "Closing inventory reconciliation & quality check",
      status: "pending",
    },
    {
      biometric_id: "102",
      employee_name: "Maria Santos",
      overtime_date: "2026-12-12",
      hours_requested: 2.0,
      ot_multiplier: 1.25,
      overtime_type: "Regular Day Overtime",
      reason: "Completed labeling run ahead of Monday pickup",
      status: "approved",
      reviewed_by: "superadmin@rispayroll.local",
      reviewed_at: new Date().toISOString(),
    },
  ]);

  // 9. Absence Requests (1 pending, 1 approved)
  await supabase.from("absence_requests").insert([
    {
      employee_id: empIdByBio.get(105),
      biometric_id: 105,
      employee_name: "Mark Villanueva",
      absence_date: "2026-12-18",
      duration_type: "Full Day",
      absence_days: 1,
      reason_category: "Personal Reasons | Vacation",
      reason: "Scheduled family appointment",
      status: "pending",
    },
    {
      employee_id: empIdByBio.get(101),
      biometric_id: 101,
      employee_name: "Juan Dela Cruz",
      absence_date: "2026-12-08",
      duration_type: "Half Day (AM)",
      absence_days: 0.5,
      reason_category: "Personal Illness",
      reason: "Clinic checkup in the morning, reported by 1:00 PM",
      status: "approved",
      reviewed_by: "superadmin@rispayroll.local",
      reviewed_at: new Date().toISOString(),
    },
  ]);

  // 10. Official Memos (1 acknowledged so demo employee isn't blocked on login)
  await supabase.from("employee_memos").insert([
    {
      employee_id: empIdByBio.get(101),
      biometric_id: 101,
      title: "POLICY REMINDER: Biometric Lunch Punch Compliance",
      category: "Policy Reminder",
      offense_level: "Policy Reminder",
      offense_number: 1,
      memo_date: "2026-12-10",
      notes:
        "Dear Juan Dela Cruz,\n\nIto ay isang opisyal na paalala na ugaliing mag-punch sa biometric scanner bago at pagkatapos ng lunch break upang maging accurate ang iyong daily attendance record.\n\nMaraming salamat sa iyong kooperasyon.",
      issued_by: "Elena Reyes",
      acknowledged_at: new Date().toISOString(),
    },
    {
      employee_id: empIdByBio.get(105),
      biometric_id: 105,
      title: "[ATT-01] Excessive Tardiness (1st Offense)",
      category: "[ATT-01] Excessive Tardiness",
      offense_level: "1st Offense: Oral Reprimand",
      offense_number: 1,
      memo_date: "2026-12-14",
      notes:
        "Dear Mark Villanueva,\n\nAng memorandum na ito ay opisyal na paalala tungkol sa iyong attendance record ngayong buwan. Inaasahan ng management na papasok ka sa tamang oras simula ngayon.\n\nPaki-acknowledge ang memorandum na ito sa portal.",
      issued_by: "Elena Reyes",
      acknowledged_at: null,
    },
  ]);

  // 11. Active Formatted Announcement Banner
  await supabase.from("portal_announcements").insert([
    {
      title: "Year-End Payroll & Holiday Schedule",
      message:
        "Please take note of our **December 2026** key dates:\n- Cutoff processing: **Dec 16** (BPI credit by 5:00 PM)\n- 13th-Month Pay slips are now live under **My Payslips**\n- Submit any pending OT filings before **Friday 3:00 PM**\n\nQuestions? View the [Holiday Guidelines](https://apexworkforce.demo/holidays).",
      tone: "info",
      is_active: true,
      show_as_popup: false,
      created_by: "superadmin@rispayroll.local",
    },
  ]);

  console.log("\n✅ Portfolio Demo Database seeded successfully!");
  console.log("   SuperAdmin: superadmin@rispayroll.local / " + ADMIN_PASSWORD);
  console.log("   Employee:   jdelacruz / " + EMPLOYEE_PASSWORD);
}

main().catch((err) => {
  console.error("❌ Demo seed failed:", err);
  process.exit(1);
});
