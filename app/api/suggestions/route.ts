import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { notifyAdmins } from "@/lib/notifications/portal-notifications";
import { SUGGESTION_CATEGORIES } from "@/lib/suggestion-types";

const ALLOWED_CATEGORIES = new Set<string>(SUGGESTION_CATEGORIES);

function isMissingSuggestionsTable(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const msg = String(err.message || "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    msg.includes("employee_suggestions") ||
    msg.includes("schema cache")
  );
}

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
      .from("employee_suggestions")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingSuggestionsTable(error)) {
        return NextResponse.json({
          suggestions: [],
          counts: { total: 0, new: 0, reviewed: 0, addressed: 0 },
          needsMigration: true,
        });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const suggestions = (data || []) as Array<Record<string, unknown>>;
    const counts = {
      total: suggestions.length,
      new: suggestions.filter((s) => s.status === "new").length,
      reviewed: suggestions.filter((s) => s.status === "reviewed").length,
      addressed: suggestions.filter((s) => s.status === "addressed").length,
    };

    return NextResponse.json({
      suggestions,
      counts,
      needsMigration: false,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load suggestions.",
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

    const body = (await request.json()) as {
      category?: string;
      message?: string;
      is_anonymous?: boolean;
    };

    const rawCategory = String(body.category || "General").trim();
    const category = ALLOWED_CATEGORIES.has(rawCategory)
      ? rawCategory
      : "General";
    const message = String(body.message || "").trim();
    const isAnonymous = body.is_anonymous !== false;

    if (!message || message.length < 5) {
      return NextResponse.json(
        { error: "Please enter at least 5 characters for your suggestion." },
        { status: 400 }
      );
    }
    if (message.length > 2000) {
      return NextResponse.json(
        { error: "Suggestion is too long (max 2,000 characters)." },
        { status: 400 }
      );
    }

    // 100% true anonymity: do NOT persist employee_id, name, or department when anonymous
    const payload = {
      category,
      message,
      is_anonymous: isAnonymous,
      employee_id: isAnonymous ? null : session.employee?.id || null,
      author_name: isAnonymous
        ? null
        : session.employee?.name || session.displayName || "Employee",
      author_department: isAnonymous
        ? null
        : session.employee?.department || null,
      status: "new",
    };

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("employee_suggestions")
      .insert(payload)
      .select("id, category, is_anonymous, status, created_at")
      .single();

    if (error) {
      if (isMissingSuggestionsTable(error)) {
        return NextResponse.json(
          {
            error:
              "Suggestion Box table is not set up yet. Please run supabase/migrations/20261222_feed_interactions_and_suggestions.sql in Supabase SQL Editor.",
          },
          { status: 500 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await notifyAdmins({
      category: "suggestion",
      title: "New Suggestion Box Entry",
      body: `${isAnonymous ? "Anonymous" : payload.author_name || "An employee"} submitted feedback under ${category}.`,
      href: "/community/admin?tab=suggestions",
    });

    return NextResponse.json({ suggestion: data }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to submit suggestion.",
      },
      { status: 500 }
    );
  }
}
