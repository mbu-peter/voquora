"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  AtSign,
  BadgeCheck,
  Briefcase,
  Check,
  Clock3,
  ExternalLink,
  Link2,
  LoaderCircle,
  MapPin,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Unplug,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { ChannelHealth } from "@/components/reputation/channel-health";
import { listCampaigns, type Campaign } from "@/lib/campaigns";
import { takeConnectReturn } from "@/lib/connect-return";
import {
  disconnectConnection,
  getReputationSummary,
  listConnectionProviders,
  listConnections,
  listReputationMentions,
  oauthStartUrl,
  syncAllConnections,
  syncConnection,
  updateConnection,
  updateMentionStatus,
  getMentionReplyInfo,
  sendMentionReply,
  type MentionReplyInfo,
  type AutomationInfo,
  type MentionSentiment,
  type MentionStatus,
  type OAuthProviderInfo,
  type ReputationMention,
  type ReputationSummary,
  type SocialConnection,
} from "@/lib/reputation";

const card = "rounded-2xl border border-[#e8e9e2] bg-white";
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

const providerLabels: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", x: "X", linkedin: "LinkedIn",
  google: "Google Business Profile", tiktok: "TikTok", youtube: "YouTube", trustpilot: "Trustpilot", other: "Other",
};

const oauthProviders: Record<string, { description: string; icon: LucideIcon; accent: string }> = {
  meta: {
    description: "Facebook Page comments, recommendations and Instagram comments & tagged posts.",
    icon: Users,
    accent: "bg-[#eaf1fb] text-[#2f5f9e]",
  },
  x: {
    description: "Posts and replies from customers mentioning your X account.",
    icon: AtSign,
    accent: "bg-[#f1f2f4] text-[#252b31]",
  },
  linkedin: {
    description: "Comments from customers on your LinkedIn organization page posts.",
    icon: Briefcase,
    accent: "bg-[#e9f3f7] text-[#1f6f8b]",
  },
  google: {
    description: "Customer reviews and star ratings for each Google Business Profile location.",
    icon: MapPin,
    accent: "bg-[#fdf2e7] text-[#a45a12]",
  },
};

const connectionStatusStyle: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-800",
  paused: "bg-stone-100 text-stone-600",
  error: "bg-amber-50 text-amber-800",
  reconnect: "bg-rose-50 text-rose-800",
};
const connectionStatusLabel: Record<string, string> = {
  active: "Connected", paused: "Paused", error: "Needs attention", reconnect: "Reconnect",
};

function providerLabel(provider: string) {
  return providerLabels[provider] ?? provider;
}

function oauthKeyForProvider(provider: string) {
  if (provider === "facebook" || provider === "instagram") return "meta";
  return provider;
}

