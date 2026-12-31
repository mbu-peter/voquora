"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, BarChart3, Globe2, Users, RefreshCw, UserRoundPlus, MousePointerClick, type LucideIcon } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AiInsightsPanel } from "@/components/analytics/ai-insights";
import { getWebsiteAnalytics, WebsiteAnalytics } from "@/lib/website-analytics";

const periods = [7, 30, 90] as const;
type Period = typeof periods[number];
const leadStatuses = ["new", "contacted", "qualified", "converted", "archived"];

function number(value: number) {
  return new Intl.NumberFormat().format(value);
}

function Metric({ label, value, hint, icon: Icon }: {
  label: string; value: string; hint: string; icon: LucideIcon;
}) {
  return (
    <article className="rounded-lg border border-[var(--border)] bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(31,45,36,0.06)] motion-reduce:transform-none motion-reduce:transition-none">
      <div className="flex items-center justify-between">
        <p className="text-sm text-[var(--muted)]">{label}</p>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--subtle)] text-[var(--foreground)]"><Icon size={17} /></span>
      </div>
      <p className="mt-4 text-[30px] font-semibold tracking-[-1.2px] text-[var(--foreground)]">{value}</p>
      <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>
    </article>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return <div className="rounded-xl border border-dashed border-[var(--border)] px-5 py-9 text-center">
    <p className="text-sm font-medium text-[var(--foreground)]">{title}</p>
    <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-[var(--muted)]">{body}</p>
  </div>;
}

