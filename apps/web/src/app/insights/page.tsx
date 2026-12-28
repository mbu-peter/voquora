"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Clock, Lightbulb, ListChecks, MapPin, Printer, Smile, ThumbsUp, TrendingDown, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import "flag-icons/css/flag-icons.min.css";

import { AiInsightsPanel } from "@/components/analytics/ai-insights";
import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

interface WorthLookingIntoItem {
  tone: "urgent" | "attention" | "opportunity" | "good";
  title: string;
  detail: string;
  href: string;
  action_label: string;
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

const percent = (part: number, whole: number) => (whole ? Math.min(100, Math.round((100 * part) / whole)) : 0);
const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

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

function trend(current: number, previous: number, noun: string) {
  if (!previous) return current ? `No ${noun} in the previous period` : "";
  const change = current - previous;
  if (change === 0) return `About the same as the previous period`;
  return `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the previous period`;
}

const tones = {
  urgent: [AlertTriangle, "border-l-rose-600", "text-rose-700", "Do this first"],
  attention: [AlertTriangle, "border-l-amber-500", "text-amber-700", "Look into"],
  opportunity: [Lightbulb, "border-l-blue-600", "text-blue-700", "Opportunity"],
  good: [ThumbsUp, "border-l-emerald-600", "text-emerald-700", "Keep doing"],
} as const;
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const slots = ["midnight to 4am", "4am to 8am", "8am to noon", "noon to 4pm", "4pm to 8pm", "8pm to midnight"];
const questions = [["do", "What to do", ListChecks], ["interest", "Is interest growing?", TrendingUp], ["happy", "Are customers happy?", Smile], ["time", "When do they respond?", Clock], ["where", "Where are they?", MapPin]] as const;

function Question({ id, title, answer, children }: { id: string; title: string; answer: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 border-b border-line py-8 last:border-0 print:break-inside-avoid">
      <p className="text-sm text-muted">{title}</p>
      <h2 className="mt-1 mb-5 text-xl font-semibold tracking-tight">{answer}</h2>
      {children}
    </section>
  );
}

function Bars({ rows, empty }: { rows: { label: string; value: number; flag?: string; color?: string }[]; empty: string }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  if (!total) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.label} title={`${row.value.toLocaleString()} of ${total.toLocaleString()}`} className="text-sm">
          <span className="flex items-center justify-between gap-3"><span className="truncate">{row.flag && <span className={`fi fi-${row.flag} mr-2 rounded-sm`} aria-hidden="true" />}{row.label}</span><span className="shrink-0 tabular-nums text-muted">{percent(row.value, total)}%</span></span>
          <span className="mt-1 block h-2 rounded-full bg-subtle"><span className="block h-2 rounded-full" style={{ width: `${percent(row.value, total)}%`, background: row.color ?? "#2563eb" }} /></span>
        </li>
      ))}
    </ul>
  );
}

const flagOf = (country: string) => (/^[A-Z]{2}$/.test(country) ? country.toLowerCase() : undefined);
const pairs = (rows: [string, number][]) => rows.map(([name, value]) => ({ label: friendly(name), value }));

