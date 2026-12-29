"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AiInsightsPanel } from "@/components/analytics/ai-insights";
import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";
import { createAction } from "@/lib/loop";

interface WorthLookingIntoItem {
  tone: "urgent" | "attention" | "opportunity" | "good";
  title: string;
  detail: string;
  href: string;
  action_label: string;
  theme: string | null;
  evidence: number[];
  has_action: boolean;
}

interface LocationRow {
  city: string;
  country: string;
}

interface Data {
  replies: number;
  previous_replies: number;
  happiness: number | null;
  ratings: number;
  moods: [string, number][];
  series: { date: string; opened: number; replies: number }[];
  heat: number[][];
  devices: [string, number][];
  sources: [string, number][];
  leads: number;
  previous_leads: number;
  leads_waiting: number;
  negative_mentions: number;
  mentions: number;
  website_sessions: number;
  lead_locations: (LocationRow & { leads: number })[];
  leads_with_location: number;
  visitor_locations: (LocationRow & { sessions: number })[];
  worth_looking_into: WorthLookingIntoItem[];
}

const card = "rounded-3xl border border-[#e5e6df] bg-white p-6";
const colors = ["#29483d", "#d99a3d", "#be4b49", "#6b8f7f", "#b7bfb6"];
const percent = (part: number, whole: number) => (whole ? Math.min(100, Math.round((100 * part) / whole)) : 0);
const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

const noteTone: Record<WorthLookingIntoItem["tone"], { chip: string; label: string }> = {
  urgent: { chip: "bg-rose-50 text-rose-800", label: "Urgent" },
  attention: { chip: "bg-amber-50 text-amber-800", label: "Look into" },
  opportunity: { chip: "bg-sky-50 text-sky-800", label: "Opportunity" },
  good: { chip: "bg-emerald-50 text-emerald-800", label: "Working well" },
};

