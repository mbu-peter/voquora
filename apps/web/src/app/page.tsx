"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Megaphone, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";
import { channels as channelNames } from "@/lib/campaigns";
import { listProjects, Project } from "@/lib/projects";

interface Reply { id: number; name: string; form: string; text: string; score: number | null; at: string }
interface Topic { word: string; count: number; example: string }
interface Channel { channel: string; reach: number; likes: number; comments: number; shares: number; negative: number; visits: number; replies: number }
interface Summary {
  responses: number; quotable: number; published_forms: number; rating_percent: number | null; unhappy: number;
  activity: { date: string; count: number }[];
  channels: Channel[]; topics: Topic[]; complaints: Topic[]; attention: Reply[]; recent: Reply[];
}

function Box({ title, href, action, children, className = "" }: { title: string; href: string; action: string; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col rounded-md bg-white p-5 shadow-sm ${className}`}>
      <h2 className="mb-4 text-lg font-bold tracking-tight text-[#111]">{title}</h2>
      <div className="flex-1">{children}</div>
      <Link href={href} className="mt-4 flex items-center text-[13px] text-[#1f6f5c] hover:text-[#b45309] hover:underline">
        {action} <ChevronRight size={14} />
      </Link>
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

const Nothing = ({ children }: { children: string }) => <p className="text-sm text-[#777]">{children}</p>;

function Dashboard() {
  const [data, setData] = useState<Summary | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    request<Summary>("/overview").then(setData).catch((e) => setError(e.message));
    listProjects().then(setProjects).catch((e) => setError(e.message));
  }, []);

  if (!data) return <p className="p-10 text-sm text-[#777]">{error || "Loading your dashboard..."}</p>;

  const peak = Math.max(1, ...data.activity.map((a) => a.count));
  const topics = data.complaints.length ? data.complaints : data.topics;

  return (
    <div className="min-h-[calc(100vh-76px)] bg-[#eaeded]">
      <div className="bg-[#14241e] px-5 pt-5 pb-24 text-white">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/responses?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q")))}`);
          }}
          className="mx-auto flex max-w-2xl overflow-hidden rounded-md bg-white focus-within:ring-4 focus-within:ring-[#f0a02a]"
        >
          <input name="q" aria-label="Search what people said" placeholder="Search what people said" maxLength={100} className="min-w-0 flex-1 px-4 py-2.5 text-sm text-[#111] outline-none" />
          <button aria-label="Search" className="bg-[#f0a02a] px-5 text-[#14241e]"><Search size={18} /></button>
        </form>
        <dl className="mx-auto mt-5 flex max-w-4xl flex-wrap justify-center gap-x-10 gap-y-3 text-center">
          {[["Voices heard", data.responses], ["Satisfaction", data.rating_percent === null ? "—" : `${data.rating_percent}%`], ["Need attention", data.unhappy], ["Quotable", data.quotable], ["Live forms", data.published_forms]].map(([label, value]) => (
            <div key={label}>
              <dd className="text-2xl font-bold">{value}</dd>
              <dt className="text-[11px] text-white/60">{label}</dt>
            </div>
          ))}
        </dl>
      </div>

      <div className="mx-auto -mt-16 grid max-w-[1400px] gap-5 px-5 pb-10 md:grid-cols-2 xl:grid-cols-4">
        <Box title="Needs your attention" href="/responses" action="See all replies">
          {data.attention.length === 0 && <Nothing>No unhappy replies. Nicely done.</Nothing>}
          <ul className="divide-y divide-[#eee]">
            {data.attention.map((r) => (
              <li key={r.id} className="flex gap-3 py-2.5">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#c7511f]" />
                <div className="min-w-0">
                  <Pop label={<span className="line-clamp-1 text-sm text-[#1f6f5c] hover:underline">{r.text || r.form}</span>}>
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
              <div key={t.word} className="rounded-md bg-[#f7f8f8] p-3">
                <Pop label={<><b className="block text-2xl">{t.count}</b><span className="text-sm capitalize">{t.word}</span></>}>“{t.example}”</Pop>
              </div>
            ))}
          </div>
        </Box>

        <Box title="Replies this fortnight" href="/insights" action="See the trend">
          <div className="flex h-40 items-end gap-1">
            {data.activity.map((a) => (
              <div key={a.date} title={`${a.date}: ${a.count}`} className="flex-1 rounded-t-sm bg-[#2f6f5b] transition hover:bg-[#f0a02a]" style={{ height: `${a.count ? (a.count / peak) * 100 : 2}%` }} />
            ))}
          </div>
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

        <Box title="Channel scoreboard" href="/campaigns" action="Add numbers in a campaign" className="md:col-span-2 xl:col-span-3">
          {data.channels.length === 0 ? <Nothing>Create a campaign to compare channels.</Nothing> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-right text-sm">
                <thead className="text-xs text-[#777]">
                  <tr><th className="pb-2 text-left font-medium">Channel</th>{["Reach", "Likes", "Comments", "Shares", "Negative", "Visits", "Replies"].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data.channels.map((c) => (
                    <tr key={c.channel} className="border-t border-[#eee] hover:bg-[#f7f8f8]">
                      <td className="py-2.5 text-left font-medium"><Megaphone size={14} className="mr-2 inline text-[#c7511f]" />{channelNames[c.channel]}</td>
                      {[c.reach, c.likes, c.comments, c.shares, c.negative, c.visits, c.replies].map((n, i) => <td key={i}>{n.toLocaleString()}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Box>

        <Box title="Latest voices" href="/responses" action="Open the inbox">
          {data.recent.length === 0 && <Nothing>Nothing yet.</Nothing>}
          <ul className="space-y-3">
            {data.recent.slice(0, 4).map((r) => (
              <li key={r.id} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#14241e] text-xs font-bold text-white">{r.name.charAt(0)}</span>
                <div className="min-w-0">
                  <Pop label={<span className="text-sm text-[#1f6f5c] hover:underline">{r.name}</span>}>{r.text || "Rating only"}<br /><i>{r.form}</i></Pop>
                  <p className="text-[11px] text-[#777]">{new Date(r.at).toLocaleDateString()}</p>
                </div>
              </li>
            ))}
          </ul>
        </Box>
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
