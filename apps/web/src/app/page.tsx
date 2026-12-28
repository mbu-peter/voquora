"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Megaphone,
  Search,
  Sparkles,
  Star,
  Target,
} from "lucide-react";
import { useRouter } from "next/navigation";

import { AiInsightsPanel } from "@/components/analytics/ai-insights";
import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";
import { channels as channelNames } from "@/lib/campaigns";
import { listProjects, Project } from "@/lib/projects";

interface Reply { id: number; name: string; form: string; text: string; score: number | null; at: string }
interface Topic { word: string; count: number; example: string }
interface Channel {
  channel: string; campaigns: number; visits: number; cta_clicks: number; form_views: number;
  form_starts: number; responses: number; leads: number; response_rate: number;
}
interface Action {
  tone: "urgent" | "attention" | "good" | "opportunity" | "setup";
  title: string; detail: string; href: string; action_label: string;
}
interface LeadSummary { id: number; name: string; email: string; status: string; utm_source: string | null; utm_campaign: string | null; created_at: string }
interface LatestMention {
  id: number; content: string; author_name: string | null; provider: string;
  sentiment: string; status: string; rating: number | null; published_at: string;
}
interface Business { description: string; industry: string; audience: string; offerings: string; website: string; complete: boolean }
interface Summary {
  responses: number; quotable: number; published_forms: number; rating_percent: number | null; unhappy: number;
  activity: { date: string; count: number }[];
  channels: Channel[]; topics: Topic[]; complaints: Topic[]; attention: Reply[]; recent: Reply[];
  campaigns: { total: number; live: number; scheduled: number; ended: number; visits: number; cta_clicks: number; form_starts: number; responses: number; leads: number };
  leads: { total: number; new: number; contacted: number; qualified: number; converted: number; archived: number; recent: LeadSummary[] };
  reputation: {
    total: number; new: number; negative: number; negative_new: number; positive: number; neutral: number;
    sources: number; needs_reconnect: number; average_rating: number | null; latest: LatestMention | null;
  };
  website: { websites: number; page_views: number; sessions: number; leads: number; bounce_rate: number };
  audience: { sources: { source: string; visits: number }[]; devices: { device: string; sessions: number }[]; countries: { country: string; sessions: number }[] };
  business: Business;
  actions: Action[];
  period_days: number;
}

const toneStyle: Record<Action["tone"], string> = {
  urgent: "bg-rose-50 text-rose-800",
  attention: "bg-amber-50 text-amber-800",
  good: "bg-emerald-50 text-emerald-800",
  opportunity: "bg-sky-50 text-sky-800",
  setup: "bg-stone-100 text-stone-600",
};

const toneLabel: Record<Action["tone"], string> = {
  urgent: "Urgent",
  attention: "Fix",
  good: "Working",
  opportunity: "Growth",
  setup: "Set up",
};

function Box({ title, href, action, children, className = "" }: { title: string; href?: string; action?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col rounded-lg border border-line p-5 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold tracking-tight">{title}</h2>
        {href && action && (
          <Link href={href} className="flex shrink-0 items-center text-[13px] font-semibold text-link hover:underline">
            {action} <ChevronRight size={14} />
          </Link>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function Pop({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <span className="group relative block">
      <button type="button" className="block w-full text-left">{label}</button>
      <span role="tooltip" className="invisible absolute top-full left-0 z-30 mt-2 block w-64 rounded-lg border border-[#ddd] bg-white p-3 text-xs leading-5 font-normal text-[#333] opacity-0 shadow-xl transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        {children}
      </span>
    </span>
  );
}

const Stars = ({ score }: { score: number }) => (
  <span className="flex" aria-label={`${(score / 20).toFixed(1)} out of 5`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} className={n <= Math.round(score / 20) ? "fill-[#f0a02a] text-[#f0a02a]" : "text-[#d5d9d9]"} />)}
  </span>
);

const Nothing = ({ children }: { children: string }) => <p className="text-sm text-muted">{children}</p>;

const sentimentStyle: Record<string, string> = {
  positive: "bg-emerald-50 text-emerald-800",
  negative: "bg-rose-50 text-rose-800",
  neutral: "bg-stone-100 text-stone-600",
};

function emptySummary(): Summary {
  const activity = Array.from({ length: 14 }, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - (13 - index));
    return { date: day.toISOString().slice(0, 10), count: 0 };
  });
  return {
    responses: 0,
    quotable: 0,
    published_forms: 0,
    rating_percent: null,
    unhappy: 0,
    activity,
    channels: [],
    topics: [],
    complaints: [],
    attention: [],
    recent: [],
    campaigns: {
      total: 0, live: 0, scheduled: 0, ended: 0, visits: 0,
      cta_clicks: 0, form_starts: 0, responses: 0, leads: 0,
    },
    leads: {
      total: 0, new: 0, contacted: 0, qualified: 0, converted: 0,
      archived: 0, recent: [],
    },
    reputation: {
      total: 0, new: 0, negative: 0, negative_new: 0, positive: 0,
      neutral: 0, sources: 0, needs_reconnect: 0, average_rating: null,
      latest: null,
    },
    website: { websites: 0, page_views: 0, sessions: 0, leads: 0, bounce_rate: 0 },
    audience: { sources: [], devices: [], countries: [] },
    business: {
      description: "", industry: "", audience: "", offerings: "",
      website: "", complete: false,
    },
    actions: [],
    period_days: 30,
  };
}

