import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const entityType = (searchParams.get("entity_type") || "").trim();
    const entityId = (searchParams.get("entity_id") || "").trim();
    const rawLimit = Number(searchParams.get("limit") || 30);
    const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 30));

    const supabase = createAdminClient();
    let query = supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (entityType) {
      query = query.eq("entity_type", entityType);
    }
    if (entityId) {
      query = query.eq("entity_id", entityId);
    }

    const { data, error } = await query;

    if (error) {
      if (error.message.toLowerCase().includes("audit_logs")) {
        return NextResponse.json({ logs: [], needsMigration: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      logs: data || [],
      needsMigration: false,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch audit history.",
      },
      { status: 500 }
    );
  }
}