function Bars({ rows, empty }: { rows: { label: string; value: number }[]; empty: string }) {
  if (!rows.length) return <p className="mt-4 text-xs leading-5 text-[var(--muted)]">{empty}</p>;
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="mt-4 space-y-3">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="mb-1 flex justify-between gap-3 text-xs">
            <span className="truncate font-medium text-[var(--foreground)]">{row.label}</span>
            <span className="shrink-0 tabular-nums text-[var(--muted)]">{number(row.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--subtle)]">
            <div className="h-full rounded-full bg-[var(--muted)]" style={{ width: `${row.value / max * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function countryName(code: string) {
  if (code === "Unknown" || code.length !== 2) return code;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function Analytics() {
  const [period, setPeriod] = useState<Period>(30);
  const [data, setData] = useState<WebsiteAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const load = useCallback(async (nextPeriod: Period) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    setData(null);
    try {
      const result = await getWebsiteAnalytics(nextPeriod);
      if (currentRequest !== requestId.current) return;
      setData(result);
    } catch (e) {
      if (currentRequest !== requestId.current) return;
      setError((e as Error).message);
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(() => load(period)); }, [load, period]);

  const maxViews = Math.max(1, ...(data?.daily.map((item) => item.views) ?? [1]));
  const topSource = data?.sources[0];
  const bestPage = data?.top_pages[0];

  return (
    <div className="mx-auto max-w-[1180px] space-y-6 px-5 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Your website, at a glance</p>
          <h1 className="mt-1 font-semibold tracking-tight text-[34px] tracking-[-1px] text-[var(--foreground)]">Website performance</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">See how people find your website and whether those visits turn into enquiries.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-[var(--border)] bg-white p-1" aria-label="Reporting period">
            {periods.map((item) => <button key={item} type="button" onClick={() => setPeriod(item)} aria-pressed={period === item} className={`rounded-lg px-3 py-2 text-xs transition-colors ${period === item ? "bg-[var(--foreground)] text-white" : "text-[var(--muted)] hover:bg-[var(--subtle)]"}`}>{item} days</button>)}
          </div>
          <button type="button" onClick={() => void load(period)} aria-label="Refresh analytics" className="rounded-xl border border-[var(--border)] bg-white p-2.5 text-[var(--muted)] transition hover:bg-[var(--subtle)]"><RefreshCw size={15} className={loading ? "animate-spin" : ""} /></button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map((i) => <div key={i} className="h-36 animate-pulse rounded-lg bg-[var(--subtle)]" />)}</div>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Metric label="Website visits" value={number(data.page_views)} hint={`Page views in the last ${period} days`} icon={Globe2} />
            <Metric label="Visitor sessions" value={number(data.sessions)} hint="Visits grouped into browsing sessions" icon={Users} />
            <Metric label="New leads" value={number(data.leads)} hint="Enquiries received from your website" icon={UserRoundPlus} />
            <Metric label="Conversions" value={number(data.conversions)} hint="Business outcomes recorded by your website" icon={BarChart3} />
            <Metric label="Widget interactions" value={number(data.widget_interactions)} hint="Engagement with Voquora widgets" icon={MousePointerClick} />
          </div>

          {data.sessions === 0 ? (
            <section className="rounded-lg border border-[var(--border)] bg-white p-6">
              <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--subtle)] text-[var(--foreground)]"><Globe2 size={19} /></span><div><h2 className="text-base font-semibold text-[var(--foreground)]">{data.websites === 0 ? "Connect your website to get started" : "Your analytics will appear here"}</h2><p className="mt-1 text-sm text-[var(--muted)]">{data.websites === 0 ? "Add your website once. Voquora will then measure visits and help you collect enquiries." : "Your website is connected, but Voquora has not received any visits yet."}</p></div></div>
              <ol className="mt-5 grid gap-3 md:grid-cols-3">
                {(data.websites === 0
                  ? [["1. Add your website", "Enter your website name and domain."], ["2. Share the setup note", "Send the installation instructions to whoever manages your website."], ["3. Start collecting insights", "Visits and enquiries will appear once tracking is active."]]
                  : [["1. Check the installation", "Make sure the Voquora tracker is installed on your website."], ["2. Check visitor consent", "Visit your website and allow analytics in its consent banner."], ["3. Return to this dashboard", "Your visits and enquiries will appear automatically."]]
                ).map(([title, body]) => <li key={title} className="rounded-xl bg-[var(--subtle)] p-4"><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{body}</p></li>)}
              </ol>
              <Link href="/websites" className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[var(--foreground)] hover:underline">{data.websites === 0 ? "Connect your website" : "Check website setup"} <ArrowUpRight size={15} /></Link>
            </section>
          ) : (
            <>
              <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-[var(--foreground)]">Visits over time</h2><p className="mt-1 text-xs text-[var(--muted)]">Daily page views during this period</p></div><span className="text-xs text-[var(--muted)]">Last {period} days</span></div>
                  {data.daily.length ? <div className="mt-6 flex h-44 items-end gap-1.5 sm:gap-2">
                    {data.daily.map((item) => <div key={item.date} className="group flex h-full min-w-0 flex-1 flex-col justify-end" title={`${item.views} visits · ${item.date}`}>
                      <div className="mb-1 text-center text-[9px] text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-100">{item.views}</div>
                      <div className="min-h-[3px] rounded-t-md bg-[var(--muted)] transition-[height,opacity] duration-300 group-hover:bg-[var(--foreground)]" style={{ height: `${Math.max(2, item.views / maxViews * 100)}%` }} />
                    </div>)}
                  </div> : <Empty title="No visit history yet" body="Once people visit your website, the daily activity will appear here." />}
                  <div className="mt-3 flex justify-between text-[10px] text-[var(--muted)]"><span>{data.daily[0]?.date ?? ""}</span><span>{data.daily[data.daily.length - 1]?.date ?? ""}</span></div>
                </section>

                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">Where visitors come from</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Campaign links, referring websites and direct visits</p>
                  {data.sources.length ? <div className="mt-5 space-y-4">{data.sources.map((source, index) => {
                    const max = data.sources[0]?.visits || 1;
                    return <div key={source.source}><div className="mb-1.5 flex justify-between text-xs"><span className="font-medium text-[var(--foreground)]">{source.source}</span><span className="tabular-nums text-[var(--muted)]">{number(source.visits)} visits</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--subtle)]"><div className="h-full rounded-full bg-[var(--muted)] transition-[width] duration-500" style={{ width: `${source.visits / max * 100}%` }} /></div></div>
                  })}</div> : <div className="mt-5"><Empty title="No campaign sources yet" body="Add campaign tracking links to understand which channels bring visitors to your website." /></div>}
                </section>
              </div>

              <div className="grid gap-5 xl:grid-cols-4">
                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">Device mix</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Sessions by device, with engagement quality</p>
                  <div className="mt-4 flex gap-6 border-b border-[var(--subtle)] pb-4">
                    <div><p className="text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">Pages / session</p><p className="mt-1 text-xl font-semibold text-[var(--foreground)]">{data.pages_per_session.toFixed(2)}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">Bounce rate</p><p className="mt-1 text-xl font-semibold text-[var(--foreground)]">{data.bounce_rate}%</p></div>
                  </div>
                  <Bars rows={data.devices.map((item) => ({ label: item.device === "unknown" ? "Unknown" : item.device.charAt(0).toUpperCase() + item.device.slice(1), value: item.sessions }))} empty="Device data appears with the first visits." />
                </section>

                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">Locations</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Coarse country and city from edge headers. No raw IP is stored.</p>
                  <Bars rows={data.countries.map((item) => ({ label: countryName(item.country), value: item.sessions }))} empty="No location data yet. Edge headers are available behind Vercel, Cloudflare or CloudFront." />
                  {data.cities.length > 0 && (
                    <div className="mt-4 border-t border-[var(--subtle)] pt-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Top cities</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {data.cities.slice(0, 4).map((item) => <span key={item.city} className="rounded-full bg-[var(--subtle)] px-2 py-0.5 text-[10px] text-[var(--muted)]">{item.city} · {item.sessions}</span>)}
                      </div>
                    </div>
                  )}
                </section>

                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">Lead pipeline</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Leads in this period by their current status</p>
                  <Bars
                    rows={data.leads === 0 ? [] : leadStatuses.map((status) => ({ label: status.charAt(0).toUpperCase() + status.slice(1), value: data.lead_statuses[status] ?? 0 }))}
                    empty="No leads in this period yet."
                  />
                </section>

                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">Lead sources</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Where new enquiries came from</p>
                  {data.lead_sources.length ? (
                    <ul className="mt-3 space-y-2">
                      {data.lead_sources.map((item) => <li key={item.source} className="flex justify-between gap-3 text-xs"><span className="truncate text-[var(--foreground)]">{item.source}</span><b className="shrink-0 tabular-nums text-[var(--foreground)]">{number(item.leads)}</b></li>)}
                    </ul>
                  ) : <p className="mt-3 text-xs leading-5 text-[var(--muted)]">No lead source data yet.</p>}
                  {data.top_campaigns.length > 0 && (
                    <div className="mt-4 border-t border-[var(--subtle)] pt-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Top campaigns</p>
                      <ul className="mt-2 space-y-2">
                        {data.top_campaigns.map((item) => <li key={item.campaign} className="flex justify-between gap-3 text-xs"><span className="truncate text-[var(--foreground)]">{item.campaign}</span><b className="shrink-0 tabular-nums text-[var(--foreground)]">{number(item.leads)}</b></li>)}
                      </ul>
                    </div>
                  )}
                </section>
              </div>

              <div className="grid gap-5 xl:grid-cols-2">
                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">Most visited pages</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">Pages people viewed most often</p>
                  {data.top_pages.length ? <div className="mt-4 divide-y divide-[var(--subtle)]">{data.top_pages.map((item) => <div key={item.page} className="flex items-center justify-between gap-4 py-3"><span className="min-w-0 truncate text-xs text-[var(--foreground)]" title={item.page}>{item.page}</span><span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--foreground)]">{number(item.views)}</span></div>)}</div> : <div className="mt-4"><Empty title="No page data yet" body="Page activity will appear here after your tracker is installed." /></div>}
                </section>
                <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">What this means</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">A quick read of your website activity</p>
                  <div className="mt-4 space-y-3">
                    <div className="rounded-xl bg-[var(--subtle)] p-4"><p className="text-xs font-semibold text-[var(--foreground)]">Visitor-to-lead rate</p><p className="mt-1 text-2xl font-semibold text-[var(--foreground)]">{data.lead_conversion_percent}%</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">The share of visitor sessions that resulted in an enquiry. This is a simple rate, not proof that a particular campaign caused the enquiry.</p></div>
                    <div className="rounded-xl border border-[var(--subtle)] p-4"><p className="text-xs text-[var(--muted)]">Top traffic source</p><p className="mt-1 text-sm font-semibold text-[var(--foreground)]">{topSource?.source ?? "Not available yet"}</p><p className="mt-1 text-xs text-[var(--muted)]">{topSource ? `${number(topSource.visits)} page views with this source` : "Use UTM-tagged links to identify campaign traffic."}</p></div>
                    <div className="rounded-xl border border-[var(--subtle)] p-4"><p className="text-xs text-[var(--muted)]">Most visited page</p><p className="mt-1 truncate text-sm font-semibold text-[var(--foreground)]" title={bestPage?.page}>{bestPage?.page ?? "Not available yet"}</p><p className="mt-1 text-xs text-[var(--muted)]">{bestPage ? `${number(bestPage.views)} page views` : "Your most visited pages will appear here."}</p></div>
                  </div>
                </section>
              </div>

              <section className="rounded-lg border border-[var(--border)] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-[var(--foreground)]">Recent enquiries</h2><p className="mt-1 text-xs text-[var(--muted)]">People who have contacted your business through your website</p></div><Link href="/leads" className="text-xs font-semibold text-[var(--foreground)] hover:underline">View all leads <ArrowUpRight size={13} className="inline" /></Link></div>
                {data.recent_leads.length ? <div className="mt-4 divide-y divide-[var(--subtle)]">{data.recent_leads.map((lead) => <div key={lead.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-[var(--foreground)]">{lead.name}</p><p className="truncate text-xs text-[var(--muted)]">{lead.email}{lead.utm_source ? ` · via ${lead.utm_source}` : ""}</p></div><span className="rounded-full bg-[var(--subtle)] px-2.5 py-1 text-[10px] capitalize text-[var(--foreground)]">{lead.status}</span></div>)}</div> : <div className="mt-4"><Empty title="No enquiries yet" body="Leads collected through your website forms and Voquora lead widget will appear here." /></div>}
              </section>
            </>
          )}
          <AiInsightsPanel key={period} days={period} />
        </>
      ) : null}
    </div>
  );
}

export default function WebsiteAnalyticsPage() {
  return <ProtectedRoute><main className="flex min-h-screen bg-[var(--subtle)]"><div className="hidden lg:block"><AppSidebar /></div><div className="min-w-0 flex-1"><AppHeader title="Website performance" /><Analytics /></div></main></ProtectedRoute>;
}
