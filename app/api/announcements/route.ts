import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPortalSession } from "@/lib/portal-auth";
import { getManilaTodayDateString } from "@/lib/absence-types";
import {
  ALLOWED_ANNOUNCEMENT_IMAGE_TYPES,
  MAX_ANNOUNCEMENT_IMAGE_BYTES,
  type AnnouncementTone,
} from "@/lib/announcement-types";
import {
  notifyAllActiveEmployees,
  notifyEmployees,
} from "@/lib/notifications/portal-notifications";

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
}

function normalizeTone(raw: unknown): AnnouncementTone {
  const s = String(raw || "info").toLowerCase().trim();
  if (s === "warning" || s === "celebration" || s === "urgent") return s;
  return "info";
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

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("portal_announcements")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      if (
        error.message.toLowerCase().includes("portal_announcements") ||
        error.message.toLowerCase().includes("schema cache")
      ) {
        return NextResponse.json({
          announcements: [],
          needsMigration: true,
        });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const todayPh = getManilaTodayDateString();
    const myEmpId = session.employee?.id ? String(session.employee.id) : null;
    const rows = ((data || []) as Record<string, unknown>[]).filter((row) => {
      if (session.role === "admin") return true;
      if (row.is_active !== true) return false;
      const exp = row.expires_at ? String(row.expires_at).slice(0, 10) : null;
      if (exp && exp < todayPh) return false;
      const targets = Array.isArray(row.target_employee_ids)
        ? (row.target_employee_ids as unknown[]).map((v) => String(v))
        : [];
      if (targets.length > 0 && (!myEmpId || !targets.includes(myEmpId))) {
        return false;
      }
      return true;
    });

    // For admins, build an employee ID -> Name lookup so targeted names display cleanly
    const empNameById = new Map<string, string>();
    if (session.role === "admin") {
      const { data: empRows } = await supabase
        .from("employees")
        .select("id, employee_name");
      ((empRows || []) as Array<Record<string, unknown>>).forEach((e) => {
        if (e.id) {
          empNameById.set(
            String(e.id),
            String(e.employee_name || "Employee")
          );
        }
      });
    }

    // Load reactions & comments (gracefully empty if migration hasn't been run yet)
    const announcementIds = rows.map((r) => String(r.id));
    const currentActorKey =
      session.role === "admin"
        ? `admin:${session.email.toLowerCase()}`
        : `emp:${session.employee?.id || session.email.toLowerCase()}`;

    const [reactionsRes, commentsRes] =
      announcementIds.length > 0
        ? await Promise.all([
            supabase
              .from("announcement_reactions")
              .select("*")
              .in("announcement_id", announcementIds)
              .then((r) => (r.error ? { data: [] } : r)),
            supabase
              .from("announcement_comments")
              .select("*")
              .in("announcement_id", announcementIds)
              .order("created_at", { ascending: true })
              .then((r) => (r.error ? { data: [] } : r)),
          ])
        : [{ data: [] }, { data: [] }];

    const reactionsByPost = new Map<
      string,
      Array<Record<string, unknown>>
    >();
    ((reactionsRes.data || []) as Array<Record<string, unknown>>).forEach(
      (r) => {
        const aid = String(r.announcement_id || "");
        if (!aid) return;
        const arr = reactionsByPost.get(aid) || [];
        arr.push(r);
        reactionsByPost.set(aid, arr);
      }
    );

    const commentsByPost = new Map<string, Array<Record<string, unknown>>>();
    ((commentsRes.data || []) as Array<Record<string, unknown>>).forEach(
      (c) => {
        const aid = String(c.announcement_id || "");
        if (!aid) return;
        const arr = commentsByPost.get(aid) || [];
        arr.push(c);
        commentsByPost.set(aid, arr);
      }
    );

    // Attach 1-hour signed image URLs + reactions + comments
    const enriched = await Promise.all(
      rows.map(async (row) => {
        const postId = String(row.id);
        let imageUrl: string | null = null;
        const imgPath = row.image_path ? String(row.image_path) : null;
        if (imgPath) {
          const { data: signed } = await supabase.storage
            .from("portal-announcements")
            .createSignedUrl(imgPath, 3600);
          imageUrl = signed?.signedUrl || null;
        }
        const targets = Array.isArray(row.target_employee_ids)
          ? (row.target_employee_ids as unknown[]).map((v) => String(v)).filter(Boolean)
          : [];

        const rawReactions = reactionsByPost.get(postId) || [];
        let myReaction: string | null = null;
        const grouped = new Map<string, string[]>();
        for (const r of rawReactions) {
          const em = String(r.emoji || "");
          const actorKey = String(r.actor_key || "");
          const actorName = String(r.actor_name || "Staff");
          if (!em) continue;
          if (actorKey === currentActorKey) myReaction = em;
          const names = grouped.get(em) || [];
          names.push(actorName);
          grouped.set(em, names);
        }
        const reactions = Array.from(grouped.entries()).map(
          ([emoji, reactors]) => ({
            emoji,
            count: reactors.length,
            reactors,
          })
        );

        const rawComments = commentsByPost.get(postId) || [];
        const comments = rawComments.map((c) => {
          const actorKey = String(c.actor_key || "");
          return {
            id: String(c.id),
            announcement_id: postId,
            actor_name: String(c.actor_name || "Staff"),
            actor_role:
              String(c.actor_role || "employee") === "admin"
                ? ("admin" as const)
                : ("employee" as const),
            body: String(c.body || ""),
            created_at: String(c.created_at || ""),
            can_delete:
              session.role === "admin" || actorKey === currentActorKey,
          };
        });

        return {
          id: postId,
          title: String(row.title || ""),
          message: row.message ? String(row.message) : null,
          image_path: imgPath,
          image_url: imageUrl,
          tone: normalizeTone(row.tone),
          show_as_popup: Boolean(row.show_as_popup),
          is_active: Boolean(row.is_active),
          is_pinned: Boolean(row.is_pinned),
          expires_at: row.expires_at ? String(row.expires_at).slice(0, 10) : null,
          target_employee_ids: targets.length > 0 ? targets : null,
          ...(session.role === "admin" && targets.length > 0
            ? {
                target_employee_names: targets.map(
                  (tid) => empNameById.get(tid) || tid
                ),
              }
            : {}),
          created_by: row.created_by ? String(row.created_by) : null,
          created_at: String(row.created_at || ""),
          updated_at: String(row.updated_at || row.created_at || ""),
          reactions,
          my_reaction: myReaction,
          comments,
        };
      })
    );

    enriched.sort((a, b) => {
      const pinDiff = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return b.created_at.localeCompare(a.created_at);
    });

    return NextResponse.json({
      announcements: enriched,
      needsMigration: false,
    });
  } catch (error: unknown) {
    console.error("GET /api/announcements ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load announcements.",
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
        { error: "Forbidden. Only Admins can publish announcements." },
        { status: 403 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let title = "";
    let message = "";
    let tone: AnnouncementTone = "info";
    let showAsPopup = false;
    let isPinned = false;
    let expiresAt: string | null = null;
    let targetEmployeeIds: string[] | null = null;
    let imageFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      title = String(formData.get("title") || "").trim();
      message = String(formData.get("message") || "").trim();
      tone = normalizeTone(formData.get("tone"));
      showAsPopup =
        String(formData.get("show_as_popup") || "").toLowerCase() === "true";
      isPinned =
        String(formData.get("is_pinned") || "").toLowerCase() === "true";
      const rawExp = String(formData.get("expires_at") || "").trim();
      expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
      const rawTargets = String(formData.get("target_employee_ids") || "").trim();
      if (rawTargets) {
        try {
          const parsed = JSON.parse(rawTargets);
          if (Array.isArray(parsed) && parsed.length > 0) {
            targetEmployeeIds = Array.from(
              new Set(parsed.map((v) => String(v).trim()).filter(Boolean))
            );
          }
        } catch {
          // Ignore malformed JSON
        }
      }
      const uploaded = formData.get("image");
      if (uploaded instanceof File && uploaded.size > 0) {
        imageFile = uploaded;
      }
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      title = String(body.title || "").trim();
      message = String(body.message || "").trim();
      tone = normalizeTone(body.tone);
      showAsPopup = Boolean(body.show_as_popup);
      isPinned = Boolean(body.is_pinned);
      const rawExp = String(body.expires_at || "").trim();
      expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
      if (Array.isArray(body.target_employee_ids) && body.target_employee_ids.length > 0) {
        targetEmployeeIds = Array.from(
          new Set(
            body.target_employee_ids
              .map((v) => String(v).trim())
              .filter(Boolean)
          )
        );
      }
    }

    if (!title) {
      return NextResponse.json(
        { error: "Announcement title is required." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    let imagePath: string | null = null;

    if (imageFile) {
      if (imageFile.size > MAX_ANNOUNCEMENT_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Image exceeds 5 MB limit." },
          { status: 400 }
        );
      }
      if (
        !(ALLOWED_ANNOUNCEMENT_IMAGE_TYPES as readonly string[]).includes(
          imageFile.type
        )
      ) {
        return NextResponse.json(
          { error: "Image must be PNG, JPG, WebP, or GIF." },
          { status: 400 }
        );
      }

      const buf = await imageFile.arrayBuffer();
      const safeName = sanitizeFileName(imageFile.name || "banner.png");
      const objectPath = `${Date.now()}-${safeName}`;
      const { error: uploadErr } = await supabase.storage
        .from("portal-announcements")
        .upload(objectPath, buf, {
          contentType: imageFile.type,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json(
          {
            error: `Failed to upload image (${uploadErr.message}). Make sure supabase/migrations/20261214_announcements_and_lunch_defaults.sql has been run.`,
          },
          { status: 500 }
        );
      }
      imagePath = objectPath;
    }

    const insertPayload: Record<string, unknown> = {
      title,
      message: message || null,
      image_path: imagePath,
      tone,
      show_as_popup: showAsPopup,
      is_pinned: isPinned,
      is_active: true,
      expires_at: expiresAt,
      target_employee_ids: targetEmployeeIds,
      created_by: session.displayName || session.email,
    };

    let { data: created, error: insErr } = await supabase
      .from("portal_announcements")
      .insert(insertPayload)
      .select("*")
      .single();

    if (insErr && insErr.message.toLowerCase().includes("is_pinned")) {
      delete insertPayload.is_pinned;
      const retry = await supabase
        .from("portal_announcements")
        .insert(insertPayload)
        .select("*")
        .single();
      created = retry.data;
      insErr = retry.error;
    }

    if (
      insErr &&
      insErr.message.toLowerCase().includes("target_employee_ids")
    ) {
      if (targetEmployeeIds && targetEmployeeIds.length > 0) {
        if (imagePath) {
          await supabase.storage
            .from("portal-announcements")
            .remove([imagePath]);
        }
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261217_announcement_targeting.sql in Supabase SQL Editor first to target specific employees.",
          },
          { status: 400 }
        );
      }
      delete insertPayload.target_employee_ids;
      const retry = await supabase
        .from("portal_announcements")
        .insert(insertPayload)
        .select("*")
        .single();
      created = retry.data;
      insErr = retry.error;
    }

    if (insErr) {
      if (imagePath) {
        await supabase.storage
          .from("portal-announcements")
          .remove([imagePath]);
      }
      if (insErr.message.toLowerCase().includes("portal_announcements")) {
        return NextResponse.json(
          {
            error:
              "Please run supabase/migrations/20261214_announcements_and_lunch_defaults.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    if (targetEmployeeIds && targetEmployeeIds.length > 0) {
      await notifyEmployees(targetEmployeeIds, {
        category: "feed",
        title: "New Company Update",
        body: title,
        href: "/portal",
      });
    } else {
      await notifyAllActiveEmployees({
        category: "feed",
        title: "New Company Update",
        body: title,
        href: "/portal",
      });
    }

    return NextResponse.json({ announcement: created }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/announcements ERROR:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to publish announcement.",
      },
      { status: 500 }
    );
  }
}
