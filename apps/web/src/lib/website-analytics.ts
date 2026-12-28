import { request } from "@/lib/auth";

export interface WebsiteAnalytics {
  websites: number;
  period_days: number;
  events: number;
  sessions: number;
  page_views: number;
  leads: number;
  conversions: number;
  widget_interactions: number;
  lead_conversion_percent: number;
  bounce_rate: number;
  pages_per_session: number;
  devices: { device: string; sessions: number }[];
  countries: { country: string; sessions: number }[];
  cities: { city: string; sessions: number }[];
  lead_statuses: Record<string, number>;
  lead_sources: { source: string; leads: number }[];
  top_campaigns: { campaign: string; leads: number }[];
  top_pages: { page: string; views: number }[];
  sources: { source: string; visits: number }[];
  daily: { date: string; views: number; leads: number }[];
  recent_leads: Lead[];
}

export interface Lead {
  id: number;
  widget_id: number | null;
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  source_page: string | null;
  referrer: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  status: "new" | "contacted" | "qualified" | "converted" | "archived";
  created_at: string;
}

export function getWebsiteAnalytics(days = 30) {
  return request<WebsiteAnalytics>(`/website-analytics?days=${days}`);
}

export function getLeads(status?: string, { q = "", offset = 0, limit = 50 } = {}) {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit), ...(status ? { status } : {}), ...(q ? { q } : {}) });
  return request<Lead[]>(`/leads?${params}`);
}

export function getLeadCounts(q = "") {
  return request<Record<Lead["status"] | "waiting", number>>(`/leads/counts?${new URLSearchParams({ q })}`);
}

export function updateLeadStatus(id: number, status: Lead["status"]) {
  return request<Lead>(`/leads/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
