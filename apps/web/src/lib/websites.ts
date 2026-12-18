import { request } from "@/lib/auth";

export interface WebsiteProperty {
  id: number;
  name: string;
  domain: string;
  tracking_key: string;
  is_active: boolean;
  created_at: string;
  events_count: number;
  last_event_at: string | null;
}

export function listWebsites() {
  return request<WebsiteProperty[]>("/websites");
}

export function createWebsite(name: string, domain: string) {
  return request<WebsiteProperty>("/websites", {
    method: "POST",
    body: JSON.stringify({ name, domain }),
  });
}

export function setWebsiteActive(id: number, isActive: boolean) {
  return request<WebsiteProperty>(
    `/websites/${id}/status?is_active=${isActive}`,
    { method: "PATCH" },
  );
}

export function updateWebsite(id: number, name: string, domain: string) {
  return request<WebsiteProperty>(`/websites/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name, domain }),
  });
}
