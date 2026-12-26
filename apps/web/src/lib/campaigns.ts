import { request } from "@/lib/auth";
import type { SocialConnection } from "@/lib/reputation";

export const goals = ["Product launch", "Event", "Offer", "Occasion", "Feedback drive"];
export const channels: Record<string, string> = {
  whatsapp: "WhatsApp", email: "Email", sms: "SMS", facebook: "Facebook",
  x: "X", linkedin: "LinkedIn", instagram: "Instagram",
  google: "Google Business Profile", poster: "Poster & QR",
};
export const socialChannelKeys = ["facebook", "instagram", "x", "linkedin", "google"];

export interface Brief {
  name: string; headline?: string; goal: string; message: string; audience: string;
  starts: string | null; ends: string | null; color: string;
  style?: "editorial" | "bold" | "quote";
  template_id?: "editorial-stack" | "bold-type" | "quote-card" | "minimal-grid" | "split-panel" | "event-poster";
  font_family?: "system-ui" | "Georgia" | "Arial";
  title_scale?: number;
  body_scale?: number;
  text_align?: "left" | "center" | "right";
  title_offset_x?: number;
  title_offset_y?: number;
  body_offset_x?: number;
  body_offset_y?: number;
  cta_label: string; cta_url: string; media_url?: string; form_id: number | null;
}

export interface CampaignLinkStats {
  channel: string;
  token: string;
  visits: number;
  cta_clicks: number;
  form_views: number;
  form_starts: number;
  responses: number;
  leads: number;
}

export interface CampaignSocialMention {
  id: number;
  provider: string;
  kind: string;
  author_name: string | null;
  author_handle: string | null;
  content: string;
  url: string | null;
  rating: number | null;
  sentiment: string;
  status: string;
  published_at: string;
}

export interface CampaignSocialMetrics {
  likes?: number;
  comments?: number;
  shares?: number;
  impressions?: number;
}

export interface CampaignPublication {
  status: "pending" | "published" | "failed" | string;
  external_post_id: string | null;
  post_url: string | null;
  published_at: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  metrics: Partial<CampaignSocialMetrics> & Record<string, number | undefined>;
}

export interface CampaignSocialAccount extends SocialConnection {
  publication: CampaignPublication;
}

export interface CampaignSocialResults {
  total: number;
  new: number;
  positive: number;
  neutral: number;
  negative: number;
  by_provider: { provider: string; count: number }[];
  latest: CampaignSocialMention[];
  engagement: CampaignSocialMetrics;
}

export interface Campaign {
  id: number;
  brief: Brief;
  status: "scheduled" | "live" | "ended";
  materials: Record<string, string>;
  links: CampaignLinkStats[];
  social_accounts: CampaignSocialAccount[];
  social: CampaignSocialResults;
}

export interface GeneratedCopy {
  materials: Record<string, string>;
  source: string;
  provider: string;
  model: string;
}

export interface CampaignConcept {
  name: string;
  angle: string;
  headline: string;
  message: string;
  cta: string;
  visual_direction: string;
  tone: string;
  audience_angle: string;
}

export interface GeneratedConcepts {
  concepts: CampaignConcept[];
  provider: string;
  model: string;
}

export const generateCampaignConcepts = (data: Pick<Brief, "name" | "goal" | "message" | "audience">) =>
  request<GeneratedConcepts>("/campaigns/generate-concepts", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const listCampaigns = () => request<Campaign[]>("/campaigns");

export const createCampaign = (
  data: Brief & {
    channels: string[];
    connection_ids?: number[];
    materials?: Record<string, string>;
  },
) => request<Campaign>("/campaigns", { method: "POST", body: JSON.stringify(data) });

export const generateCampaignCopy = (data: Brief & { channels: string[] }) =>
  request<GeneratedCopy>("/campaigns/generate-copy", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const publishCampaign = (id: number, force = false) =>
  request<Campaign>(`/campaigns/${id}/publish${force ? "?force=true" : ""}`, {
    method: "POST",
  });

export const saveMaterial = (id: number, channel: string, text: string) =>
  request<Campaign>(`/campaigns/${id}/materials`, { method: "PUT", body: JSON.stringify({ [channel]: text }) });


export interface CampaignPublicationHistoryItem {
  id: number;
  campaign_id: number;
  connection_id: number;
  provider: string;
  account_name: string;
  account_handle: string | null;
  status: string;
  title: string;
  content: string;
  external_post_id: string | null;
  post_url: string | null;
  published_at: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  metrics: Partial<CampaignSocialMetrics> & Record<string, number | undefined>;
}

export interface CampaignPublicationPage {
  items: CampaignPublicationHistoryItem[];
  page: number;
  page_size: number;
  total: number;
  pages: number;
}

export const listCampaignPublications = (
  campaignId: number,
  params: { page?: number; page_size?: number; search?: string; provider?: string; status?: string } = {},
) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  return request<CampaignPublicationPage>(
    `/campaigns/${campaignId}/publications?${query.toString()}`,
  );
};

export const refreshCampaignPublication = (campaignId: number, publicationId: number) =>
  request<CampaignPublicationHistoryItem & { sync_result: { posts: number; updated: number; failed: number } }>(
    `/campaigns/${campaignId}/publications/${publicationId}/refresh`,
    { method: "POST" },
  );
