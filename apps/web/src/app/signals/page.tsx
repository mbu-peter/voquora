"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bolt, CheckCheck, Globe, Inbox, MessageSquareText, RefreshCw, Search, Sparkles, UserRound, X } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { getReplyInfo, ReplyInfo, sendReply } from "@/lib/channels";
import { createAction, listSignals, markSignal, pipelineStatus, PipelineStatus, runPipeline, Signal, SignalPage } from "@/lib/loop";

const tones = { positive: "#2f7d5b", neutral: "#8a8f89", mixed: "#d99a3d", negative: "#c2410c" };
const sources = { form: MessageSquareText, lead: UserRound, mention: Globe };
const tabs = [["all", "Everything"], ["negative", "Unhappy"], ["urgent", "Urgent"], ["leads", "Leads"], ["new", "Not yet seen"]] as const;
const ago = (value: string) => {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  return minutes < 60 ? `${Math.max(minutes, 1)}m` : minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`;
};

function Detail({ signal, onClose, onChanged }: { signal: Signal; onClose: () => void; onChanged: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<ReplyInfo | null>(null);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    if (signal.source === "mention" && ["facebook", "instagram"].includes(signal.label))
      getReplyInfo(signal.source_id).then(setReply).catch(() => setReply(null));
  }, [signal]);

  async function respond() {
    setBusy(true);
    setError("");
    try {
      const done = await sendReply(signal.source_id, message);
      setReply({ can_reply: false, reason: null, replied: done });
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(task: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await task();
      onChanged();
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const rows: [string, string][] = [
    ["Mood", signal.sentiment ?? "Not analysed yet"], ["Urgency", `${signal.urgency} of 3`], ["Intent", signal.intent ?? "—"],
    ["Language", signal.language === "sw" ? "Swahili" : signal.language === "en" ? "English" : (signal.language ?? "—")],
    ["Analysed by", signal.method === "llm" ? "AI model" : "Voquora rules"], ["Rating", signal.rating_pct == null ? "—" : `${signal.rating_pct}%`],
  ];

  return (
    <dialog ref={dialog} onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()} className="mt-0 mr-0 mb-0 ml-auto h-dvh max-h-none w-full max-w-md bg-white p-0 shadow-2xl backdrop:bg-black/30">
      <div className="flex min-h-full flex-col p-7">
        <div className="flex items-start justify-between">
          <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">{signal.label}</p>
          <button aria-label="Close" onClick={() => dialog.current?.close()} className="rounded-full p-1.5 hover:bg-[var(--subtle)]"><X size={18} /></button>
        </div>
        <p className="mt-4 font-semibold tracking-tight text-2xl leading-snug break-words whitespace-pre-wrap">{signal.text || "A rating with no written comment."}</p>
        <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
          {rows.map(([k, v]) => <div key={k} className="rounded-xl bg-[var(--subtle)] p-3"><dt className="text-[11px] text-[var(--muted)]">{k}</dt><dd className="font-medium capitalize">{v}</dd></div>)}
        </dl>
        {!!signal.themes?.length && <div className="mt-4 flex flex-wrap gap-2">{signal.themes.map((t) => <span key={t} className="rounded-full bg-[var(--subtle)] px-3 py-1 text-xs">{t}</span>)}</div>}
        {reply?.can_reply && (
          <div className="mt-5 rounded-lg border border-[var(--border)] p-4">
            <label htmlFor="reply" className="text-xs font-semibold text-[var(--foreground)]">Reply publicly on {signal.label}</label>
            <textarea id="reply" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write a helpful, human reply" className="mt-2 w-full rounded-xl border border-[var(--border)] p-3 text-sm outline-none focus:border-[var(--foreground)]" />
            <button disabled={busy || !message.trim()} onClick={respond} className="mt-2 rounded-full bg-[#1d4ed8] px-5 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy ? "Sending..." : "Send reply"}</button>
          </div>
        )}
        {reply?.replied && <p className="mt-5 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{sent ? "Reply sent." : "You have already replied"} on {new Date(reply.replied.at).toLocaleDateString()}.</p>}
        {reply && !reply.can_reply && !reply.replied && reply.reason && <p className="mt-5 text-xs text-[var(--muted)]">{reply.reason}</p>}
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-8">
          <button disabled={busy} onClick={() => act(() => createAction({ title: `Follow up: ${signal.label}`.slice(0, 160), detail: signal.text.slice(0, 500), priority: signal.urgency >= 2 ? "urgent" : signal.sentiment === "negative" ? "high" : "medium", evidence: [signal.id] }))} className="inline-flex items-center gap-2 rounded-full bg-[var(--foreground)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"><Bolt size={15} /> Turn into an action</button>
          {signal.status === "new" && <button disabled={busy} onClick={() => act(() => markSignal(signal.id, "reviewed"))} className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] px-5 py-3 text-sm font-medium"><CheckCheck size={15} /> Mark as seen</button>}
        </div>
      </div>
    </dialog>
  );
}

function Signals() {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("all");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<SignalPage | null>(null);
  const [status, setStatus] = useState<PipelineStatus | null>(null);
  const [open, setOpen] = useState<Signal | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const params: Record<string, string> = { q: query, offset: String(offset), limit: "25" };
    if (tab === "negative") params.sentiment = "negative";
    if (tab === "urgent") params.min_urgency = "2";
    if (tab === "leads") params.source = "lead";
    if (tab === "new") params.status = "new";
    listSignals(params).then(setData).catch((e) => setError(e.message));
    pipelineStatus().then(setStatus).catch(() => {});
  }, [tab, query, offset]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  async function refresh() {
    setRunning(true);
    try {
      await runPipeline();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-semibold tracking-tight text-lg tracking-tight text-[var(--foreground)]">Signals</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Everything customers say, from every source, read and ranked for you.</p>
        </div>
        <button onClick={refresh} disabled={running} className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-white px-4 py-2.5 text-xs font-medium disabled:opacity-60"><RefreshCw size={14} className={running ? "animate-spin" : ""} /> Analyse new items</button>
      </div>

      {status && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-[var(--foreground)] px-5 py-3 text-xs text-white/80">
          <span className="flex items-center gap-2"><Sparkles size={14} className="text-[#f0a02a]" />{status.ai.configured ? `AI: ${status.ai.provider} ${status.ai.model}` : "AI not connected, using Voquora’s built-in reading"}</span>
          <span>{status.by_ai} read by AI · {status.by_rules} by rules · {status.waiting} waiting</span>
          <span>{status.email_configured ? "Email alerts on" : "Email alerts off (set SMTP on the server)"}{status.email.pending ? ` · ${status.email.pending} queued` : ""}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-full bg-white p-1 shadow-sm">
          {tabs.map(([key, label]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setOffset(0); }} className="rounded-full px-4 py-2 text-xs font-medium text-[var(--muted)] aria-pressed:bg-[var(--foreground)] aria-pressed:text-white">
              {label}{data && <span className="ml-1.5 opacity-60">{key === "all" ? data.counts.all : data.counts[key]}</span>}
            </button>
          ))}
        </div>
        <label className="relative min-w-[200px] flex-1">
          <Search size={15} className="absolute top-3 left-3 text-[var(--muted)]" />
          <input type="search" aria-label="Search signals" placeholder="Search what people said" maxLength={100} value={query} onChange={(e) => { setQuery(e.target.value); setOffset(0); }} className="w-full rounded-full border border-[var(--border)] bg-white py-2.5 pr-4 pl-9 text-sm" />
        </label>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {data?.total === 0 && <div className="rounded-lg border border-dashed border-[var(--border)] p-14 text-center"><Inbox className="mx-auto text-[var(--muted)]" /><p className="mt-3 text-sm text-[var(--muted)]">Nothing here yet. New replies, leads and mentions appear within a minute.</p></div>}

      <ul className="divide-y divide-[var(--subtle)] overflow-hidden rounded-lg border border-[var(--border)] bg-white">
        {data?.items.map((s) => {
          const Icon = sources[s.source];
          return (
            <li key={s.id}>
              <button onClick={() => setOpen(s)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-[var(--subtle)]">
                <span title={s.sentiment ?? "Not analysed"} className="h-3 w-3 shrink-0 rounded-full" style={{ background: s.sentiment ? tones[s.sentiment] : "#d9dbd3" }} />
                <span className="min-w-0 flex-1">
                  <span className={`line-clamp-1 text-sm ${s.status === "new" ? "font-semibold" : ""}`}>{s.text || "Rating only"}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]">
                    <Icon size={12} /> {s.label}
                    {s.themes?.map((t) => <span key={t} className="rounded-full bg-[var(--subtle)] px-2 py-0.5 text-[var(--foreground)]">{t}</span>)}
                  </span>
                </span>
                {s.urgency >= 2 && <span className="flex items-center gap-1 rounded-full bg-[var(--subtle)] px-2.5 py-1 text-[11px] font-semibold text-[#c2410c]"><Bolt size={11} /> Urgent</span>}
                {s.status === "actioned" && <span className="text-[11px] text-[#2f7d5b]">Actioned</span>}
                <span className="w-8 text-right text-[11px] text-[var(--muted)]">{ago(s.happened_at)}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {data && data.total > 25 && (
        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <span>{offset + 1}–{Math.min(offset + 25, data.total)} of {data.total}</span>
          <div className="flex gap-2">
            <button disabled={offset === 0} onClick={() => setOffset(offset - 25)} className="rounded-full border border-[var(--border)] px-4 py-2 disabled:opacity-40">Previous</button>
            <button disabled={offset + 25 >= data.total} onClick={() => setOffset(offset + 25)} className="rounded-full border border-[var(--border)] px-4 py-2 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
      {open && <Detail key={open.id} signal={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

export default function SignalsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Signals" />
          <Signals />
        </div>
      </main>
    </ProtectedRoute>
  );
}
