export type AnnouncementTone = "info" | "warning" | "celebration" | "urgent";

export const FEED_EMOJIS = [
  { emoji: "👍", label: "Like" },
  { emoji: "❤️", label: "Love" },
  { emoji: "🎉", label: "Celebrate" },
  { emoji: "👏", label: "Applause" },
] as const;

export type FeedEmoji = (typeof FEED_EMOJIS)[number]["emoji"];

export interface AnnouncementReactionSummary {
  emoji: string;
  count: number;
  reactors: string[];
}

export interface AnnouncementCommentItem {
  id: string;
  announcement_id: string;
  actor_name: string;
  actor_role: "admin" | "employee";
  body: string;
  created_at: string;
  can_delete: boolean;
}

export interface PortalAnnouncement {
  id: string;
  title: string;
  message: string | null;
  image_path: string | null;
  image_url: string | null;
  tone: AnnouncementTone;
  show_as_popup: boolean;
  is_active: boolean;
  is_pinned?: boolean;
  expires_at: string | null;
  target_employee_ids: string[] | null;
  target_employee_names?: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
  reactions?: AnnouncementReactionSummary[];
  my_reaction?: string | null;
  comments?: AnnouncementCommentItem[];
}

export const ANNOUNCEMENT_TONES: Array<{
  value: AnnouncementTone;
  label: string;
}> = [
  { value: "info", label: "General Info (Blue)" },
  { value: "warning", label: "Reminder / Notice (Amber)" },
  { value: "celebration", label: "Celebration / Event (Emerald)" },
  { value: "urgent", label: "Urgent / Important (Red)" },
];

export const ALLOWED_ANNOUNCEMENT_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export const MAX_ANNOUNCEMENT_IMAGE_BYTES = 5 * 1024 * 1024;
