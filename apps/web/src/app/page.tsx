"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, Building2, Folder, Globe, LucideIcon, Megaphone, MessageSquare, MousePointerClick, Plus, Search, Send, Share2, UserCheck, UserPlus, Users, FileText, Magnet, Lightbulb, BarChart3, Inbox } from "lucide-react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { GettingStarted } from "@/components/overview/getting-started";
import type { Location } from "@/components/overview/audience-map";
import { listPosts, Post } from "@/lib/publishing";

import { listProjects, Project } from "@/lib/projects";
import ProtectedRoute from "@/components/auth/protected-route";
import { useAuth } from "@/components/auth/auth-provider";
import Landing from "@/components/marketing/landing";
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
const AudienceMap = dynamic(() => import("@/components/overview/audience-map"), { ssr: false, loading: () => <p className="p-10 text-center text-sm text-muted">Loading map...</p> });

interface Summary {
  locations?: Location[];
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

const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

// Quick look on mouse hover or keyboard focus. Clicking the item still opens its page.
function Peek({ children, preview, className = "" }: { children: ReactNode; preview: ReactNode; className?: string }) {
  return (
    <span className={`group/peek relative block ${className}`}>
      {children}
      <span role="tooltip" className="pointer-events-none invisible absolute top-full left-0 z-20 mt-1 hidden w-72 md:block max-w-[75vw] rounded-lg border border-line bg-white p-3 text-left text-xs leading-5 font-normal break-words whitespace-normal text-muted opacity-0 shadow-xl transition-[opacity,visibility] group-focus-within/peek:visible group-focus-within/peek:opacity-100 group-hover/peek:visible group-hover/peek:opacity-100 group-hover/peek:delay-300">{preview}</span>
    </span>
  );
}

function Panel({ title, icon: Icon, href, link, children }: { title: string; icon: LucideIcon; href?: string; link?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border border-line bg-white">
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon size={16} className="text-muted" />{title}</h2>
        {href && <Link href={href} className="shrink-0 text-xs font-medium text-link hover:underline">{link}</Link>}
      </div>
      {children}
    </section>
  );
}

function Row({ icon: Icon, color, title, detail, preview, href, action }: { icon: LucideIcon; color: string; title: string; detail: string; preview: ReactNode; href: string; action: string }) {
  const style = "shrink-0 rounded-md border border-line px-3 py-1.5 text-xs font-medium hover:border-foreground";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-0 hover:bg-subtle">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${color}`}><Icon size={16} /></span>
      <Peek preview={preview} className="min-w-[180px] flex-1">
        <span tabIndex={0} className="block cursor-default"><span className="block text-sm font-medium">{title}</span><span className="line-clamp-1 text-xs text-muted">{detail}</span></span>
      </Peek>
      {href.startsWith("mailto:") ? <a href={href} className={style}>{action}</a> : <Link href={href} className={style}>{action}</Link>}
    </li>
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
  const [projects, setProjects] = useState<Project[]>([]);
  const [upcoming, setUpcoming] = useState<Post[]>([]);
  const [reload, setReload] = useState(0);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    listProjects().then((items) => active && setProjects(items)).catch(() => {});
    listPosts({ view: "queue", q: "", connectionId: null }, 0).then((items) => active && setUpcoming(items)).catch(() => {});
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
  const waiting = leads.recent.filter((lead) => lead.status === "new");
  const setup = data.actions.filter((action) => action.tone === "setup" || action.tone === "opportunity");
  const problems = data.actions.filter((action) => (action.tone === "urgent" || action.tone === "attention") && !(waiting.length && action.href.startsWith("/leads")));
  const brandNew = !data.responses && !leads.total && !website.sessions && !campaigns.visits;
  const nothing = !waiting.length && !data.attention.length && !problems.length;
  const create = [["Campaign", "/campaigns", Megaphone], ["Social post", "/publish", Send], ["Survey or form", "/forms", FileText], ["Lead capture widget", "/widgets", Magnet]] as const;
  const connections = [
    { name: "Social accounts", state: reputation.needs_reconnect ? `${reputation.needs_reconnect} to reconnect` : reputation.sources ? `${reputation.sources} connected` : "Not connected", ok: reputation.sources > 0 && !reputation.needs_reconnect, href: "/reputation", icon: Share2 },
    { name: "Website tracking", state: website.websites ? count(website.websites, "website") : "Not set up", ok: website.websites > 0, href: "/websites", icon: Globe },
    { name: "Business profile", state: data.business.complete ? "Complete" : "Incomplete", ok: data.business.complete, href: "/settings", icon: Building2 },
  ];
  const results = [
    { label: "Website sessions, 30 days", value: website.sessions, href: "/analytics", icon: Globe, preview: `${count(website.page_views, "page view")}, ${website.bounce_rate}% bounce rate, ${count(website.leads, "website lead")}.` },
    { label: "Visits from campaigns", value: campaigns.visits, href: "/campaigns", icon: MousePointerClick, preview: `${campaigns.live} live, ${campaigns.scheduled} scheduled, ${campaigns.ended} ended. ${count(campaigns.cta_clicks, "button click")}.` },
    { label: "Leads received", value: leads.total, href: "/leads", icon: Users, preview: `${leads.new} new, ${leads.contacted} contacted, ${leads.qualified} qualified.` },
    { label: "Leads converted", value: leads.converted, href: "/leads", icon: UserCheck, preview: leads.total ? `${Math.round((100 * leads.converted) / leads.total)}% of the leads counted here.` : "No leads yet." },
  ];

  return (
    <div className="min-h-[calc(100vh-76px)] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-[1280px] space-y-5">
        {notice && (
          <p role="alert" className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">
            Live data could not be loaded, so figures show zero. {notice} <button type="button" onClick={() => { setData(null); setNotice(""); setReload((n) => n + 1); }} className="font-bold underline">Try again</button>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
            <p className="text-sm text-muted">{leads.new ? `${count(leads.new, "lead")} not yet contacted` : "No leads waiting"}{reputation.negative_new ? `, ${count(reputation.negative_new, "negative mention")} to review` : ""}</p>
          </div>
          <form role="search" onSubmit={(e) => { e.preventDefault(); router.push(`/responses?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q")))}`); }} className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 focus-within:border-foreground sm:w-64">
            <Search size={15} className="text-muted" />
            <input name="q" aria-label="Search customer feedback" placeholder="Search feedback" maxLength={100} className="min-w-0 flex-1 py-2 text-sm outline-none" />
          </form>
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-white"><Plus size={15} />Create</summary>
            <ul className="absolute right-0 z-10 mt-1 w-52 rounded-lg border border-line bg-white p-1 shadow-lg">
              {create.map(([label, href, Icon]) => <li key={href}><Link href={href} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-subtle"><Icon size={15} className="text-muted" />{label}</Link></li>)}
            </ul>
          </details>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            {!notice && <GettingStarted done={{ business: data.business.complete, form: data.published_forms > 0, answer: data.responses > 0, website: website.websites > 0, social: reputation.sources > 0 }} />}
            <Panel title="Waiting on you" icon={Inbox} href="/leads" link="All leads">
              {nothing ? <p className="px-4 py-10 text-center text-sm text-muted">You’re caught up. New leads and unhappy feedback appear here.</p> : (
                <ul>
                  {waiting.slice(0, 5).map((lead) => <Row key={`l${lead.id}`} icon={UserPlus} color="bg-blue-50 text-blue-700" preview={<><b className="block text-foreground">{lead.name}</b>{lead.email || "No email given"}<br />Source: {lead.utm_source || "direct"}{lead.utm_campaign ? <><br />Campaign: {lead.utm_campaign}</> : null}<br />Received {day(lead.created_at)}</>} title={lead.name} detail={`${lead.utm_source ? `Came from ${lead.utm_source}` : "Came directly"} on ${day(lead.created_at)}`} href={lead.email ? `mailto:${lead.email}` : "/leads"} action={lead.email ? "Email" : "Open"} />)}
                  {data.attention.slice(0, 3).map((r) => <Row key={`r${r.id}`} icon={MessageSquare} color="bg-rose-50 text-rose-700" preview={<><b className="block text-foreground">{r.name} on {r.form}</b>{r.text || "Rating only, no comment."}</>} title={`${r.name}${r.score ? `, rated ${r.score}` : ""}`} detail={r.text || r.form} href="/responses" action="Read" />)}
                  {problems.map((a) => <Row key={a.title} icon={AlertTriangle} color="bg-amber-50 text-amber-700" preview={<><b className="block text-foreground">{a.title}</b>{a.detail}</>} title={a.title} detail={a.detail} href={a.href} action={a.action_label} />)}
                </ul>
              )}
              {leads.new > Math.min(5, waiting.length) && <Link href="/leads" className="block border-t border-line px-4 py-2.5 text-xs font-medium text-link hover:bg-subtle">{count(leads.new - Math.min(5, waiting.length), "more new lead")} in Leads</Link>}
            </Panel>

            {!brandNew && (
              <>
            <Panel title="Results" icon={BarChart3} href="/insights" link="Full insights">
              <dl className="grid grid-cols-2 md:grid-cols-4">
                {results.map(({ label, value, href, icon: Icon, preview }) => (
                  <Peek key={label} preview={preview}>
                    <Link href={href} className="block h-full px-4 py-3 hover:bg-subtle"><dt className="flex items-center gap-1.5 text-xs text-muted"><Icon size={14} />{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value.toLocaleString()}</dd></Link>
                  </Peek>
                ))}
              </dl>
              {data.channels.length > 0 && (
                <div className="border-t border-line">
                  <table className="w-full text-right text-sm tabular-nums">
                    <thead className="text-xs text-muted"><tr><th className="px-4 py-2 text-left font-medium">Campaign channel</th><th className="px-4 py-2 font-medium">Visits</th><th className="px-4 py-2 font-medium">Responses</th><th className="px-4 py-2 font-medium">Leads</th></tr></thead>
                    <tbody>{data.channels.map((c) => <tr key={c.channel} className="border-t border-line"><td className="px-4 py-2 text-left"><Peek preview={`${count(c.campaigns, "campaign")}, ${count(c.cta_clicks, "button click")}, ${count(c.form_starts, "form start")}, ${c.response_rate}% response rate.`} className="w-fit"><Link href="/campaigns" className="flex items-center gap-2 hover:text-link"><Send size={13} className="text-muted" />{channelNames[c.channel] ?? c.channel}</Link></Peek></td><td className="px-4 py-2">{c.visits.toLocaleString()}</td><td className="px-4 py-2">{c.responses.toLocaleString()}</td><td className="px-4 py-2">{c.leads.toLocaleString()}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel title="Where people are, last 30 days" icon={Globe} href="/analytics" link="Website performance">
              <AudienceMap rows={data.locations ?? []} />
            </Panel>
              </>
            )}
          </div>

          <div className="space-y-5">
            <Panel title="Coming up" icon={CalendarClock} href="/publish" link="Publish">
              {upcoming.length === 0 ? <p className="px-4 py-4 text-sm text-muted">No posts scheduled. <Link href="/publish" className="text-link">Schedule one</Link>.</p> : (
                <ul>{upcoming.slice(0, 4).map((post) => (
                  <li key={post.id} className="border-b border-line last:border-0">
                    <Peek preview={post.caption || "Image only post."}>
                      <Link href="/publish" className="block px-4 py-2.5 hover:bg-subtle"><span className="block truncate text-sm">{post.caption || "Image post"}</span><span className={`text-xs ${post.status === "failed" ? "font-medium text-rose-700" : "text-muted"}`}>{post.status === "failed" ? "Failed to publish" : post.scheduled_at ? new Date(post.scheduled_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Publishing"} on {post.provider}</span></Link>
                    </Peek>
                  </li>
                ))}</ul>
              )}
            </Panel>
            {data.audience.sources.length > 0 && (
              <Panel title="Traffic sources" icon={MousePointerClick} href="/analytics" link="Details">
                <ul className="space-y-3 px-4 py-3">{data.audience.sources.slice(0, 5).map((source) => (
                  <li key={source.source} className="text-sm">
                    <span className="flex justify-between gap-3"><span className="truncate">{source.source}</span><span className="tabular-nums text-muted">{source.visits.toLocaleString()}</span></span>
                    <span className="mt-1 block h-1.5 rounded-full bg-subtle"><span className="block h-1.5 rounded-full bg-blue-600" style={{ width: `${(100 * source.visits) / Math.max(1, data.audience.sources[0].visits)}%` }} /></span>
                  </li>
                ))}</ul>
              </Panel>
            )}
            <Panel title="Projects" icon={Folder} href="/projects" link="Manage">
              {projects.length === 0 ? <p className="px-4 py-4 text-sm text-muted">No projects yet. <Link href="/projects" className="text-link">Create one</Link>.</p> : (
                <ul>{projects.slice(0, 5).map((p) => <li key={p.id} className="border-b border-line last:border-0"><Peek preview={p.description || "No description yet."}><Link href="/projects" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-subtle"><Folder size={15} className="shrink-0 text-muted" /><span className="truncate">{p.name}</span></Link></Peek></li>)}</ul>
              )}
            </Panel>
            <Panel title="Account setup" icon={Building2} href="/settings" link="Settings">
              <ul>{connections.map((c) => <li key={c.name}><Link href={c.href} className="flex justify-between gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0 hover:bg-subtle"><span className="flex items-center gap-2"><c.icon size={15} className="text-muted" />{c.name}</span><span className={c.ok ? "text-muted" : "font-medium text-amber-700"}>{c.state}</span></Link></li>)}</ul>
            </Panel>
            {!brandNew && setup.length > 0 && (
              <Panel title="Suggested next" icon={Lightbulb}>
                <ul>{setup.slice(0, 3).map((a) => <li key={a.title}><Link href={a.href} className="block border-b border-line px-4 py-2.5 last:border-0 hover:bg-subtle"><span className="block text-sm font-medium">{a.title}</span><span className="text-xs text-link">{a.action_label}</span></Link></li>)}</ul>
              </Panel>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { user, loading } = useAuth();

  // Visitors see the landing page, signed-in users keep the dashboard.
  if (!loading && !user) return <Landing />;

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
