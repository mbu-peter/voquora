"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FaFacebook, FaGoogle, FaInstagram, FaLinkedin, FaXTwitter } from "react-icons/fa6";
import { AlertTriangle, Archive, ArrowLeft, Check, ExternalLink, Frown, HeartPulse, Link2, Meh, Pause, Play, RefreshCw, Search, Send, Smile, Star, Unplug, Users, X } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { ChannelHealth } from "@/components/reputation/channel-health";
import { listCampaigns, type Campaign } from "@/lib/campaigns";
import { takeConnectReturn } from "@/lib/connect-return";
import {
  disconnectConnection, getMentionReplyInfo, getReputationSummary, listConnectionProviders, listConnections, listReputationMentions,
  oauthStartUrl, sendMentionReply, syncAllConnections, syncConnection, updateConnection, updateMentionStatus,
  type MentionReplyInfo, type MentionSentiment, type MentionStatus, type OAuthProviderInfo, type ReputationMention, type ReputationSummary, type SocialConnection,
} from "@/lib/reputation";

const PAGE = 50;
const tabs: [MentionStatus | "all", string][] = [["new", "New"], ["reviewed", "Seen"], ["actioned", "Done"], ["archived", "Archived"], ["all", "All"]];
const moods = { positive: [Smile, "text-emerald-700", "Positive"], neutral: [Meh, "text-muted", "Neutral"], negative: [Frown, "text-rose-700", "Negative"] } as const;
const platforms: Record<string, [typeof FaFacebook, string, string]> = {
  facebook: [FaFacebook, "#1877f2", "Facebook"], instagram: [FaInstagram, "#d62976", "Instagram"], x: [FaXTwitter, "#111111", "X"],
  linkedin: [FaLinkedin, "#0a66c2", "LinkedIn"], google: [FaGoogle, "#ea4335", "Google"], meta: [FaFacebook, "#1877f2", "Facebook and Instagram"],
};
const button = "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground disabled:opacity-40";

function Platform({ name, size = 14 }: { name: string; size?: number }) {
  const [Icon, color, label] = platforms[name] ?? [Link2, "#646875", name];
  return <Icon size={size} color={color} aria-label={label} className="shrink-0" />;
}

const label = (name: string) => platforms[name]?.[2] ?? name;