function ConnectionIcon({ provider, size = 16 }: { provider: string; size?: number }) {
  const key = oauthKeyForProvider(provider);
  const Icon = oauthProviders[key]?.icon ?? Link2;
  return <Icon size={size} />;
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
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [providers, setProviders] = useState<OAuthProviderInfo[]>([]);
  const [automation, setAutomation] = useState<AutomationInfo | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [summary, setSummary] = useState<ReputationSummary | null>(null);
  const [mentions, setMentions] = useState<ReputationMention[]>([]);
  const [total, setTotal] = useState(0);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [mentionsLoading, setMentionsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [sentiment, setSentiment] = useState<"all" | MentionSentiment>("all");
  const [status, setStatus] = useState<"all" | MentionStatus>("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<number | null>(null);
  const [savingMentionId, setSavingMentionId] = useState<number | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<number | null>(null);
  const [replyInfo, setReplyInfo] = useState<Record<number, MentionReplyInfo>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [loadingReplyId, setLoadingReplyId] = useState<number | null>(null);
  const [sendingReplyId, setSendingReplyId] = useState<number | null>(null);
  const [replyErrors, setReplyErrors] = useState<Record<number, string>>({});


  const mentionRequestId = useRef(0);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const params = new URLSearchParams(window.location.search);
      if ((params.has("connected") || params.has("connect_error")) && takeConnectReturn()) {
        window.location.replace(`/publish${window.location.search}`);
        return;
      }
      const connected = params.get("connected");
      const added = params.get("added");
      const connectError = params.get("connect_error");
      if (connectError) {
        setError(connectError);
      } else if (connected) {
        const count = Number(connected);
        const pulled = added ? ` and pulled ${added} real mention${Number(added) === 1 ? "" : "s"}` : "";
        setNotice(
          `Connected ${Number.isFinite(count) && count > 0 ? count : ""} account${connected === "1" ? "" : "s"}${pulled}. Choose it in a campaign to send promotions and collect its results automatically.`.replace("Connected  account", "Connected account"),
        );
      }
      if (connected || connectError) {
        const url = new URL(window.location.href);
        ["connected", "added", "provider", "connect_error"].forEach((key) => url.searchParams.delete(key));
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    });
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const [nextConnections, nextProviders, nextSummary, nextCampaigns] = await Promise.all([
        listConnections(), listConnectionProviders(), getReputationSummary(), listCampaigns(),
      ]);
      setConnections(nextConnections.items);
      setAutomation(nextConnections.automation);
      setProviders(nextProviders.providers);
      setSummary(nextSummary);
      setCampaigns(nextCampaigns);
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
        provider: providerFilter === "all" ? undefined : providerFilter,
        campaign_id: campaignFilter === "all" ? undefined : Number(campaignFilter),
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
  }, [sentiment, status, providerFilter, campaignFilter, search]);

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

  async function toggleReply(mention: ReputationMention) {
    if (replyOpenId === mention.id) {
      setReplyOpenId(null);
      return;
    }
    setReplyOpenId(mention.id);
    setReplyErrors((current) => ({ ...current, [mention.id]: "" }));
    if (replyInfo[mention.id]) return;
    setLoadingReplyId(mention.id);
    try {
      const info = await getMentionReplyInfo(mention.id);
      setReplyInfo((current) => ({ ...current, [mention.id]: info }));
    } catch (e) {
      setReplyErrors((current) => ({ ...current, [mention.id]: (e as Error).message }));
    } finally {
      setLoadingReplyId(null);
    }
  }

  async function submitReply(mention: ReputationMention) {
    const message = (replyDrafts[mention.id] || "").trim();
    if (!message || sendingReplyId !== null) return;
    setSendingReplyId(mention.id);
    setReplyErrors((current) => ({ ...current, [mention.id]: "" }));
    try {
      const sent = await sendMentionReply(mention.id, message);
      setReplyInfo((current) => ({ ...current, [mention.id]: { can_reply: false, reason: null, replied: sent } }));
      setReplyDrafts((current) => ({ ...current, [mention.id]: "" }));
      setNotice("Your reply was sent to " + (mention.author_name || "the commenter") + ".");
    } catch (e) {
      setReplyErrors((current) => ({ ...current, [mention.id]: (e as Error).message }));
    } finally {
      setSendingReplyId(null);
    }
  }

  async function syncEveryAccount() {
    if (syncingAll) return;
    setSyncingAll(true);
    setError("");
    setNotice("");
    try {
      const result = await syncAllConnections();
      if (result.failed > 0) {
        setError(
          `${result.failed} account${result.failed === 1 ? "" : "s"} could not be checked: ${result.errors.map((item) => `${item.name} — ${item.detail}`).join("; ")}`,
        );
      }
      setNotice(
        `Checked ${result.synced} active account${result.synced === 1 ? "" : "s"}: ${result.added} new mention${result.added === 1 ? "" : "s"}, ${result.updated} refreshed.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncingAll(false);
      await Promise.all([loadOverview(), loadMentions()]);
    }
  }

  async function syncOne(connection: SocialConnection) {
    setSyncingId(connection.id);
    setError("");
    setNotice("");
    try {
      const result = await syncConnection(connection.id);
      setNotice(`Checked ${connection.name}: ${result.added} new and ${result.updated} refreshed.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncingId(null);
      await Promise.all([loadOverview(), loadMentions()]);
    }
  }

  async function toggleConnection(connection: SocialConnection) {
    setUpdatingId(connection.id);
    setError("");
    setNotice("");
    try {
      const updated = await updateConnection(connection.id, { is_active: !connection.is_active });
      setConnections((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(
        updated.is_active
          ? `${updated.name} is monitoring again.`
          : `${updated.name} is paused. Voquora will stop pulling mentions from it.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpdatingId(null);
    }
  }

  async function removeConnection(connection: SocialConnection) {
    if (!window.confirm(`Disconnect ${connection.name}? Voquora will stop monitoring it and revoke its stored token. Existing mentions stay in your inbox.`)) {
      return;
    }
    setDisconnectingId(connection.id);
    setError("");
    setNotice("");
    try {
      await disconnectConnection(connection.id);
      setNotice(`${connection.name} disconnected.`);
      await Promise.all([loadOverview(), loadMentions()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDisconnectingId(null);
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
    setProviderFilter("all");
    setCampaignFilter("all");
    setSearchInput("");
    setSearch("");
    setError("");
  }

  const activeConnections = connections.filter((item) => item.is_active && !item.needs_reconnect).length;
  const hasFilters = sentiment !== "all" || status !== "all" || providerFilter !== "all" || campaignFilter !== "all" || Boolean(search);
  const campaignName = (id: number | null) => campaigns.find((item) => item.id === id)?.brief.name ?? null;
  const connectionName = (id: number | null) => connections.find((item) => item.id === id)?.name ?? null;
  const connectionCampaigns = (connection: SocialConnection) => {
    const names = campaigns
      .filter((campaign) => campaign.social_accounts?.some((account) => account.id === connection.id))
      .map((campaign) => campaign.brief.name);
    const legacy = connection.campaign_id ? campaignName(connection.campaign_id) : null;
    if (legacy && !names.includes(legacy)) names.push(legacy);
    return names;
  };
  const providerOptions = Array.from(new Set([
    ...connections.map((item) => item.provider),
    ...(summary?.by_provider.map((item) => item.provider) ?? []),
  ]));
  const automationText = automation?.enabled
    ? `Automatic sync runs every ${automation.interval_minutes} minutes`
    : "Automatic sync is disabled on the server";

  return (
    <div className="mx-auto max-w-[1240px] space-y-6 px-5 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#829087]">Always-on reputation intelligence</p>
          <h1 className="mt-1 font-serif text-[34px] tracking-[-1px] text-[#202923]">Reputation &amp; social</h1>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#727a72]">
            Connect the accounts your customers already use. Voquora pulls real comments, mentions and reviews automatically,
            classifies sentiment, alerts you the moment negative feedback appears, and links every signal to your campaigns
            so you can protect trust and grow revenue. Choose connected accounts when you create a campaign and their results show up here and on the campaign.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void syncEveryAccount()}
            disabled={syncingAll || activeConnections === 0}
            className={secondary}
          >
            {syncingAll ? <LoaderCircle className="animate-spin" size={14} /> : <Zap size={14} />}
            {syncingAll ? "Checking all..." : "Sync all now"}
          </button>
          <button type="button" onClick={() => void refreshAll()} aria-label="Refresh reputation data" className="rounded-xl border border-[#e3e5de] bg-white p-2.5 text-[#667168] transition hover:bg-[#f5f6f2]">
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl bg-[#213a31] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d7e8dd]">
              <ShieldCheck size={12} /> Automation working for you
            </div>
            <h2 className="mt-3 font-serif text-2xl tracking-[-0.5px]">Your reputation runs on autopilot</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#c8d9cf]">
              {automationText}. New negative feedback creates an alert immediately, and every mention becomes evidence for your
              next-best actions and AI recommendations — so small issues are caught before they cost customers.
            </p>
          </div>
          <div className="grid min-w-[240px] flex-1 grid-cols-2 gap-2.5 sm:max-w-[430px]">
            {[
              { icon: Clock3, title: automation?.enabled ? `Every ${automation.interval_minutes} min` : "Sync paused", note: `Last check ${when(automation?.last_synced_at ?? null)}` },
              { icon: AlertTriangle, title: "Instant risk alerts", note: "Negative mentions notify your team" },
              { icon: Link2, title: "Campaign attribution", note: "Pick accounts when creating campaigns" },
              { icon: Sparkles, title: "AI-ready evidence", note: "Cited in insights and actions" },
            ].map(({ icon: Icon, title, note }) => (
              <div key={title} className="rounded-xl bg-white/[0.07] p-3">
                <Icon size={15} className="text-[#a9d0ba]" />
                <p className="mt-2 text-xs font-semibold text-white">{title}</p>
                <p className="mt-0.5 text-[10px] leading-4 text-[#a9bdb0]">{note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle size={16} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={15} className="shrink-0" />{notice}</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Connected accounts" value={summary?.connections ?? null} hint={summary ? `${summary.active_connections} monitoring automatically${summary.needs_reconnect ? ` · ${summary.needs_reconnect} need reconnect` : ""}` : "Loading your channels"} icon={BadgeCheck} />
        <SummaryCard label="Needs review" value={summary?.new ?? null} hint={summary ? `${summary.negative_new} negative still new` : "Loading your inbox"} icon={AtSign} />
        <SummaryCard label="Negative" value={summary?.negative ?? null} hint="Every new negative triggers an alert" icon={ThumbsDown} />
        <SummaryCard label="Positive" value={summary?.positive ?? null} hint="Rules-based sentiment from real text and ratings" icon={ThumbsUp} />
      </div>

      <ChannelHealth />

      <div className="grid gap-5 xl:grid-cols-[390px_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className={`${card} p-5`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#2d392f]">Connected accounts</h2>
                <p className="mt-1 text-xs leading-5 text-[#899087]">Authorized accounts Voquora monitors on your behalf.</p>
              </div>
              <span className="rounded-full bg-[#f0f3ef] px-2.5 py-1 text-[10px] font-semibold text-[#506357]">{activeConnections} monitoring</span>
            </div>
            {!overviewLoaded ? (
              <div className="mt-4 space-y-3">{[1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-[#f0f1ec]" />)}</div>
            ) : connections.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[#dfe2da] px-4 py-5 text-xs leading-5 text-[#7d877f]">
                No accounts connected yet. Choose a social network below and select Connect — Voquora starts collecting and analyzing mentions immediately.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {connections.map((connection) => {
                  const statusKey = connectionStatusLabel[connection.status] ? connection.status : "active";
                  const oauthKey = oauthKeyForProvider(connection.provider);
                  return (
                    <article key={connection.id} className="rounded-xl border border-[#e9ece5] p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${oauthProviders[oauthKey]?.accent ?? "bg-[#f0f3ef] text-[#29483d]"}`}>
                            <ConnectionIcon provider={connection.provider} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#344239]">{connection.name}</p>
                            <p className="mt-0.5 truncate text-xs text-[#7f887f]">
                              {providerLabel(connection.provider)}{connection.handle ? ` · ${connection.handle}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${connectionStatusStyle[statusKey] ?? "bg-stone-100 text-stone-600"}`}>
                          {connectionStatusLabel[statusKey] ?? connection.status}
                        </span>
                      </div>

                      <p className="mt-2 text-[11px] text-[#9aa198]">Last checked {when(connection.last_synced_at)}</p>
                      {connection.last_error && (
                        <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-4 text-rose-700">{connection.last_error}</p>
                      )}

                      {connectionCampaigns(connection).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {connectionCampaigns(connection).map((name) => (
                            <span key={name} className="inline-flex rounded-full bg-[#eef3fb] px-2.5 py-1 text-[10px] font-medium text-[#3f5d7a]">
                              Campaign: {name}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        {connection.needs_reconnect ? (
                          <a href={oauthStartUrl(oauthKey)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#29483d] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#203a31]">
                            <RefreshCw size={12} /> Reconnect
                          </a>
                        ) : (
                          <button type="button" disabled={syncingId === connection.id || !connection.is_active} onClick={() => void syncOne(connection)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#29483d] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50">
                            {syncingId === connection.id ? <LoaderCircle className="animate-spin" size={12} /> : <RefreshCw size={12} />}
                            {syncingId === connection.id ? "Checking..." : "Sync now"}
                          </button>
                        )}
                        {!connection.needs_reconnect && (
                          <button type="button" disabled={updatingId === connection.id} onClick={() => void toggleConnection(connection)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3e5de] px-3 py-1.5 text-[11px] font-semibold text-[#59645b] disabled:opacity-50">
                            {connection.is_active ? <Pause size={12} /> : <Play size={12} />}
                            {connection.is_active ? "Pause" : "Resume"}
                          </button>
                        )}
                        <button type="button" disabled={disconnectingId === connection.id} onClick={() => void removeConnection(connection)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#e3e5de] px-3 py-1.5 text-[11px] font-semibold text-[#8a4a42] hover:bg-[#fdf4f2] disabled:opacity-50">
                          {disconnectingId === connection.id ? <LoaderCircle className="animate-spin" size={12} /> : <Unplug size={12} />}
                          Disconnect
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-sm font-semibold text-[#2d392f]">Connect your socials</h2>
            <p className="mt-1 text-xs leading-5 text-[#899087]">
              Connect the accounts your customers follow you on. Once connected, choose them as channels in a campaign and Voquora will automatically collect and analyze the comments, mentions and reviews that come in.
            </p>
            <div className="mt-4 space-y-3">
              {providers.length === 0 && !overviewLoaded ? (
                <div className="h-24 animate-pulse rounded-xl bg-[#f0f1ec]" />
              ) : providers.map((provider) => {
                const copy = oauthProviders[provider.key];
                const Icon = copy?.icon ?? Link2;
                return (
                  <article key={provider.key} className="rounded-xl border border-[#e9ece5] p-4">
                    <div className="flex items-start gap-2.5">
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${copy?.accent ?? "bg-[#f0f3ef] text-[#29483d]"}`}>
                        <Icon size={16} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#344239]">{provider.label}</p>
                        <p className="mt-0.5 text-xs leading-5 text-[#7f887f]">{copy?.description}</p>
                        <a href={oauthStartUrl(provider.key)} aria-label={`Connect ${provider.label}`} className={`${primary} mt-3 w-full`}>
                          <Link2 size={14} /> Connect
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-[#8a9189]">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-[#5d7d6c]" />
              We use each network&apos;s secure sign-in, so Voquora never sees your password. Disconnecting stops monitoring immediately.
            </p>
          </section>
        </div>

        <section className={`${card} overflow-hidden`}>
          <div className="border-b border-[#eff0eb] p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#2d392f]">Mentions inbox</h2>
                <p className="mt-1 text-xs text-[#899087]">{total} mention{total === 1 ? "" : "s"} match your filters. Showing the latest {mentions.length}.</p>
              </div>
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
              {providerOptions.length > 0 && (
                <select aria-label="Filter by source" value={providerFilter} onChange={(e) => { setError(""); setProviderFilter(e.target.value); }} className="rounded-xl border border-[#e5e7e0] bg-white px-2.5 py-2 text-xs text-[#4f5a51] outline-none">
                  <option value="all">All sources</option>
                  {providerOptions.map((provider) => <option key={provider} value={provider}>{providerLabel(provider)}</option>)}
                </select>
              )}
              {campaigns.length > 0 && (
                <select aria-label="Filter by campaign" value={campaignFilter} onChange={(e) => { setError(""); setCampaignFilter(e.target.value); }} className="rounded-xl border border-[#e5e7e0] bg-white px-2.5 py-2 text-xs text-[#4f5a51] outline-none">
                  <option value="all">All campaigns</option>
                  {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.brief.name}</option>)}
                </select>
              )}
            </form>
          </div>

          {mentionsLoading ? (
            <div className="space-y-3 p-5">{[1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-[#f0f1ec]" />)}</div>
          ) : mentions.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#f0f3ef] text-[#29483d]"><MessageSquare size={20} /></span>
              <h3 className="mt-3 text-sm font-semibold text-[#344239]">{hasFilters ? "No mentions match these filters" : "Your reputation radar is ready"}</h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#899087]">
                {hasFilters
                  ? "Try a different search, sentiment, status, source or campaign."
                  : "Connect a Facebook, Instagram, X, LinkedIn or Google Business Profile account. Voquora will automatically pull real customer comments, mentions and reviews into this inbox."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#eff0eb]">
              {mentions.map((mention) => {
                const externalUrl = safeExternalUrl(mention.url);
                const linkedConnection = connectionName(mention.connection_id);
                return (
                  <article key={mention.id} className="p-5 transition-colors hover:bg-[#fcfcfa]">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#344239]">{mention.author_name || "Unknown author"}</span>
                          {mention.author_handle && <span className="truncate text-xs text-[#8a9189]">{mention.author_handle}</span>}
                          <span className="rounded-full bg-[#f0f3ef] px-2 py-0.5 text-[10px] font-medium text-[#52645a]">{providerLabel(mention.provider)}</span>
                          <span className="rounded-full bg-[#f7f6f0] px-2 py-0.5 text-[10px] font-medium capitalize text-[#7d7260]">{mention.kind}</span>
                          {campaignName(mention.campaign_id) && <span className="rounded-full bg-[#eef3fb] px-2 py-0.5 text-[10px] font-medium text-[#3f5d7a]">{campaignName(mention.campaign_id)}</span>}
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#9aa198]">
                          <span>{when(mention.published_at)}</span>
                          {linkedConnection && <span>via {linkedConnection}</span>}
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
                      {["facebook", "instagram"].includes(mention.provider.toLowerCase()) && mention.kind === "comment" && (
                        <button type="button" onClick={() => void toggleReply(mention)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfe6df] px-3 py-1.5 text-xs font-semibold text-[#29483d] hover:bg-[#f5f7f3]">
                          <MessageSquare size={13} /> {replyOpenId === mention.id ? "Close reply" : "Reply"}
                        </button>
                      )}
                      {externalUrl && <a href={externalUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#29483d] hover:underline">Open original <ExternalLink size={12} /></a>}
                    </div>
                    {replyOpenId === mention.id && (
                      <div className="mt-4 rounded-xl border border-[#e8e9e2] bg-[#fafbf8] p-4">
                        {loadingReplyId === mention.id ? <p className="text-xs text-[#899087]">Checking reply availability…</p> :
                          replyInfo[mention.id]?.replied ? <p className="text-xs font-semibold text-[#29483d]">Reply sent successfully.</p> :
                          replyInfo[mention.id] && !replyInfo[mention.id].can_reply ? <p className="text-xs text-[#7b6b50]">{replyInfo[mention.id].reason || "This comment cannot be replied to from Voquora."}</p> :
                          replyInfo[mention.id]?.can_reply ? (
                            <>
                              <label htmlFor={`mention-reply-${mention.id}`} className="mb-2 block text-xs font-semibold text-[#52645a]">Your reply</label>
                              <textarea id={`mention-reply-${mention.id}`} rows={3} maxLength={2000} value={replyDrafts[mention.id] || ""} onChange={(e) => setReplyDrafts((current) => ({ ...current, [mention.id]: e.target.value }))} placeholder="Write a helpful, professional response…" className="w-full resize-y rounded-lg border border-[#e3e5de] bg-white px-3 py-2 text-sm text-[#344239] outline-none focus:border-[#91a99a]" />
                              <div className="mt-2 flex items-center justify-between gap-3">
                                <span className="text-[10px] text-[#9aa198]">{(replyDrafts[mention.id] || "").length}/2000</span>
                                <button type="button" onClick={() => void submitReply(mention)} disabled={!replyDrafts[mention.id]?.trim() || sendingReplyId === mention.id} className={primary}>
                                  {sendingReplyId === mention.id ? <LoaderCircle size={13} className="animate-spin" /> : <MessageSquare size={13} />} Send reply
                                </button>
                              </div>
                            </>
                          ) : null}
                        {replyErrors[mention.id] && <p role="alert" className="mt-2 text-xs text-rose-700">{replyErrors[mention.id]}</p>}
                      </div>
                    )}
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
