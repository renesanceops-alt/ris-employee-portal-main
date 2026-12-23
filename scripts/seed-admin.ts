import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
  process.exit(1);
}

const ADMIN_USERNAME = "admin";
const ADMIN_EMAIL = `${ADMIN_USERNAME}@rispayroll.local`;
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "RIS#01";

async function seedAdmin() {
  const supabase = createClient(SUPABASE_URL!, SERVICE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`Provisioning admin auth user (${ADMIN_EMAIL})...`);

  // 1. Find or create Supabase Auth user for username "admin"
  const { data: listData, error: listErr } =
    await supabase.auth.admin.listUsers({
      perPage: 1000,
    });
  if (listErr) {
    console.error("Failed to list auth users:", listErr.message);
    process.exit(1);
  }

  let authUser = listData.users.find(
    (u) => u.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  if (!authUser) {
    const { data: created, error: createErr } =
      await supabase.auth.admin.createUser({
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: "System Admin", username: ADMIN_USERNAME },
      });
    if (createErr || !created.user) {
      console.error("Failed to create admin auth user:", createErr?.message);
      process.exit(1);
    }
    authUser = created.user;
    console.log(`Created auth user: ${authUser.id}`);
  } else {
    const { error: updateErr } = await supabase.auth.admin.updateUserById(
      authUser.id,
      {
        password: ADMIN_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: "System Admin", username: ADMIN_USERNAME },
      }
    );
    if (updateErr) {
      console.error(
        "Failed to update existing admin auth user:",
        updateErr.message
      );
      process.exit(1);
    }
    console.log(`Updated existing auth user: ${authUser.id}`);
  }

  // 2. Ensure both admin accounts exist in public.admin_users (separate from public.employees)
  const { error: upsertErr } = await supabase.from("admin_users").upsert(
    [
      {
        email: "renesanceops@gmail.com",
        username: null,
        display_name: "Renesance Ops",
      },
      {
        email: ADMIN_EMAIL,
        username: ADMIN_USERNAME,
        display_name: "System Admin",
      },
    ],
    { onConflict: "email" }
  );

  if (upsertErr) {
    console.error(
      "Failed to upsert public.admin_users (did you run 20261120_absences_and_employees.sql in Supabase SQL Editor first?):",
      upsertErr.message
    );
    process.exit(1);
  }

  console.log("\nAdmin accounts ready (kept separate from public.employees):");
  console.log("  1. renesanceops@gmail.com (existing password)");
  console.log(`  2. username: ${ADMIN_USERNAME}  |  password: ${ADMIN_PASSWORD}`);
}

seedAdmin();
