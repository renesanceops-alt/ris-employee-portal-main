"use client";

import React, { useRef, useState } from "react";
import {
  EyeOff,
  Megaphone,
  MessageCircle,
  MessageSquarePlus,
  Pin,
  PinOff,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  FEED_EMOJIS,
  type AnnouncementCommentItem,
  type AnnouncementReactionSummary,
  type PortalAnnouncement,
} from "@/lib/announcement-types";
import FormattedAnnouncementMessage from "@/components/portal/FormattedAnnouncementMessage";
import { BRANDING } from "@/lib/branding";
import { useToast } from "@/components/ui/ToastProvider";

interface CompanyFeedProps {
  posts: PortalAnnouncement[];
  onPostsChange: React.Dispatch<React.SetStateAction<PortalAnnouncement[]>>;
  greetingName: string;
  onOpenSuggestionBox?: () => void;
  canCreatePost?: boolean;
  onOpenCreatePost?: () => void;
  isAdmin?: boolean;
  hideHeader?: boolean;
}

function computeOptimisticReactions(
  currentReactions: AnnouncementReactionSummary[],
  prevEmoji: string | null,
  clickedEmoji: string,
  actorLabel: string
): { reactions: AnnouncementReactionSummary[]; my_reaction: string | null } {
  const nextEmoji = prevEmoji === clickedEmoji ? null : clickedEmoji;
  const map = new Map<string, { count: number; reactors: string[] }>();

  for (const r of currentReactions) {
    map.set(r.emoji, { count: r.count, reactors: [...r.reactors] });
  }

  if (prevEmoji && map.has(prevEmoji)) {
    const entry = map.get(prevEmoji)!;
    const nextCount = Math.max(0, entry.count - 1);
    const idx = entry.reactors.indexOf(actorLabel);
    if (idx !== -1) entry.reactors.splice(idx, 1);
    if (nextCount === 0) {
      map.delete(prevEmoji);
    } else {
      map.set(prevEmoji, { count: nextCount, reactors: entry.reactors });
    }
  }

  if (nextEmoji) {
    const entry = map.get(nextEmoji);
    if (entry) {
      map.set(nextEmoji, {
        count: entry.count + 1,
        reactors: entry.reactors.includes(actorLabel)
          ? entry.reactors
          : [...entry.reactors, actorLabel],
      });
    } else {
      map.set(nextEmoji, { count: 1, reactors: [actorLabel] });
    }
  }

  return {
    my_reaction: nextEmoji,
    reactions: Array.from(map.entries()).map(([emoji, v]) => ({
      emoji,
      count: v.count,
      reactors: v.reactors,
    })),
  };
}

