import { request } from "@/lib/auth";

export interface AppNotification {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationList {
  items: AppNotification[];
  unread_count: number;
}

export function listNotifications() {
  return request<NotificationList>("/notifications?limit=30");
}

export function markNotificationRead(id: number) {
  return request<AppNotification>(`/notifications/${id}/read`, { method: "POST" });
}

export function markAllNotificationsRead() {
  return request<{ updated: number }>("/notifications/read-all", { method: "POST" });
}
