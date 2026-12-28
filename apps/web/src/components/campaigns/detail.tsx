"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, ChevronLeft, ChevronRight, Copy, ExternalLink, Link2, LoaderCircle, MessageSquare, PenLine, RefreshCw, Search, Send, Sparkles } from "lucide-react";

import { Mockup } from "@/components/campaigns/mockup";
import { Campaign, channels, generateCampaignCopy, listCampaignPublications, publishCampaign, refreshCampaignPublication, saveMaterial, type CampaignPublicationHistoryItem } from "@/lib/campaigns";

const statusNames = { live: "Running", scheduled: "Upcoming", ended: "Ended" };
const input = "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/15";
const button = "inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-xs font-medium hover:bg-[var(--subtle)] disabled:opacity-50";
const primary = "inline-flex items-center gap-2 rounded-lg bg-[var(--foreground)] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#000000] disabled:opacity-50";
const publishStyle: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-800",
  pending: "bg-amber-50 text-amber-800",
  failed: "bg-rose-50 text-rose-800",
};
const publishLabel: Record<string, string> = {
  published: "Published", pending: "Scheduled", failed: "Not sent",
};
const providerNames: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", x: "X", linkedin: "LinkedIn", google: "Google Business Profile",
};
const sentimentStyle: Record<string, string> = {
  positive: "bg-emerald-50 text-emerald-800", neutral: "bg-stone-100 text-stone-600", negative: "bg-rose-50 text-rose-800",
};

function PublicationList({ campaignId }: { campaignId: number }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState("");
  const [data, setData] = useState<{ items: CampaignPublicationHistoryItem[]; total: number; pages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      listCampaignPublications(campaignId, { page, page_size: 25, search, provider })
        .then((result) => { if (active) { setData(result); setError(""); } })
        .catch((e) => { if (active) setError((e as Error).message); })
        .finally(() => { if (active) setLoading(false); });
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [campaignId, page, search, provider]);

  async function refresh(item: CampaignPublicationHistoryItem) {
    setRefreshing(item.id);
    try {
      const updated = await refreshCampaignPublication(campaignId, item.id);
      setData((current) => current ? { ...current, items: current.items.map((row) => row.id === item.id ? updated : row) } : current);
      setError(updated.last_error ?? "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(null);
    }
  }

  const metricNames: Record<string, string> = { likes: "Likes", comments: "Comments", shares: "Shares", impressions: "Impressions" };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[180px] flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search post text or account..." className="w-full rounded-lg border border-[var(--border)] bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--foreground)]" />
        </label>
        <select value={provider} onChange={(e) => { setProvider(e.target.value); setPage(1); }} className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-xs">
          <option value="">All platforms</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="x">X</option><option value="linkedin">LinkedIn</option><option value="google">Google Business Profile</option>
        </select>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      {loading && !data && <p className="py-6 text-center text-xs text-[var(--muted)]">Loading published posts...</p>}
      {!loading && data?.items.length === 0 && <p className="py-6 text-center text-xs text-[var(--muted)]">No published posts match this search.</p>}
      <div className="divide-y divide-[var(--border)]">
        {data?.items.map((item) => {
          const isOpen = expanded === item.id;
          const metrics = Object.entries(item.metrics ?? {}).filter(([key, value]) => metricNames[key] && typeof value === "number");
          return (
            <article key={item.id} className="py-3 first:pt-1">
              <div className="flex items-start gap-3">
                <button type="button" onClick={() => setExpanded(isOpen ? null : item.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-xs font-semibold text-[var(--foreground)]">{item.title || "Untitled post"}</span>
                  <span className="mt-1 block truncate text-[10px] text-[var(--muted)]">{item.account_name} · {providerNames[item.provider] ?? item.provider} · {item.published_at ? new Date(item.published_at).toLocaleString() : "Publication date unavailable"}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
                    {metrics.length ? metrics.map(([key, value]) => <span key={key}>{metricNames[key]} <strong className="text-[var(--foreground)]">{Number(value).toLocaleString()}</strong></span>) : <span className="text-[var(--muted)]">{item.last_synced_at ? "No metrics returned by platform" : "Awaiting first sync"}</span>}
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => void refresh(item)} disabled={refreshing === item.id} title="Refresh this post's statistics" className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--subtle)] disabled:opacity-50"><RefreshCw size={13} className={refreshing === item.id ? "animate-spin" : ""} /></button>
                  {item.post_url && <a href={item.post_url} target="_blank" rel="noreferrer" title="Open original post" className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--subtle)]"><ExternalLink size={13} /></a>}
                </div>
              </div>
              {isOpen && <div className="mt-3 space-y-2 rounded-lg bg-[var(--subtle)] p-3">
                <p className="whitespace-pre-wrap break-words text-xs leading-5 text-[var(--foreground)]">{item.content}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[var(--muted)]"><span>Post ID: {item.external_post_id ?? "Unavailable"}</span><span>Last synced: {item.last_synced_at ? new Date(item.last_synced_at).toLocaleString() : "Not synced yet"}</span></div>
                {item.last_error && <p className="text-[11px] text-rose-700">{item.last_error}</p>}
                <p className="text-[10px] text-[var(--muted)]">Only metrics returned by the platform are shown. Missing metrics are not treated as zero.</p>
              </div>}
            </article>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
        <span className="text-[10px] text-[var(--muted)]">{data?.total ? `Showing ${(page - 1) * 25 + 1}–${Math.min(page * 25, data.total)} of ${data.total}` : "0 posts"}{loading ? " · Updating" : ""}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} className="rounded-md border border-[var(--border)] p-1.5 disabled:opacity-40"><ChevronLeft size={14} /></button>
          <span className="px-2 text-[10px] text-[var(--muted)]">{page} / {Math.max(1, data?.pages ?? 1)}</span>
          <button type="button" onClick={() => setPage((value) => Math.min(data?.pages ?? 1, value + 1))} disabled={loading || page >= (data?.pages ?? 1)} className="rounded-md border border-[var(--border)] p-1.5 disabled:opacity-40"><ChevronRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}

