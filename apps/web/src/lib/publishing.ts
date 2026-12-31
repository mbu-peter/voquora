import { request } from "@/lib/auth";

export interface Account { id: number; provider: "facebook" | "instagram"; name: string; handle: string | null; status: "ready" | "paused" | "reconnect"; ready: boolean; reason: string | null }
export interface Readiness {
  accounts: Account[];
  images_reachable: boolean;
  api_public_url: string;
  publishing: { direct_post: string[]; campaign_post: string[] };
}
export interface Media { id: number; filename: string; width: number; height: number; url: string; instagram_ok: boolean }
export interface Post {
  id: number; group_id: string; provider: "facebook" | "instagram"; account_name: string; caption: string; link: string | null;
  status: "scheduled" | "publishing" | "published" | "failed" | "cancelled"; scheduled_at: string | null; published_at: string | null;
  url: string | null; error: string; metrics: { likes?: number; comments?: number; shares?: number } | null; engagement: number | null; image: string | null;
}
export interface Performance {
  posts: number; needed: number;
  top: { id: number; provider: string; account_name: string; caption: string; engagement: number; url: string | null }[];
  by_weekday: { label: string; average: number; posts: number }[];
  by_slot: { label: string; average: number; posts: number }[];
}

const send = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const getReadiness = () => request<Readiness>("/publishing/readiness");
export const MEDIA_PAGE = 24;
export const listMedia = (q = "", before?: number) => request<Media[]>(`/publishing/media?${new URLSearchParams({ limit: String(MEDIA_PAGE), q, ...(before ? { before: String(before) } : {}) })}`);
export const deleteMedia = (id: number) => request<void>(`/publishing/media/${id}`, send("DELETE"));
export const uploadMedia = (filename: string, data_url: string) => request<Media>("/publishing/media", send("POST", { filename, data_url }));
export const POST_PAGE = 25;
export interface PostFilter { view: "queue" | "history"; q: string; connectionId: number | null }
export const listPosts = ({ view, q, connectionId }: PostFilter, offset: number) => request<Post[]>(`/publishing/posts?${new URLSearchParams({ view, q, offset: String(offset), limit: String(POST_PAGE), ...(connectionId ? { connection_id: String(connectionId) } : {}) })}`);
export const getPostCounts = () => request<{ queue: number; publishing: number }>("/publishing/posts/counts");
export const createPosts = (data: { connection_ids: number[]; caption: string; link: string | null; media_id: number | null; scheduled_at: string | null }) => request<Post[]>("/publishing/posts", send("POST", data));
export const retryPost = (id: number) => request<Post>(`/publishing/posts/${id}/retry`, send("POST"));
export const cancelPost = (id: number) => request<Post>(`/publishing/posts/${id}/cancel`, send("POST"));
export const getPerformance = () => request<Performance>(`/publishing/performance?offset=${new Date().getTimezoneOffset()}`);
