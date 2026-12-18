import { request } from "@/lib/auth";

export interface LeadWidgetSettings {
  headline: string;
  description: string;
  button_text: string;
  accent_color: string;
  position: "bottom-right" | "bottom-left";
}

export interface WebsiteWidget {
  id: number;
  property_id: number;
  name: string;
  widget_type: "lead_capture";
  settings: LeadWidgetSettings;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export const defaultLeadWidgetSettings: LeadWidgetSettings = {
  headline: "Let's talk",
  description: "Tell us a little about what you need and our team will get back to you.",
  button_text: "Send enquiry",
  accent_color: "#29483d",
  position: "bottom-right",
};

export function listWebsiteWidgets(websiteId: number) {
  return request<WebsiteWidget>("/websites/" + websiteId + "/widgets").then((data) => data as unknown as WebsiteWidget[]);
}

export function createWebsiteWidget(websiteId: number, name: string, settings: LeadWidgetSettings) {
  return request<WebsiteWidget>("/websites/" + websiteId + "/widgets", {
    method: "POST",
    body: JSON.stringify({ property_id: websiteId, name, widget_type: "lead_capture", settings }),
  });
}

export function updateWebsiteWidget(widgetId: number, changes: Partial<Pick<WebsiteWidget, "name" | "settings" | "is_active">>) {
  return request<WebsiteWidget>("/website-widgets/" + widgetId, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}