function ago(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  if (minutes < 10080) return `${Math.round(minutes / 1440)}d`;
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function Stars({ rating }: { rating: number }) {
  return <span className="inline-flex gap-0.5" aria-label={`${rating} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={12} className={n <= rating ? "fill-amber-500 text-amber-500" : "text-line"} />)}</span>;
}

function Reputation() {
  const [items, setItems] = useState<ReputationMention[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<MentionStatus | "all">("new");
  const [sentiment, setSentiment] = useState<MentionSentiment | "">("");
  const [provider, setProvider] = useState("");
  const [campaign, setCampaign] = useState("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [opened, setOpened] = useState(false); // small screens show one pane at a time
  const [replyInfo, setReplyInfo] = useState<Record<number, MentionReplyInfo>>({});
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [sending, setSending] = useState(false);
  const [summary, setSummary] = useState<ReputationSummary | null>(null);
  const [accounts, setAccounts] = useState<SocialConnection[]>([]);
  const [providers, setProviders] = useState<OAuthProviderInfo[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [panel, setPanel] = useState(false);
  const [view, setView] = useState<"inbox" | "health">("inbox");
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const latest = useRef(0);
  const replyBox = useRef<HTMLTextAreaElement>(null);

  const fail = (e: unknown) => setMessage({ ok: false, text: (e as Error).message });
  const selected = items.find((m) => m.id === selectedId) ?? items[0];
  const info = selected ? replyInfo[selected.id] : undefined;

  const loadAccounts = useCallback(async () => {
    try {
      const [connections, options, totals, all] = await Promise.all([listConnections(), listConnectionProviders(), getReputationSummary(), listCampaigns()]);
      setAccounts(connections.items);
      setProviders(options.providers);
      setSummary(totals);
      setCampaigns(all);
    } catch (e) {
      fail(e);
    }
  }, []);

  const loadItems = useCallback(async () => {
    const current = ++latest.current;
    try {
      const result = await listReputationMentions({ status: tab === "all" ? undefined : tab, sentiment: sentiment || undefined, provider: provider || undefined, campaign_id: Number(campaign) || undefined, q, limit });
      if (current !== latest.current) return;
      setItems(result.items);
      setTotal(result.total);
    } catch (e) {
      if (current === latest.current) fail(e);
    } finally {
      if (current === latest.current) setLoading(false);
    }
  }, [tab, sentiment, provider, campaign, q, limit]);

  useEffect(() => {
    void Promise.resolve().then(loadAccounts);
  }, [loadAccounts]);

  useEffect(() => {
    const timer = setTimeout(() => void loadItems(), 200);
    return () => clearTimeout(timer);
  }, [loadItems]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const params = new URLSearchParams(window.location.search);
      const connected = params.get("connected");
      const error = params.get("connect_error");
      if (!connected && !error) return;
      if (takeConnectReturn()) return window.location.replace(`/publish${window.location.search}`);
      setMessage(error ? { ok: false, text: error } : { ok: true, text: "Account connected. New comments will appear here." });
      window.history.replaceState({}, "", window.location.pathname);
    });
  }, []);

  const selectedKey = selected?.id;
  useEffect(() => {
    if (!selectedKey || replyInfo[selectedKey]) return;
    getMentionReplyInfo(selectedKey)
      .then((next) => setReplyInfo((all) => ({ ...all, [selectedKey]: next })))
      .catch((e) => setReplyInfo((all) => ({ ...all, [selectedKey]: { can_reply: false, reason: (e as Error).message, replied: null } })));
  }, [selectedKey, replyInfo]);

  const move = useCallback((step: number) => {
    const index = items.findIndex((m) => m.id === selected?.id);
    const next = items[index + step];
    if (next) setSelectedId(next.id);
  }, [items, selected]);

  const setStatus = useCallback(async (mention: ReputationMention, status: MentionStatus) => {
    const index = items.findIndex((m) => m.id === mention.id);
    try {
      await updateMentionStatus(mention.id, status);
      setSelectedId((items[index + 1] ?? items[index - 1])?.id ?? null); // go straight to the next one
      await Promise.all([loadItems(), loadAccounts()]);
    } catch (e) {
      fail(e);
    }
  }, [items, loadItems, loadAccounts]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (panel || view !== "inbox" || event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const key = event.key.toLowerCase();
      if (key === "j") move(1);
      else if (key === "k") move(-1);
      else if (key === "e" && selected && !event.repeat) void setStatus(selected, "actioned");
      else if (key === "r" && replyBox.current) {
        event.preventDefault();
        replyBox.current.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, view, selected, move, setStatus]);

  async function reply() {
    const text = selected ? (drafts[selected.id] ?? "").trim() : "";
    if (!selected || !text || sending) return;
    setSending(true);
    try {
      const sent = await sendMentionReply(selected.id, text);
      setReplyInfo((all) => ({ ...all, [selected.id]: { can_reply: false, reason: null, replied: sent } }));
      setMessage({ ok: true, text: `Reply sent to ${selected.author_name || "the commenter"}.` });
      await setStatus(selected, "actioned");
    } catch (e) {
      fail(e);
    } finally {
      setSending(false);
    }
  }

  async function account(id: number | "all", work: () => Promise<unknown>) {
    setBusy(id);
    try {
      await work();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      await Promise.all([loadAccounts(), loadItems()]);
    }
  }

  const reconnect = accounts.filter((a) => a.needs_reconnect).length;
  const platformOptions = Array.from(new Set([...accounts.map((a) => a.provider), ...(summary?.by_provider.map((p) => p.provider) ?? [])]));
  const filtered = Boolean(q || sentiment || provider || campaign);
  const filter = (apply: () => void) => {
    apply();
    setLimit(PAGE);
    setSelectedId(null);
  };

  return (
    <div className="flex flex-col bg-white lg:h-[calc(100vh-120px)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">Reputation &amp; social</h1>
          <p className="text-xs text-muted">{summary ? `${summary.new} new, ${summary.negative_new} of them negative` : "Loading..."}</p>
        </div>
        <button type="button" className={button} aria-pressed={view === "health"} onClick={() => setView(view === "health" ? "inbox" : "health")}>{view === "health" ? <><ArrowLeft size={14} />Inbox</> : <><HeartPulse size={14} />Channel health</>}</button>
        <button type="button" className={button} disabled={busy !== null || !accounts.length} onClick={() => void account("all", async () => { const r = await syncAllConnections(); setMessage({ ok: !r.failed, text: r.failed ? `${r.failed} account(s) could not be checked.` : `${r.added} new since last check.` }); })}><RefreshCw size={14} className={busy === "all" ? "animate-spin" : ""} />Check now</button>
        <button type="button" className={button} onClick={() => setPanel(true)}><Users size={14} />Accounts ({accounts.length}){reconnect > 0 && <AlertTriangle size={13} className="text-amber-600" aria-label={`${reconnect} need reconnecting`} />}</button>
      </header>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`flex items-center justify-between gap-3 px-4 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
          {message.text}<button type="button" aria-label="Dismiss" onClick={() => setMessage(null)}><X size={14} /></button>
        </p>
      )}

      {view === "health" && <div className="min-h-0 flex-1 overflow-y-auto p-4"><ChannelHealth /></div>}
      <div hidden={view !== "inbox"} className="grid min-h-0 flex-1 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)_260px]">
        <section aria-label="Comments and reviews" className={`min-h-0 flex-col border-r border-line lg:flex ${opened ? "hidden" : "flex"}`}>
          <nav className="flex gap-4 border-b border-line px-4 text-sm">
            {tabs.map(([key, name]) => <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => filter(() => setTab(key))} className="-mb-px border-b-2 border-transparent py-2.5 text-muted aria-[current=page]:border-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground">{name}</button>)}
          </nav>
          <div className="space-y-2 border-b border-line p-3">
            <label className="flex items-center gap-2 rounded-md border border-line px-2.5 focus-within:border-foreground"><Search size={14} className="text-muted" /><input type="search" value={q} onChange={(e) => filter(() => setQ(e.target.value))} placeholder="Search" aria-label="Search comments and reviews" className="min-w-0 flex-1 py-1.5 text-sm outline-none" /></label>
            <div className="flex flex-wrap gap-2 text-xs">
              {(Object.keys(moods) as MentionSentiment[]).map((key) => { const [Icon, color, name] = moods[key]; return <button key={key} type="button" aria-pressed={sentiment === key} aria-label={name} title={name} onClick={() => filter(() => setSentiment(sentiment === key ? "" : key))} className="rounded-md border border-line p-1.5 aria-pressed:border-foreground aria-pressed:bg-subtle"><Icon size={15} className={color} /></button>; })}
              <select aria-label="Platform" value={provider} onChange={(e) => filter(() => setProvider(e.target.value))} className="min-w-0 flex-1 rounded-md border border-line bg-white px-2"><option value="">All platforms</option>{platformOptions.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
              {campaigns.length > 0 && <select aria-label="Campaign" value={campaign} onChange={(e) => filter(() => setCampaign(e.target.value))} className="min-w-0 flex-1 rounded-md border border-line bg-white px-2"><option value="">All campaigns</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.brief.name}</option>)}</select>}
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {items.map((m) => { const [Mood, color, mood] = moods[m.sentiment]; return (
              <li key={m.id}>
                <button type="button" aria-current={selected?.id === m.id} onClick={() => { setSelectedId(m.id); setOpened(true); }} ref={(el) => { if (selectedId === m.id) el?.scrollIntoView({ block: "nearest" }); }} className="flex w-full gap-3 border-b border-l-2 border-line border-l-transparent px-4 py-3 text-left hover:bg-subtle aria-[current=true]:border-l-blue-600 aria-[current=true]:bg-blue-50/60">
                  <span className="pt-0.5"><Platform name={m.provider} size={16} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2 text-sm"><b className="truncate font-semibold">{m.author_name || "Someone"}</b><span className="shrink-0 text-xs text-muted">{ago(m.published_at)}</span></span>
                    <span className="line-clamp-2 text-xs leading-5 text-muted">{m.content || "Rating only"}</span>
                    <span className="mt-1 flex items-center gap-2"><Mood size={13} className={color} aria-label={mood} />{m.rating ? <Stars rating={m.rating} /> : null}</span>
                  </span>
                </button>
              </li>
            ); })}
            {!items.length && <li className="px-4 py-10 text-center text-sm text-muted">{loading ? "Loading..." : filtered ? "Nothing matches these filters." : tab === "new" ? "You’re all caught up." : "Nothing here yet."}</li>}
            {items.length < Math.min(total, 100) && <li><button type="button" onClick={() => setLimit(100)} className="w-full py-3 text-xs font-medium text-link">Load more</button></li>}
          </ul>
        </section>

        <section aria-label="Conversation" className={`min-h-0 flex-col lg:flex ${opened ? "flex" : "hidden"}`}>
          {!selected ? (
            <div className="m-auto max-w-sm p-8 text-center">
              {!summary ? <p className="text-sm text-muted">Loading...</p> : accounts.length === 0 ? <><p className="font-semibold">Bring your comments and reviews here</p><p className="mt-1 text-sm text-muted">Connect an account to read and answer them in one place.</p><button type="button" onClick={() => setPanel(true)} className="mt-4 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-white">Connect an account</button></> : <p className="text-sm text-muted">Nothing to read right now.</p>}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
                <button type="button" className={`${button} lg:hidden`} onClick={() => setOpened(false)}><ArrowLeft size={14} />Back</button>
                <Platform name={selected.provider} /><span className="mr-auto text-sm capitalize">{label(selected.provider)} {selected.kind}</span>
                <button type="button" className={button} onClick={() => void setStatus(selected, "actioned")}><Check size={14} />Done</button>
                {selected.status === "new" && <button type="button" className={button} onClick={() => void setStatus(selected, "reviewed")}>Mark seen</button>}
                <button type="button" className={button} onClick={() => void setStatus(selected, selected.status === "archived" ? "new" : "archived")}><Archive size={14} />{selected.status === "archived" ? "Restore" : "Archive"}</button>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-subtle p-5">
                <div className="max-w-[85%] rounded-lg rounded-tl-none border border-line bg-white p-4">
                  <p className="text-sm font-semibold">{selected.author_name || "Someone"} {selected.author_handle && <span className="font-normal text-muted">{selected.author_handle}</span>}</p>
                  {selected.rating ? <Stars rating={selected.rating} /> : null}
                  <p className="mt-1 text-sm leading-6 break-words whitespace-pre-wrap">{selected.content || "Rating only, no comment."}</p>
                  <p className="mt-2 text-xs text-muted">{new Date(selected.published_at).toLocaleString()}</p>
                </div>
                {info?.replied && <p className="ml-auto w-fit rounded-lg rounded-tr-none bg-blue-600 px-4 py-2.5 text-sm text-white">You replied on {new Date(info.replied.at).toLocaleString()}</p>}
              </div>
              <div className="border-t border-line p-3">
                {info?.can_reply ? (
                  <>
                    <textarea ref={replyBox} rows={3} value={drafts[selected.id] ?? ""} onChange={(e) => setDrafts((all) => ({ ...all, [selected.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void reply(); if (e.key === "Escape") e.currentTarget.blur(); }} aria-label="Your reply" placeholder={`Reply to ${selected.author_name || "this comment"}`} className="w-full resize-none rounded-md border border-line p-3 text-sm outline-none focus:border-foreground" />
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="hidden text-xs text-muted md:block">J and K move, R replies, E marks done, Ctrl+Enter sends</span>
                      <button type="button" disabled={sending || !(drafts[selected.id] ?? "").trim()} onClick={() => void reply()} className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-white disabled:opacity-40"><Send size={14} />{sending ? "Sending..." : "Send reply"}</button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted">{!info ? "Checking whether you can reply..." : info.replied ? "Already answered." : info.reason || "Replying isn’t available for this one."}</p>
                )}
              </div>
            </>
          )}
        </section>

        {selected && (
          <aside aria-label="Details" className="hidden min-h-0 space-y-5 overflow-y-auto border-l border-line p-4 text-sm xl:block">
            <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 font-semibold text-blue-700">{(selected.author_name || "?").charAt(0).toUpperCase()}</span><b className="min-w-0 truncate">{selected.author_name || "Someone"}</b></div>
            <dl className="space-y-3">
              {([["Tone", moods[selected.sentiment][2]], ["Account", accounts.find((a) => a.id === selected.connection_id)?.name], ["Campaign", campaigns.find((c) => c.id === selected.campaign_id)?.brief.name]] as const).map(([name, value]) => value ? <div key={name}><dt className="text-xs text-muted">{name}</dt><dd>{value}</dd></div> : null)}
              {selected.topics.length > 0 && <div><dt className="text-xs text-muted">About</dt><dd className="mt-1 flex flex-wrap gap-1.5">{selected.topics.map((t) => <span key={t} className="rounded-full bg-subtle px-2.5 py-0.5 text-xs">{t}</span>)}</dd></div>}
            </dl>
            {selected.url && /^https?:\/\//i.test(selected.url) && <a href={selected.url} target="_blank" rel="noreferrer" className={button}><ExternalLink size={14} />Open original</a>}
          </aside>
        )}
      </div>

      {panel && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setPanel(false)} onKeyDown={(e) => e.key === "Escape" && setPanel(false)}>
          <div role="dialog" aria-modal="true" aria-label="Connected accounts" onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between"><h2 className="font-semibold">Accounts</h2><button type="button" autoFocus aria-label="Close" onClick={() => setPanel(false)}><X size={18} /></button></div>
            <ul className="mt-4 divide-y divide-line">
              {accounts.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-3">
                  <Platform name={a.provider} size={20} />
                  <span className="min-w-0 flex-1"><b className="block truncate text-sm">{a.name}</b><span className={`text-xs ${a.needs_reconnect || a.last_error ? "text-rose-700" : "text-muted"}`}>{a.needs_reconnect ? "Needs reconnecting" : !a.is_active ? "Paused" : a.last_error ? "Last check failed" : a.last_synced_at ? `Checked ${ago(a.last_synced_at)} ago` : "Not checked yet"}</span></span>
                  {a.needs_reconnect ? <a className={button} href={oauthStartUrl(a.provider === "facebook" || a.provider === "instagram" ? "meta" : a.provider)}>Reconnect</a> : <button type="button" className={button} title="Check now" aria-label={`Check ${a.name} now`} disabled={busy !== null || !a.is_active} onClick={() => void account(a.id, () => syncConnection(a.id))}><RefreshCw size={14} className={busy === a.id ? "animate-spin" : ""} /></button>}
                  <button type="button" className={button} title={a.is_active ? "Pause" : "Resume"} aria-label={`${a.is_active ? "Pause" : "Resume"} ${a.name}`} disabled={busy !== null} onClick={() => void account(a.id, () => updateConnection(a.id, { is_active: !a.is_active }))}>{a.is_active ? <Pause size={14} /> : <Play size={14} />}</button>
                  <button type="button" className={button} title="Disconnect" aria-label={`Disconnect ${a.name}`} disabled={busy !== null} onClick={() => { if (window.confirm(`Disconnect ${a.name}? Its existing comments stay in your inbox.`)) void account(a.id, () => disconnectConnection(a.id)); }}><Unplug size={14} /></button>
                </li>
              ))}
              {!accounts.length && <li className="py-3 text-sm text-muted">No accounts connected.</li>}
            </ul>
            <h3 className="mt-6 text-xs font-semibold text-muted">Add an account</h3>
            <ul className="mt-2 space-y-2">
              {providers.map((p) => <li key={p.key}><a href={oauthStartUrl(p.key)} className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5 text-sm hover:border-foreground"><Platform name={p.key} size={18} />{p.label}</a></li>)}
              {!providers.length && <li className="text-sm text-muted">No account types are available yet.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReputationPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1"><AppHeader title="Reputation &amp; social" /><Reputation /></div>
      </main>
    </ProtectedRoute>
  );
}
