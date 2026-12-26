"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, BarChart3, ChevronLeft, ChevronRight, Copy, ExternalLink, LoaderCircle, Megaphone, Plus, RefreshCw, Search, Send, Sparkles } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { CreateCampaign } from "@/components/campaigns/create";
import { Mockup } from "@/components/campaigns/mockup";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Campaign, channels, generateCampaignCopy, listCampaigns, listCampaignPublications, publishCampaign, refreshCampaignPublication, saveMaterial, type CampaignPublicationHistoryItem } from "@/lib/campaigns";
import { getWorkspace } from "@/lib/auth";
import { Form, listForms } from "@/lib/forms";
import { listConnections, type SocialConnection } from "@/lib/reputation";

const input = "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const card = "rounded-2xl border border-[#e5e6df] bg-white p-5";
const button = "inline-flex items-center gap-2 rounded-lg border border-[#d9dbd3] bg-white px-3 py-2 text-xs font-medium hover:bg-[#faf9f6] disabled:opacity-50";
const primary = "inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31] disabled:opacity-50";
const badge = { live: "bg-emerald-50 text-emerald-800", scheduled: "bg-amber-50 text-amber-800", ended: "bg-stone-100 text-stone-600" };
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
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8a8f89]" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search post text or account..." className="w-full rounded-lg border border-[#d9dbd3] bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-[#29483d]" />
        </label>
        <select value={provider} onChange={(e) => { setProvider(e.target.value); setPage(1); }} className="rounded-lg border border-[#d9dbd3] bg-white px-3 py-2 text-xs">
          <option value="">All platforms</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="x">X</option><option value="linkedin">LinkedIn</option><option value="google">Google Business Profile</option>
        </select>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      {loading && !data && <p className="py-6 text-center text-xs text-[#8a8f89]">Loading published posts...</p>}
      {!loading && data?.items.length === 0 && <p className="py-6 text-center text-xs text-[#8a8f89]">No published posts match this search.</p>}
      <div className="divide-y divide-[#edf0e9]">
        {data?.items.map((item) => {
          const isOpen = expanded === item.id;
          const metrics = Object.entries(item.metrics ?? {}).filter(([key, value]) => metricNames[key] && typeof value === "number");
          return (
            <article key={item.id} className="py-3 first:pt-1">
              <div className="flex items-start gap-3">
                <button type="button" onClick={() => setExpanded(isOpen ? null : item.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-xs font-semibold text-[#344239]">{item.title || "Untitled post"}</span>
                  <span className="mt-1 block truncate text-[10px] text-[#8a8f89]">{item.account_name} · {providerNames[item.provider] ?? item.provider} · {item.published_at ? new Date(item.published_at).toLocaleString() : "Publication date unavailable"}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#59645b]">
                    {metrics.length ? metrics.map(([key, value]) => <span key={key}>{metricNames[key]} <strong className="text-[#26352b]">{Number(value).toLocaleString()}</strong></span>) : <span className="text-[#8a8f89]">{item.last_synced_at ? "No metrics returned by platform" : "Awaiting first sync"}</span>}
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => void refresh(item)} disabled={refreshing === item.id} title="Refresh this post's statistics" className="rounded-md p-2 text-[#657268] hover:bg-[#f1f3ee] disabled:opacity-50"><RefreshCw size={13} className={refreshing === item.id ? "animate-spin" : ""} /></button>
                  {item.post_url && <a href={item.post_url} target="_blank" rel="noreferrer" title="Open original post" className="rounded-md p-2 text-[#657268] hover:bg-[#f1f3ee]"><ExternalLink size={13} /></a>}
                </div>
              </div>
              {isOpen && <div className="mt-3 space-y-2 rounded-lg bg-[#f7f8f4] p-3">
                <p className="whitespace-pre-wrap break-words text-xs leading-5 text-[#4f5a51]">{item.content}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#7c857c]"><span>Post ID: {item.external_post_id ?? "Unavailable"}</span><span>Last synced: {item.last_synced_at ? new Date(item.last_synced_at).toLocaleString() : "Not synced yet"}</span></div>
                {item.last_error && <p className="text-[11px] text-rose-700">{item.last_error}</p>}
                <p className="text-[10px] text-[#7c857c]">Only metrics returned by the platform are shown. Missing metrics are not treated as zero.</p>
              </div>}
            </article>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-[#edf0e9] pt-3">
        <span className="text-[10px] text-[#8a8f89]">{data?.total ? `Showing ${(page - 1) * 25 + 1}–${Math.min(page * 25, data.total)} of ${data.total}` : "0 posts"}{loading ? " · Updating" : ""}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} className="rounded-md border border-[#d9dbd3] p-1.5 disabled:opacity-40"><ChevronLeft size={14} /></button>
          <span className="px-2 text-[10px] text-[#657268]">{page} / {Math.max(1, data?.pages ?? 1)}</span>
          <button type="button" onClick={() => setPage((value) => Math.min(data?.pages ?? 1, value + 1))} disabled={loading || page >= (data?.pages ?? 1)} className="rounded-md border border-[#d9dbd3] p-1.5 disabled:opacity-40"><ChevronRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}

function Detail({ campaign, by, onSaved }: { campaign: Campaign; by: string; onSaved: (c: Campaign) => void }) {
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {campaign.links.map((l) => (
          <button key={l.channel} onClick={() => { setChannel(l.channel); setNotice(""); }} className={`${card} min-w-[130px] text-left transition ${l.channel === channel ? "!border-[#29483d] ring-1 ring-[#29483d]" : ""}`}>
            <span className="text-xs font-semibold">{channels[l.channel]}</span>
            <span className="mt-1 block text-[11px] text-[#8a8f89]">{l.visits} visits · {l.responses} responses · {l.leads} leads</span>
          </button>
        ))}
      </div>

      <div className={`${card} grid items-start gap-6 lg:grid-cols-2`}>
        <div className="space-y-3">
          <textarea aria-label="Content" rows={10} maxLength={3000} value={drafts[channel]} onChange={(e) => setDrafts({ ...drafts, [channel]: e.target.value })} className={input} />
          <p className="text-xs text-[#8a8f89]">{"{link}"} becomes this channel’s tracked link.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={save} className={primary}>Save</button>
            <button onClick={() => void regenerate()} disabled={regenerating} className={button}>
              {regenerating ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}
              {regenerating ? "Writing..." : "Regenerate with AI"}
            </button>
            <button onClick={() => copy(text)} className={button}><Copy size={14} /> Copy text</button>
            <button onClick={() => copy(url)} className={button}><Copy size={14} /> Copy link</button>
            {share[channel] && <a href={share[channel]} target="_blank" rel="noreferrer" className={button}><Send size={14} /> Share</a>}
            <a href={url} target="_blank" rel="noreferrer" className={button}><ExternalLink size={14} /> Landing page</a>
          </div>
          <div className="rounded-xl bg-[#f6f7f3] p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#334138]"><BarChart3 size={14} /> Website results from Voquora tracking · {channels[channel]}</p>
            <p className="mb-3 text-[11px] text-[#8a8f89]">
              Counted automatically from tracked landing visits, {channels[channel]} clicks, form activity and UTM-tagged website leads. Share this channel’s tracked link to collect results — no manual numbers.
            </p>
            <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[
                ["Visits", link.visits],
                ["CTA clicks", link.cta_clicks],
                ["Form views", link.form_views],
                ["Form starts", link.form_starts],
                ["Responses", link.responses],
                ["Leads", link.leads],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-white px-2.5 py-2">
                  <dd className="text-lg font-bold text-[#202923]">{Number(value).toLocaleString()}</dd>
                  <dt className="text-[10px] text-[#8a8f89]">{label}</dt>
                </div>
              ))}
            </dl>
          </div>
          {notice && <p role="status" className="text-xs break-all text-[#29483d]">{notice}</p>}
        </div>
        <div className="rounded-2xl bg-[#f1f2ed] p-4">
          <p className="mb-3 text-xs font-medium text-[#676d67]">How it will look</p>
          <Mockup channel={channel} brief={campaign.brief} text={text} poster={drafts.poster ?? ""} link={url} by={by} />
        </div>
      </div>

      {(campaign.social_accounts.length > 0 || campaign.social.total > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {campaign.social_accounts.length > 0 && (
            <div className={`${card} space-y-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#202923]">Connected channels</h2>
                  <p className="mt-1 text-xs leading-5 text-[#8a8f89]">
                    Voquora sends this campaign to the accounts selected when you created it, then tracks the resulting engagement and responses automatically.
                  </p>
                </div>
                <button type="button" onClick={() => void sendToChannels(published)} disabled={publishing} className={button}>
                  {publishing ? <LoaderCircle className="animate-spin" size={14} /> : published ? <RefreshCw size={14} /> : <Send size={14} />}
                  {publishing ? "Sending..." : published ? "Publish again" : "Send / retry"}
                </button>
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {campaign.social_accounts.map((account) => (
                    <span key={account.id} className="rounded-full bg-[#f1f3ee] px-2.5 py-1 text-[10px] text-[#59645b]">{account.name} · {publishLabel[account.publication.status] ?? account.publication.status}</span>
                  ))}
                </div>
                <div className="border-t border-[#edf0e9] pt-3">
                  <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold text-[#344239]">Published posts</h3><span className="text-[10px] text-[#8a8f89]">25 per page</span></div>
                  <PublicationList campaignId={campaign.id} />
                </div>
              </div>
            </div>
          )}

          <div className={`${card} space-y-4`}>
            <div>
              <h2 className="text-sm font-semibold text-[#202923]">Combined campaign results</h2>
              <p className="mt-1 text-xs leading-5 text-[#8a8f89]">
                Combined engagement from the latest publication per connected account, alongside campaign mentions and reviews. Individual post statistics are listed above.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {engagementMetrics.map(([key, value]) => (
                <div key={key} className="rounded-lg bg-[#f6f7f3] px-2.5 py-2">
                  <dd className="text-lg font-bold text-[#202923]">{value.toLocaleString()}</dd>
                  <dt className="text-[10px] text-[#8a8f89]">{engagementLabels[key] ?? key}</dt>
                </div>
              ))}
            </dl>
            <p className="text-[10px] text-[#8a8f89]">Only available metrics are included. Totals combine the latest publication per connected account and may not be comparable across platforms.</p>
            <div className="flex flex-wrap gap-2 text-[11px] text-[#5f675f]">
              <span className="rounded-full bg-[#f0f3ef] px-2.5 py-1">{campaign.social.total} mentions</span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">{campaign.social.positive} positive</span>
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">{campaign.social.neutral} neutral</span>
              <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-800">{campaign.social.negative} negative</span>
            </div>
            {campaign.social.latest.length > 0 ? (
              <ul className="space-y-2">
                {campaign.social.latest.map((item) => (
                  <li key={item.id} className="rounded-xl border border-[#e9ece5] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[#344239]">
                        {item.author_name ?? item.author_handle ?? "Customer"}
                        <span className="ml-1.5 font-normal text-[#8a8f89]">{providerNames[item.provider] ?? item.provider}</span>
                      </p>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${sentimentStyle[item.sentiment] ?? "bg-stone-100 text-stone-600"}`}>{item.sentiment}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-[#4f5a51]">{item.content}</p>
                    {item.url && (
                      <a href={item.url} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#29483d] hover:underline">
                        Open post <ExternalLink size={10} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-[#dfe2da] px-3 py-4 text-xs leading-5 text-[#7d877f]">
                No comments, mentions or reviews yet. Voquora syncs connected accounts automatically every 15 minutes.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Campaigns() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [forms, setForms] = useState<Form[]>([]);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [view, setView] = useState<number | "new" | null>(null);
  const [error, setError] = useState("");
  const [by, setBy] = useState("Your business");

  useEffect(() => {
    getWorkspace().then((w) => setBy(w.name)).catch(() => {});
  }, []);

  useEffect(() => {
    listCampaigns().then(setList).catch((e) => setError(e.message));
    listForms().then(setForms).catch((e) => setError(e.message));
    listConnections().then((result) => setConnections(result.items)).catch((e) => setError(e.message));
  }, []);

  const open = list?.find((c) => c.id === view);
  const put = (c: Campaign) => setList((all) => [c, ...(all ?? []).filter((x) => x.id !== c.id)].sort((a, b) => b.id - a.id));

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-5 py-9">
      {view !== null && <button onClick={() => { setView(null); listCampaigns().then(setList); }} className={button}><ArrowLeft size={14} /> All campaigns</button>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">{open?.brief.name ?? "Campaigns"}</h1>
          <p className="mt-1 text-sm text-[#676d67]">{open ? `${open.brief.goal} · ${open.status}` : "Promote a product, event or occasion across your channels."}</p>
        </div>
        {view === null && <button onClick={() => setView("new")} className={primary}><Plus size={16} /> New campaign</button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {view === "new" && <CreateCampaign forms={forms} by={by} connections={connections} onDone={(c) => { if (c) put(c); setView(c?.id ?? null); }} />}
      {open && <Detail key={open.id} campaign={open} by={by} onSaved={put} />}

      {view === null && list?.length === 0 && (
        <div className={`${card} p-12 text-center`}>
          <Megaphone size={24} className="mx-auto text-[#62766b]" />
          <p className="mt-3 text-sm">No campaigns yet.</p>
        </div>
      )}
      {view === null && (
        <div className="grid gap-4 sm:grid-cols-2">
          {list?.map((c) => (
            <button key={c.id} onClick={() => setView(c.id)} className={`${card} overflow-hidden !p-0 text-left transition hover:-translate-y-0.5 hover:shadow-lg`}>
              <span className="block h-2" style={{ background: c.brief.color }} />
              <span className="block p-5">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${badge[c.status]}`}>{c.status}</span>
                <span className="mt-3 block text-base font-semibold">{c.brief.name}</span>
                <span className="mt-1 block text-xs text-[#8a8f89]">
                  {c.brief.goal} · {c.links.length} channels · {c.links.reduce((n, l) => n + l.visits, 0)} visits
                  {c.social?.total ? ` · ${c.social.total} mentions` : ""}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CampaignsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Campaigns" />
          <Campaigns />
        </div>
      </main>
    </ProtectedRoute>
  );
}
