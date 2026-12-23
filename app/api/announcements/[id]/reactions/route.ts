import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { FEED_EMOJIS } from "@/lib/announcement-types";

const ALLOWED_EMOJIS = new Set<string>(FEED_EMOJIS.map((f) => f.emoji));

export async function POST(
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

    const { id: announcementId } = await context.params;
    const body = (await request.json()) as { emoji?: string };
    const emoji = String(body.emoji || "").trim();

    if (!ALLOWED_EMOJIS.has(emoji)) {
      return NextResponse.json(
        { error: "Unsupported reaction emoji." },
        { status: 400 }
      );
    }

    const actorKey =
      session.role === "admin"
        ? `admin:${session.email.toLowerCase()}`
        : `emp:${session.employee?.id || session.email.toLowerCase()}`;
    const actorName =
      session.role === "admin"
        ? session.displayName || "Admin"
        : session.employee?.name || session.displayName || "Employee";

    const supabase = createAdminClient();
    const { data: existing, error: existingErr } = await supabase
      .from("announcement_reactions")
      .select("id, emoji")
      .eq("announcement_id", announcementId)
      .eq("actor_key", actorKey)
      .maybeSingle();

    if (existingErr) {
      return NextResponse.json(
        { error: existingErr.message },
        { status: 500 }
      );
    }

    let activeEmoji: string | null = emoji;
    if (existing && String(existing.emoji) === emoji) {
      // Clicking the same emoji removes the reaction
      const { error: delErr } = await supabase
        .from("announcement_reactions")
        .delete()
        .eq("id", existing.id);
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
      }
      activeEmoji = null;
    } else if (existing) {
      // Switch reaction to the new emoji
      const { error: updErr } = await supabase
        .from("announcement_reactions")
        .update({ emoji, actor_name: actorName })
        .eq("id", existing.id);
      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
    } else {
      const { error: insErr } = await supabase
        .from("announcement_reactions")
        .insert({
          announcement_id: announcementId,
          actor_key: actorKey,
          actor_name: actorName,
          actor_role: session.role,
          emoji,
        });
      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 500 });
      }
    }

    // Return updated grouped reactions for this post
    const { data: allRows } = await supabase
      .from("announcement_reactions")
      .select("emoji, actor_name")
      .eq("announcement_id", announcementId);

    const grouped = new Map<string, string[]>();
    for (const r of (allRows || []) as Array<{
      emoji: string;
      actor_name: string;
    }>) {
      const arr = grouped.get(r.emoji) || [];
      arr.push(r.actor_name);
      grouped.set(r.emoji, arr);
    }

    const reactions = Array.from(grouped.entries()).map(([em, reactors]) => ({
      emoji: em,
      count: reactors.length,
      reactors,
    }));

    return NextResponse.json({
      my_reaction: activeEmoji,
      reactions,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to save reaction.",
      },
      { status: 500 }
    );
  }
}