function Title({ children, hint }: { children: string; hint: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-serif text-xl text-[#202923]">{children}</h2>
      <p className="text-xs text-[#8a8f89]">{hint}</p>
    </div>
  );
}

const Empty = () => <p className="py-10 text-center text-sm text-[#8a8f89]">Nothing to show yet.</p>;

const names: [string, string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["wa.me", "WhatsApp"], ["whatsapp", "WhatsApp"], ["linkedin", "LinkedIn"], ["t.co", "X"], ["google", "Google"]];

function friendly(name: string) {
  if (name === "direct") return "Typed or app link";
  if (name === "mobile") return "Phones";
  if (name === "desktop") return "Computers";
  if (name === "tablet") return "Tablets";
  if (name === "Happy") return "High ratings";
  if (name === "Okay") return "Mixed ratings";
  if (name === "Unhappy") return "Low ratings";
  return names.find(([part]) => name === part || name.includes(`${part}.`))?.[1] ?? name;
}

function countryName(code: string) {
  if (code === "Unknown" || code.length !== 2) return code;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function placeLabel(row: LocationRow) {
  const country = row.country ? countryName(row.country) : "";
  return [row.city, country].filter(Boolean).join(", ") || "Unknown location";
}

function Donut({ rows }: { rows: [string, number][] }) {
  const total = rows.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return <Empty />;

  return (
    <div className="flex items-center gap-5">
      <div className="h-40 w-40 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows.map(([name, value]) => ({ name, value }))} dataKey="value" innerRadius={48} outerRadius={74} paddingAngle={3} stroke="none">
              {rows.map(([name], i) => <Cell key={name} fill={colors[i % colors.length]} />)}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-sm">
        {rows.map(([name, n], i) => (
          <li key={name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colors[i % colors.length] }} />
            <span className="truncate">{friendly(name)}</span>
            <b className="ml-auto">{percent(n, total)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className={`${card} !p-5`}>
      <p className="text-xs font-medium text-[#7b857c]">{label}</p>
      <p className="mt-2 font-serif text-3xl text-[#202923]">{value}</p>
      <p className="mt-1.5 text-[11px] leading-4 text-[#8a8f89]">{detail}</p>
    </div>
  );
}

function trend(current: number, previous: number, noun: string) {
  if (!previous) return current ? `No ${noun} in the previous period` : "";
  const change = current - previous;
  if (change === 0) return `About the same as the previous period`;
  return `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the previous period`;
}

function LocationBars({
  rows,
  total,
  unit,
}: {
  rows: { label: string; value: number }[];
  total: number;
  unit: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="truncate font-medium text-[#344239]">{row.label}</span>
            <span className="shrink-0 tabular-nums text-[#7b857c]">
              {row.value} {unit}{row.value === 1 ? "" : "s"} · {percent(row.value, total)}%
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#eef0ea]">
            <div className="h-full rounded-full bg-[#29483d]" style={{ width: `${Math.max(4, (100 * row.value) / max)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ActionButton({ item }: { item: WorthLookingIntoItem }) {
  const [state, setState] = useState<"idle" | "saving" | "done">(item.has_action ? "done" : "idle");
  const [error, setError] = useState("");

  if (!item.evidence.length) return null;
  if (state === "done") return <Link href="/actions" className="text-xs font-medium text-emerald-700 hover:underline">Action open · View</Link>;

  async function create() {
    setState("saving");
    setError("");
    try {
      await createAction({
        title: item.title.slice(0, 160),
        detail: item.detail,
        priority: item.tone === "urgent" ? "urgent" : "medium",
        evidence: item.evidence,
        ...(item.theme ? { theme: item.theme } : {}),
      });
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the action.");
      setState("idle");
    }
  }

  return (
    <>
      <button onClick={create} disabled={state === "saving"} className="rounded-full bg-[#29483d] px-3 py-1 text-xs font-medium text-white disabled:opacity-60">
        {state === "saving" ? "Creating..." : "Create action"}
      </button>
      {error && <span role="alert" className="text-xs text-rose-700">{error}</span>}
    </>
  );
}

function headline(d: Data) {
  if (!d.replies && !d.leads) return "No leads or replies in this period yet. Share your website or a form link to start learning from customers.";
  const parts: string[] = [];
  if (d.leads) parts.push(`captured ${d.leads} lead${d.leads === 1 ? "" : "s"}`);
  if (d.replies) parts.push(`received ${d.replies} repl${d.replies === 1 ? "y" : "ies"}`);
  const change = d.replies - d.previous_replies;
  const changeText = !d.previous_replies || !d.replies
    ? ""
    : change === 0
      ? ", about the same as the period before"
      : `, ${Math.abs(change)} ${change > 0 ? "more" : "fewer"} replies than the period before`;
  return `You ${parts.join(" and ")}${changeText}.`;
}

function Heatmap({ heat }: { heat: number[][] }) {
  const peak = Math.max(1, ...heat.flat());

  return (
    <div className="grid grid-cols-[36px_repeat(6,1fr)] gap-1.5 text-[10px] text-[#8a8f89]">
      <span />
      {["12am", "4am", "8am", "12pm", "4pm", "8pm"].map((h) => <span key={h}>{h}</span>)}
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name, d) => (
        <div key={name} className="contents">
          <span className="self-center">{name}</span>
          {heat[d].map((n, i) => (
            <span key={i} title={`${name}: ${n} replies`} className="flex h-8 items-center justify-center rounded-md text-[11px] font-semibold text-white" style={{ background: n ? `color-mix(in srgb, #29483d ${35 + (65 * n) / peak}%, #cfd8d0)` : "#eef0ea" }}>
              {n || ""}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

function Insights() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    request<Data>(`/insights?days=${days}&offset=${new Date().getTimezoneOffset()}`)
      .then((next) => current && setData(next))
      .catch((e) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [days]);

  if (!data) return <p className="p-10 text-sm text-[#8a8f89]">{error || "Loading your insights..."}</p>;

  const leadLocations = data.lead_locations.map((row) => ({ label: placeLabel(row), value: row.leads }));
  const visitorLocations = data.visitor_locations.map((row) => ({ label: placeLabel(row), value: row.sessions }));
  const leadsDetail = data.leads_waiting
    ? `${data.leads_waiting} still waiting for follow-up · ${trend(data.leads, data.previous_leads, "leads")}`
    : data.leads
      ? trend(data.leads, data.previous_leads, "leads")
      : "Leads from your website and enquiry forms will appear here.";
  const repliesDetail = data.replies
    ? trend(data.replies, data.previous_replies, "replies")
    : "Feedback and survey replies will appear here.";
  const satisfactionDetail = data.happiness === null
    ? "No customer ratings yet."
    : `Based on ${data.ratings} customer rating${data.ratings === 1 ? "" : "s"} in replies.`;

  return (
    <div className="mx-auto max-w-[1150px] space-y-5 px-5 py-9">
      <section className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-[#1d332b] p-7 text-white">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[2px] text-white/60 uppercase">Insights</p>
          <h1 className="mt-3 font-serif text-3xl leading-tight">{headline(data)}</h1>
          <p className="mt-2 text-xs text-white/60">Growth signals from your leads, feedback, reviews and website over the last {days} days.</p>
        </div>
        <div className="flex gap-1 rounded-full bg-white/10 p-1">
          {[7, 30, 90].map((d) => (
            <button key={d} aria-pressed={days === d} onClick={() => setDays(d)} className="rounded-full px-4 py-1.5 text-xs font-medium text-white/70 aria-pressed:bg-white aria-pressed:text-[#1d332b]">
              {d} days
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Metric label="New leads" value={data.leads} detail={leadsDetail} />
        <Metric label="Customer replies" value={data.replies} detail={repliesDetail} />
        <Metric label="Customer satisfaction" value={data.happiness === null ? "—" : `${data.happiness}%`} detail={satisfactionDetail} />
      </section>

      <section className={card}>
        <Title hint="Visits to your forms and campaigns, against replies received">Interest over time</Title>
        <div className="h-72">
          <ResponsiveContainer>
            <AreaChart data={data.series} margin={{ left: -24, right: 8 }}>
              <defs>
                {[["o", "#d99a3d"], ["r", "#29483d"]].map(([id, color]) => (
                  <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid vertical={false} stroke="#eef0ea" />
              <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} fontSize={11} minTickGap={28} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} />
              <Tooltip labelFormatter={(v) => day(String(v))} />
              <Area type="monotone" dataKey="opened" name="Visits" stroke="#d99a3d" strokeWidth={2.5} fill="url(#o)" />
              <Area type="monotone" dataKey="replies" name="Replies" stroke="#29483d" strokeWidth={2.5} fill="url(#r)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <Title hint="Signals from your leads, feedback and reviews that may need a decision">Worth looking into</Title>
          {data.worth_looking_into.length ? (
            <ul className="space-y-3">
              {data.worth_looking_into.map((item, index) => (
                <li key={`${item.title}-${index}`} className="rounded-2xl border border-[#e8ece4] bg-[#fcfdfb] p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${noteTone[item.tone].chip}`}>{noteTone[item.tone].label}</span>
                    <p className="text-sm font-semibold text-[#29352d]">{item.title}</p>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-[#68756b]">{item.detail}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <Link href={item.href} className="inline-flex items-center gap-1 text-xs font-medium text-[#29483d] hover:underline">
                      {item.action_label} <ArrowRight size={12} />
                    </Link>
                    <ActionButton key={item.title} item={item} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#dfe5dc] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[#344239]">Nothing urgent standing out</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#8a8f89]">Keep collecting leads, feedback and reviews. Patterns worth acting on will appear here as the data grows.</p>
            </div>
          )}
        </section>

        <section className={card}>
          <Title hint="Where leads and website visitors are coming from">Locations where you get the most leads</Title>
          {leadLocations.length > 0 ? (
            <>
              <LocationBars rows={leadLocations} total={data.leads} unit="lead" />
              {data.leads_with_location < data.leads && (
                <p className="mt-4 text-[11px] leading-4 text-[#8a8f89]">
                  {data.leads_with_location} of {data.leads} leads had a detected location. Location comes from edge headers when your site runs behind Vercel, Cloudflare or CloudFront.
                </p>
              )}
            </>
          ) : visitorLocations.length > 0 ? (
            <>
              <p className="mb-3 rounded-xl bg-[#f7faf6] px-3 py-2 text-[11px] leading-4 text-[#6f7c71]">
                No geo-located leads yet, so this shows where your website visitors are in this period. New leads will show their own locations once captured behind Vercel, Cloudflare or CloudFront.
              </p>
              <LocationBars rows={visitorLocations} total={data.website_sessions} unit="visit" />
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#dfe5dc] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[#344239]">No location data yet</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#8a8f89]">Location is captured from edge headers when your website runs behind Vercel, Cloudflare or CloudFront. No raw IP addresses are stored.</p>
            </div>
          )}
        </section>
      </div>

      <AiInsightsPanel key={days} days={days} />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <Title hint="Based on the star and number ratings people gave in replies">How customers rate you</Title>
          <Donut rows={data.moods} />
        </section>

        <section className={card}>
          <Title hint="Darker squares mean more replies, in your local time">Best time to reach customers</Title>
          <Heatmap heat={data.heat} />
        </section>

        <section className={card}>
          <Title hint="The site or app people arrived from">Where customers find you</Title>
          <Donut rows={data.sources} />
        </section>

        <section className={card}>
          <Title hint="Phones, tablets and computers used to open your forms and links">Devices customers use</Title>
          <Donut rows={data.devices} />
        </section>
      </div>
    </div>
  );
}

export default function InsightsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Insights" />
          <Insights />
        </div>
      </main>
    </ProtectedRoute>
  );
}
