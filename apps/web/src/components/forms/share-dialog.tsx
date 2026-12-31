"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  LoaderCircle,
  Send,
  X,
} from "lucide-react";

import { emailFormInvitations, Form, FormShareResult, shareForm } from "@/lib/forms";
import type { SocialConnection } from "@/lib/reputation";

const providerNames: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X",
  linkedin: "LinkedIn",
  google: "Google Business Profile",
};

type LinkPlatformKey =
  | "whatsapp"
  | "sms"
  | "facebook"
  | "x"
  | "linkedin"
  | "copy";

const linkPlatforms: { key: LinkPlatformKey; label: string }[] = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "sms", label: "SMS" },
  { key: "facebook", label: "Facebook" },
  { key: "x", label: "X" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "copy", label: "Copy link" },
];

const linkButton = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-xs font-medium hover:bg-[var(--subtle)]";
const checkboxTile = "flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] p-3 text-xs transition hover:border-[var(--foreground)] has-checked:border-[var(--foreground)] has-checked:bg-[var(--subtle)] has-focus-visible:ring-2 has-focus-visible:ring-[var(--foreground)]/40";
const shareBadge: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-800",
  failed: "bg-rose-50 text-rose-800",
  pending: "bg-amber-50 text-amber-800",
};

export function ShareFormDialog({
  form,
  connections,
  onClose,
  onUpdated,
}: {
  form: Form;
  connections: SocialConnection[];
  onClose: () => void;
  onUpdated: (form: Form) => void;
}) {
  const [mode, setMode] = useState<"all" | "selected">("all");
  const [message, setMessage] = useState(form.description?.trim() || form.title);
  const [chosenConnections, setChosenConnections] = useState<number[]>([]);
  const [chosenLinks, setChosenLinks] = useState<LinkPlatformKey[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sharedNow, setSharedNow] = useState(false);
  const [emailRecipients, setEmailRecipients] = useState("");
  const [emailPermission, setEmailPermission] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);

  const link = `${window.location.origin}/f/${form.public_token}`;
  const fullText = message.trim().includes(link)
    ? message.trim()
    : `${message.trim() || form.title}\n\n${link}`;
  const availableConnections = connections.filter(
    (connection) => connection.is_active && !connection.needs_reconnect,
  );
  const connectedProviders = new Set(
    availableConnections.map((connection) => connection.provider),
  );
  const availableLinkPlatforms = linkPlatforms.filter((platform) => {
    if (
      platform.key === "facebook" ||
      platform.key === "x" ||
      platform.key === "linkedin"
    ) {
      return !connectedProviders.has(platform.key);
    }
    return true;
  });

  const selectedConnections =
    mode === "all"
      ? availableConnections.map((connection) => connection.id)
      : chosenConnections.filter((id) =>
          availableConnections.some((connection) => connection.id === id),
        );
  const selectedLinks =
    mode === "all"
      ? availableLinkPlatforms.map((platform) => platform.key)
      : chosenLinks.filter((key) =>
          availableLinkPlatforms.some((platform) => platform.key === key),
        );

  const shareByConnection = useMemo(() => {
    const map = new Map<number, FormShareResult>();
    for (const share of form.shares ?? []) map.set(share.connection_id, share);
    return map;
  }, [form.shares]);

  function switchMode(next: "all" | "selected") {
    setMode(next);
    if (next === "all") {
      setChosenConnections(availableConnections.map((connection) => connection.id));
      setChosenLinks(availableLinkPlatforms.map((platform) => platform.key));
    } else if (chosenConnections.length === 0 && chosenLinks.length === 0) {
      setChosenConnections(availableConnections.map((connection) => connection.id));
      setChosenLinks(availableLinkPlatforms.map((platform) => platform.key));
    }
    setNotice("");
    setSharedNow(false);
  }

  function toggleConnection(id: number) {
    if (mode === "all") switchMode("selected");
    setChosenConnections((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function toggleLink(key: LinkPlatformKey) {
    if (mode === "all") switchMode("selected");
    setChosenLinks((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  }

  function shareUrl(key: Exclude<LinkPlatformKey, "copy">) {
    const enc = encodeURIComponent;
    if (key === "whatsapp") return `https://wa.me/?text=${enc(fullText)}`;
    if (key === "sms") return `sms:?body=${enc(fullText)}`;
    if (key === "facebook") {
      return `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`;
    }
    if (key === "x") {
      return `https://twitter.com/intent/tweet?text=${enc(fullText)}`;
    }
    return `https://www.linkedin.com/sharing/share-offsite/?url=${enc(link)}`;
  }

  async function sendEmailInvitations() {
    const recipients = [...new Set(emailRecipients.split(/[\s,;]+/).map((value) => value.trim().toLowerCase()).filter(Boolean))];
    if (!recipients.length) {
      setError("Enter at least one email address.");
      return;
    }
    if (recipients.some((recipient) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))) {
      setError("Check the email addresses and try again.");
      return;
    }
    if (recipients.length > 25) {
      setError("Send invitations to 25 people or fewer at a time.");
      return;
    }
    if (!emailPermission) {
      setError("Confirm that these people agreed to receive this form invitation.");
      return;
    }
    setEmailSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await emailFormInvitations(form.id, {
        recipients,
        message: message.trim() || form.title,
        confirms_permission: true,
      });
      setNotice(`Invitation${result.queued === 1 ? "" : "s"} queued for ${result.queued} recipient${result.queued === 1 ? "" : "s"}.`);
      setSharedNow(true);
      setEmailRecipients("");
      setEmailPermission(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEmailSaving(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied.");
    } catch {
      setNotice(link);
    }
  }

  async function publishToConnections() {
    if (mode === "selected" && selectedConnections.length === 0) {
      setError("Choose at least one connected account or use the share links below.");
      return;
    }
    if (selectedConnections.length === 0) {
      setError("No connected accounts are available. Use the share links below or connect an account.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await shareForm(form.id, {
        connection_ids: selectedConnections,
        message: message.trim() || undefined,
      });
      onUpdated(updated);
      setSharedNow(true);
      const failed = updated.share_summary?.failed ?? 0;
      const published = updated.share_summary?.published ?? 0;
      setNotice(
        failed > 0
          ? `${published} shared, ${failed} could not be sent. Check the message under the account.`
          : `Shared to ${published} connected account${published === 1 ? "" : "s"}.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-label={`Share ${form.title}`}>
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-semibold tracking-tight text-xl text-[var(--foreground)]">Share {form.title}</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">Post directly through connected accounts, or share the form link on other platforms.</p>
          </div>
          <button type="button" aria-label="Close share dialog" onClick={onClose} className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--subtle)]">
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Form link</p>
                <p className="mt-0.5 truncate text-xs text-[var(--foreground)]">{link}</p>
              </div>
              <button type="button" onClick={() => void copyLink()} className={linkButton}>
                <Copy size={13} /> Copy link
              </button>
            </div>
            <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              Message
              <textarea
                rows={2}
                maxLength={1000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Write a short invitation..."
                className="mt-1.5 w-full resize-none rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-[var(--foreground)] outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/15"
              />
            </label>
          </div>

          <section className="space-y-3 rounded-xl border border-[var(--border)] p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Send form invitations by email</p>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{form.status === "published" ? "Voquora sends the invitation. Enter up to 25 addresses, separated by commas or new lines. Addresses from form responses are not added automatically." : "Publish this form before sending email invitations."}</p>
            </div>
            {form.status === "published" && <>
            <label className="block text-[11px] font-semibold text-[var(--muted)]">Recipients
              <textarea rows={2} value={emailRecipients} onChange={(event) => setEmailRecipients(event.target.value)} placeholder="name@example.com, another@example.com" className="mt-1.5 w-full resize-y rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-normal text-[var(--foreground)] outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/15" />
            </label>
            <label className="flex items-start gap-2 text-xs leading-5 text-[var(--foreground)]">
              <input type="checkbox" checked={emailPermission} onChange={(event) => setEmailPermission(event.target.checked)} className="mt-1" />
              <span>I have permission to send these people this form invitation.</span>
            </label>
            <button type="button" onClick={() => void sendEmailInvitations()} disabled={emailSaving} className="inline-flex items-center gap-2 rounded-lg bg-[var(--foreground)] px-3 py-2 text-xs font-medium text-white disabled:opacity-50">
              {emailSaving ? <LoaderCircle size={13} className="animate-spin" /> : <Send size={13} />}
              {emailSaving ? "Queueing..." : "Send invitations"}
            </button>
            </>}
          </section>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Who should receive it?</p>
              <div className="inline-flex rounded-full bg-[var(--subtle)] p-1 text-xs">
                {(["all", "selected"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => switchMode(value)}
                    className="rounded-full px-3 py-1 font-medium text-[var(--muted)] transition aria-pressed:bg-white aria-pressed:text-[var(--foreground)] aria-pressed:shadow-sm"
                  >
                    {value === "all" ? "All platforms" : "Selected platforms"}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs leading-5 text-[var(--muted)]">
              {mode === "all"
                ? "Every available connected account and share platform is selected."
                : "Choose only the platforms you want to use."}
            </p>
          </div>

          <section className="space-y-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Connected accounts</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">Voquora posts the form link directly to these accounts.</p>
            </div>
            {connections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--subtle)] p-4 text-xs leading-5 text-[var(--muted)]">
                No social accounts connected yet.{" "}
                <Link href="/reputation" className="font-semibold text-[var(--foreground)] underline">
                  Connect your socials
                </Link>{" "}
                to share forms directly. You can still use the share links below.
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {connections.map((connection) => {
                  const available = connection.is_active && !connection.needs_reconnect;
                  const checked =
                    mode === "all"
                      ? available
                      : selectedConnections.includes(connection.id);
                  const previous = shareByConnection.get(connection.id);
                  return (
                    <label
                      key={connection.id}
                      className={`${checkboxTile} ${available ? "" : "cursor-not-allowed opacity-60"}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        disabled={!available}
                        checked={checked}
                        onChange={() => toggleConnection(connection.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-[var(--foreground)]">{connection.name}</span>
                            <span className="mt-0.5 block truncate text-[11px] font-normal text-[var(--muted)]">
                              {providerNames[connection.provider] ?? connection.provider}
                              {connection.handle ? ` · ${connection.handle}` : ""}
                              {available ? "" : " · reconnect needed"}
                            </span>
                          </span>
                          {previous && (
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${shareBadge[previous.status] ?? "bg-stone-100 text-stone-600"}`}>
                              {previous.status === "published" ? "Shared" : previous.status === "failed" ? "Not sent" : previous.status}
                            </span>
                          )}
                        </span>
                        {previous?.post_url && (
                          <a
                            href={previous.post_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(event) => event.stopPropagation()}
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--foreground)] hover:underline"
                          >
                            View post <ExternalLink size={10} />
                          </a>
                        )}
                        {previous?.last_error && (
                          <span role="alert" className="mt-1.5 flex items-start gap-1 text-[11px] leading-4 text-rose-700">
                            <AlertTriangle size={11} className="mt-0.5 shrink-0" /> {previous.last_error}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Share on other platforms</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">Opens the selected app or copies the wording and form link.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {availableLinkPlatforms.map((platform) => {
                const checked =
                  mode === "all" ? true : chosenLinks.includes(platform.key);
                return (
                  <label key={platform.key} className={checkboxTile}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleLink(platform.key)}
                    />
                    <span className="text-sm font-semibold text-[var(--foreground)]">{platform.label}</span>
                  </label>
                );
              })}
            </div>
            {selectedLinks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {availableLinkPlatforms
                  .filter((platform) => selectedLinks.includes(platform.key))
                  .map((platform) =>
                    platform.key === "copy" ? (
                      <button key={platform.key} type="button" onClick={() => void copyLink()} className={linkButton}>
                        <Copy size={13} /> Copy link
                      </button>
                    ) : (
                      <a
                        key={platform.key}
                        href={shareUrl(platform.key)}
                        target="_blank"
                        rel="noreferrer"
                        className={linkButton}
                      >
                        <Send size={13} /> {platform.label}
                      </a>
                    ),
                  )}
              </div>
            )}
          </section>

          {notice && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-[var(--subtle)] px-3 py-2.5 text-xs text-[var(--foreground)]">
              {sharedNow ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <Check size={14} className="mt-0.5 shrink-0" />}
              <span className="break-all">{notice}</span>
            </p>
          )}
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--subtle)] px-5 py-4">
          <p className="text-[11px] text-[var(--muted)]">
            {selectedConnections.length > 0
              ? `${selectedConnections.length} connected account${selectedConnections.length === 1 ? "" : "s"} selected`
              : "No connected accounts selected"}
            {selectedLinks.length > 0 ? ` · ${selectedLinks.length} share link${selectedLinks.length === 1 ? "" : "s"}` : ""}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-[var(--border)] px-4 py-2.5 text-xs font-medium hover:bg-white">
              Close
            </button>
            <button
              type="button"
              onClick={() => void publishToConnections()}
              disabled={saving || selectedConnections.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--foreground)] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[var(--foreground)] disabled:opacity-50"
            >
              {saving ? <LoaderCircle className="animate-spin" size={14} /> : <Send size={14} />}
              {saving ? "Sharing..." : "Share to connected accounts"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
