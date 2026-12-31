"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowUp, Sparkles } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Answer, askVoquora } from "@/lib/loop";

const starters = ["What are unhappy customers saying this month?", "Is pricing a growing problem?", "What needs attention today?", "How did last week compare with the week before?"];
const dots: Record<string, string> = { positive: "#2f7d5b", neutral: "#8a8f89", mixed: "#d99a3d", negative: "#c2410c" };

interface Turn { question: string; answer?: Answer; error?: string }

function Reply({ answer, onAsk }: { answer: Answer; onAsk: (q: string) => void }) {
  const cited = new Set(answer.cited);
  return (
    <div className="space-y-4 rounded-lg border border-[var(--border)] bg-white p-6">
      <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
        <Sparkles size={13} className={answer.method === "ai" ? "text-[#d99a3d]" : ""} />
        {answer.method === "ai" ? "Explained by AI from your data" : "Straight from your data"} · last {answer.window_days} days
      </div>
      <p className="font-semibold tracking-tight text-[22px] leading-snug whitespace-pre-line">{answer.answer}</p>
      {answer.note && <p className="text-xs text-[var(--muted)]">{answer.note}</p>}

      <div className="flex flex-wrap gap-2">
        <span className="rounded-full bg-[var(--subtle)] px-3 py-1.5 text-xs">{answer.stats.signals} signals</span>
        {answer.stats.unhappy_percent !== null && <span className="rounded-full bg-[var(--subtle)] px-3 py-1.5 text-xs text-[#9a3412]">{answer.stats.unhappy_percent}% unhappy</span>}
        {answer.stats.urgent > 0 && <span className="rounded-full bg-[#c2410c] px-3 py-1.5 text-xs text-white">{answer.stats.urgent} urgent</span>}
        {answer.stats.top_themes.slice(0, 3).map((t) => <span key={t.theme} className="rounded-full bg-[var(--subtle)] px-3 py-1.5 text-xs">{t.theme} · {t.count}</span>)}
      </div>

      {answer.evidence.length > 0 && (
        <details open={answer.cited.length > 0} className="group">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--foreground)]">Evidence ({answer.evidence.length})</summary>
          <ul className="mt-3 space-y-2">
            {[...answer.evidence].sort((a, b) => Number(cited.has(b.id)) - Number(cited.has(a.id))).map((e) => (
              <li key={e.id} className={`flex gap-3 rounded-xl p-3 text-sm ${cited.has(e.id) ? "bg-[var(--subtle)] ring-1 ring-[var(--foreground)]/30" : "bg-[var(--subtle)]"}`}>
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dots[e.sentiment ?? ""] ?? "#d9dbd3" }} />
                <span className="min-w-0"><span className="break-words">{e.text || "Rating only"}</span><span className="block text-[11px] text-[var(--muted)]">{e.label}{cited.has(e.id) ? " · used in this answer" : ""}</span></span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap gap-2 border-t border-[var(--subtle)] pt-4">
        {answer.follow_ups.map((f) => <button key={f} onClick={() => onAsk(f)} className="rounded-full border border-[var(--border)] px-4 py-2 text-xs hover:border-[var(--foreground)]">{f}</button>)}
      </div>
    </div>
  );
}

function Ask() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  async function ask(question: string) {
    const q = question.trim();
    if (q.length < 3 || busy) return;
    setBusy(true);
    setText("");
    setTurns((t) => [...t, { question: q }]);
    try {
      const answer = await askVoquora(q);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, answer } : x)));
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: (e as Error).message } : x)));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-120px)] max-w-[820px] flex-col px-5 pt-9 pb-6">
      {turns.length === 0 ? (
        <div className="my-auto text-center">
          <h1 className="font-semibold tracking-tight text-lg tracking-tight text-[var(--foreground)]">Ask your customers.</h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-[var(--muted)]">Answers come from your own feedback, with the evidence shown, and never from guesses.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {starters.map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border border-[var(--border)] bg-white px-4 py-2.5 text-sm transition hover:-translate-y-0.5 hover:border-[var(--foreground)]">{s}</button>)}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-6 pb-6">
          {turns.map((t, i) => (
            <div key={i} className="space-y-3">
              <p className="ml-auto w-fit max-w-[85%] rounded-lg rounded-br-md bg-[var(--foreground)] px-5 py-3 text-sm text-white">{t.question}</p>
              {t.answer && <Reply answer={t.answer} onAsk={ask} />}
              {t.error && <p role="alert" className="text-sm text-red-700">{t.error}</p>}
              {!t.answer && !t.error && <p className="animate-pulse text-sm text-[var(--muted)]">Reading your feedback...</p>}
            </div>
          ))}
          <div ref={end} />
        </div>
      )}
      <form onSubmit={submit} className="sticky bottom-4 flex items-center gap-2 rounded-full border border-[var(--border)] bg-white p-2 pl-6 shadow-lg focus-within:border-[var(--foreground)]">
        <input aria-label="Your question" maxLength={300} placeholder="Ask about pricing, staff, delivery, last week..." value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        <button disabled={busy || text.trim().length < 3} aria-label="Ask" className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--foreground)] text-white disabled:opacity-30"><ArrowUp size={18} /></button>
      </form>
    </div>
  );
}

export default function AskPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Ask Voquora" />
          <Ask />
        </div>
      </main>
    </ProtectedRoute>
  );
}
