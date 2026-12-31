import { request } from "@/lib/auth";

export type MentionSentiment = "positive" | "neutral" | "negative";
export type MentionStatus = "new" | "reviewed" | "actioned" | "archived";
export type MentionKind = "mention" | "review" | "comment";
export type ConnectionStatus = "active" | "paused" | "error" | "reconnect";

export interface SocialConnection {
  id: number;
  provider: string;
  name: string;
  handle: string | null;
  external_account_id: string;
  campaign_id: number | null;
  is_active: boolean;
  needs_reconnect: boolean;
  status: ConnectionStatus | string;
  last_synced_at: string | null;
  last_error: string | null;
  scopes: string | null;
  provider_metadata: Record<string, unknown>;
  created_at: string;
}

export interface AutomationInfo {
  enabled: boolean;
  interval_minutes: number;
  last_synced_at: string | null;
}

export interface OAuthProviderInfo {
  key: "meta" | "x" | "linkedin" | "google";
  label: string;
}

export interface ProviderReadiness extends OAuthProviderInfo {
  configured: boolean;
  capabilities: ("monitoring" | "campaign_publishing")[];
  direct_publishing: boolean;
}

export interface ConnectionsResponse {
  items: SocialConnection[];
  automation: AutomationInfo;
}

export interface ProvidersResponse {
  providers: OAuthProviderInfo[];
  automation: AutomationInfo;
}

export interface ConnectionSyncResult {
  fetched: number;
  added: number;
  updated: number;
  skipped?: boolean;
  connection: SocialConnection;
}

export interface SyncAllResult {
  connections: number;
  synced: number;
  failed: number;
  fetched: number;
  added: number;
  updated: number;
  errors: { connection_id: number; name: string; detail: string }[];
}

export interface ReputationMention {
  id: number;
  source_id: number | null;
  connection_id: number | null;
  campaign_id: number | null;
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

export interface MentionReply {
  id: string | null;
  at: string;
}

export interface MentionReplyInfo {
  can_reply: boolean;
  reason: string | null;
  replied: MentionReply | null;
}

export interface ReputationSummary {
  total: number;
  new: number;
  negative: number;
  negative_new: number;
  positive: number;
  neutral: number;
  sources: number;
  connections: number;
  active_connections: number;
  needs_reconnect: number;
  by_provider: { provider: string; count: number }[];
  last_synced_at: string | null;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export function oauthStartUrl(provider: string) {
  return `${API_URL}/reputation/oauth/${provider}/start`;
}

export function listConnectionProviders() {
  return request<ProvidersResponse>("/reputation/providers");
}

export function getChannelReadiness() {
  return request<{ providers: ProviderReadiness[]; email_sending: boolean }>("/reputation/channel-readiness");
}

export function listConnections() {
  return request<ConnectionsResponse>("/reputation/connections");
}

export function updateConnection(
  id: number,
  changes: { campaign_id?: number | null; is_active?: boolean },
) {
  return request<SocialConnection>(`/reputation/connections/${id}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}

export function syncConnection(id: number) {
  return request<ConnectionSyncResult>(`/reputation/connections/${id}/sync`, {
    method: "POST",
  });
}

export function syncAllConnections() {
  return request<SyncAllResult>("/reputation/connections/sync", {
    method: "POST",
  });
}

export function disconnectConnection(id: number) {
  return request<{ disconnected: boolean }>(`/reputation/connections/${id}`, {
    method: "DELETE",
  });
}

export function getReputationSummary() {
  return request<ReputationSummary>("/reputation/summary");
}

export function listReputationMentions(filters: {
  sentiment?: MentionSentiment;
  status?: MentionStatus;
  provider?: string;
  q?: string;
  campaign_id?: number;
  limit?: number;
  offset?: number;
}) {
  const params = new URLSearchParams();
  if (filters.sentiment) params.set("sentiment", filters.sentiment);
  if (filters.status) params.set("status", filters.status);
  if (filters.provider) params.set("provider", filters.provider);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.campaign_id) params.set("campaign_id", String(filters.campaign_id));
  params.set("limit", String(filters.limit ?? 50));
  params.set("offset", String(filters.offset ?? 0));
  return request<MentionList>(`/reputation/mentions?${params.toString()}`);
}

export function updateMentionStatus(id: number, status: MentionStatus) {
  return request<ReputationMention>(`/reputation/mentions/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function getMentionReplyInfo(id: number) {
  return request<MentionReplyInfo>(`/channels/mentions/${id}/reply`);
}

export function sendMentionReply(id: number, message: string) {
  return request<MentionReply>(`/channels/mentions/${id}/reply`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}
