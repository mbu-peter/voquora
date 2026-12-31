import { request } from "@/lib/auth";

export interface Site {
  id: number;
  name: string;
  domain: string;
  tracking_key: string;
  is_active: boolean;
  events_count: number;
  last_event_at: string | null;
  last_seen_at: string | null;
  blocked_host: string | null;
}
export interface FormSettings { headline: string; description: string; button_text: string; launcher_text: string; accent_color: string; position: "bottom-right" | "bottom-left" }
export interface LeadForm { id: number; property_id: number; name: string; settings: FormSettings; is_active: boolean }

const body = (method: string, data: unknown) => ({ method, body: JSON.stringify(data) });
export const listSites = () => request<Site[]>("/websites");
export const addSite = (name: string, domain: string) => request<Site>("/websites", body("POST", { name, domain }));
export const setSiteActive = (id: number, is_active: boolean) => request<Site>(`/websites/${id}/status?is_active=${is_active}`, body("PATCH", { is_active }));
export const listLeadForms = (site: number) => request<LeadForm[]>(`/websites/${site}/widgets`);
export const createLeadForm = (site: number, name: string, settings: FormSettings) => request<LeadForm>(`/websites/${site}/widgets`, body("POST", { property_id: site, name, settings }));
export const updateLeadForm = (id: number, data: Partial<Pick<LeadForm, "name" | "settings" | "is_active">>) => request<LeadForm>(`/website-widgets/${id}`, body("PATCH", data));

export const installed = (site: Site) => Boolean(site.last_seen_at || site.events_count);
