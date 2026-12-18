import { request } from "@/lib/auth";

export type MentionSentiment = "positive" | "neutral" | "negative";
export type MentionStatus = "new" | "reviewed" | "actioned" | "archived";
export type MentionKind = "mention" | "review" | "comment";

export interface ReputationSource {
  id: number;
  provider: "bluesky" | string;
  name: string;
  query: string;
  is_active: boolean;
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface ReputationMention {
  id: number;
  source_id: number | null;
  provider: string;
  external_id: string;
  kind: MentionKind | string;
  author_name: string | null;
  author_handle: string | null;
  content: string;
  url: string | null;
  rating: number | null;
  sentiment: MentionSentiment;
  sentiment_score: number | null;
  topics: string[];
  status: MentionStatus;
  provider_data: Record<string, unknown> | null;
  published_at: string;
  ingested_at: string;
}

export interface MentionList {
  total: number;
  items: ReputationMention[];
}

export interface ReputationSummary {
  total: number;
  new: number;
  negative: number;
  negative_new: number;
  positive: number;
  neutral: number;
  sources: number;
  by_provider: { provider: string; count: number }[];
  last_synced_at: string | null;
}

export interface ManualMentionInput {
  content: string;
  author_name?: string | null;
  author_handle?: string | null;
  kind?: MentionKind;
  rating?: number | null;
  url?: string | null;
}

export interface SyncResult {
  fetched: number;
  added: number;
  updated: number;
  source: ReputationSource;
}

export function listReputationSources() {
  return request<ReputationSource[]>("/reputation/sources");
}

export function createReputationSource(input: { provider: "bluesky"; name: string; query: string }) {
  return request<ReputationSource>("/reputation/sources", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateReputationSource(
  id: number,
  changes: Partial<Pick<ReputationSource, "name" | "query" | "is_active">>,
) {
  return request<ReputationSource>(`/reputation/sources/${id}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}

export function syncReputationSource(id: number) {
  return request<SyncResult>(`/reputation/sources/${id}/sync`, { method: "POST" });
}

export function getReputationSummary() {
  return request<ReputationSummary>("/reputation/summary");
}

export function listReputationMentions(filters: {
  sentiment?: MentionSentiment;
  status?: MentionStatus;
  q?: string;
  limit?: number;
  offset?: number;
}) {
  const params = new URLSearchParams();
  if (filters.sentiment) params.set("sentiment", filters.sentiment);
  if (filters.status) params.set("status", filters.status);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  params.set("limit", String(filters.limit ?? 50));
  params.set("offset", String(filters.offset ?? 0));
  return request<MentionList>(`/reputation/mentions?${params.toString()}`);
}

export function createManualMention(input: ManualMentionInput) {
  return request<ReputationMention>("/reputation/mentions", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateMentionStatus(id: number, status: MentionStatus) {
  return request<ReputationMention>(`/reputation/mentions/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
