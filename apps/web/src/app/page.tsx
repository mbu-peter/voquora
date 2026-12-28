"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { Globe2, Megaphone, Search, Star, UserRoundPlus } from "lucide-react";
import { useRouter } from "next/navigation";

import { AiInsightsPanel } from "@/components/analytics/ai-insights";
import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";
import { channels as channelNames } from "@/lib/campaigns";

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

const tone: Record<Action["tone"], string> = { urgent: "bg-rose-500", attention: "bg-amber-500", good: "bg-emerald-500", opportunity: "bg-[#5b50e8]", setup: "bg-slate-400" };
const stages = [["new", "New", "#5b50e8"], ["contacted", "Contacted", "#f2a93b"], ["qualified", "Qualified", "#e8704a"], ["converted", "Converted", "#1f9d63"]] as const;
const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Card({ title, href, link, children, className = "" }: { title: string; href?: string; link?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl bg-white p-5 shadow-[0_1px_2px_rgba(23,24,60,0.06)] ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {href && <Link href={href} className="shrink-0 text-[13px] font-semibold text-[#5b50e8] hover:underline">{link}</Link>}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm leading-6 text-muted">{children}</p>;

function Trend({ points }: { points: Summary["activity"] }) {
  const peak = Math.max(4, Math.ceil(Math.max(0, ...points.map((p) => p.count)) / 4) * 4);
  const x = (i: number) => (i / Math.max(1, points.length - 1)) * 100;
  const y = (n: number) => 100 - (n / peak) * 100;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(p.count)}`).join(" ");
  return (
    <div className="flex gap-3 text-[11px] text-muted">
      <div className="flex h-56 flex-col justify-between text-right">{[4, 3, 2, 1, 0].map((n) => <span key={n} className="leading-none">{(peak / 4) * n}</span>)}</div>
      <div className="min-w-0 flex-1">
        <div className="relative h-56">
          {[0, 25, 50, 75, 100].map((n) => <span key={n} className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: `${n}%` }} />)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            <path d={`${line} L100 100 L0 100 Z`} fill="#5b50e8" opacity="0.08" />
            <path d={line} fill="none" stroke="#5b50e8" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          <div className="absolute inset-0 flex">{points.map((p) => <span key={p.date} title={`${day(p.date)}: ${p.count}`} className="flex-1 hover:bg-[#5b50e8]/5" />)}</div>
        </div>
        <div className="mt-2 flex justify-between"><span>{day(points[0].date)}</span><span>{day(points[Math.floor(points.length / 2)].date)}</span><span>{day(points[points.length - 1].date)}</span></div>
      </div>
    </div>
  );
}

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
    return () => {
      active = false;
    };
  }, [reload]);

  if (!data) return <p className="p-10 text-sm text-muted">Loading your dashboard...</p>;

  const { leads, website, campaigns, reputation } = data;
  const replies = data.activity.reduce((sum, a) => sum + a.count, 0);
  const slices = stages.map(([key], i) => ({ before: stages.slice(0, i).reduce((n, [k]) => n + leads[k], 0), size: leads[key] }));
  const pipeline = stages.reduce((n, [key]) => n + leads[key], 0);
  const share = (n: number) => (n / Math.max(1, pipeline)) * 100;
  const topics = data.complaints.length ? data.complaints : data.topics;
  const stats = [
    { label: "Website visits", value: website.sessions, note: "last 30 days", href: "/analytics", icon: Globe2, color: "bg-[#eeecfd] text-[#5b50e8]" },
    { label: "Leads", value: leads.total, note: `${leads.new} waiting for a reply`, href: "/leads", icon: UserRoundPlus, color: "bg-[#fdeee8] text-[#c8522c]" },
    { label: "Campaign visits", value: campaigns.visits, note: `${campaigns.live} campaign${campaigns.live === 1 ? "" : "s"} live`, href: "/campaigns", icon: Megaphone, color: "bg-[#fdf3e0] text-[#a66a07]" },
    { label: "Satisfaction", value: data.rating_percent === null ? "—" : `${data.rating_percent}%`, note: `${data.responses} response${data.responses === 1 ? "" : "s"}`, href: "/responses", icon: Star, color: "bg-[#e6f5ee] text-[#15804d]" },
  ];

  return (
    <div className="min-h-[calc(100vh-76px)] bg-[#f6f6fb] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[1400px] space-y-5">
        {notice && (
          <p role="alert" className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">
            Live data could not be loaded, so figures show zero. {notice} <button type="button" onClick={() => { setData(null); setNotice(""); setReload((n) => n + 1); }} className="font-bold underline">Try again</button>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-extrabold tracking-tight">Overview</h1>
          <form role="search" onSubmit={(e) => { e.preventDefault(); router.push(`/responses?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q")))}`); }} className="flex w-full items-center gap-2 rounded-lg border border-line bg-white px-3 focus-within:border-[#5b50e8] sm:w-72">
            <Search size={16} className="text-muted" />
            <input name="q" aria-label="Search what people said" placeholder="Search what people said" maxLength={100} className="min-w-0 flex-1 py-2.5 text-sm outline-none" />
          </form>
          <Link href="/publish" className="rounded-lg bg-[#5b50e8] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#4a40cf]">New post</Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(({ label, value, note, href, icon: Icon, color }) => (
            <Link key={label} href={href} className="rounded-xl bg-white p-5 shadow-[0_1px_2px_rgba(23,24,60,0.06)] transition hover:shadow-md">
              <span className={`mb-4 flex h-10 w-10 items-center justify-center rounded-lg ${color}`}><Icon size={19} /></span>
              <p className="text-[13px] text-muted">{label}</p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-extrabold">{typeof value === "number" ? value.toLocaleString() : value}</span><span className="text-xs text-muted">{note}</span></p>
            </Link>
          ))}
        </div>

        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Replies over the last 14 days" href="/insights" link="See insights" className="xl:col-span-2">
            <p className="-mt-3 mb-4 text-sm text-muted">{replies.toLocaleString()} in total</p>
            <Trend points={data.activity} />
          </Card>
          <Card title="Recent leads" href="/leads" link="See all">
            {leads.recent.length === 0 ? <Empty>No leads yet. <Link href="/widgets" className="font-semibold text-[#5b50e8]">Add a lead capture widget</Link> to start collecting.</Empty> : (
              <ul className="space-y-4">
                {leads.recent.slice(0, 5).map((lead) => (
                  <li key={lead.id} className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eeecfd] text-sm font-bold text-[#5b50e8]">{lead.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{lead.name}</span><span className="block truncate text-xs text-muted">{lead.utm_source ? `via ${lead.utm_source}` : "Direct"}, {day(lead.created_at)}</span></span>
                    <span className="text-xs font-semibold capitalize text-muted">{lead.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Channel performance" href="/campaigns" link="Open campaigns" className="xl:col-span-2">
            {data.channels.length === 0 ? <Empty>Share a campaign’s tracked link and each channel’s results appear here.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-right text-sm">
                  <thead className="text-xs text-muted"><tr><th className="pb-3 text-left font-medium">Channel</th>{["Visits", "Clicks", "Responses", "Leads", "Response rate"].map((h) => <th key={h} className="pb-3 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {data.channels.map((c) => (
                      <tr key={c.channel} className="border-t border-line hover:bg-subtle">
                        <td className="py-3 text-left font-bold">{channelNames[c.channel] ?? c.channel}</td>
                        <td>{c.visits.toLocaleString()}</td><td>{c.cta_clicks.toLocaleString()}</td><td>{c.responses.toLocaleString()}</td><td>{c.leads.toLocaleString()}</td><td>{c.response_rate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Lead pipeline">
            {pipeline === 0 ? <Empty>Your leads will be grouped by stage here.</Empty> : (
              <div className="flex items-center gap-5">
                <div className="relative h-36 w-36 shrink-0">
                  <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" aria-hidden="true">
                    {slices.map((slice, i) => <circle key={stages[i][0]} cx="21" cy="21" r="15.9155" fill="none" stroke={stages[i][2]} strokeWidth="6" strokeDasharray={`${share(slice.size)} ${100 - share(slice.size)}`} strokeDashoffset={-share(slice.before)} />)}
                  </svg>
                  <span className="absolute inset-0 flex flex-col items-center justify-center"><b className="text-xl">{pipeline}</b><span className="text-[11px] text-muted">leads</span></span>
                </div>
                <ul className="flex-1 space-y-2 text-sm">{stages.map(([key, label, color]) => <li key={key} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{label}<b className="ml-auto">{leads[key]}</b></li>)}</ul>
              </div>
            )}
          </Card>

          <Card title="To do next" className="xl:col-span-2">
            {data.actions.length === 0 ? <Empty>Nothing needs you right now.</Empty> : (
              <ul className="divide-y divide-line">
                {data.actions.map((action) => (
                  <li key={action.title} className="flex flex-wrap items-center gap-3 py-3">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone[action.tone]}`} />
                    <span className="min-w-[200px] flex-1"><span className="block text-sm font-bold">{action.title}</span><span className="block text-xs leading-5 text-muted">{action.detail}</span></span>
                    <Link href={action.href} className="rounded-lg border border-line px-3 py-2 text-xs font-bold hover:border-[#5b50e8] hover:text-[#5b50e8]">{action.action_label}</Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="What people are saying" href="/reputation" link="Open inbox">
            {reputation.needs_reconnect > 0 && <p className="mb-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{reputation.needs_reconnect} connected account{reputation.needs_reconnect === 1 ? " needs" : "s need"} reconnecting.</p>}
            {reputation.latest ? <blockquote className="text-sm leading-6"><p className="line-clamp-4">{reputation.latest.content}</p><footer className="mt-1 text-xs text-muted">{reputation.latest.author_name ?? "Someone"} on {reputation.latest.provider}</footer></blockquote> : <Empty>Comments and reviews from connected accounts appear here.</Empty>}
            {topics.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{topics.slice(0, 5).map((t) => <span key={t.word} title={t.example} className="rounded-full bg-subtle px-3 py-1 text-xs font-semibold capitalize">{t.word} {t.count}</span>)}</div>}
          </Card>
        </div>
        <AiInsightsPanel days={30} />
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
