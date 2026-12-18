"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AtSign, Check, ExternalLink, LoaderCircle, MessageSquare, Plus, RefreshCw,
  Search, Star, ThumbsDown, ThumbsUp, type LucideIcon,
} from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import {
  createManualMention, createReputationSource, getReputationSummary,
  listReputationMentions, listReputationSources, syncReputationSource,
  updateMentionStatus, updateReputationSource, type MentionKind,
  type MentionSentiment, type MentionStatus, type ReputationMention,
  type ReputationSource, type ReputationSummary,
} from "@/lib/reputation";

const card = "rounded-2xl border border-[#e8e9e2] bg-white";
const field = "w-full rounded-xl border border-[#e3e6df] bg-white px-3 py-2.5 text-sm text-[#29342d] outline-none transition focus:border-[#789284] focus:ring-2 focus:ring-[#29483d]/10";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#e3e5de] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#4c5a50] transition hover:bg-[#f7f8f5] disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-[#29483d] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#203a31] disabled:opacity-50";

const sentiments: MentionSentiment[] = ["negative", "neutral", "positive"];
const statuses: MentionStatus[] = ["new", "reviewed", "actioned", "archived"];
const statusLabels: Record<MentionStatus, string> = {
  new: "New", reviewed: "Reviewed", actioned: "Actioned", archived: "Archived",
};
const sentimentLabel: Record<MentionSentiment, string> = {
  positive: "Positive", neutral: "Neutral", negative: "Negative",
};
const sentimentStyle: Record<MentionSentiment, string> = {
  positive: "bg-emerald-50 text-emerald-800",
  neutral: "bg-stone-100 text-stone-600",
  negative: "bg-rose-50 text-rose-800",
};
const sentimentDot: Record<MentionSentiment, string> = {
  positive: "bg-emerald-500", neutral: "bg-stone-400", negative: "bg-rose-500",
};

function providerLabel(provider: string) {
  if (provider === "bluesky") return "Bluesky";
  if (provider === "manual") return "Added manually";
  return provider;
}

function when(value: string | null) {
  if (!value) return "Never";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Unknown";
  return parsed.toLocaleString();
}

function safeExternalUrl(value: string | null) {
  return value && /^https?:\/\//i.test(value) ? value : undefined;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 align-middle" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={12} className={n <= rating ? "fill-[#e7a33a] text-[#e7a33a]" : "text-[#d5d9d9]"} />
      ))}
    </span>
  );
}

function SummaryCard({ label, value, hint, icon: Icon }: {
  label: string; value: number | null; hint: string; icon: LucideIcon;
}) {
  return (
    <article className={`${card} p-5`}>
      <div className="flex items-center justify-between">
        <p className="text-sm text-[#727a72]">{label}</p>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0f3ef] text-[#29483d]"><Icon size={17} /></span>
      </div>
      <p className="mt-4 text-[30px] font-semibold tracking-[-1.2px] text-[#202923]">{value === null ? "—" : value}</p>
      <p className="mt-1 text-xs text-[#8a9189]">{hint}</p>
    </article>
  );
}

