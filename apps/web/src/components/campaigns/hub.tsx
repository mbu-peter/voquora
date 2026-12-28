"use client";

import { useState } from "react";
import { FaFacebook, FaGoogle, FaInstagram, FaLinkedin, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { AlertTriangle, ArrowRight, ChevronLeft, ChevronRight, GanttChart, Link2, Mail, MessageSquare, Plus, QrCode, Search, Table2 } from "lucide-react";

import { Campaign, channels } from "@/lib/campaigns";

const DAY = 86400000;
const PAGE = 30;
const icons: Record<string, typeof Link2> = { whatsapp: FaWhatsapp as never, email: Mail, sms: MessageSquare, facebook: FaFacebook as never, x: FaXTwitter as never, linkedin: FaLinkedin as never, instagram: FaInstagram as never, google: FaGoogle as never, poster: QrCode };
const statusName = { live: "Running", scheduled: "Upcoming", ended: "Ended" };
const button = "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-subtle disabled:opacity-40";

const midnight = (value: string | Date) => {
  const date = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00`) : new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};
const short = (time: number) => new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const sum = (c: Campaign, key: "visits" | "cta_clicks" | "form_starts" | "responses" | "leads") => c.links.reduce((n, link) => n + link[key], 0);

// Only things the owner can act on.
function problem(c: Campaign) {
  const failed = c.social_accounts?.filter((a) => a.publication?.status === "failed").length ?? 0;
  if (failed) return `${failed} post${failed === 1 ? "" : "s"} failed to send`;
  if (c.status !== "live") return null;
  const left = c.brief.ends ? Math.round((midnight(c.brief.ends) - midnight(new Date())) / DAY) : null;
  if (left !== null && left <= 3) return left <= 0 ? "Ends today" : `Ends in ${left} day${left === 1 ? "" : "s"}`;
  return sum(c, "visits") === 0 ? "No visits yet. Share its links." : null;
}

function when(c: Campaign) {
  const { starts, ends } = c.brief;
  if (starts && ends) return `${short(midnight(starts))} to ${short(midnight(ends))}`;
  if (starts) return `From ${short(midnight(starts))}`;
  return ends ? `Until ${short(midnight(ends))}` : "No dates set";
}

function QuickLook({ campaign, onOpen }: { campaign: Campaign; onOpen: () => void }) {
  const steps = [["Visits", sum(campaign, "visits")], ["Button clicks", sum(campaign, "cta_clicks")], ["Form starts", sum(campaign, "form_starts")], ["Responses", sum(campaign, "responses")], ["Leads", sum(campaign, "leads")]] as const;
  const peak = Math.max(1, ...steps.map((s) => s[1]));
  const warning = problem(campaign);
  return (
    <div className="space-y-4 p-4">
      <div>
        <p className="flex items-center gap-2 font-semibold"><span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: campaign.brief.color }} /><span className="truncate">{campaign.brief.name}</span></p>
        <p className="mt-1 text-xs text-muted">{campaign.brief.goal}, {statusName[campaign.status].toLowerCase()}. {when(campaign)}</p>
      </div>
      {warning && <p className="flex gap-2 rounded-md bg-amber-50 p-2.5 text-xs text-amber-800"><AlertTriangle size={14} className="shrink-0" />{warning}</p>}
      {campaign.brief.message && <p className="line-clamp-3 text-xs leading-5 text-muted">{campaign.brief.message}</p>}
      <dl className="space-y-2">
        {steps.map(([name, value]) => (
          <div key={name} className="text-xs">
            <div className="flex justify-between"><dt>{name}</dt><dd className="font-semibold tabular-nums">{value.toLocaleString()}</dd></div>
            <div className="mt-1 h-1.5 rounded-full bg-subtle"><div className="h-1.5 rounded-full" style={{ width: `${(100 * value) / peak}%`, background: campaign.brief.color }} /></div>
          </div>
        ))}
      </dl>
      <ul className="space-y-1.5 border-t border-line pt-3">
        {campaign.links.map((link) => { const Icon = icons[link.channel] ?? Link2; return <li key={link.channel} className="flex items-center gap-2 text-xs"><Icon size={13} className="text-muted" />{channels[link.channel] ?? link.channel}<span className="ml-auto tabular-nums text-muted">{link.visits.toLocaleString()} visits</span></li>; })}
      </ul>
      <button type="button" onClick={onOpen} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-foreground py-2 text-sm font-medium text-white">Open campaign<ArrowRight size={14} /></button>
    </div>
  );
}

export function CampaignHub({ campaigns, onOpen, onNew }: { campaigns: Campaign[] | null; onOpen: (id: number) => void; onNew: () => void }) {
  const [status, setStatus] = useState<Campaign["status"] | "all">("all");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"timeline" | "results">("timeline");
  const [weeks, setWeeks] = useState(8);
  const [shift, setShift] = useState(0);
  const [focus, setFocus] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [sort, setSort] = useState<"visits" | "leads" | "responses">("visits");

  const all = campaigns ?? [];
  const order = { live: 0, scheduled: 1, ended: 2 };
  const matches = all
    .filter((c) => (status === "all" || c.status === status) && c.brief.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (view === "results" ? sum(b, sort) - sum(a, sort) : order[a.status] - order[b.status] || b.id - a.id));
  const rows = matches.slice(0, limit);
  const current = matches.find((c) => c.id === focus) ?? matches[0];
  const attention = all.filter(problem);

  const today = midnight(new Date());
  const span = weeks * 7;
  const first = new Date(today);
  first.setDate(first.getDate() - ((first.getDay() + 6) % 7) - Math.floor(weeks / 4) * 7 + shift * 7);
  const start = first.getTime();
  const at = (time: number) => ((time - start) / DAY / span) * 100;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));

  return (
    <div className="flex flex-col lg:h-[calc(100vh-76px)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">Campaigns</h1>
          <p className={`text-xs ${attention.length ? "font-medium text-amber-700" : "text-muted"}`}>{campaigns === null ? "Loading..." : attention.length ? `${attention.length} need${attention.length === 1 ? "s" : ""} your attention` : `${all.filter((c) => c.status === "live").length} running now`}</p>
        </div>
        <label className="flex items-center gap-2 rounded-md border border-line px-2.5 focus-within:border-foreground"><Search size={14} className="text-muted" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search campaigns" aria-label="Search campaigns" className="w-44 py-1.5 text-sm outline-none" /></label>
        <button type="button" className={button} aria-pressed={view === "timeline"} onClick={() => setView("timeline")}><GanttChart size={14} />Timeline</button>
        <button type="button" className={button} aria-pressed={view === "results"} onClick={() => setView("results")}><Table2 size={14} />Compare results</button>
        <button type="button" onClick={onNew} className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3.5 py-2 text-xs font-medium text-white"><Plus size={14} />New campaign</button>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        {(["all", "live", "scheduled", "ended"] as const).map((key) => <button key={key} type="button" className={button} aria-pressed={status === key} onClick={() => { setStatus(key); setLimit(PAGE); }}>{key === "all" ? "All" : statusName[key]} <span className="text-muted">{key === "all" ? all.length : all.filter((c) => c.status === key).length}</span></button>)}
        {view === "timeline" && (
          <span className="ml-auto flex items-center gap-1.5">
            <button type="button" className={button} aria-label="Earlier" onClick={() => setShift(shift - weeks / 2)}><ChevronLeft size={14} /></button>
            <button type="button" className={button} onClick={() => setShift(0)}>Today</button>
            <button type="button" className={button} aria-label="Later" onClick={() => setShift(shift + weeks / 2)}><ChevronRight size={14} /></button>
            <select aria-label="Time range" value={weeks} onChange={(e) => { setWeeks(Number(e.target.value)); setShift(0); }} className="rounded-md border border-line bg-white px-2 py-2 text-xs"><option value={4}>4 weeks</option><option value={8}>8 weeks</option><option value={26}>6 months</option></select>
          </span>
        )}
      </div>

      {campaigns !== null && !matches.length ? (
        <div className="m-auto max-w-sm p-10 text-center">
          <GanttChart size={28} className="mx-auto text-muted" />
          <p className="mt-3 font-semibold">{all.length ? "No campaigns match" : "Plan your first campaign"}</p>
          {!all.length && <><p className="mt-1 text-sm text-muted">Promote an offer or event and see it here on a timeline.</p><button type="button" onClick={onNew} className="mt-4 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-white">New campaign</button></>}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-h-0 overflow-auto">
            {view === "timeline" ? (
              <div className="min-w-[640px]">
                <div className="sticky top-0 z-10 flex border-b border-line bg-white text-[11px] text-muted">
                  <span className="w-52 shrink-0 px-4 py-2">Campaign</span>
                  <span className="relative flex-1">{Array.from({ length: weeks }, (_, i) => (weeks <= 8 || i % 4 === 0 ? <span key={i} className="absolute top-2 whitespace-nowrap" style={{ left: `${(i * 100) / weeks}%` }}>{short(start + i * 7 * DAY + DAY / 2)}</span> : null))}</span>
                </div>
                <ul>
                  {rows.map((c) => {
                    const { starts, ends } = c.brief;
                    const left = starts ? at(midnight(starts)) : 0;
                    const right = ends ? at(midnight(ends) + DAY) : 100;
                    const visible = (starts || ends) && right > 0 && left < 100;
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => onOpen(c.id)} onMouseEnter={() => setFocus(c.id)} onFocus={() => setFocus(c.id)} className={`flex w-full items-stretch border-b border-line text-left hover:bg-subtle ${current?.id === c.id ? "bg-subtle" : ""}`}>
                          <span className="w-52 shrink-0 px-4 py-3">
                            <span className="flex items-center gap-1.5 text-sm font-medium">{problem(c) && <AlertTriangle size={13} className="shrink-0 text-amber-600" aria-label={problem(c) ?? ""} />}<span className="truncate">{c.brief.name}</span></span>
                            <span className="mt-1 flex items-center gap-1.5 text-muted">{c.links.slice(0, 6).map((l) => { const Icon = icons[l.channel] ?? Link2; return <Icon key={l.channel} size={11} />; })}</span>
                          </span>
                          <span className="relative flex-1 overflow-hidden" style={{ backgroundImage: "linear-gradient(to right, var(--border) 1px, transparent 1px)", backgroundSize: `${100 / weeks}% 100%` }}>
                            {visible ? (
                              <span className={`absolute top-3 flex h-7 items-center overflow-hidden rounded-md px-2 text-[11px] font-semibold whitespace-nowrap ${c.status === "ended" ? "opacity-50" : ""}`} style={{ left: `${clamp(left)}%`, width: `${Math.max(1, clamp(right) - clamp(left))}%`, background: `color-mix(in srgb, ${c.brief.color} 18%, white)`, borderLeft: `4px solid ${c.brief.color}` }}>{sum(c, "visits").toLocaleString()} visits, {sum(c, "leads").toLocaleString()} leads</span>
                            ) : (
                              <span className="absolute top-4 left-2 text-[11px] text-muted">{when(c)}</span>
                            )}
                            {at(today) >= 0 && at(today) <= 100 && <span className="absolute inset-y-0 w-0.5 bg-rose-500" style={{ left: `${at(today + DAY / 2)}%` }} />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <table className="w-full min-w-[560px] text-right text-sm tabular-nums">
                <thead className="sticky top-0 border-b border-line bg-white text-xs text-muted">
                  <tr><th className="px-4 py-2 text-left font-medium">Campaign</th>{(["visits", "responses", "leads"] as const).map((key) => <th key={key} className="px-4 py-2 font-medium capitalize"><button type="button" aria-pressed={sort === key} onClick={() => setSort(key)} className="capitalize aria-pressed:font-bold aria-pressed:text-foreground">{key}{sort === key ? " ↓" : ""}</button></th>)}<th className="px-4 py-2 font-medium">Leads per 100 visits</th></tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} onMouseEnter={() => setFocus(c.id)} className="border-b border-line hover:bg-subtle">
                      <td className="px-4 py-3 text-left"><button type="button" onClick={() => onOpen(c.id)} onFocus={() => setFocus(c.id)} className="flex items-center gap-2 font-medium hover:text-link"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.brief.color }} />{c.brief.name}</button></td>
                      <td className="px-4">{sum(c, "visits").toLocaleString()}</td><td className="px-4">{sum(c, "responses").toLocaleString()}</td><td className="px-4">{sum(c, "leads").toLocaleString()}</td>
                      <td className="px-4">{sum(c, "visits") ? ((100 * sum(c, "leads")) / sum(c, "visits")).toFixed(1) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {matches.length > rows.length && <button type="button" onClick={() => setLimit(limit + PAGE)} className="w-full py-3 text-xs font-medium text-link">Show more ({matches.length - rows.length} left)</button>}
          </div>
          {current && <aside aria-label="Quick look" className="hidden min-h-0 overflow-y-auto border-l border-line xl:block"><QuickLook campaign={current} onOpen={() => onOpen(current.id)} /></aside>}
        </div>
      )}
    </div>
  );
}
