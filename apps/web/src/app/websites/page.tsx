"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Globe2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Pencil,
  X,
} from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import {
  createWebsite,
  listWebsites,
  setWebsiteActive,
  updateWebsite,
  WebsiteProperty,
} from "@/lib/websites";

const field =
  "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/15";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--foreground)] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[var(--foreground)] disabled:opacity-50";
const secondary =
  "inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-xs font-medium hover:bg-[var(--subtle)]";

function installSnippet(key: string) {
  const trackerUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/voquora.js`
      : "/voquora.js";
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "";
  return `// Load this on your website so lead forms work even if analytics consent is declined.
// Set window.voquoraConsent = true only after your consent manager grants analytics consent.
var voquoraScript = document.createElement("script");
voquoraScript.async = true;
voquoraScript.src = "${trackerUrl}";
voquoraScript.dataset.key = "${key}";
voquoraScript.dataset.api = "${apiUrl}";
document.head.appendChild(voquoraScript);`;
}

function formatEventTime(value: string | null) {
  if (!value) return "never";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "unknown" : parsed.toLocaleString();
}

function developerEmailLink(website: WebsiteProperty) {
  const subject = encodeURIComponent(`Connect ${website.name} to Voquora`);
  const body = encodeURIComponent(
    `Please install the Voquora website script for ${website.domain}. It displays lead forms independently of analytics consent. Analytics tracking should only be enabled after the visitor grants analytics consent:\n\n${installSnippet(website.tracking_key)}\n\nPlease let me know once it is installed so I can check the analytics dashboard.`,
  );
  return `mailto:?subject=${subject}&body=${body}`;
}

function Websites() {
  const [websites, setWebsites] = useState<WebsiteProperty[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<WebsiteProperty | null>(null);
  const [editName, setEditName] = useState("");
  const [editDomain, setEditDomain] = useState("");

  async function refresh() {
    setError("");
    try {
      const rows = await listWebsites();
      setWebsites(rows);
      setSelected((current) => current ?? rows[0]?.id ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => refresh());
  }, []);

  const active = websites?.find((website) => website.id === selected) ?? null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const website = await createWebsite(name, domain);
      setWebsites((current) => [website, ...(current ?? [])]);
      setSelected(website.id);
      setName("");
      setDomain("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function openEdit(website: WebsiteProperty) {
    setEditing(website);
    setEditName(website.name);
    setEditDomain(website.domain);
    setError("");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError("");
    try {
      const updated = await updateWebsite(editing.id, editName, editDomain);
      setWebsites(
        (current) =>
          current?.map((item) =>
            item.id === updated.id
              ? {
                  ...updated,
                  events_count: item.events_count,
                  last_event_at: item.last_event_at,
                }
              : item,
          ) ?? [],
      );
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(website: WebsiteProperty) {
    try {
      const updated = await setWebsiteActive(website.id, !website.is_active);
      setWebsites(
        (current) =>
          current?.map((item) =>
            item.id === updated.id
              ? {
                  ...updated,
                  events_count: item.events_count,
                  last_event_at: item.last_event_at,
                }
              : item,
          ) ?? [],
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function copySnippet() {
    if (!active) return;
    await navigator.clipboard.writeText(installSnippet(active.tracking_key));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-semibold tracking-tight text-[34px] tracking-[-1px] text-[var(--foreground)]">
            Website analytics
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Connect your website to measure visits, campaign traffic and
            interactions with Voquora widgets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className={secondary}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="rounded-lg border border-[var(--border)] bg-white p-5">
          <div className="mb-4 flex items-center gap-2">
            <Globe2 size={18} className="text-[var(--foreground)]" />
            <h2 className="text-sm font-semibold">Connected websites</h2>
          </div>
          {websites === null ? (
            <p className="text-sm text-[var(--muted)]">Loading websites...</p>
          ) : websites.length === 0 ? (
            <p className="mb-4 text-sm text-[var(--muted)]">
              No websites connected yet. Add your first domain below.
            </p>
          ) : (
            <div className="mb-5 space-y-2">
              {websites.map((website) => (
                <div
                  key={website.id}
                  className={`flex items-center gap-2 rounded-xl border p-3 ${selected === website.id ? "border-[var(--foreground)] bg-[var(--subtle)]" : "border-[var(--border)]"}`}
                >
                  <button
                    type="button"
                    onClick={() => setSelected(website.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-sm font-medium">
                      {website.name}
                    </span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {website.domain}
                    </span>
                  </button>
                  <span
                    className={`rounded-full px-2 py-1 text-[10px] ${website.is_active ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}
                  >
                    {website.is_active ? "Active" : "Paused"}
                  </span>
                  <button
                    type="button"
                    title="Edit website"
                    onClick={() => openEdit(website)}
                    className="rounded-lg p-2 text-[var(--muted)] hover:bg-white"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    title={
                      website.is_active ? "Pause tracking" : "Resume tracking"
                    }
                    onClick={() => void toggle(website)}
                    className="rounded-lg p-2 text-[var(--muted)] hover:bg-white"
                  >
                    {website.is_active ? (
                      <Pause size={14} />
                    ) : (
                      <Play size={14} />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={submit}
            className="space-y-3 border-t border-[#eee] pt-4"
          >
            <h3 className="text-sm font-semibold">Add a website</h3>
            <label className="block text-xs font-medium text-[var(--foreground)]">
              Website name
              <input
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Main website"
                className={`${field} mt-1`}
              />
            </label>
            <label className="block text-xs font-medium text-[var(--foreground)]">
              Domain
              <input
                required
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="example.com"
                className={`${field} mt-1`}
              />
              <span className="mt-1 block text-[11px] font-normal text-[var(--muted)]">
                Enter the domain only, without https:// or a page path.
              </span>
            </label>
            <button disabled={saving} className={primary}>
              <Plus size={15} /> {saving ? "Connecting..." : "Connect website"}
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-[var(--border)] bg-white p-5">
          <h2 className="text-sm font-semibold">Install the tracking script</h2>
          {!active ? (
            <p className="mt-3 text-sm text-[var(--muted)]">
              Connect a website to get its installation instructions.
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Add this code to your website once. Lead forms can appear even
                when a visitor declines analytics cookies. Your consent manager
                should enable analytics only after permission is granted.
              </p>
              <div className="mt-4 overflow-hidden rounded-xl bg-[var(--foreground)]">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
                  <span className="text-[11px] text-white/60">
                    Website installation snippet
                  </span>
                  <button
                    type="button"
                    onClick={() => void copySnippet()}
                    className="inline-flex items-center gap-1.5 text-xs text-white hover:text-[var(--border)]"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="overflow-x-auto p-4 text-xs leading-6 text-[var(--border)]">
                  <code>{installSnippet(active.tracking_key)}</code>
                </pre>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <a
                  href={developerEmailLink(active)}
                  className="text-xs font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
                >
                  I don&apos;t manage my website — email these instructions to
                  my developer
                </a>
                <Link
                  href="/analytics"
                  className="text-xs font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
                >
                  View website performance
                </Link>
              </div>
              <div className="mt-4 rounded-xl bg-[var(--subtle)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs font-semibold">Tracking status</p>
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    className="text-[11px] font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
                  >
                    Check again
                  </button>
                </div>
                {!active.is_active ? (
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Tracking is paused. New events will be rejected.
                  </p>
                ) : active.events_count > 0 ? (
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Receiving real data: {active.events_count} event
                    {active.events_count === 1 ? "" : "s"} recorded. Last
                    event {formatEventTime(active.last_event_at)}.
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    No events received yet. Install the snippet, allow
                    analytics consent on your site, then open a page and check
                    again. Lead widgets still work without analytics consent.
                  </p>
                )}
                <p className="mt-3 text-[11px] text-[var(--muted)]">
                  Tracking key · {active.tracking_key}
                </p>
              </div>
            </>
          )}
        </section>
      </div>

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--foreground)]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditing(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-website-title"
            className="w-full max-w-lg rounded-t-2xl border border-[var(--border)] bg-white p-5 shadow-2xl sm:rounded-lg"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2
                  id="edit-website-title"
                  className="text-lg font-semibold text-[var(--foreground)]"
                >
                  Edit website
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Update the website name or domain. Your tracking key and
                  existing analytics will be preserved.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setEditing(null)}
                className="rounded-lg p-2 hover:bg-[var(--subtle)]"
              >
                <X size={17} />
              </button>
            </div>
            <form onSubmit={saveEdit} className="space-y-4">
              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                >
                  {error}
                </p>
              )}
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Website name
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className={`${field} mt-1`}
                />
              </label>
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Domain
                <input
                  required
                  value={editDomain}
                  onChange={(e) => setEditDomain(e.target.value)}
                  className={`${field} mt-1`}
                />
                <span className="mt-1 block text-[11px] font-normal text-[var(--muted)]">
                  Enter the domain only, without https:// or a page path.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className={secondary}
                >
                  Cancel
                </button>
                <button disabled={saving} className={primary}>
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <section className="rounded-lg border border-[var(--border)] bg-white p-5">
        <h2 className="text-sm font-semibold">What Voquora will measure</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            [
              "Website visits",
              "Page views, sessions, landing pages and referrers.",
            ],
            ["Campaign activity", "UTM source, medium, campaign and content."],
            ["Widget engagement", "Impressions, interactions and submissions."],
            [
              "Business outcomes",
              "Leads and conversion events recorded by your site.",
            ],
          ].map(([title, description]) => (
            <div key={title} className="rounded-xl bg-[var(--subtle)] p-4">
              <p className="text-sm font-semibold">{title}</p>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>
      <p className="text-xs leading-5 text-[var(--muted)]">
        Privacy note: the tracker loads on every page so lead forms keep
        working, but it does not start analytics (no session ID or page views)
        until the visitor grants analytics consent. Analytics events do not
        include names, email addresses or raw IP addresses. If someone submits
        a lead form, the details they enter are stored as a lead with separate
        permission to be contacted. Avoid putting personal data in page paths
        or UTM tags, and configure retention and consent requirements for the
        jurisdictions where your website operates.
      </p>
    </div>
  );
}

export default function WebsiteAnalyticsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Website analytics" />
          <Websites />
        </div>
      </main>
    </ProtectedRoute>
  );
}
