"use client";

import { useEffect, useState, type ReactNode } from "react";

import { createAction, listTeam, suggestPlan, type Member, type Plan } from "@/lib/loop";

const field = "w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm";

function Stage({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="relative pb-6 pl-10 before:absolute before:top-7 before:bottom-0 before:left-[13px] before:w-px before:bg-[var(--border)] last:pb-0 last:before:hidden">
      <span className="absolute left-0 flex h-7 w-7 items-center justify-center rounded-full bg-[var(--foreground)] text-xs font-semibold text-white">{n}</span>
      <h3 className="mb-2 pt-1 text-sm font-semibold text-[var(--foreground)]">{title}</h3>
      {children}
    </li>
  );
}

function Comment({ text, summary }: { text: string; summary?: string }) {
  const [open, setOpen] = useState(false);
  const short = summary || (text.length > 90 ? `${text.slice(0, 90)}…` : text);
  if (!text) return <>Rating only, no comment.</>;
  return (
    <>
      <span className="font-medium text-[var(--foreground)]">{short}</span>{" "}
      {short !== text && (
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="text-[var(--foreground)] underline">
          {open ? "Hide original" : "Original"}
        </button>
      )}
      {open && <span className="mt-1 block text-[var(--muted)]">{text}</span>}
    </>
  );
}

interface Props {
  theme: string | null;
  evidence: number[];
  urgent: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function PlanDialog({ theme, evidence, urgent, onClose, onSaved }: Props) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [title, setTitle] = useState("");
  const [steps, setSteps] = useState<string[]>([""]);
  const [team, setTeam] = useState<Member[]>([]);
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    suggestPlan(evidence, theme)
      .then((p) => {
        if (!live) return;
        setPlan(p);
        setTitle(p.title);
        if (p.steps.length) setSteps(p.steps);
      })
      .catch((e) => live && setError(e.message));
    listTeam().then((t) => live && setTeam(t)).catch(() => {});
    return () => {
      live = false;
    };
  }, [evidence, theme]);

  async function save() {
    if (!plan) return;
    setSaving(true);
    setError("");
    const lines = steps.map((s) => s.trim()).filter(Boolean);
    const detail = [
      plan.cause && `Likely cause: ${plan.cause}`,
      lines.length && `Steps:\n${lines.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
      plan.question && !plan.cause && `Ask customers: ${plan.question}`,
    ].filter(Boolean).join("\n\n");
    try {
      await createAction({
        title: title.trim(),
        detail: detail.slice(0, 2000),
        priority: urgent ? "urgent" : "medium",
        evidence,
        owner_id: owner ? Number(owner) : null,
        due_date: due || null,
        ...(theme ? { theme } : {}),
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the plan.");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Plan" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-[var(--subtle)] p-6 sm:rounded-lg">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-semibold tracking-tight text-2xl text-[var(--foreground)]">{theme ? `Fix: ${theme}` : "Plan a fix"}</h2>
          <button autoFocus onClick={onClose} className="text-sm text-[var(--muted)]">Close</button>
        </div>

        {!plan ? (
          <p className="py-10 text-center text-sm text-[var(--muted)]">{error || "Reading the comments..."}</p>
        ) : (
          <>
            <ol>
              <Stage n={1} title={`What customers said (${plan.comments.length})`}>
                {Object.keys(plan.summaries).length > 0 && <p className="mb-2 text-[11px] text-[var(--muted)]">Short versions are written by AI.</p>}
                <ul className="max-h-40 space-y-2 overflow-y-auto">
                  {plan.comments.map((c) => (
                    <li key={c.id} className={`rounded-xl p-3 text-xs leading-5 ${plan.cited.includes(c.id) ? "bg-amber-50" : "bg-[var(--subtle)]"}`}>
                      <Comment text={c.text} summary={plan.summaries[c.id]} /> <span className="text-[var(--muted)]">· {c.label}</span>
                    </li>
                  ))}
                </ul>
              </Stage>

              <Stage n={2} title="Why it is happening">
                {plan.cause ? (
                  <p className="text-sm text-[var(--foreground)]">{plan.cause} <span className="text-xs text-[var(--muted)]">Based on the highlighted comments.</span></p>
                ) : (
                  <div className="rounded-xl border border-dashed border-amber-300 p-3 text-sm text-[var(--foreground)]">
                    We don&rsquo;t know the cause yet.
                    {plan.question && <p className="mt-1 text-xs">Ask customers: <b>{plan.question}</b></p>}
                  </div>
                )}
              </Stage>

              <Stage n={3} title="What to do">
                <input aria-label="Task title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className={`${field} mb-2 font-medium`} />
                {steps.map((step, i) => (
                  <input key={i} aria-label={`Step ${i + 1}`} placeholder={`Step ${i + 1}`} value={step} onChange={(e) => setSteps(steps.map((s, j) => (j === i ? e.target.value : s)))} className={`${field} mb-2`} />
                ))}
                {steps.length < 6 && <button onClick={() => setSteps([...steps, ""])} className="text-xs font-medium text-[var(--foreground)]">+ Add step</button>}
                {plan.note && <p className="mt-2 text-xs text-[var(--muted)]">{plan.note}</p>}
              </Stage>

              <Stage n={4} title="Who, by when, and did it work?">
                <div className="grid gap-2 sm:grid-cols-2">
                  <select aria-label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} className={field}>
                    <option value="">No owner yet</option>
                    {team.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
                  </select>
                  <input aria-label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
                </div>
                <p className="mt-2 text-xs leading-5 text-[var(--muted)]">After you mark it done, Voquora compares unhappy {theme ?? "topic"} feedback for 14 days before and after.</p>
              </Stage>
            </ol>

            {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
            <button onClick={save} disabled={saving || title.trim().length < 3} className="mt-5 w-full rounded-full bg-[var(--foreground)] py-2.5 text-sm font-medium text-white disabled:opacity-50">
              {saving ? "Saving..." : "Approve and create task"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