function formatPostTime(iso: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function toneMeta(tone: PortalAnnouncement["tone"]) {
  if (tone === "urgent") {
    return {
      label: "Urgent",
      badge:
        "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/30",
      accent: "border-t-rose-500",
    };
  }
  if (tone === "warning") {
    return {
      label: "Notice",
      badge:
        "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30",
      accent: "border-t-amber-500",
    };
  }
  if (tone === "celebration") {
    return {
      label: "Celebration",
      badge:
        "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30",
      accent: "border-t-emerald-500",
    };
  }
  return {
    label: "Update",
    badge:
      "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30",
    accent: "border-t-blue-500",
  };
}

export default function CompanyFeed({
  posts,
  onPostsChange,
  greetingName,
  onOpenSuggestionBox,
  canCreatePost = false,
  onOpenCreatePost,
  isAdmin = false,
  hideHeader = false,
}: CompanyFeedProps) {
  const toast = useToast();
  const reactionSeqRef = useRef<Record<string, number>>({});
  const [openCommentsIds, setOpenCommentsIds] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [postingCommentId, setPostingCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  const handleReact = async (postId: string, emoji: string) => {
    const seq = (reactionSeqRef.current[postId] || 0) + 1;
    reactionSeqRef.current[postId] = seq;

    const target = posts.find((p) => p.id === postId);
    const previousReactions = target?.reactions || [];
    const previousMyReaction = target?.my_reaction ?? null;

    // 1. Instant optimistic UI update (0ms perceived latency)
    const optimistic = computeOptimisticReactions(
      previousReactions,
      previousMyReaction,
      emoji,
      greetingName || "You"
    );
    onPostsChange((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              reactions: optimistic.reactions,
              my_reaction: optimistic.my_reaction,
            }
          : p
      )
    );

    // 2. Sync with server in background
    try {
      const res = await fetch(`/api/announcements/${postId}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to react.");

      // Ignore stale responses if the user clicked another emoji meanwhile
      if (reactionSeqRef.current[postId] !== seq) return;

      onPostsChange((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                reactions: data.reactions || [],
                my_reaction: data.my_reaction ?? null,
              }
            : p
        )
      );
    } catch (err: unknown) {
      if (reactionSeqRef.current[postId] === seq) {
        onPostsChange((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  reactions: previousReactions,
                  my_reaction: previousMyReaction,
                }
              : p
          )
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to save reaction.");
    }
  };

  const handleTogglePin = async (post: PortalAnnouncement) => {
    if (pinningId === post.id) return;
    const nextPinned = !post.is_pinned;
    setPinningId(post.id);

    // Optimistic update + re-sort pinned to top
    onPostsChange((prev) => {
      const updated = prev.map((p) =>
        p.id === post.id ? { ...p, is_pinned: nextPinned } : p
      );
      return updated.sort((a, b) => {
        const pinDiff = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return b.created_at.localeCompare(a.created_at);
      });
    });

    try {
      const res = await fetch(`/api/announcements/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_pinned: nextPinned }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update pin.");
      toast.success(nextPinned ? "Post pinned to top." : "Post unpinned.");
    } catch (err: unknown) {
      // Roll back
      onPostsChange((prev) => {
        const reverted = prev.map((p) =>
          p.id === post.id ? { ...p, is_pinned: !nextPinned } : p
        );
        return reverted.sort((a, b) => {
          const pinDiff = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;
          return b.created_at.localeCompare(a.created_at);
        });
      });
      toast.error(err instanceof Error ? err.message : "Failed to update pin.");
    } finally {
      setPinningId(null);
    }
  };

  const handleDeletePost = async (post: PortalAnnouncement) => {
    if (deletingPostId === post.id) return;
    if (!window.confirm(`Delete post "${post.title}" permanently?`)) return;
    setDeletingPostId(post.id);
    try {
      const res = await fetch(`/api/announcements/${post.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete post.");
      onPostsChange((prev) => prev.filter((p) => p.id !== post.id));
      toast.success("Post deleted.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete post.");
    } finally {
      setDeletingPostId(null);
    }
  };

  const handlePostComment = async (postId: string) => {
    const text = (commentDrafts[postId] || "").trim();
    if (!text || postingCommentId === postId) return;
    setPostingCommentId(postId);
    try {
      const res = await fetch(`/api/announcements/${postId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to post comment.");

      const newComment = data.comment as AnnouncementCommentItem;
      onPostsChange((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, comments: [...(p.comments || []), newComment] }
            : p
        )
      );
      setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
      setOpenCommentsIds((prev) => ({ ...prev, [postId]: true }));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to post comment.");
    } finally {
      setPostingCommentId(null);
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    if (deletingCommentId === commentId) return;
    setDeletingCommentId(commentId);
    try {
      const res = await fetch(
        `/api/announcements/${postId}/comments?commentId=${encodeURIComponent(
          commentId
        )}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete comment.");

      onPostsChange((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: (p.comments || []).filter((c) => c.id !== commentId),
              }
            : p
        )
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete comment."
      );
    } finally {
      setDeletingCommentId(null);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Top Feed Header + Suggestion Box Action */}
      {!hideHeader && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs dark:border-white/10 dark:bg-[#141418] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Hi, {greetingName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              Company updates, announcements, and team discussions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canCreatePost && onOpenCreatePost && (
              <button
                type="button"
                onClick={onOpenCreatePost}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
              >
                <Megaphone className="h-3.5 w-3.5" />
                <span>New Post</span>
              </button>
            )}
            {onOpenSuggestionBox && (
              <button
                type="button"
                onClick={onOpenSuggestionBox}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25 transition cursor-pointer"
              >
                <MessageSquarePlus className="h-4 w-4" />
                <span>Suggestion Box</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Feed Posts */}
      {posts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-white/10 dark:bg-[#141418]">
          <Sparkles className="h-8 w-8 mx-auto text-slate-300 dark:text-neutral-600 mb-3" />
          <p className="text-sm font-semibold text-slate-700 dark:text-neutral-200">
            No company posts yet
          </p>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1">
            Announcements and team updates from management will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const tm = toneMeta(post.tone);
            const reactions = post.reactions || [];
            const comments = post.comments || [];
            const commentsExpanded =
              openCommentsIds[post.id] ?? comments.length > 0;
            const totalReactions = reactions.reduce((s, r) => s + r.count, 0);

            return (
              <article
                key={post.id}
                className={`rounded-2xl border border-slate-200 border-t-[3px] ${tm.accent} bg-white shadow-xs dark:border-white/10 dark:bg-[#141418] overflow-hidden`}
              >
                {/* Post Header */}
                <div className="px-4 sm:px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {BRANDING.shortCode}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {BRANDING.companyShort} Management
                        </span>
                        {post.is_pinned && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                            <Pin className="h-2.5 w-2.5" />
                            Pinned
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tm.badge}`}
                        >
                          {tm.label}
                        </span>
                        {isAdmin && !post.is_active && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-400">
                            <EyeOff className="h-2.5 w-2.5" />
                            Hidden
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                        {formatPostTime(post.created_at)}
                        {isAdmin &&
                          post.target_employee_names &&
                          post.target_employee_names.length > 0 && (
                            <span>
                              {" "}
                              · Targeted to {post.target_employee_names.length}{" "}
                              staff
                            </span>
                          )}
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTogglePin(post)}
                        disabled={pinningId === post.id}
                        title={post.is_pinned ? "Unpin post" : "Pin post to top"}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition cursor-pointer ${
                          post.is_pinned
                            ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300"
                        }`}
                      >
                        {post.is_pinned ? (
                          <>
                            <PinOff className="h-3 w-3" />
                            <span className="hidden sm:inline">Unpin</span>
                          </>
                        ) : (
                          <>
                            <Pin className="h-3 w-3" />
                            <span className="hidden sm:inline">Pin</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post)}
                        disabled={deletingPostId === post.id}
                        title="Delete post"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-white/10 dark:bg-neutral-800 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Post Body */}
                <div className="px-4 sm:px-5 pb-3.5 space-y-3">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                    {post.title}
                  </h2>

                  {post.message && (
                    <div className="text-sm text-slate-700 dark:text-neutral-200 leading-relaxed">
                      <FormattedAnnouncementMessage text={post.message} />
                    </div>
                  )}

                  {post.image_url && (
                    <div className="pt-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={post.image_url}
                        alt={post.title}
                        className="w-full max-h-[420px] rounded-xl border border-slate-200 object-contain bg-slate-50 dark:border-white/10 dark:bg-neutral-900"
                      />
                    </div>
                  )}
                </div>

                {/* Reaction & Comment Summary Strip */}
                {(totalReactions > 0 || comments.length > 0) && (
                  <div className="px-4 sm:px-5 py-2 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {reactions.map((r) => (
                        <span
                          key={r.emoji}
                          title={r.reactors.join(", ")}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-neutral-800 dark:text-neutral-200"
                        >
                          <span>{r.emoji}</span>
                          <span className="font-mono">{r.count}</span>
                        </span>
                      ))}
                    </div>
                    {comments.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCommentsIds((prev) => ({
                            ...prev,
                            [post.id]: !commentsExpanded,
                          }))
                        }
                        className="hover:underline cursor-pointer"
                      >
                        {comments.length}{" "}
                        {comments.length === 1 ? "comment" : "comments"}
                      </button>
                    )}
                  </div>
                )}

                {/* Action Bar: Emoji Reactions + Comment Toggle */}
                <div className="px-3 sm:px-4 py-2 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-neutral-900/40">
                  <div className="flex items-center gap-1">
                    {FEED_EMOJIS.map(({ emoji, label }) => {
                      const active = post.my_reaction === emoji;
                      const match = reactions.find((r) => r.emoji === emoji);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          title={
                            match?.reactors?.length
                              ? `${label}: ${match.reactors.join(", ")}`
                              : label
                          }
                          onClick={() => handleReact(post.id, emoji)}
                          className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition active:scale-95 cursor-pointer ${
                            active
                              ? "bg-blue-100 text-blue-700 ring-1 ring-blue-300 dark:bg-blue-500/25 dark:text-blue-200 dark:ring-blue-500/40"
                              : "text-slate-600 hover:bg-slate-200/70 dark:text-neutral-300 dark:hover:bg-white/10"
                          }`}
                        >
                          <span className="text-sm leading-none">{emoji}</span>
                          {match && match.count > 0 && (
                            <span className="font-mono text-[11px]">
                              {match.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setOpenCommentsIds((prev) => ({
                        ...prev,
                        [post.id]: !commentsExpanded,
                      }))
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 dark:text-neutral-300 dark:hover:bg-white/10 transition cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Comment</span>
                  </button>
                </div>

                {/* Comments Thread + Input */}
                {commentsExpanded && (
                  <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/40 dark:bg-neutral-900/30 space-y-3">
                    {comments.length > 0 && (
                      <div className="space-y-2.5">
                        {comments.map((c) => (
                          <div key={c.id} className="flex items-start gap-2.5">
                            <div
                              className={`h-7 w-7 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                                c.actor_role === "admin"
                                  ? "bg-blue-600 text-white"
                                  : "bg-slate-200 text-slate-700 dark:bg-neutral-700 dark:text-neutral-200"
                              }`}
                            >
                              {c.actor_name.slice(0, 1).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0 rounded-xl bg-white border border-slate-200/80 px-3 py-2 dark:bg-neutral-800/80 dark:border-white/10">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {c.actor_name}
                                  </span>
                                  {c.actor_role === "admin" && (
                                    <span className="rounded bg-blue-100 px-1.5 py-0.2 text-[9px] font-bold uppercase text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                                      Admin
                                    </span>
                                  )}
                                  <span className="text-[10px] text-slate-400 dark:text-neutral-500 shrink-0">
                                    {formatPostTime(c.created_at)}
                                  </span>
                                </div>
                                {c.can_delete && (
                                  <button
                                    type="button"
                                    title="Delete comment"
                                    disabled={deletingCommentId === c.id}
                                    onClick={() =>
                                      handleDeleteComment(post.id, c.id)
                                    }
                                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                              <p className="text-xs sm:text-sm text-slate-700 dark:text-neutral-200 mt-1 whitespace-pre-wrap break-words">
                                {c.body}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Write a Comment */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handlePostComment(post.id);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={commentDrafts[post.id] || ""}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({
                            ...prev,
                            [post.id]: e.target.value,
                          }))
                        }
                        placeholder="Write a comment…"
                        maxLength={1000}
                        className="h-9 flex-1 rounded-full border border-slate-300 bg-white px-3.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={
                          postingCommentId === post.id ||
                          !(commentDrafts[post.id] || "").trim()
                        }
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer shrink-0"
                        aria-label="Send comment"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
