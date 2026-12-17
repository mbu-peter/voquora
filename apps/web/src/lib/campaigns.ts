import { request } from "@/lib/auth";

export const goals = ["Product launch", "Event", "Offer", "Occasion", "Feedback drive"];
export const channels: Record<string, string> = {
  whatsapp: "WhatsApp", email: "Email", sms: "SMS", facebook: "Facebook",
  x: "X", linkedin: "LinkedIn", instagram: "Instagram", poster: "Poster & QR",
};

export interface Brief {
  name: string; goal: string; message: string; audience: string;
  starts: string | null; ends: string | null; color: string;
  style?: "editorial" | "bold" | "quote";
  cta_label: string; cta_url: string; form_id: number | null;
}

export interface Campaign {
  id: number;
  brief: Brief;
  status: "scheduled" | "live" | "ended";
  materials: Record<string, string>;
  links: { metrics: Record<string, number>; channel: string; token: string; visits: number; responses: number }[];
}

export const saveMetrics = (id: number, channel: string, data: Record<string, number>) =>
  request<Campaign>(`/campaigns/${id}/channels/${channel}/metrics`, { method: "PUT", body: JSON.stringify(data) });

export const listCampaigns = () => request<Campaign[]>("/campaigns");

export const createCampaign = (data: Brief & { channels: string[] }) =>
  request<Campaign>("/campaigns", { method: "POST", body: JSON.stringify(data) });

export const saveMaterial = (id: number, channel: string, text: string) =>
  request<Campaign>(`/campaigns/${id}/materials`, { method: "PUT", body: JSON.stringify({ [channel]: text }) });