export function CampaignDetail({ campaign, by, onSaved, onBack }: { campaign: Campaign; by: string; onSaved: (c: Campaign) => void; onBack: () => void }) {
  const [tab, setTab] = useState<"content" | "results" | "posts">("content");
  const [channel, setChannel] = useState(campaign.links[0].channel);
  const [drafts, setDrafts] = useState(campaign.materials);
  const [notice, setNotice] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const link = campaign.links.find((l) => l.channel === channel)!;
  const url = `${window.location.origin}/c/${link.token}`;
  const text = drafts[channel].replaceAll("{link}", url);
  const enc = encodeURIComponent;
  const share: Record<string, string> = {
    whatsapp: `https://wa.me/?text=${enc(text)}`,
    email: `mailto:?subject=${enc(campaign.brief.name)}&body=${enc(text.replace(/^Subject:.*\n+/, ""))}`,
    sms: `sms:?body=${enc(text)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
    x: `https://twitter.com/intent/tweet?text=${enc(text)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
  };
  const published = campaign.social_accounts.length > 0 && campaign.social_accounts.every((item) => item.publication.status === "published");
  const engagement = campaign.social.engagement ?? {};
  const engagementLabels: Record<string, string> = { likes: "Likes", comments: "Comments", shares: "Shares", impressions: "Impressions" };
  const engagementMetrics = Object.entries(engagement).filter(
    (entry): entry is [string, number] => typeof entry[1] === "number",
  );

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("Copied.");
    } catch {
      setNotice(value);
    }
  }

  async function save() {
    try {
      onSaved(await saveMaterial(campaign.id, channel, drafts[channel]));
      setNotice("Saved.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function regenerate() {
    setRegenerating(true);
    setNotice("");
    try {
      const result = await generateCampaignCopy({ ...campaign.brief, channels: [channel] });
      const next = result.materials[channel];
      if (next) {
        setDrafts((current) => ({ ...current, [channel]: next }));
        setNotice("AI draft ready. Review it, then Save to keep it.");
      }
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRegenerating(false);
    }
  }

  async function sendToChannels(force: boolean) {
    setPublishing(true);
    setNotice("");
    try {
      const updated = await publishCampaign(campaign.id, force);
      onSaved(updated);
      const failed = updated.social_accounts.filter((item) => item.publication.status === "failed").length;
      setNotice(
        failed > 0
          ? `${failed} channel${failed === 1 ? "" : "s"} could not be sent. Check the message under Connected channels.`
          : "Campaign sent to your connected channels.",
      );
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  const unsaved = drafts[channel] !== campaign.materials[channel];
  const total = (key: "visits" | "cta_clicks" | "form_views" | "form_starts" | "responses" | "leads") => campaign.links.reduce((n, l) => n + l[key], 0);
  const columns = [["visits", "Visits"], ["cta_clicks", "Button clicks"], ["form_views", "Form views"], ["form_starts", "Form starts"], ["responses", "Responses"], ["leads", "Leads"]] as const;
  const accounts = campaign.social_accounts;
  const dates = [campaign.brief.starts, campaign.brief.ends].filter(Boolean).join(" to ");

  return (
    <div>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" onClick={onBack} className={button} aria-label="All campaigns" title="All campaigns"><ArrowLeft size={14} /></button>
        <span className="h-9 w-1.5 rounded-full" style={{ background: campaign.brief.color }} />
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-lg font-semibold">{campaign.brief.name}</h1>
          <p className="text-xs text-muted">{campaign.brief.goal} · <span className={campaign.status === "live" ? "font-semibold text-emerald-700" : ""}>{statusNames[campaign.status]}</span>{dates ? ` · ${dates}` : ""}</p>
        </div>
        {accounts.length > 0 && (
          <button type="button" disabled={publishing} className={primary} onClick={() => { if (!published || window.confirm("This campaign was already sent. Post it again to your connected accounts?")) void sendToChannels(published); }}>
            {publishing ? <LoaderCircle className="animate-spin" size={14} /> : <Send size={14} />}{publishing ? "Sending..." : published ? "Publish again" : "Send to accounts"}
          </button>
        )}
      </header>
      <nav className="flex gap-5 border-b border-line px-4 text-sm">
        {([["content", "Content", PenLine], ["results", "Results", BarChart3], ["posts", "Posts & comments", MessageSquare]] as const).map(([key, name, Icon]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)} className="-mb-px flex items-center gap-1.5 border-b-2 border-transparent py-3 text-muted aria-[current=page]:border-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground"><Icon size={14} />{name}</button>
        ))}
      </nav>
      {notice && <p role="status" className="bg-blue-50 px-4 py-2 text-sm break-all text-blue-900">{notice}</p>}

      {tab === "content" && (
        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)_minmax(0,420px)]">
          <ul aria-label="Channels" className="flex min-w-0 gap-1 overflow-x-auto border-b border-line p-2 lg:flex-col lg:border-r lg:border-b-0">
            {campaign.links.map((l) => (
              <li key={l.channel} className="shrink-0">
                <button type="button" aria-current={l.channel === channel} onClick={() => { setChannel(l.channel); setNotice(""); }} className="w-full rounded-md px-3 py-2 text-left hover:bg-subtle aria-[current=true]:bg-blue-50">
                  <span className="flex items-center gap-2 text-sm font-medium">{channels[l.channel]}{drafts[l.channel] !== campaign.materials[l.channel] && <span className="h-2 w-2 rounded-full bg-amber-500" title="Unsaved changes" />}</span>
                  <span className="block text-xs text-muted">{l.visits.toLocaleString()} visits</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 space-y-3 p-4">
            <textarea aria-label={`${channels[channel]} content`} rows={12} maxLength={3000} value={drafts[channel]} onChange={(e) => setDrafts({ ...drafts, [channel]: e.target.value })} className={input} />
            <p className="flex justify-between gap-3 text-xs text-muted"><span>{"{link}"} becomes this channel’s tracked link.</span><span>{drafts[channel].length} / 3000</span></p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={save} disabled={!unsaved} className={primary}>{unsaved ? "Save changes" : "Saved"}</button>
              <button type="button" onClick={() => void regenerate()} disabled={regenerating} className={button}>{regenerating ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}{regenerating ? "Writing..." : "Rewrite with AI"}</button>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              <button type="button" onClick={() => copy(text)} className={button}><Copy size={14} />Copy text</button>
              <button type="button" onClick={() => copy(url)} className={button}><Link2 size={14} />Copy link</button>
              {share[channel] && <a href={share[channel]} target="_blank" rel="noreferrer" className={button}><Send size={14} />Share</a>}
              <a href={url} target="_blank" rel="noreferrer" className={button}><ExternalLink size={14} />Landing page</a>
            </div>
          </div>
          <div className="min-w-0 overflow-x-auto border-t border-line bg-subtle p-4 lg:border-t-0 lg:border-l">
            <p className="mb-3 text-xs font-medium text-muted">Preview</p>
            <Mockup channel={channel} brief={campaign.brief} text={text} poster={drafts.poster ?? ""} link={url} by={by} />
          </div>
        </div>
      )}

      {tab === "results" && (
        <div className="space-y-6 p-4">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 xl:grid-cols-6">
            {columns.map(([key, name]) => <div key={key} className="bg-white px-4 py-3"><dt className="text-xs text-muted">{name}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{total(key).toLocaleString()}</dd></div>)}
          </dl>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[640px] text-right text-sm tabular-nums">
              <thead className="border-b border-line text-xs text-muted"><tr><th className="px-4 py-2 text-left font-medium">Channel</th>{columns.map(([key, name]) => <th key={key} className="px-4 py-2 font-medium">{name}</th>)}</tr></thead>
              <tbody>
                {[...campaign.links].sort((x, y) => y.visits - x.visits).map((l) => (
                  <tr key={l.channel} className="border-b border-line last:border-0 hover:bg-subtle">
                    <td className="relative px-4 py-2.5 text-left font-medium">{channels[l.channel]}<span className="absolute bottom-0 left-4 h-0.5" style={{ width: `${(70 * l.visits) / Math.max(1, ...campaign.links.map((x) => x.visits))}%`, background: campaign.brief.color }} /></td>
                    {columns.map(([key]) => <td key={key} className="px-4">{l[key].toLocaleString()}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">Counted from visits to each channel’s tracked link.</p>
          {engagementMetrics.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold">Engagement on your posts</h2>
              <dl className="mt-2 flex flex-wrap gap-6">{engagementMetrics.map(([key, value]) => <div key={key}><dd className="text-xl font-semibold tabular-nums">{value.toLocaleString()}</dd><dt className="text-xs text-muted">{engagementLabels[key] ?? key}</dt></div>)}</dl>
              <p className="mt-2 text-xs text-muted">Latest post per account. Platforms count these differently.</p>
            </div>
          )}
        </div>
      )}

      {tab === "posts" && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-4 xl:grid-cols-2">
          <section>
            <h2 className="mb-2 text-sm font-semibold">Your posts</h2>
            {accounts.length === 0 ? <p className="text-sm text-muted">No accounts were selected for this campaign. Share the content from the Content tab.</p> : (
              <>
                <ul className="mb-3 flex flex-wrap gap-2">{accounts.map((a) => <li key={a.id} title={a.publication.last_error ?? ""} className={`rounded-full px-2.5 py-1 text-xs ${publishStyle[a.publication.status] ?? "bg-subtle"}`}>{a.name}: {publishLabel[a.publication.status] ?? a.publication.status}</li>)}</ul>
                {accounts.filter((a) => a.publication.last_error).map((a) => <p key={a.id} className="mb-2 text-xs text-rose-700">{a.name}: {a.publication.last_error}</p>)}
                <PublicationList campaignId={campaign.id} />
              </>
            )}
          </section>
          <section>
            <h2 className="text-sm font-semibold">What people said</h2>
            <p className="mb-3 text-xs text-muted">{campaign.social.total} mentions: {campaign.social.positive} positive, {campaign.social.neutral} neutral, {campaign.social.negative} negative</p>
            {campaign.social.latest.length === 0 ? <p className="text-sm text-muted">No comments or reviews yet.</p> : (
              <ul className="space-y-2">
                {campaign.social.latest.map((item) => (
                  <li key={item.id} className="rounded-lg border border-line p-3">
                    <p className="flex justify-between gap-2 text-sm"><b className="truncate">{item.author_name ?? item.author_handle ?? "Customer"} <span className="font-normal text-muted">{providerNames[item.provider] ?? item.provider}</span></b><span className={`shrink-0 rounded-full px-2 py-0.5 text-xs capitalize ${sentimentStyle[item.sentiment] ?? "bg-subtle"}`}>{item.sentiment}</span></p>
                    <p className="mt-1 text-sm leading-6 break-words">{item.content}</p>
                    {item.url && <a href={item.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-link">Open post<ExternalLink size={11} /></a>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
