"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ClipboardList, MessageSquare, Sparkles, X } from "lucide-react";

const KEY = "voquora:hide-feedback-loop";

export function GettingStarted({ done }: { done: { form: boolean; answer: boolean } }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  if (hidden) return null;

  const steps = [
    { label: "Create a survey", complete: done.form, icon: ClipboardList },
    { label: "Share it and collect a reply", complete: done.answer, icon: MessageSquare },
    { label: "Review feedback and choose a next step", complete: false, icon: Sparkles },
  ];
  const active = done.answer ? 2 : done.form ? 1 : 0;
  const title = done.answer ? "Your feedback loop is underway" : done.form ? "Next, share your survey" : "Start with one customer question";
  const detail = done.answer
    ? "Read the reply, look for a pattern in Insights, then decide what you want to improve."
    : done.form
      ? "Publish your survey and share its link. Replies will appear in your inbox automatically."
      : "Create a short survey from a template. Once it’s published, share it and responses will flow into Voquora.";
  const href = done.answer ? "/responses" : done.form ? "/forms?tour=forms&step=2" : "/forms?tour=forms";
  const action = done.answer ? "Review responses" : done.form ? "Share your survey" : "Create a survey";

  return (
    <section aria-label="Your first feedback loop" className="rounded-2xl border border-[#dfe6e1] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf3ef] text-[#29483d]"><Sparkles size={18} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">Your first feedback loop</p>
          <h2 className="mt-1 text-base font-semibold">{title}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{detail}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link href={href} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-2 text-xs font-semibold text-white">{action}<ArrowRight size={13} /></Link>
            {done.answer && <Link href="/insights" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-xs font-medium hover:border-foreground">See insights<ArrowRight size={13} /></Link>}
          </div>
        </div>
        <button type="button" aria-label="Hide getting started" title="Hide" className="rounded p-1 text-muted hover:bg-subtle hover:text-foreground" onClick={() => { setHidden(true); try { localStorage.setItem(KEY, "1"); } catch {} }}><X size={15} /></button>
      </div>

      <ol className="mt-5 grid gap-2 border-t border-line pt-4 sm:grid-cols-3">
        {steps.map((item, index) => {
          const Icon = item.icon;
          const current = index === active;
          return <li key={item.label} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${current ? "bg-[#f3f6f3] font-semibold text-foreground" : "text-muted"}`}><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${item.complete ? "bg-emerald-100 text-emerald-800" : "bg-white ring-1 ring-line"}`}>{item.complete ? <Check size={12} /> : <Icon size={12} />}</span><span>{item.label}</span></li>;
        })}
      </ol>
    </section>
  );
}
