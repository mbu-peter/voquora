"use client";

import { useEffect, useState } from "react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

interface Data {
  views: number;
  starts: number;
  submissions: number;
  visits: number;
  clicks: number;
  median_seconds: number | null;
  devices: [string, number][];
  sources: [string, number][];
  forms: { title: string; views: number; starts: number; submissions: number }[];
}

const card = "rounded-2xl border border-[#e5e6df] bg-white p-6";
const percent = (part: number, whole: number) => (whole ? Math.min(100, Math.round((100 * part) / whole)) : 0);

function Bars({ title, rows, total }: { title: string; rows: [string, number][]; total: number }) {
  return (
    <section className={card}>
      <h2 className="mb-4 text-[15px] font-semibold text-[#2b332d]">{title}</h2>
      {rows.length === 0 && <p className="text-sm text-[#8a8f89]">No data yet.</p>}
      <div className="space-y-3">
        {rows.map(([label, count]) => (
          <div key={label}>
            <div className="mb-1 flex justify-between gap-3 text-xs">
              <span className="truncate capitalize">{label}</span>
              <span className="text-[#676d67]">{count} · {percent(count, total)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#e9ebe4]">
              <div className="h-full rounded-full bg-[#29483d] transition-all duration-700" style={{ width: `${percent(count, total)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Insights() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    request<Data>(`/insights?days=${days}`)
      .then((next) => current && setData(next))
      .catch((e) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [days]);

  const arrivals = data ? data.views + data.visits : 0;
  const time = data?.median_seconds;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">Insights</h1>
          <p className="mt-1 text-sm text-[#676d67]">How people move through your forms and campaigns.</p>
        </div>
        <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-[#d9dbd3] bg-white px-3 py-2 text-sm">
          {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {data && (
        <>
          <section className="grid gap-4 sm:grid-cols-3">
            {[
              ["Completion rate", `${percent(data.submissions, data.views)}%`, `${data.submissions} of ${data.views} form views`],
              ["Typical time to complete", time == null ? "—" : time < 60 ? `${time}s` : `${Math.floor(time / 60)}m ${time % 60}s`, "Median"],
              ["Campaign clicks", String(data.clicks), `from ${data.visits} landing page visits`],
            ].map(([label, value, note]) => (
              <div key={label} className={card}>
                <p className="text-xs text-[#676d67]">{label}</p>
                <p className="mt-2 text-[32px] font-semibold tracking-[-1px]">{value}</p>
                <p className="text-[11px] text-[#8a8f89]">{note}</p>
              </div>
            ))}
          </section>

          <Bars title="Form funnel" total={data.views} rows={data.views ? [["Viewed", data.views], ["Started", data.starts], ["Submitted", data.submissions]] : []} />

          <div className="grid gap-4 md:grid-cols-2">
            <Bars title="Devices" total={arrivals} rows={data.devices} />
            <Bars title="Where people came from" total={arrivals} rows={data.sources} />
          </div>

          <section className={`${card} overflow-x-auto`}>
            <h2 className="mb-4 text-[15px] font-semibold">By form</h2>
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="text-xs text-[#8a8f89]">
                <tr>{["Form", "Views", "Started", "Submitted", "Completion"].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {data.forms.map((f, i) => (
                  <tr key={i} className="border-t border-[#e5e6df]">
                    <td className="py-3">{f.title}</td><td>{f.views}</td><td>{f.starts}</td><td>{f.submissions}</td><td>{percent(f.submissions, f.views)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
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
