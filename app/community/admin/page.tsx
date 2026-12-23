"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  MessageSquarePlus,
  Newspaper,
  Plus,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import PortalShell from "@/components/portal/PortalShell";
import CompanyFeed from "@/components/portal/CompanyFeed";
import AnnouncementsManagerModal from "@/components/portal/AnnouncementsManagerModal";
import SelectMenu from "@/components/ui/SelectMenu";
import { useToast } from "@/components/ui/ToastProvider";
import type { PortalAnnouncement } from "@/lib/announcement-types";
import {
  SUGGESTION_CATEGORIES,
  type EmployeeSuggestionRecord,
  type SuggestionStatus,
} from "@/lib/suggestion-types";

export default function AdminCommunityPage() {
  const router = useRouter();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<"feed" | "suggestions">("feed");
  const [urlHydrated, setUrlHydrated] = useState(false);

  // News Feed state
  const [posts, setPosts] = useState<PortalAnnouncement[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedNeedsMigration, setFeedNeedsMigration] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);

  // Suggestions state
  const [suggestions, setSuggestions] = useState<EmployeeSuggestionRecord[]>([]);
  const [suggestionCounts, setSuggestionCounts] = useState({
    total: 0,
    new: 0,
    reviewed: 0,
    addressed: 0,
  });
  const [suggestionsNeedsMigration, setSuggestionsNeedsMigration] =
    useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | SuggestionStatus>(
    "all"
  );
  const [categoryFilter, setCategoryFilter] = useState("all");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("tab");
    if (t === "suggestions" || t === "feed") {
      setActiveTab(t);
    }
    setUrlHydrated(true);
  }, []);

  useEffect(() => {
    if (!urlHydrated) return;
    const params = new URLSearchParams(window.location.search);
    if (activeTab === "feed") {
      params.delete("tab");
    } else {
      params.set("tab", activeTab);
    }
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    );
  }, [activeTab, urlHydrated]);

  const loadFeed = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const res = await fetch("/api/announcements", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load news feed.");
      setPosts(Array.isArray(data.announcements) ? data.announcements : []);
      setFeedNeedsMigration(Boolean(data.needsMigration));
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load news feed."
      );
    } finally {
      setLoadingFeed(false);
    }
  }, [router, toast]);

  const loadSuggestions = useCallback(async () => {
    setLoadingSuggestions(true);
    try {
      const res = await fetch("/api/suggestions", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (res.status === 403) {
        router.replace("/portal");
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load suggestions.");
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      setSuggestionCounts(
        data.counts || { total: 0, new: 0, reviewed: 0, addressed: 0 }
      );
      setSuggestionsNeedsMigration(Boolean(data.needsMigration));
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load suggestions."
      );
    } finally {
      setLoadingSuggestions(false);
    }
  }, [router, toast]);

  useEffect(() => {
    loadFeed();
    loadSuggestions();
  }, [loadFeed, loadSuggestions]);

  const filteredSuggestions = useMemo(() => {
    return suggestions.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (categoryFilter !== "all" && s.category !== categoryFilter)
        return false;
      return true;
    });
  }, [suggestions, statusFilter, categoryFilter]);

  const handleUpdateSuggestionStatus = async (
    id: string,
    nextStatus: SuggestionStatus
  ) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/suggestions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update.");
      toast.success(`Marked as ${nextStatus}.`);
      await loadSuggestions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSuggestion = async (id: string) => {
    if (!window.confirm("Delete this suggestion permanently?")) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/suggestions/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete.");
      toast.success("Suggestion deleted.");
      await loadSuggestions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PortalShell activeApp="community" defaultRole="admin" fullWidth>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Community
            </h1>
            <p className="text-sm text-slate-500 dark:text-neutral-400 mt-0.5">
              Post company updates, pin announcements, join discussions, and review employee suggestions.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setManagerOpen(true)}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition shadow-xs cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New / Manage Posts</span>
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-white/10 dark:bg-neutral-900">
          <button
            type="button"
            onClick={() => setActiveTab("feed")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              activeTab === "feed"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
            }`}
          >
            <Newspaper className="h-4 w-4" />
            <span>News Feed</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                activeTab === "feed"
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300"
              }`}
            >
              {posts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("suggestions")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              activeTab === "suggestions"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white"
            }`}
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>Suggestion Box</span>
            {suggestionCounts.new > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activeTab === "suggestions"
                    ? "bg-white/20 text-white"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                }`}
              >
                {suggestionCounts.new} new
              </span>
            ) : (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activeTab === "suggestions"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                {suggestionCounts.total}
              </span>
            )}
          </button>
        </div>

        {/* TAB 1: LIVE NEWS FEED */}
        {activeTab === "feed" ? (
          <div className="space-y-4">
            {feedNeedsMigration && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                Run{" "}
                <code className="font-mono">
                  supabase/migrations/20261214_announcements_and_lunch_defaults.sql
                </code>{" "}
                in Supabase SQL Editor to enable the News Feed.
              </div>
            )}

            {loadingFeed ? (
              <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900">
                Loading news feed…
              </div>
            ) : (
              <CompanyFeed
                posts={posts}
                onPostsChange={setPosts}
                greetingName="Admin"
                isAdmin
                hideHeader
                canCreatePost
                onOpenCreatePost={() => setManagerOpen(true)}
              />
            )}
          </div>
        ) : (
          /* TAB 2: SUGGESTION BOX */
          <div className="space-y-4">
            {suggestionsNeedsMigration && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                Run{" "}
                <code className="font-mono">
                  supabase/migrations/20261222_feed_interactions_and_suggestions.sql
                </code>{" "}
                in Supabase SQL Editor to enable the Suggestion Box.
              </div>
            )}

            {/* Filter Bar */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: `All (${suggestionCounts.total})` },
                    { id: "new", label: `New (${suggestionCounts.new})` },
                    {
                      id: "reviewed",
                      label: `Reviewed (${suggestionCounts.reviewed})`,
                    },
                    {
                      id: "addressed",
                      label: `Addressed (${suggestionCounts.addressed})`,
                    },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStatusFilter(chip.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      statusFilter === chip.id
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-neutral-800 dark:text-neutral-300"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="w-full sm:w-52">
                <SelectMenu
                  ariaLabel="Filter by suggestion category"
                  compact
                  value={categoryFilter}
                  onChange={setCategoryFilter}
                  options={[
                    { value: "all", label: "All Categories" },
                    ...SUGGESTION_CATEGORIES.map((c) => ({
                      value: c,
                      label: c,
                    })),
                  ]}
                />
              </div>
            </div>

            {/* Suggestions List */}
            {loadingSuggestions ? (
              <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900">
                Loading suggestions…
              </div>
            ) : filteredSuggestions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-neutral-900">
                No suggestions match the current filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSuggestions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-slate-300/80 bg-white p-4 sm:p-5 shadow-xs dark:border-white/[0.12] dark:bg-[#16161B] space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {s.is_anonymous ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Anonymous</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300">
                            <User className="h-3.5 w-3.5" />
                            <span>
                              {s.author_name || "Employee"}
                              {s.author_department
                                ? ` · ${s.author_department}`
                                : ""}
                            </span>
                          </span>
                        )}

                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-neutral-800 dark:text-neutral-300">
                          {s.category}
                        </span>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            s.status === "addressed"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                              : s.status === "reviewed"
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                          }`}
                        >
                          {s.status}
                        </span>
                      </div>

                      <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                        {new Date(s.created_at).toLocaleString("en-PH", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <p className="text-sm text-slate-800 dark:text-neutral-100 whitespace-pre-wrap leading-relaxed">
                      {s.message}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                      <div className="text-[11px] text-slate-400 dark:text-neutral-500">
                        {s.reviewed_by
                          ? `Last updated by ${s.reviewed_by}`
                          : "Awaiting review"}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {s.status !== "reviewed" && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() =>
                              handleUpdateSuggestionStatus(s.id, "reviewed")
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Mark Reviewed</span>
                          </button>
                        )}
                        {s.status !== "addressed" && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() =>
                              handleUpdateSuggestionStatus(s.id, "addressed")
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Mark Addressed</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleDeleteSuggestion(s.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15 cursor-pointer"
                          title="Delete suggestion"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Manage Posts Modal */}
      <AnnouncementsManagerModal
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        onChanged={loadFeed}
      />
    </PortalShell>
  );
}