function Reputation() {
  const [sources, setSources] = useState<ReputationSource[]>([]);
  const [summary, setSummary] = useState<ReputationSummary | null>(null);
  const [mentions, setMentions] = useState<ReputationMention[]>([]);
  const [total, setTotal] = useState(0);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [mentionsLoading, setMentionsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [sentiment, setSentiment] = useState<"all" | MentionSentiment>("all");
  const [status, setStatus] = useState<"all" | MentionStatus>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [sourceName, setSourceName] = useState("");
  const [sourceQuery, setSourceQuery] = useState("");
  const [creatingSource, setCreatingSource] = useState(false);
  const [syncing, setSyncing] = useState<number | null>(null);
  const [updatingSource, setUpdatingSource] = useState<number | null>(null);

  const [savingMentionId, setSavingMentionId] = useState<number | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualContent, setManualContent] = useState("");
  const [manualAuthor, setManualAuthor] = useState("");
  const [manualKind, setManualKind] = useState<MentionKind>("mention");
  const [manualRating, setManualRating] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [addingMention, setAddingMention] = useState(false);

  const mentionRequestId = useRef(0);

  const loadOverview = useCallback(async () => {
    try {
      const [nextSources, nextSummary] = await Promise.all([listReputationSources(), getReputationSummary()]);
      setSources(nextSources);
      setSummary(nextSummary);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOverviewLoaded(true);
    }
  }, []);

  const loadMentions = useCallback(async () => {
    const currentRequest = ++mentionRequestId.current;
    setMentionsLoading(true);
    try {
      const result = await listReputationMentions({
        sentiment: sentiment === "all" ? undefined : sentiment,
        status: status === "all" ? undefined : status,
        q: search || undefined,
        limit: 100,
      });
      if (currentRequest !== mentionRequestId.current) return;
      setMentions(result.items);
      setTotal(result.total);
    } catch (e) {
      if (currentRequest !== mentionRequestId.current) return;
      setError((e as Error).message);
    } finally {
      if (currentRequest === mentionRequestId.current) setMentionsLoading(false);
    }
  }, [sentiment, status, search]);

  useEffect(() => {
    void Promise.resolve().then(() => loadOverview());
  }, [loadOverview]);

  useEffect(() => {
    void Promise.resolve().then(() => loadMentions());
  }, [loadMentions]);

  async function refreshAll() {
    setError("");
    await Promise.all([loadOverview(), loadMentions()]);
  }

  async function syncSource(source: ReputationSource) {
    setSyncing(source.id);
    setError("");
    setNotice("");
    try {
      const result = await syncReputationSource(source.id);
      setNotice(`Checked ${source.name}: ${result.added} new and ${result.updated} refreshed.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(null);
      await Promise.all([loadOverview(), loadMentions()]);
    }
  }

  async function addSource(event: FormEvent) {
    event.preventDefault();
    if (creatingSource || !sourceName.trim() || !sourceQuery.trim()) return;
    setCreatingSource(true);
    setError("");
    setNotice("");
    try {
      const created = await createReputationSource({
        provider: "bluesky", name: sourceName.trim(), query: sourceQuery.trim(),
      });
      setSourceName("");
      setSourceQuery("");
      setNotice(`Search saved. Checking Bluesky for “${created.query}”...`);
      try {
        const result = await syncReputationSource(created.id);
        setNotice(`Listening for “${created.query}”. Found ${result.added} new mention${result.added === 1 ? "" : "s"}.`);
      } catch (e) {
        setNotice("");
        setError((e as Error).message);
      }
      await Promise.all([loadOverview(), loadMentions()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreatingSource(false);
    }
  }

  async function toggleSource(source: ReputationSource) {
    setUpdatingSource(source.id);
    setError("");
    setNotice("");
    try {
      const updated = await updateReputationSource(source.id, { is_active: !source.is_active });
      setSources((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(updated.is_active ? "Listening resumed." : "Listening paused.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpdatingSource(null);
    }
  }

  async function addManualMention(event: FormEvent) {
    event.preventDefault();
    if (addingMention || !manualContent.trim()) return;
    setAddingMention(true);
    setError("");
    setNotice("");
    try {
      await createManualMention({
        content: manualContent.trim(),
        author_name: manualAuthor.trim() || null,
        kind: manualKind,
        rating: manualRating ? Number(manualRating) : null,
        url: manualUrl.trim() || null,
      });
      setManualContent("");
      setManualAuthor("");
      setManualKind("mention");
      setManualRating("");
      setManualUrl("");
      setShowManual(false);
      setNotice("Mention added to your reputation inbox.");
      await Promise.all([loadOverview(), loadMentions()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAddingMention(false);
    }
  }

  async function changeStatus(mention: ReputationMention, nextStatus: MentionStatus) {
    setSavingMentionId(mention.id);
    setError("");
    try {
      await updateMentionStatus(mention.id, nextStatus);
      await Promise.all([loadOverview(), loadMentions()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingMentionId(null);
    }
  }

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSearch(searchInput.trim());
  }

  function clearFilters() {
    setSentiment("all");
    setStatus("all");
    setSearchInput("");
    setSearch("");
    setError("");
  }

  const activeSources = sources.filter((source) => source.is_active).length;
  const hasFilters = sentiment !== "all" || status !== "all" || Boolean(search);

  return (
    <div className="mx-auto max-w-[1220px] space-y-6 px-5 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#829087]">Listen, understand, act</p>
          <h1 className="mt-1 font-serif text-[34px] tracking-[-1px] text-[#202923]">Reputation &amp; social</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#727a72]">See what people say about your business beyond your own forms. Start with public Bluesky posts or record a review you received elsewhere. Sentiment labels are a transparent first pass, not a final verdict.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowManual((open) => !open)} className={secondary} aria-expanded={showManual}>
            <Plus size={14} /> Add mention
          </button>
          <button type="button" onClick={() => void refreshAll()} aria-label="Refresh reputation data" className="rounded-xl border border-[#e3e5de] bg-white p-2.5 text-[#667168] transition hover:bg-[#f5f6f2]">
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={15} />{notice}</div>}

      {showManual && (
        <form onSubmit={addManualMention} className={`${card} space-y-4 p-5`}>
          <div>
            <h2 className="text-sm font-semibold text-[#2d392f]">Add a mention or review manually</h2>
            <p className="mt-1 text-xs leading-5 text-[#899087]">Use this for a review or comment you found elsewhere. The text is stored so you can act on it; the sentiment label is a suggestion.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-xs font-semibold text-[#59645b] md:col-span-2">What they said
              <textarea required minLength={2} maxLength={5000} rows={3} value={manualContent} onChange={(e) => setManualContent(e.target.value)} className={`${field} mt-1.5 resize-y`} placeholder="Paste the review or comment" />
            </label>
            <label className="block text-xs font-semibold text-[#59645b]">Author name
              <input maxLength={150} value={manualAuthor} onChange={(e) => setManualAuthor(e.target.value)} className={`${field} mt-1.5`} placeholder="Optional" />
            </label>
            <label className="block text-xs font-semibold text-[#59645b]">Type
              <select value={manualKind} onChange={(e) => setManualKind(e.target.value as MentionKind)} className={`${field} mt-1.5`}>
                <option value="mention">Mention</option><option value="review">Review</option><option value="comment">Comment</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-[#59645b]">Rating
              <select value={manualRating} onChange={(e) => setManualRating(e.target.value)} className={`${field} mt-1.5`}>
                <option value="">No rating</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} of 5</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-[#59645b]">Link to the original
              <input type="url" maxLength={1000} value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} className={`${field} mt-1.5`} placeholder="https://..." />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={addingMention || !manualContent.trim()} className={primary}>{addingMention ? <LoaderCircle className="animate-spin" size={14} /> : <Plus size={14} />}{addingMention ? "Adding..." : "Add to inbox"}</button>
            <button type="button" onClick={() => setShowManual(false)} className={secondary}>Cancel</button>
          </div>
        </form>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Mentions tracked" value={summary?.total ?? null} hint={`${activeSources} active listening source${activeSources === 1 ? "" : "s"}`} icon={MessageSquare} />
        <SummaryCard label="Needs review" value={summary?.new ?? null} hint={summary ? `${summary.negative_new} negative still new` : "Loading your inbox"} icon={AtSign} />
        <SummaryCard label="Negative" value={summary?.negative ?? null} hint="Rules-based sentiment" icon={ThumbsDown} />
        <SummaryCard label="Positive" value={summary?.positive ?? null} hint="Rules-based sentiment" icon={ThumbsUp} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[370px_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className={`${card} p-5`}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-sm font-semibold text-[#2d392f]">Listening sources</h2><p className="mt-1 text-xs leading-5 text-[#899087]">Saved searches that pull public mentions into your inbox.</p></div>
              <span className="rounded-full bg-[#f0f3ef] px-2.5 py-1 text-[10px] font-semibold text-[#506357]">{activeSources} active</span>
            </div>
            {!overviewLoaded ? (
              <div className="mt-4 space-y-3">{[1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-[#f0f1ec]" />)}</div>
            ) : sources.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[#dfe2da] px-4 py-5 text-xs leading-5 text-[#7d877f]">No searches yet. Add a Bluesky search below and Voquora will start listening.</div>
            ) : (
              <div className="mt-4 space-y-3">
                {sources.map((source) => (
                  <article key={source.id} className="rounded-xl border border-[#e9ece5] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#344239]">{source.name}</p><p className="mt-0.5 truncate text-xs text-[#7f887f]">{providerLabel(source.provider)} · “{source.query}”</p></div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${source.is_active ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>{source.is_active ? "Listening" : "Paused"}</span>
                    </div>
                    <p className="mt-2 text-[11px] text-[#9aa198]">Last checked {when(source.last_synced_at)}</p>
                    {source.last_error && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-4 text-rose-700">{source.last_error}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={syncing === source.id} onClick={() => void syncSource(source)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#29483d] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50">
                        {syncing === source.id ? <LoaderCircle className="animate-spin" size={12} /> : <RefreshCw size={12} />}{syncing === source.id ? "Checking..." : "Sync now"}
                      </button>
                      <button type="button" disabled={updatingSource === source.id} onClick={() => void toggleSource(source)} className="rounded-lg border border-[#e3e5de] px-3 py-1.5 text-[11px] font-semibold text-[#59645b] disabled:opacity-50">{source.is_active ? "Pause" : "Resume"}</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-sm font-semibold text-[#2d392f]">Add a Bluesky search</h2>
            <p className="mt-1 text-xs leading-5 text-[#899087]">Searches public posts by keyword, brand name or handle. No Bluesky login is needed. Labelled sensitive content is skipped.</p>
            <form onSubmit={addSource} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-[#59645b]">Name this search
                <input required minLength={2} maxLength={120} value={sourceName} onChange={(e) => setSourceName(e.target.value)} className={`${field} mt-1.5`} placeholder="Brand mentions" />
              </label>
              <label className="block text-xs font-semibold text-[#59645b]">Words to listen for
                <input required minLength={2} maxLength={200} value={sourceQuery} onChange={(e) => setSourceQuery(e.target.value)} className={`${field} mt-1.5`} placeholder="your brand or product" />
              </label>
              <button type="submit" disabled={creatingSource || !sourceName.trim() || !sourceQuery.trim()} className={primary}>{creatingSource ? <LoaderCircle className="animate-spin" size={14} /> : <Search size={14} />}{creatingSource ? "Saving and checking..." : "Add search and check now"}</button>
            </form>
          </section>
        </div>

        <section className={`${card} overflow-hidden`}>
          <div className="border-b border-[#eff0eb] p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><h2 className="text-sm font-semibold text-[#2d392f]">Mentions inbox</h2><p className="mt-1 text-xs text-[#899087]">{total} mention{total === 1 ? "" : "s"} match your filters. Showing the latest {mentions.length}.</p></div>
              {hasFilters && <button type="button" onClick={clearFilters} className="text-xs font-semibold text-[#29483d] hover:underline">Clear filters</button>}
            </div>
            <form onSubmit={applySearch} className="mt-4 flex flex-wrap gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#929a91]" />
                <input aria-label="Search mentions" maxLength={100} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search words, authors or handles" className="w-full rounded-xl border border-[#e5e7e0] py-2 pr-3 pl-8 text-xs outline-none focus:border-[#789284]" />
              </div>
              <button type="submit" className={secondary}>Search</button>
              <select aria-label="Filter by sentiment" value={sentiment} onChange={(e) => { setError(""); setSentiment(e.target.value as "all" | MentionSentiment); }} className="rounded-xl border border-[#e5e7e0] bg-white px-2.5 py-2 text-xs text-[#4f5a51] outline-none">
                <option value="all">All sentiment</option>{sentiments.map((s) => <option key={s} value={s}>{sentimentLabel[s]}</option>)}
              </select>
              <select aria-label="Filter by status" value={status} onChange={(e) => { setError(""); setStatus(e.target.value as "all" | MentionStatus); }} className="rounded-xl border border-[#e5e7e0] bg-white px-2.5 py-2 text-xs text-[#4f5a51] outline-none">
                <option value="all">All statuses</option>{statuses.map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}
              </select>
            </form>
          </div>

          {mentionsLoading ? (
            <div className="space-y-3 p-5">{[1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-[#f0f1ec]" />)}</div>
          ) : mentions.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#f0f3ef] text-[#29483d]"><MessageSquare size={20} /></span>
              <h3 className="mt-3 text-sm font-semibold text-[#344239]">{hasFilters ? "No mentions match these filters" : "Your reputation inbox is ready"}</h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#899087]">{hasFilters ? "Try a different search, sentiment or status." : "Add a Bluesky search to start listening, or add a review you received elsewhere. New mentions will show up here."}</p>
            </div>
          ) : (
            <div className="divide-y divide-[#eff0eb]">
              {mentions.map((mention) => {
                const externalUrl = safeExternalUrl(mention.url);
                return (
                  <article key={mention.id} className="p-5 transition-colors hover:bg-[#fcfcfa]">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#344239]">{mention.author_name || "Unknown author"}</span>
                          {mention.author_handle && <span className="truncate text-xs text-[#8a9189]">{mention.author_handle}</span>}
                          <span className="rounded-full bg-[#f0f3ef] px-2 py-0.5 text-[10px] font-medium text-[#52645a]">{providerLabel(mention.provider)}</span>
                          <span className="rounded-full bg-[#f7f6f0] px-2 py-0.5 text-[10px] font-medium capitalize text-[#7d7260]">{mention.kind}</span>
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#9aa198]">
                          <span>{when(mention.published_at)}</span>
                          {mention.rating ? <Stars rating={mention.rating} /> : null}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${sentimentStyle[mention.sentiment] ?? "bg-stone-100 text-stone-600"}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${sentimentDot[mention.sentiment] ?? "bg-stone-400"}`} />
                          {sentimentLabel[mention.sentiment] ?? mention.sentiment}
                        </span>
                        <select aria-label={`Status for mention from ${mention.author_name || "unknown author"}`} value={mention.status} disabled={savingMentionId === mention.id} onChange={(e) => void changeStatus(mention, e.target.value as MentionStatus)} className="rounded-xl border border-[#e3e5de] bg-white px-2.5 py-1.5 text-[11px] text-[#4f5a51] outline-none disabled:opacity-50">
                          {statuses.map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}
                        </select>
                      </div>
                    </div>
                    <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#3e4b42]">{mention.content}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {mention.topics.map((topic) => <span key={topic} className="rounded-full bg-[#f5f7f3] px-2.5 py-1 text-[10px] text-[#6d7c70]">#{topic}</span>)}
                      {externalUrl && <a href={externalUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#29483d] hover:underline">Open original <ExternalLink size={12} /></a>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {total > mentions.length && <p className="border-t border-[#eff0eb] px-5 py-3 text-[11px] text-[#899087]">Showing the latest {mentions.length} of {total}. Narrow the filters to see older mentions.</p>}
        </section>
      </div>
    </div>
  );
}

export default function ReputationPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1"><AppHeader title="Reputation &amp; social" /><Reputation /></div>
      </main>
    </ProtectedRoute>
  );
}
