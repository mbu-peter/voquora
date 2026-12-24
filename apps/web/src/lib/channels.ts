import { request } from "@/lib/auth";

export interface ChannelHealth {
  checked_at: string;
  valid: boolean;
  verified: boolean;
  expires_at: string | null;
  data_access_expires_at: string | null;
  granted: string[];
  missing: string[];
}

export interface ChannelStat {
  id: number;
  provider: "facebook" | "instagram";
  name: string;
  handle: string | null;
  status: "active" | "paused" | "error" | "reconnect";
  last_error: string | null;
  last_synced_at: string | null;
  health: ChannelHealth | null;
  followers: number | null;
  followers_change_30d: number | null;
  posts_30d: number | null;
  likes_30d: number | null;
  comments_30d: number | null;
  shares_30d: number | null;
  engagement_30d: number | null;
  engagement_rate: number | null;
  history: { day: string; followers: number | null; engagement: number }[];
}

export interface ChannelStats {
  connections: ChannelStat[];
  graph_version: string;
  webhooks_ready: boolean;
}

export interface ReplyInfo {
  can_reply: boolean;
  reason: string | null;
  replied: { id: string | null; at: string } | null;
}

export const getChannelStats = () => request<ChannelStats>("/channels/stats");
export const checkChannel = (id: number) => request<ChannelHealth>(`/channels/${id}/check`, { method: "POST" });
export const getReplyInfo = (mentionId: number) => request<ReplyInfo>(`/channels/mentions/${mentionId}/reply`);
export const sendReply = (mentionId: number, message: string) =>
  request<{ id: string | null; at: string }>(`/channels/mentions/${mentionId}/reply`, { method: "POST", body: JSON.stringify({ message }) });
