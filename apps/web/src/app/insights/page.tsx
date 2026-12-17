"use client";

import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

interface Data {
  opened: number;
  started: number;
  sent: number;
  replies: number;
  previous_replies: number;
  quotable: number;
  happiness: number | null;
  moods: [string, number][];
  median_seconds: number | null;
  series: { date: string; opened: number; replies: number }[];
  heat: number[][];
  devices: [string, number][];
  sources: [string, number][];
  forms: { title: string; opened: number; sent: number }[];
}

const card = "rounded-3xl border border-[#e5e6df] bg-white p-6";
const colors = ["#29483d", "#d99a3d", "#be4b49", "#6b8f7f", "#b7bfb6"];
const percent = (part: number, whole: number) => (whole ? Math.min(100, Math.round((100 * part) / whole)) : 0);
const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Title({ children, hint }: { children: string; hint: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-serif text-xl text-[#202923]">{children}</h2>
      <p className="text-xs text-[#8a8f89]">{hint}</p>
    </div>
  );
}

const Empty = () => <p className="py-10 text-center text-sm text-[#8a8f89]">Nothing to show yet.</p>;

function Score({ label, value, explain }: { label: string; value: number | null; explain: string }) {
  const tone = value === null ? "#b7bfb6" : value >= 75 ? "#29483d" : value >= 50 ? "#d99a3d" : "#be4b49";
  const word = value === null ? "No data" : value >= 75 ? "Strong" : value >= 50 ? "Fair" : "Needs work";

  return (
    <div className={`${card} flex items-center gap-4 !p-5`}>
      <div className="relative h-24 w-24 shrink-0">
        <ResponsiveContainer>
          <RadialBarChart innerRadius="78%" outerRadius="100%" data={[{ value: value ?? 0 }]} startAngle={90} endAngle={-270}>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar dataKey="value" cornerRadius={8} fill={tone} background={{ fill: "#eef0ea" }} />
          </RadialBarChart>
        </ResponsiveContainer>
        <span className="absolute inset-0 flex items-center justify-center text-xl font-bold">{value === null ? "—" : (value / 10).toFixed(1)}</span>
      </div>
      <div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs font-medium" style={{ color: tone }}>{word}</p>
        <p className="mt-1 text-[11px] leading-4 text-[#8a8f89]">{explain}</p>
      </div>
    </div>
  );
}

const names: [string, string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["wa.me", "WhatsApp"], ["whatsapp", "WhatsApp"], ["linkedin", "LinkedIn"], ["t.co", "X"], ["google", "Google"]];

function friendly(name: string) {
  if (name === "direct") return "Typed or app link";
  if (name === "mobile" || name === "desktop" || name === "tablet") return name[0].toUpperCase() + name.slice(1);
  return names.find(([part]) => name === part || name.includes(`${part}.`))?.[1] ?? name;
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

function headline(d: Data) {
  if (!d.replies) return "No replies in this period yet. Share a form link to get started.";
  const change = d.replies - d.previous_replies;
  const trend = !d.previous_replies ? "" : change === 0 ? ", the same as the period before" : `, ${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the period before`;
  return `You received ${d.replies} ${d.replies === 1 ? "reply" : "replies"}${trend}.${d.replies < 10 ? " It is early, so treat the scores as a first impression." : ""}`;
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

  const steps: [string, number][] = [["Opened your form", data.opened], ["Began answering", data.started], ["Sent a reply", data.sent]];
  const time = data.median_seconds;

  return (
    <div className="mx-auto max-w-[1150px] space-y-5 px-5 py-9">
      <section className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-[#1d332b] p-7 text-white">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[2px] text-white/60 uppercase">Insights</p>
          <h1 className="mt-3 font-serif text-3xl leading-tight">{headline(data)}</h1>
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
        <Score label="Happiness" value={data.happiness} explain="Average of the star and number ratings people gave." />
        <Score label="Follow-through" value={data.opened ? percent(data.sent, data.opened) : null} explain="How many who opened a form went on to send it." />
        <Score label="Share-worthy" value={data.replies ? percent(data.quotable, data.replies) : null} explain="How many said you may quote them." />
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
          <Title hint={time == null ? "Where people stop" : `Most finish in about ${time < 60 ? `${time} seconds` : `${Math.round(time / 60)} ${Math.round(time / 60) === 1 ? "minute" : "minutes"}`}`}>From opened to sent</Title>
          {data.opened ? (
            <div className="space-y-2">
              {steps.map(([label, n], i) => (
                <div key={label} className="mx-auto rounded-xl px-4 py-3 text-center text-white transition-all duration-700" style={{ width: `${Math.max(48, percent(n, data.opened))}%`, background: ["#6b8f7f", "#47695b", "#29483d"][i] }}>
                  <p className="text-xl font-bold">{n}</p>
                  <p className="text-xs text-white/80">{label}</p>
                </div>
              ))}
            </div>
          ) : <Empty />}
        </section>

        <section className={card}>
          <Title hint="Based on the ratings in their replies">How people feel</Title>
          <Donut rows={data.moods} />
        </section>

        <section className={card}>
          <Title hint="Darker squares mean more replies, in your local time">Best time to ask</Title>
          <Heatmap heat={data.heat} />
        </section>

        <section className={card}>
          <Title hint="The site or app people arrived from">How they found you</Title>
          <Donut rows={data.sources} />
        </section>

        <section className={card}>
          <Title hint="What people used to open your links">Phone or computer</Title>
          <Donut rows={data.devices} />
        </section>

        <section className={card}>
          <Title hint="Replies received out of times opened">Which forms get answered</Title>
          {data.forms.length === 0 && <Empty />}
          <ol className="space-y-3">
            {data.forms.map((f, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#edf1ed] text-xs font-bold">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{f.title}</span>
                <span className="text-xs text-[#676d67]">{f.sent} of {f.opened}</span>
                <b className="w-11 text-right text-sm">{percent(f.sent, f.opened)}%</b>
              </li>
            ))}
          </ol>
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
