"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, AtSign, Check, RefreshCw, ShieldCheck, Users } from "lucide-react";

import { checkChannel, ChannelStat, ChannelStats, getChannelStats } from "@/lib/channels";
import { oauthStartUrl } from "@/lib/reputation";

const number = (value: number | null) => (value === null ? "—" : value.toLocaleString());
const ago = (value: string | null) => {
  if (!value) return "never";
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  return minutes < 2 ? "just now" : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} d ago`;
};

const endsSoon = (value: string | null | undefined) => !!value && new Date(value).getTime() - Date.now() < 14 * 86400000;

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <p className="text-[11px] text-[var(--muted)]">The trend appears after two days of data.</p>;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${high === low ? 14 : 28 - ((v - low) / (high - low)) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-10 w-full" role="img" aria-label="Followers over the last 30 days">
      <polyline points={points} fill="none" stroke="#29483d" strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Card({ item, onChecked }: { item: ChannelStat; onChecked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const health = item.health;
  const change = item.followers_change_30d;
  const soon = endsSoon(health?.data_access_expires_at);

  async function check() {
    setBusy(true);
    setError("");
    try {
      await checkChannel(item.id);
      onChecked();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const bad = item.status === "reconnect" || health?.valid === false;
  const warn = !bad && (item.status === "error" || !!health?.missing.length || !!soon);

  return (
    <article className="flex flex-col rounded-lg border border-[var(--border)] bg-white p-5">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white ${item.provider === "facebook" ? "bg-[#1d4ed8]" : "bg-[#be185d]"}`}>{item.provider === "facebook" ? "f" : <AtSign size={18} />}</span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{item.name}</h3>
          <p className="text-[11px] text-[var(--muted)] capitalize">{item.provider}{item.handle ? ` · ${item.handle}` : ""}</p>
        </div>
        <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold ${bad ? "bg-rose-50 text-rose-800" : warn ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
          {bad || warn ? <AlertTriangle size={11} /> : <ShieldCheck size={11} />}{bad ? "Reconnect" : warn ? "Needs attention" : "Healthy"}
        </span>
      </div>

      <div className="mt-5 flex items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--muted)]"><Users size={12} /> Followers</p>
          <p className="text-lg font-semibold tracking-tight">{number(item.followers)}</p>
        </div>
        {change !== null && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${change >= 0 ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{change >= 0 ? "+" : ""}{change.toLocaleString()} in 30 days</span>}
      </div>
      <div className="mt-2"><Spark values={item.history.flatMap((h) => (h.followers === null ? [] : [h.followers]))} /></div>

      <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
        {[["Posts", item.posts_30d], ["Reactions", item.likes_30d], ["Comments", item.comments_30d], ["Shares", item.shares_30d]].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl bg-[var(--subtle)] p-2.5"><dd className="text-base font-semibold">{number(value as number | null)}</dd><dt className="text-[10px] text-[var(--muted)]">{label}</dt></div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-[var(--foreground)]">{item.engagement_rate === null ? "Engagement rate appears once followers and posts are known." : <>Engagement rate <b>{item.engagement_rate}%</b> of followers, over the last 30 days.</>}</p>

      {(bad || !!health?.missing.length || soon || item.last_error) && (
        <div role="alert" className="mt-4 space-y-2 rounded-xl bg-[#fff6e5] p-3 text-xs text-[#7a4d00]">
          {item.last_error && <p>{item.last_error}</p>}
          {!!health?.missing.length && <p><b>Missing permissions:</b> {health.missing.join(", ")}. Reconnect to grant them.</p>}
          {soon && <p>Meta data access ends {new Date(health!.data_access_expires_at!).toLocaleDateString()}. Reconnect before then to keep syncing.</p>}
          <a href={oauthStartUrl("meta")} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--foreground)] px-3 py-1.5 font-semibold text-white"><RefreshCw size={12} /> Reconnect Facebook & Instagram</a>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}

      <div className="mt-auto flex items-center justify-between pt-4 text-[11px] text-[var(--muted)]">
        <span>{health ? `Checked ${ago(health.checked_at)}` : "Not checked yet"} · synced {ago(item.last_synced_at)}</span>
        <button onClick={check} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 font-medium text-[var(--foreground)] disabled:opacity-50">{busy ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />} Check now</button>
      </div>
    </article>
  );
}

export function ChannelHealth() {
  const [data, setData] = useState<ChannelStats | null>(null);
  const load = useCallback(() => {
    getChannelStats().then(setData).catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  if (!data || data.connections.length === 0) return null;

  return (
    <section aria-label="Facebook and Instagram performance" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold tracking-tight text-2xl text-[var(--foreground)]">Facebook & Instagram performance</h2>
          <p className="text-xs text-[var(--muted)]">Audience and engagement for each connected Page or account, updated every few hours.</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-[11px] font-medium ${data.webhooks_ready ? "bg-emerald-50 text-emerald-800" : "bg-[var(--subtle)] text-[var(--muted)]"}`}>{data.webhooks_ready ? "Real-time updates on" : "Checking for new comments every 15 minutes"}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.connections.map((item) => <Card key={item.id} item={item} onChecked={load} />)}</div>
    </section>
  );
}
