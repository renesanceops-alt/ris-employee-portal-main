"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  ChevronDown,
  Eye,
  EyeOff,
  ImagePlus,
  Italic,
  Link2,
  List,
  Megaphone,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  ANNOUNCEMENT_TONES,
  type AnnouncementTone,
  type PortalAnnouncement,
} from "@/lib/announcement-types";
import SelectMenu from "@/components/ui/SelectMenu";
import FormattedAnnouncementMessage from "@/components/portal/FormattedAnnouncementMessage";
import { useModalBehavior } from "@/lib/use-modal-behavior";
import { useToast } from "@/components/ui/ToastProvider";

interface AnnouncementsManagerModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

interface ActiveEmployeeOption {
  id: string;
  biometric_id: number;
  employee_name: string;
  department: string | null;
}

export default function AnnouncementsManagerModal({
  open,
  onClose,
  onChanged,
}: AnnouncementsManagerModalProps) {
  const toast = useToast();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkLabelInputRef = useRef<HTMLInputElement | null>(null);
  const linkUrlInputRef = useRef<HTMLInputElement | null>(null);
  const linkSelectionRef = useRef<{ start: number; end: number } | null>(null);

  const [announcements, setAnnouncements] = useState<PortalAnnouncement[]>([]);
  const [employees, setEmployees] = useState<ActiveEmployeeOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create form state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const [tone, setTone] = useState<AnnouncementTone>("info");
  const [showAsPopup, setShowAsPopup] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [audienceMode, setAudienceMode] = useState<"all" | "specific">("all");
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [empSearch, setEmpSearch] = useState("");

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

  useModalBehavior(open, onClose, { disabled: saving });

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/announcements", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load announcements.");
      setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
      setNeedsMigration(Boolean(data.needsMigration));
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load announcements."
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    loadList();
    fetch("/api/employees", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.employees)) return;
        const active = (data.employees as Array<Record<string, unknown>>)
          .filter((e) => e.is_active !== false)
          .map((e) => ({
            id: String(e.id),
            biometric_id: Number(e.biometric_id || 0),
            employee_name: String(e.employee_name || "Employee"),
            department: e.department ? String(e.department) : null,
          }))
          .sort((a, b) =>
            a.employee_name.localeCompare(b.employee_name, undefined, {
              sensitivity: "base",
            })
          );
        setEmployees(active);
      })
      .catch(() => {});
  }, [open, loadList]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      const d = (e.department || "").trim();
      if (d) set.add(d);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.employee_name.toLowerCase().includes(q) ||
        String(e.biometric_id).includes(q) ||
        String(e.department || "").toLowerCase().includes(q)
    );
  }, [employees, empSearch]);

  if (!open) return null;

  const insertFormatting = (prefix: string, suffix: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      setMessage((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const selected = message.slice(start, end) || placeholder;
    const next =
      message.slice(0, start) + prefix + selected + suffix + message.slice(end);
    setMessage(next);
    setPreviewMode(false);
    requestAnimationFrame(() => {
      el.focus();
      const cursorEnd = start + prefix.length + selected.length;
      el.setSelectionRange(start + prefix.length, cursorEnd);
    });
  };

  const insertBullet = () => {
    const el = textareaRef.current;
    if (!el) {
      setMessage((prev) => (prev ? `${prev}\n- ` : "- "));
      return;
    }
    const start = el.selectionStart ?? message.length;
    const needsNewline = start > 0 && message[start - 1] !== "\n";
    const insertion = `${needsNewline ? "\n" : ""}- `;
    const next = message.slice(0, start) + insertion + message.slice(start);
    setMessage(next);
    setPreviewMode(false);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const openLinkBox = () => {
    if (showLinkBox) {
      setShowLinkBox(false);
      linkSelectionRef.current = null;
      return;
    }
    const el = textareaRef.current;
    let selectedText = "";
    if (el) {
      const start = el.selectionStart ?? message.length;
      const end = el.selectionEnd ?? message.length;
      linkSelectionRef.current = { start, end };
      selectedText = message.slice(start, end).trim();
    } else {
      linkSelectionRef.current = null;
    }
    setLinkLabel(selectedText);
    setLinkUrl("");
    setShowLinkBox(true);
    setPreviewMode(false);
    requestAnimationFrame(() => {
      if (selectedText) {
        linkUrlInputRef.current?.focus();
      } else {
        linkLabelInputRef.current?.focus();
      }
    });
  };

  const handleMessageKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }
    const el = e.currentTarget;
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;

    const lineStart = message.lastIndexOf("\n", start - 1) + 1;
    const lineEndIdx = message.indexOf("\n", start);
    const lineEnd = lineEndIdx === -1 ? message.length : lineEndIdx;
    const currentLine = message.slice(lineStart, lineEnd);

    const emptyBulletMatch = currentLine.match(/^(\s*)([-•*])\s*$/);
    if (emptyBulletMatch && start === end) {
      e.preventDefault();
      const next = message.slice(0, lineStart) + message.slice(lineEnd);
      setMessage(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(lineStart, lineStart);
      });
      return;
    }

    const bulletMatch = currentLine.match(/^(\s*)([-•*])\s+/);
    if (bulletMatch) {
      e.preventDefault();
      const prefix = `${bulletMatch[1]}${bulletMatch[2]} `;
      const insertion = `\n${prefix}`;
      const next = message.slice(0, start) + insertion + message.slice(end);
      const nextCursor = start + insertion.length;
      setMessage(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      });
    }
  };

  const handleInsertLink = () => {
    const rawUrl = linkUrl.trim();
    if (!rawUrl) return;
    const normalizedUrl =
      /^https?:\/\//i.test(rawUrl) || /^mailto:/i.test(rawUrl)
        ? rawUrl
        : `https://${rawUrl}`;
    const label = linkLabel.trim() || normalizedUrl;
    const snippet = `[${label}](${normalizedUrl})`;
    const el = textareaRef.current;
    const saved = linkSelectionRef.current;
    let nextCursorPos: number | null = null;

    if (saved) {
      const next =
        message.slice(0, saved.start) + snippet + message.slice(saved.end);
      setMessage(next);
      nextCursorPos = saved.start + snippet.length;
    } else if (el) {
      const start = el.selectionStart ?? message.length;
      const end = el.selectionEnd ?? message.length;
      const next = message.slice(0, start) + snippet + message.slice(end);
      setMessage(next);
      nextCursorPos = start + snippet.length;
    } else {
      setMessage((prev) => (prev ? `${prev} ${snippet}` : snippet));
    }

    linkSelectionRef.current = null;
    setLinkLabel("");
    setLinkUrl("");
    setShowLinkBox(false);
    setPreviewMode(false);
    if (el && nextCursorPos !== null) {
      const pos = nextCursorPos;
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(pos, pos);
      });
    }
  };

  const toggleEmployee = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleDepartment = (dept: string) => {
    const deptIds = employees
      .filter((e) => (e.department || "").trim().toLowerCase() === dept.toLowerCase())
      .map((e) => e.id);
    if (deptIds.length === 0) return;
    const allSelected = deptIds.every((id) => selectedEmpIds.includes(id));
    if (allSelected) {
      const removeSet = new Set(deptIds);
      setSelectedEmpIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedEmpIds((prev) => Array.from(new Set([...prev, ...deptIds])));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (audienceMode === "specific" && selectedEmpIds.length === 0) {
      toast.error("Please select at least 1 employee or switch to All Employees.");
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("message", message.trim());
      formData.append("tone", tone);
      formData.append("show_as_popup", String(showAsPopup));
      formData.append("is_pinned", String(isPinned));
      if (expiresAt) formData.append("expires_at", expiresAt);
      if (audienceMode === "specific" && selectedEmpIds.length > 0) {
        formData.append("target_employee_ids", JSON.stringify(selectedEmpIds));
      }
      if (imageFile) formData.append("image", imageFile);

      const res = await fetch("/api/announcements", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish announcement.");

      toast.success(
        audienceMode === "specific"
          ? `Announcement published to ${selectedEmpIds.length} selected employee(s).`
          : "Announcement published to all employees."
      );
      setTitle("");
      setMessage("");
      setIsPinned(false);
      onChanged?.();
      setPreviewMode(false);
      setShowLinkBox(false);
      setTone("info");
      setShowAsPopup(false);
      setExpiresAt("");
      setAudienceMode("all");
      setSelectedEmpIds([]);
      setEmpSearch("");
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
      setImageFile(null);
      setImagePreviewUrl(null);
      await loadList();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to publish announcement."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (
    ann: PortalAnnouncement,
    patch: Partial<Pick<PortalAnnouncement, "is_active" | "show_as_popup">>
  ) => {
    setBusyId(ann.id);
    try {
      const res = await fetch(`/api/announcements/${ann.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update.");
      await loadList();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ann: PortalAnnouncement) => {
    if (!window.confirm(`Delete announcement "${ann.title}"?`)) return;
    setBusyId(ann.id);
    try {
      const res = await fetch(`/api/announcements/${ann.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete.");
      toast.success("Announcement deleted.");
      if (expandedId === ann.id) setExpandedId(null);
      await loadList();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (!saving && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Employee Announcements
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              Post formatted announcements with links &amp; pictures to all staff or specific employees.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {needsMigration && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
              Run{" "}
              <code className="font-mono">
                supabase/migrations/20261214_announcements_and_lunch_defaults.sql
              </code>{" "}
              and{" "}
              <code className="font-mono">
                20261217_announcement_targeting.sql
              </code>{" "}
              in Supabase SQL Editor first.
            </div>
          )}

          {/* Create Announcement Form */}
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5 dark:border-white/10 dark:bg-neutral-800/40"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-neutral-300">
              New Announcement
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                Headline / Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Christmas Party on Dec 20 or Holiday Schedule"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-white"
              />
            </div>

            {/* Formatted Message Box with Mini Toolbar */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  Message (Supports Bold, Italic, Bullets &amp; Links)
                </label>
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-neutral-900">
                  <button
                    type="button"
                    title="Bold (**text**)"
                    onClick={() => insertFormatting("**", "**", "bold text")}
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Italic (*text*)"
                    onClick={() => insertFormatting("*", "*", "italic text")}
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Italic className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Bullet Point (- item)"
                    onClick={insertBullet}
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Insert Hyperlink (uses highlighted text as label)"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={openLinkBox}
                    className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold transition cursor-pointer ${
                      showLinkBox
                        ? "bg-blue-600 text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-300 dark:hover:bg-white/10"
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Link</span>
                  </button>
                  <span className="h-4 w-px bg-slate-200 dark:bg-white/10 mx-0.5" />
                  <button
                    type="button"
                    onClick={() => setPreviewMode((prev) => !prev)}
                    className={`h-7 rounded px-2 text-[11px] font-semibold transition cursor-pointer ${
                      previewMode
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                        : "text-slate-600 hover:bg-slate-100 dark:text-neutral-300 dark:hover:bg-white/10"
                    }`}
                  >
                    {previewMode ? "Edit" : "Preview"}
                  </button>
                </div>
              </div>

              {showLinkBox && (
                <div className="mb-2 rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 dark:border-blue-500/30 dark:bg-blue-500/10 flex flex-col sm:flex-row gap-2">
                  <input
                    ref={linkLabelInputRef}
                    type="text"
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        linkUrlInputRef.current?.focus();
                      }
                    }}
                    placeholder="Link label (e.g. Fill Out Form)"
                    className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                  />
                  <input
                    ref={linkUrlInputRef}
                    type="text"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleInsertLink();
                      }
                    }}
                    placeholder="https://..."
                    className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleInsertLink}
                    disabled={!linkUrl.trim()}
                    className="h-9 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    Insert
                  </button>
                </div>
              )}

              {previewMode ? (
                <div className="min-h-[88px] rounded-lg border border-slate-200 bg-white p-3 text-xs sm:text-sm text-slate-700 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-200">
                  {message.trim() ? (
                    <FormattedAnnouncementMessage text={message} />
                  ) : (
                    <span className="text-slate-400 italic">
                      Nothing to preview yet…
                    </span>
                  )}
                </div>
              ) : (
                <textarea
                  ref={textareaRef}
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={handleMessageKeyDown}
                  placeholder="Write announcement details... Tip: paste any https:// link or use the toolbar above."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                />
              )}
            </div>

            {/* Audience Selector: All Employees vs Specific Employees */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Show Banner To</span>
                </label>
                <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 dark:bg-neutral-900">
                  <button
                    type="button"
                    onClick={() => setAudienceMode("all")}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      audienceMode === "all"
                        ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                    }`}
                  >
                    All Employees
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudienceMode("specific")}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      audienceMode === "specific"
                        ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-neutral-400"
                    }`}
                  >
                    Specific Employees
                    {selectedEmpIds.length > 0 ? ` (${selectedEmpIds.length})` : ""}
                  </button>
                </div>
              </div>

              {audienceMode === "specific" && (
                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 dark:border-white/10 dark:bg-neutral-900">
                  {/* Department Quick-Select Pills */}
                  {departments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-neutral-400 mr-1">
                        Quick select:
                      </span>
                      {departments.map((dept) => {
                        const deptEmps = employees.filter(
                          (e) =>
                            (e.department || "").trim().toLowerCase() ===
                            dept.toLowerCase()
                        );
                        const allInDept =
                          deptEmps.length > 0 &&
                          deptEmps.every((e) => selectedEmpIds.includes(e.id));
                        return (
                          <button
                            key={dept}
                            type="button"
                            onClick={() => toggleDepartment(dept)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition cursor-pointer ${
                              allInDept
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300"
                            }`}
                          >
                            {dept} ({deptEmps.length})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Search employee..."
                        className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-neutral-800 dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedEmpIds(employees.map((e) => e.id))
                      }
                      className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer shrink-0"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedEmpIds([])}
                      className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400 cursor-pointer shrink-0"
                    >
                      Clear
                    </button>
                  </div>

                  <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 pr-1">
                    {filteredEmployees.map((emp) => {
                      const checked = selectedEmpIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs cursor-pointer transition ${
                            checked
                              ? "bg-blue-50 text-blue-900 dark:bg-blue-500/15 dark:text-blue-200"
                              : "hover:bg-slate-50 text-slate-700 dark:hover:bg-white/5 dark:text-neutral-300"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEmployee(emp.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                          <span className="truncate font-medium">
                            {emp.employee_name}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {emp.department || `#${emp.biometric_id}`}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Banner Style
                </label>
                <SelectMenu
                  value={tone}
                  onChange={(v) => setTone(v as AnnouncementTone)}
                  options={ANNOUNCEMENT_TONES.map((t) => ({
                    value: t.value,
                    label: t.label,
                  }))}
                  ariaLabel="Banner Style"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1">
                  Auto-Hide After Date (Optional)
                </label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <span>Pin to top of feed</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAsPopup}
                    onChange={(e) => setShowAsPopup(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Also show as a login pop-up</span>
                </label>
              </div>

              <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 cursor-pointer">
                <ImagePlus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{imageFile ? "Change Picture" : "Attach Picture"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {imagePreviewUrl && (
              <div className="relative rounded-lg border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-neutral-900">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreviewUrl}
                  alt="Banner preview"
                  className="max-h-40 w-full rounded object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(imagePreviewUrl);
                    setImageFile(null);
                    setImagePreviewUrl(null);
                  }}
                  className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-black cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="h-10 sm:h-9 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Publishing…" : "Publish Announcement"}
              </button>
            </div>
          </form>

          {/* Existing Announcements List (Minimized by Default, Click to Expand) */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
              Posted Announcements ({announcements.length})
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Loading announcements…
              </div>
            ) : announcements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-white/10 dark:text-neutral-400">
                No announcements posted yet.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5 overflow-hidden">
                {announcements.map((ann) => {
                  const isOpen = expandedId === ann.id;
                  const targetCount = ann.target_employee_ids?.length || 0;
                  return (
                    <div
                      key={ann.id}
                      className={
                        ann.is_active
                          ? "bg-white dark:bg-neutral-900"
                          : "bg-slate-50/70 dark:bg-neutral-900/50"
                      }
                    >
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId((prev) =>
                              prev === ann.id ? null : ann.id
                            )
                          }
                          aria-expanded={isOpen}
                          className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer"
                        >
                          <ChevronDown
                            className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          />
                          <span
                            className={`text-xs sm:text-sm font-semibold truncate ${
                              ann.is_active
                                ? "text-slate-900 dark:text-white"
                                : "text-slate-500 dark:text-neutral-400"
                            }`}
                          >
                            {ann.title}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                              ann.is_active
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                                : "bg-slate-200 text-slate-600 dark:bg-neutral-800 dark:text-neutral-400"
                            }`}
                          >
                            {ann.is_active ? "Visible" : "Hidden"}
                          </span>
                          <span className="hidden sm:inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-neutral-800 dark:text-neutral-300 shrink-0">
                            {targetCount > 0
                              ? `${targetCount} Staff`
                              : "All Staff"}
                          </span>
                          {ann.show_as_popup && (
                            <span className="hidden sm:inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300 shrink-0">
                              Pop-up
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === ann.id}
                            onClick={() =>
                              handleToggle(ann, { is_active: !ann.is_active })
                            }
                            title={ann.is_active ? "Hide banner" : "Show banner"}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
                          >
                            {ann.is_active ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ann.id}
                            onClick={() => handleDelete(ann)}
                            title="Delete announcement"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="px-4 pb-3.5 pt-2 border-t border-slate-100 bg-slate-50/60 dark:border-white/5 dark:bg-white/[0.02] space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-neutral-400">
                            <span>
                              Audience:{" "}
                              <strong className="text-slate-700 dark:text-neutral-200">
                                {targetCount > 0
                                  ? ann.target_employee_names?.join(", ") ||
                                    `${targetCount} selected employee(s)`
                                  : "All Employees"}
                              </strong>
                            </span>
                            {ann.show_as_popup && (
                              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                                Login Pop-up
                              </span>
                            )}
                            {ann.expires_at && (
                              <span className="font-mono">
                                Ends {ann.expires_at}
                              </span>
                            )}
                          </div>

                          {ann.message && (
                            <div className="text-slate-700 dark:text-neutral-200">
                              <FormattedAnnouncementMessage text={ann.message} />
                            </div>
                          )}

                          {ann.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={ann.image_url}
                              alt={ann.title}
                              className="max-h-40 rounded-lg border border-slate-200 dark:border-white/10 object-contain"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