function Briefing({ data, days }: { data: Data; days: number }) {
  const change = data.replies - data.previous_replies;
  const growth = !data.replies && !data.leads ? "Not enough activity yet to tell."
    : data.previous_replies ? (change > 0 ? `Yes. ${change} more replies than the ${days} days before.` : change < 0 ? `No. ${-change} fewer replies than the ${days} days before.` : "It’s holding steady.")
    : `${data.leads} leads and ${data.replies} replies in the last ${days} days.`;
  const mood = data.happiness === null ? "No ratings yet." : `${data.happiness >= 75 ? "Mostly, yes" : data.happiness >= 50 ? "It’s mixed" : "Not enough of them"}: ${data.happiness}% satisfaction from ${data.ratings} rating${data.ratings === 1 ? "" : "s"}.`;
  let best = { count: 0, day: 0, slot: 0 };
  data.heat.forEach((row, d) => row.forEach((count, i) => { if (count > best.count) best = { count, day: d, slot: i }; }));
  const answered = data.heat.flat().reduce((n, v) => n + v, 0);
  const timing = answered >= 5 ? `Most often on ${weekdays[best.day]}, ${slots[best.slot]}.` : "Too few replies to see a pattern yet.";
  const places = data.lead_locations.length ? data.lead_locations.map((r) => ({ label: placeLabel(r), value: r.leads, flag: flagOf(r.country) })) : data.visitor_locations.map((r) => ({ label: placeLabel(r), value: r.sessions, flag: flagOf(r.country) }));
  const where = places.length ? `Mostly ${places[0].label}.` : "No locations yet.";

  return (
    <>
      <Question id="do" title="What to do" answer={data.worth_looking_into.length ? `${data.worth_looking_into.length} thing${data.worth_looking_into.length === 1 ? "" : "s"} worth your time` : "Nothing urgent right now."}>
        <ol className="space-y-3">
          {data.worth_looking_into.map((item) => {
            const [Icon, edge, text, label] = tones[item.tone];
            return (
              <li key={item.title} className={`flex flex-wrap items-center gap-4 rounded-md border border-l-4 border-line ${edge} p-4`}>
                <Icon size={18} className={`shrink-0 ${text}`} />
                <span className="min-w-[220px] flex-1"><span className={`text-xs font-semibold ${text}`}>{label}</span><span className="block font-semibold">{item.title}</span><span className="block text-sm leading-6 text-muted">{item.detail}</span></span>
                <Link href={item.href} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-xs font-medium hover:border-foreground print:hidden">{item.action_label}<ArrowRight size={13} /></Link>
              </li>
            );
          })}
        </ol>
      </Question>

      <Question id="interest" title="Is interest growing?" answer={growth}>
        <p className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5">{data.leads >= data.previous_leads ? <TrendingUp size={15} className="text-emerald-700" /> : <TrendingDown size={15} className="text-rose-700" />}{data.leads} new leads. {trend(data.leads, data.previous_leads, "leads")}</span>
          {data.leads_waiting > 0 && <Link href="/leads" className="font-medium text-amber-700">{data.leads_waiting} still waiting for follow-up</Link>}
        </p>
        <div className="h-64" role="img" aria-label="Visits and replies per day">
          <ResponsiveContainer>
            <AreaChart data={data.series} margin={{ left: -24, right: 8 }}>
              <CartesianGrid vertical={false} stroke="#eef0f3" />
              <XAxis dataKey="date" tickFormatter={day} tickLine={false} axisLine={false} fontSize={11} minTickGap={28} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} />
              <Tooltip labelFormatter={(v) => day(String(v))} />
              <Area type="monotone" dataKey="opened" name="Visits" stroke="#2563eb" strokeWidth={2} fill="#2563eb" fillOpacity={0.08} />
              <Area type="monotone" dataKey="replies" name="Replies" stroke="#d6338a" strokeWidth={2} fill="#d6338a" fillOpacity={0.08} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Question>

      <Question id="happy" title="Are customers happy?" answer={mood}>
        <div className="grid gap-8 md:grid-cols-2">
          <Bars empty="Ask for a rating in your forms to see this." rows={data.moods.map(([name, value]) => ({ label: friendly(name), value, color: name === "Happy" ? "#15803d" : name === "Okay" ? "#d97706" : "#be123c" }))} />
          <div className="text-sm">
            <p>{data.negative_mentions} negative of {data.mentions} comments and reviews.</p>
            <Link href="/reputation" className="mt-2 inline-flex items-center gap-1 font-medium text-link print:hidden">Read what people said<ArrowRight size={13} /></Link>
          </div>
        </div>
      </Question>

      <Question id="time" title="When do they respond?" answer={timing}>
        <div className="grid grid-cols-[36px_repeat(6,minmax(0,1fr))] gap-1 text-[11px] text-muted">
          <span />{["12am", "4am", "8am", "12pm", "4pm", "8pm"].map((h) => <span key={h}>{h}</span>)}
          {weekdays.map((name, d) => (
            <div key={name} className="contents">
              <span className="self-center">{name.slice(0, 3)}</span>
              {data.heat[d].map((n, i) => <span key={i} title={`${name}, ${slots[i]}: ${n} replies`} className="flex h-8 items-center justify-center rounded font-semibold" style={{ background: n ? `rgba(37, 99, 235, ${0.15 + (0.85 * n) / Math.max(1, best.count)})` : "var(--subtle)", color: n > best.count / 2 ? "#fff" : "var(--foreground)" }}>{n || ""}</span>)}
            </div>
          ))}
        </div>
      </Question>

      <Question id="where" title="Where are they?" answer={where}>
        <div className="grid gap-8 md:grid-cols-3">
          <div><h3 className="mb-3 text-sm font-semibold">{data.lead_locations.length ? "Where leads are" : "Where visitors are"}</h3><Bars rows={places} empty="No locations yet." /></div>
          <div><h3 className="mb-3 text-sm font-semibold">How they found you</h3><Bars rows={pairs(data.sources)} empty="Nothing yet." /></div>
          <div><h3 className="mb-3 text-sm font-semibold">What they use</h3><Bars rows={pairs(data.devices)} empty="Nothing yet." /></div>
        </div>
      </Question>
    </>
  );
}

function Insights() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    request<Data>(`/insights?days=${days}&offset=${new Date().getTimezoneOffset()}`)
      .then((next) => { if (current) { setData(next); setError(""); } })
      .catch((e) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [days]);

  return (
    <div className="mx-auto grid max-w-[1150px] gap-8 px-5 lg:grid-cols-[200px_minmax(0,1fr)]">
      <aside className="space-y-4 py-6 lg:sticky lg:top-0 lg:self-start print:hidden">
        <h1 className="text-lg font-semibold">Insights</h1>
        <div className="flex gap-1">{[7, 30, 90].map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className="rounded-md border border-line px-2.5 py-1.5 text-xs font-medium whitespace-nowrap aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-white">{d} days</button>)}</div>
        <nav aria-label="Sections" className="hidden space-y-1 lg:block">{questions.map(([id, name, Icon]) => <a key={id} href={`#${id}`} className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-muted hover:bg-subtle hover:text-foreground"><Icon size={15} />{name}</a>)}</nav>
        <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-xs font-medium hover:border-foreground"><Printer size={14} />Print or save PDF</button>
      </aside>
      <div className="min-w-0">
        {error && <p role="alert" className="mt-4 rounded-md bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {data ? <Briefing data={data} days={days} /> : !error && <p className="py-10 text-sm text-muted">Loading your insights...</p>}
        <div className="pb-8 print:hidden"><AiInsightsPanel key={days} days={days} /></div>
      </div>
    </div>
  );
}

export default function InsightsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block print:!hidden">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <div className="print:hidden"><AppHeader title="Insights" /></div>
          <Insights />
        </div>
      </main>
    </ProtectedRoute>
  );
}