function Dashboard() {
  const [data, setData] = useState<Summary | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    request<Summary>("/overview")
      .then((summary) => {
        if (!active) return;
        setData(summary);
        setNotice("");
      })
      .catch((e) => {
        if (!active) return;
        setData(emptySummary());
        setNotice(e.message || "Live dashboard data is unavailable right now.");
      });
    listProjects().then((items) => active && setProjects(items)).catch(() => {});
    return () => {
      active = false;
    };
  }, [reload]);

  if (!data) return <p className="p-10 text-sm text-muted">Loading your dashboard...</p>;

  const peak = Math.max(1, ...data.activity.map((a) => a.count));
  const topics = data.complaints.length ? data.complaints : data.topics;
  const leadTotal = Math.max(1, data.leads.total);

  return (
    <div className="min-h-[calc(100vh-76px)] bg-background">
      {notice && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-2 bg-amber-50 px-5 py-2 text-center text-xs text-amber-900">
          <span>Showing zero values because live data could not be loaded. {notice}</span>
          <button
            type="button"
            onClick={() => {
              setData(null);
              setNotice("");
              setReload((value) => value + 1);
            }}
            className="font-semibold underline"
          >
            Try again
          </button>
        </div>
      )}
      <div className="mx-auto max-w-[1400px] space-y-5 px-5 pt-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-extrabold tracking-tight">Overview</h1>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              router.push(`/responses?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q")))}`);
            }}
            className="flex w-full max-w-xs items-center gap-2 rounded-lg border border-line px-3 focus-within:border-foreground"
          >
            <Search size={16} className="text-muted" />
            <input name="q" aria-label="Search what people said" placeholder="Search what people said" maxLength={100} className="min-w-0 flex-1 py-2.5 text-sm outline-none" />
          </form>
          <Link href="/publish" className="rounded-lg bg-foreground px-4 py-2.5 text-sm font-bold text-white">New post</Link>
        </div>
        <dl className="grid grid-cols-2 gap-y-4 rounded-lg border border-line py-4 md:grid-cols-3 xl:grid-cols-6">
          {[
            ["Website visits (30d)", data.website.sessions, "/analytics"],
            ["Leads", data.leads.total, "/leads"],
            ["Campaign visits", data.campaigns.visits, "/campaigns"],
            ["Voices heard", data.responses, "/responses"],
            ["Satisfaction", data.rating_percent === null ? "—" : `${data.rating_percent}%`, "/insights"],
            ["Need attention", data.unhappy, "/responses"],
          ].map(([label, value, href]) => (
            <div key={label} className="border-l border-line px-5 first:border-l-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="text-2xl font-extrabold"><Link href={String(href)} className="hover:text-link">{typeof value === "number" ? value.toLocaleString() : value}</Link></dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mx-auto grid max-w-[1400px] gap-5 px-5 pt-5 pb-10 md:grid-cols-2 xl:grid-cols-4">
        <Box title="Needs your attention now" href="/insights" action="Explore all insights" className="md:col-span-2">
          {data.actions.length === 0 ? (
            <Nothing>Nothing needs attention right now. Keep sharing tracked links and collecting feedback.</Nothing>
          ) : (
            <ul className="space-y-2.5">
              {data.actions.map((action) => (
                <li key={action.title}>
                  <Link href={action.href} className="group flex items-start gap-3 rounded-xl border border-line p-3 transition hover:bg-subtle">
                    <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${toneStyle[action.tone]}`}>{toneLabel[action.tone]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">{action.title}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted">{action.detail}</span>
                      <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-link group-hover:underline">{action.action_label} <ArrowRight size={12} /></span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Box>

        <Box title="Leads & pipeline" href="/leads" action="Open leads inbox" className="md:col-span-2">
          {data.leads.total === 0 ? (
            <Nothing>No leads yet. Add a website or lead capture widget, or send campaign visitors to a lead form — enquiries will land here with their source.</Nothing>
          ) : (
            <>
              <div className="mb-4 grid grid-cols-4 gap-2 text-center">
                {[
                  ["New", data.leads.new, "text-rose-700"],
                  ["Contacted", data.leads.contacted, "text-amber-700"],
                  ["Qualified", data.leads.qualified, "text-sky-700"],
                  ["Converted", data.leads.converted, "text-emerald-700"],
                ].map(([label, value, color]) => (
                  <div key={String(label)} className="rounded-lg bg-subtle p-2.5">
                    <div className={`text-xl font-bold ${color}`}>{value}</div>
                    <div className="text-[11px] text-muted">{label}</div>
                  </div>
                ))}
              </div>
              <div className="mb-2 h-2 w-full overflow-hidden rounded-full bg-[#eef0ee]">
                <div className="flex h-2">
                  {data.leads.contacted > 0 && <span className="bg-amber-400" style={{ width: `${(100 * data.leads.contacted) / leadTotal}%` }} />}
                  {data.leads.qualified > 0 && <span className="bg-sky-400" style={{ width: `${(100 * data.leads.qualified) / leadTotal}%` }} />}
                  {data.leads.converted > 0 && <span className="bg-emerald-500" style={{ width: `${(100 * data.leads.converted) / leadTotal}%` }} />}
                </div>
              </div>
              <ul className="divide-y divide-line">
                {data.leads.recent.slice(0, 4).map((lead) => (
                  <li key={lead.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{lead.name}</p>
                      <p className="truncate text-[11px] text-muted">
                        {lead.utm_source ? `via ${lead.utm_source}` : "Direct / untagged"}
                        {lead.utm_campaign ? ` · ${lead.utm_campaign}` : ""}
                        {" · "}{new Date(lead.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#f0f3ef] px-2 py-0.5 text-[10px] font-medium capitalize text-[#506357]">{lead.status}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Box>

        <Box title="Needs your attention" href="/responses" action="See all replies">
          {data.attention.length === 0 && <Nothing>No unhappy replies. Nicely done.</Nothing>}
          <ul className="divide-y divide-line">
            {data.attention.map((r) => (
              <li key={r.id} className="flex gap-3 py-2.5">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#c7511f]" />
                <div className="min-w-0">
                  <Pop label={<span className="line-clamp-1 text-sm text-link hover:underline">{r.text || r.form}</span>}>
                    <b>{r.name}</b> · {r.form}<br />{r.text || "Rating only"}
                  </Pop>
                  <Stars score={r.score ?? 0} />
                </div>
              </li>
            ))}
          </ul>
        </Box>

        <Box title={data.complaints.length ? "Recurring complaints" : "What keeps coming up"} href="/insights" action="Explore insights">
          {topics.length === 0 && <Nothing>Appears once two replies mention the same word.</Nothing>}
          <div className="grid grid-cols-2 gap-3">
            {topics.slice(0, 4).map((t) => (
              <div key={t.word} className="rounded-md bg-subtle p-3">
                <Pop label={<><b className="block text-2xl">{t.count}</b><span className="text-sm capitalize">{t.word}</span></>}>“{t.example}”</Pop>
              </div>
            ))}
          </div>
        </Box>

        <Box title="Audience & traffic" href="/analytics" action="See website performance">
          {data.website.sessions === 0 && data.audience.sources.length === 0 ? (
            <Nothing>
              {data.website.websites === 0
                ? "Connect your website to see where visitors come from, what device they use and which pages attract them."
                : "No website traffic recorded in the last 30 days yet. Install your tracking snippet to start seeing real visitors."}
            </Nothing>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-md bg-subtle p-2">
                  <div className="text-xl font-bold">{data.website.sessions.toLocaleString()}</div>
                  <div className="text-[11px] text-muted">sessions (30d)</div>
                </div>
                <div className="rounded-md bg-subtle p-2">
                  <div className="text-xl font-bold">{data.website.bounce_rate}%</div>
                  <div className="text-[11px] text-muted">bounce rate</div>
                </div>
              </div>
              {data.audience.sources.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#8a8f89]">Top sources</p>
                  <ul className="space-y-1">
                    {data.audience.sources.slice(0, 3).map((source) => (
                      <li key={source.source} className="flex justify-between gap-2 text-xs">
                        <span className="truncate text-[#384039]">{source.source}</span>
                        <span className="shrink-0 font-medium text-muted">{source.visits}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {data.audience.devices.slice(0, 2).map((device) => (
                  <span key={device.device} className="rounded-full bg-[#eef3ef] px-2 py-0.5 text-[11px] capitalize text-[#4b5e52]">{device.device} · {device.sessions}</span>
                ))}
                {data.audience.countries.slice(0, 2).map((country) => (
                  <span key={country.country} className="rounded-full bg-[#f2f0ea] px-2 py-0.5 text-[11px] text-[#665f52]">{country.country} · {country.sessions}</span>
                ))}
              </div>
            </div>
          )}
        </Box>

        <Box title="Reputation & social" href="/reputation" action="Open reputation">
          {data.reputation.total === 0 ? (
            <Nothing>
              {data.reputation.sources === 0
                ? "Connect your Facebook, Instagram, X, LinkedIn or Google Business Profile accounts. Choose them in campaigns to send promotions, then Voquora collects the resulting comments, mentions, reviews and engagement automatically."
                : data.reputation.needs_reconnect > 0
                  ? "Some connected accounts need to be reconnected before automatic monitoring can resume."
                  : "No mentions collected yet. Voquora checks your connected accounts automatically and will show new customer comments, mentions and reviews here."}
            </Nothing>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  ["Positive", data.reputation.positive, "text-emerald-700"],
                  ["Neutral", data.reputation.neutral, "text-stone-600"],
                  ["Negative", data.reputation.negative, "text-rose-700"],
                ].map(([label, value, color]) => (
                  <div key={String(label)} className="rounded-md bg-subtle p-2">
                    <div className={`text-xl font-bold ${color}`}>{value}</div>
                    <div className="text-[11px] text-muted">{label}</div>
                  </div>
                ))}
              </div>
              {data.reputation.average_rating !== null && (
                <p className="text-xs text-muted">Average rating from reviews: <b className="text-foreground">{data.reputation.average_rating} / 5</b></p>
              )}
              {data.reputation.needs_reconnect > 0 && (
                <p className="rounded-md bg-rose-50 px-2.5 py-2 text-xs text-rose-800">
                  {data.reputation.needs_reconnect} connected account{data.reputation.needs_reconnect === 1 ? "" : "s"} need{data.reputation.needs_reconnect === 1 ? "s" : ""} to be reconnected.
                </p>
              )}
              {data.reputation.latest && (
                <div className="rounded-md border border-[#eee] p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-[#384039]">{data.reputation.latest.author_name ?? "Someone"} · {data.reputation.latest.provider}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${sentimentStyle[data.reputation.latest.sentiment] ?? sentimentStyle.neutral}`}>{data.reputation.latest.sentiment}</span>
                  </div>
                  <p className="line-clamp-3 text-xs leading-5 text-muted">{data.reputation.latest.content}</p>
                  {data.reputation.negative_new > 0 && (
                    <p className="mt-2 text-[11px] font-medium text-rose-700">{data.reputation.negative_new} new negative mention{data.reputation.negative_new === 1 ? "" : "s"} to review</p>
                  )}
                </div>
              )}
            </div>
          )}
        </Box>

        <Box title="Channel scoreboard" href="/campaigns" action="Open campaigns" className="md:col-span-2 xl:col-span-3">
          <p className="-mt-2 mb-3 text-xs text-muted">
            Live first-party numbers counted automatically from tracked links, button clicks, form submissions and UTM-tagged leads.
            {data.campaigns.total > 0 && ` ${data.campaigns.live} live, ${data.campaigns.scheduled} scheduled, ${data.campaigns.ended} ended.`}
          </p>
          {data.channels.length === 0 ? (
            <Nothing>No tracked campaign activity yet. Create a campaign, share its tracked link, and visits, clicks, responses and leads will appear here automatically.</Nothing>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-right text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="pb-2 text-left font-medium">Channel</th>
                    {["Campaigns", "Visits", "CTA clicks", "Form starts", "Responses", "Leads", "Response rate"].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.channels.map((c) => (
                    <tr key={c.channel} className="border-t border-[#eee] hover:bg-subtle">
                      <td className="py-2.5 text-left font-medium"><Megaphone size={14} className="mr-2 inline text-[#c7511f]" />{channelNames[c.channel] ?? c.channel}</td>
                      <td>{c.campaigns}</td>
                      <td>{c.visits.toLocaleString()}</td>
                      <td>{c.cta_clicks.toLocaleString()}</td>
                      <td>{c.form_starts.toLocaleString()}</td>
                      <td>{c.responses.toLocaleString()}</td>
                      <td>{c.leads.toLocaleString()}</td>
                      <td>{c.response_rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Box>

        <Box title="Replies this fortnight" href="/insights" action="See the trend">
          <div className="flex h-40 items-end gap-1">
            {data.activity.map((a) => (
              <div key={a.date} title={`${a.date}: ${a.count}`} className="flex-1 rounded-t-sm bg-[#2f6f5b] transition hover:bg-[#f0a02a]" style={{ height: `${a.count ? (a.count / peak) * 100 : 2}%` }} />
            ))}
          </div>
        </Box>

        <Box title="Business profile" href="/settings" action="Edit business profile">
          {data.business.complete ? (
            <div className="space-y-2.5 text-sm">
              <p className="line-clamp-3 text-[#4c564f]">{data.business.description}</p>
              <p className="text-xs text-muted"><Target size={13} className="mr-1.5 inline text-link" /><b>Audience:</b> {data.business.audience}</p>
              {data.business.offerings && <p className="text-xs text-muted"><Sparkles size={13} className="mr-1.5 inline text-link" /><b>Offers:</b> {data.business.offerings}</p>}
            </div>
          ) : (
            <Nothing>Describe what your business does and who it serves. Campaigns and recommendations use this to tailor copy and audiences.</Nothing>
          )}
        </Box>

        <Box title="Your projects" href="/projects" action="Manage projects">
          {projects.length === 0 && <Nothing>Launch a project to start collecting.</Nothing>}
          <div className="grid grid-cols-2 gap-3">
            {projects.slice(0, 4).map((p) => (
              <Pop key={p.id} label={
                <span className="block w-full">
                  <span className="flex aspect-square w-full items-center justify-center rounded-md bg-linear-to-br from-[#e3ece6] to-[#c9dacf] text-3xl font-bold text-[#29483d]">{p.name.charAt(0).toUpperCase()}</span>
                  <span className="mt-1 line-clamp-1 text-xs">{p.name}</span>
                </span>
              }>
                <b>{p.name}</b><br />{p.description || "No description yet."}
              </Pop>
            ))}
          </div>
        </Box>

        <Box title="Latest voices" href="/responses" action="Open the inbox" className="md:col-span-2 xl:col-span-2">
          {data.recent.length === 0 && <Nothing>Nothing yet.</Nothing>}
          <ul className="grid gap-3 sm:grid-cols-2">
            {data.recent.slice(0, 6).map((r) => (
              <li key={r.id} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#14241e] text-xs font-bold text-white">{r.name.charAt(0)}</span>
                <div className="min-w-0">
                  <Pop label={<span className="text-sm text-link hover:underline">{r.name}</span>}>{r.text || "Rating only"}<br /><i>{r.form}</i></Pop>
                  <p className="text-[11px] text-muted">{new Date(r.at).toLocaleDateString()}</p>
                </div>
              </li>
            ))}
          </ul>
        </Box>

        <div className="md:col-span-2 xl:col-span-4">
          <AiInsightsPanel days={30} />
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#eaeded]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader />
          <Dashboard />
        </div>
      </main>
    </ProtectedRoute>
  );
}
