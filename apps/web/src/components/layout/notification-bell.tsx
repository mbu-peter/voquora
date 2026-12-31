"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, LoaderCircle } from "lucide-react";

import {
  listNotifications, markAllNotificationsRead, markNotificationRead,
  type AppNotification,
} from "@/lib/notifications";

function when(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Just now" : parsed.toLocaleString();
}

export function NotificationBell() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await listNotifications();
      setItems(data.items);
      setUnread(data.unread_count);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load());
    const timer = window.setInterval(() => { void load(); }, 45000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent | KeyboardEvent) {
      const dismissed = event instanceof KeyboardEvent
        ? event.key === "Escape"
        : !wrapRef.current?.contains(event.target as Node);
      if (dismissed) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function readOne(item: AppNotification) {
    if (item.is_read) return;
    try {
      await markNotificationRead(item.id);
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, is_read: true } : row));
      setUnread((count) => Math.max(0, count - 1));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function readAll() {
    if (busy || unread === 0) return;
    setBusy(true);
    setError("");
    try {
      await markAllNotificationsRead();
      setItems((current) => current.map((row) => ({ ...row, is_read: true })));
      setUnread(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => { setOpen((current) => !current); if (!open) void load(); }}
        className="relative rounded-lg p-2 text-[var(--muted)] transition hover:bg-[var(--subtle)] hover:text-[var(--foreground)]"
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c7511f] px-1 text-[9px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-lg border border-[var(--border)] bg-white shadow-[0_18px_50px_rgba(31,45,36,0.16)]">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--subtle)] px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[var(--foreground)]">Notifications</p>
              <p className="text-[11px] text-[var(--muted)]">{unread ? `${unread} unread` : "You are all caught up"}</p>
            </div>
            <button
              type="button"
              disabled={busy || unread === 0}
              onClick={() => void readAll()}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-[var(--foreground)] hover:bg-[var(--subtle)] disabled:opacity-40"
            >
              {busy ? <LoaderCircle className="animate-spin" size={12} /> : <CheckCheck size={13} />} Mark all read
            </button>
          </div>
          {error && <p role="alert" className="border-b border-[#f4e4e0] bg-[var(--subtle)] px-4 py-2 text-[11px] leading-4 text-[#9d4638]">{error}</p>}
          {items.length === 0 ? (
            <div className="px-5 py-9 text-center">
              <Bell size={20} className="mx-auto text-[var(--muted)]" />
              <p className="mt-2 text-xs font-medium text-[var(--foreground)]">No notifications yet</p>
              <p className="mt-1 text-[11px] leading-4 text-[var(--muted)]">New leads, responses and negative mentions will appear here.</p>
            </div>
          ) : (
            <ul className="max-h-[390px] divide-y divide-[var(--subtle)] overflow-y-auto">
              {items.map((item) => (
                <li key={item.id} className={item.is_read ? "bg-white" : "bg-[var(--subtle)]"}>
                  <Link
                    href={item.link ?? "/"}
                    onClick={() => { void readOne(item); setOpen(false); }}
                    className="block px-4 py-3 transition hover:bg-[var(--subtle)]"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${item.is_read ? "bg-transparent" : "bg-[#c7511f]"}`} />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[var(--foreground)]">{item.title}</span>
                        {item.body && <span className="mt-0.5 line-clamp-2 block text-[11px] leading-4 text-[var(--muted)]">{item.body}</span>}
                        <span className="mt-1 block text-[10px] text-[var(--muted)]">{when(item.created_at)}</span>
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
