"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, Bell, BellRing, Mail, Plus, Trash2, Zap } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Conditions, deleteRule, emptyConditions, getDigest, listRules, previewRule, Rule, saveRule, setDigest, Step, testDigest } from "@/lib/loop";

const moods = ["negative", "mixed", "neutral", "positive"];
const sources = [["form", "Survey replies"], ["lead", "Website leads"], ["mention", "Social mentions"]];
const urgencies = [["0", "Any urgency"], ["1", "Noticeable or higher"], ["2", "Serious or higher"], ["3", "Critical only"]];
const roles = ["owner", "admin", "manager"];
const field = "w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--foreground)]";
const chip = "cursor-pointer rounded-full border border-[var(--border)] px-3.5 py-1.5 text-xs capitalize has-checked:border-[var(--foreground)] has-checked:bg-[var(--foreground)] has-checked:text-white";
const blank = emptyConditions;

function when(c: Conditions) {
  const parts = [c.sentiment.length ? c.sentiment.join(" or ") : "any", c.sources.length ? sources.filter(([k]) => c.sources.includes(k)).map(([, l]) => l.toLowerCase()).join(" or ") : "feedback"];
  const extra = [c.theme && `mentions “${c.theme}”`, c.min_urgency > 0 && `is ${urgencies[c.min_urgency][1].toLowerCase()}`, c.max_rating != null && `has a rating of ${c.max_rating}% or less`].filter(Boolean);
  return `${parts.join(" ")}${extra.length ? " that " + extra.join(" and ") : ""}`;
}

function then(s: Step) {
  if (s.type === "notify") return "Notify you in the app";
  if (s.type === "email") return `Email the ${s.roles.join(", ")}`;
  return `Create a ${s.priority} action due in ${s.due_hours}h`;
}

function Builder({ rule, onClose, onSaved }: { rule: Rule | null; onClose: () => void; onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(rule?.name ?? "");
  const [c, setC] = useState<Conditions>(rule?.conditions ?? blank);
  const [notify, setNotify] = useState(rule ? rule.actions.some((a) => a.type === "notify") : true);
  const [email, setEmail] = useState(rule?.actions.find((a) => a.type === "email") ?? null);
  const [make, setMake] = useState<Step | null>(rule?.actions.find((a) => a.type === "create_action") ?? { type: "create_action", roles: ["owner"], priority: "medium", due_hours: 48, title: "" });
  const [preview, setPreview] = useState<{ matches: number; of: number; examples: { id: number; text: string }[] } | null>(null);
  const [error, setError] = useState("");
  const set = (patch: Partial<Conditions>) => setC((x) => ({ ...x, ...patch }));
  const toggle = (key: "sentiment" | "sources", value: string) => set({ [key]: c[key].includes(value) ? c[key].filter((v) => v !== value) : [...c[key], value] });

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => previewRule(c).then(setPreview).catch(() => setPreview(null)), 400);
    return () => clearTimeout(timer);
  }, [c]);

  const actions: Step[] = [notify && { type: "notify" as const, roles: ["owner"], priority: "medium" as const, due_hours: 48, title: "" }, email, make].filter(Boolean) as Step[];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!actions.length) return setError("Choose at least one thing to happen.");
    try {
      await saveRule({ id: rule?.id, name, enabled: rule?.enabled ?? true, conditions: c, actions });
      onSaved();
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose} className="m-auto max-h-[92vh] w-[min(820px,95vw)] overflow-hidden rounded-lg p-0 shadow-2xl transition duration-300 backdrop:bg-[var(--foreground)]/65 starting:open:translate-y-6 starting:open:opacity-0">
      <form onSubmit={submit} className="flex max-h-[92vh] flex-col">
        <div className="bg-[var(--foreground)] p-6 text-white">
          <input required minLength={3} maxLength={120} aria-label="Automation name" placeholder="Name this automation" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-transparent font-semibold tracking-tight text-2xl outline-none placeholder:text-white/40" />
          <p className="mt-2 text-sm text-white/70">When {when(c)}, then {actions.map(then).join("; ").toLowerCase() || "nothing yet"}.</p>
        </div>

        <div className="grid flex-1 gap-6 overflow-y-auto p-6 md:grid-cols-2">
          <section className="space-y-4">
            <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--muted)] uppercase"><Zap size={13} /> When this arrives</h3>
            <div className="flex flex-wrap gap-2">{moods.map((m) => <label key={m} className={chip}><input type="checkbox" className="sr-only" checked={c.sentiment.includes(m)} onChange={() => toggle("sentiment", m)} />{m}</label>)}</div>
            <div className="flex flex-wrap gap-2">{sources.map(([k, l]) => <label key={k} className={chip}><input type="checkbox" className="sr-only" checked={c.sources.includes(k)} onChange={() => toggle("sources", k)} />{l}</label>)}</div>
            <select aria-label="Urgency" value={c.min_urgency} onChange={(e) => set({ min_urgency: Number(e.target.value) })} className={field}>{urgencies.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <input aria-label="Mentions" maxLength={40} placeholder="Mentions a word or theme (optional)" value={c.theme} onChange={(e) => set({ theme: e.target.value })} className={field} />
            <input aria-label="Rating at most" type="number" min={0} max={100} placeholder="Rating at most, in % (optional)" value={c.max_rating ?? ""} onChange={(e) => set({ max_rating: e.target.value === "" ? null : Number(e.target.value) })} className={field} />
            <div className="rounded-lg bg-[var(--subtle)] p-4 text-sm" aria-live="polite">
              {preview ? <><b>{preview.matches}</b> of {preview.of} signals in the last 30 days would have matched.{preview.examples.map((x) => <p key={x.id} className="mt-2 line-clamp-2 text-xs text-[var(--muted)]">“{x.text}”</p>)}</> : "Checking against your recent feedback..."}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--muted)] uppercase"><ArrowDown size={13} /> Then do this</h3>
            <label className="flex items-center gap-3 rounded-lg border border-[var(--border)] p-4 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /><Bell size={16} /> Notify me in the app</label>
            <div className="rounded-lg border border-[var(--border)] p-4 text-sm">
              <label className="flex items-center gap-3"><input type="checkbox" checked={!!email} onChange={(e) => setEmail(e.target.checked ? { type: "email", roles: ["owner", "admin"], priority: "medium", due_hours: 48, title: "" } : null)} /><Mail size={16} /> Send an email</label>
              {email && <div className="mt-3 flex flex-wrap gap-2">{roles.map((r) => <label key={r} className={chip}><input type="checkbox" className="sr-only" checked={email.roles.includes(r)} onChange={() => setEmail({ ...email, roles: email.roles.includes(r) ? email.roles.filter((x) => x !== r) : [...email.roles, r] })} />{r}</label>)}</div>}
            </div>
            <div className="rounded-lg border border-[var(--border)] p-4 text-sm">
              <label className="flex items-center gap-3"><input type="checkbox" checked={!!make} onChange={(e) => setMake(e.target.checked ? { type: "create_action", roles: ["owner"], priority: "medium", due_hours: 48, title: "" } : null)} /><BellRing size={16} /> Create an action</label>
              {make && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <input aria-label="Action title" maxLength={80} placeholder="Action title" value={make.title} onChange={(e) => setMake({ ...make, title: e.target.value })} className={`${field} col-span-2`} />
                  <select aria-label="Priority" value={make.priority} onChange={(e) => setMake({ ...make, priority: e.target.value as Step["priority"] })} className={field}>{["low", "medium", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</select>
                  <label className="flex items-center gap-2 text-xs">Due in<input aria-label="Due in hours" type="number" min={1} max={720} value={make.due_hours} onChange={(e) => setMake({ ...make, due_hours: Number(e.target.value) || 1 })} className={field} />h</label>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="flex items-center gap-3 border-t border-[var(--border)] p-4">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="button" onClick={() => dialog.current?.close()} className="ml-auto rounded-full px-5 py-2.5 text-sm text-[var(--muted)]">Cancel</button>
          <button className="rounded-full bg-[var(--foreground)] px-6 py-2.5 text-sm font-semibold text-white">Save automation</button>
        </div>
      </form>
    </dialog>
  );
}

function Rules() {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [digest, setDigestState] = useState<{ enabled: boolean; last_sent: string | null } | null>(null);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<number | null>(null);

  const load = useCallback(() => {
    listRules().then(setRules).catch((e) => setNote(e.message));
    getDigest().then(setDigestState).catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function flip(rule: Rule) {
    setRules((all) => all?.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)) ?? null);
    try {
      await saveRule({ ...rule, enabled: !rule.enabled });
    } catch (e) {
      setNote((e as Error).message);
      load();
    }
  }

  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-semibold tracking-tight text-lg tracking-tight text-[var(--foreground)]">Automation</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Decide what happens the moment feedback arrives, so nothing waits for someone to notice.</p>
        </div>
        <button onClick={() => setEditing("new")} className="inline-flex items-center gap-2 rounded-full bg-[var(--foreground)] px-5 py-3 text-sm font-semibold text-white"><Plus size={16} /> New automation</button>
      </div>
      {note && <p role="status" className="rounded-xl bg-[var(--subtle)] px-4 py-2 text-sm">{note}</p>}

      <ul className="space-y-3">
        {rules?.map((r) => (
          <li key={r.id} className={`rounded-lg border border-[var(--border)] bg-white p-5 transition ${r.enabled ? "" : "opacity-55"}`}>
            <div className="flex items-start gap-4">
              <button onClick={() => setEditing(r)} className="min-w-0 flex-1 text-left">
                <h2 className="font-semibold">{r.name}</h2>
                <p className="mt-2 text-sm text-[var(--foreground)]"><span className="rounded-md bg-[#fdf3d7] px-1.5 py-0.5 text-xs font-bold text-[#8a5a00]">WHEN</span> {when(r.conditions)}</p>
                <p className="mt-1.5 text-sm text-[var(--foreground)]"><span className="rounded-md bg-[var(--border)] px-1.5 py-0.5 text-xs font-bold text-[var(--foreground)]">THEN</span> {r.actions.map(then).join(" · ")}</p>
              </button>
              <label className="flex cursor-pointer items-center" title={r.enabled ? "On" : "Off"}>
                <input type="checkbox" role="switch" aria-label={`${r.name} enabled`} checked={r.enabled} onChange={() => flip(r)} className="h-6 w-11 cursor-pointer appearance-none rounded-full bg-[var(--border)] transition checked:bg-[var(--foreground)] after:block after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition checked:after:translate-x-5" />
              </label>
              <button aria-label={confirm === r.id ? "Confirm delete" : "Delete"} onClick={async () => { if (confirm !== r.id) return setConfirm(r.id); await deleteRule(r.id); setConfirm(null); load(); }} className={`rounded-lg p-2 ${confirm === r.id ? "bg-red-700 text-white" : "text-[var(--muted)] hover:bg-[var(--subtle)]"}`}><Trash2 size={16} /></button>
            </div>
          </li>
        ))}
      </ul>

      {digest && (
        <section className="flex flex-wrap items-center gap-4 rounded-lg bg-[var(--foreground)] p-6 text-white">
          <div className="min-w-[220px] flex-1">
            <h2 className="font-semibold tracking-tight text-2xl">Monday digest</h2>
            <p className="mt-1 text-sm text-white/70">A weekly email to owners and admins: what changed, what is urgent, what your fixes achieved.{digest.last_sent ? ` Last sent ${new Date(digest.last_sent).toLocaleDateString()}.` : ""}</p>
          </div>
          <button onClick={async () => { try { const r = await testDigest(); setNote(r.email_configured ? `Test digest sent to ${r.queued_to}.` : "Email isn’t available right now, so the test couldn’t be delivered. Please contact support."); } catch (e) { setNote((e as Error).message); } }} className="rounded-full border border-white/30 px-5 py-2.5 text-sm">Send me a test</button>
          <label className="flex items-center gap-3 text-sm">Weekly
            <input type="checkbox" role="switch" checked={digest.enabled} onChange={async (e) => { setDigestState({ ...digest, enabled: e.target.checked }); await setDigest(e.target.checked).catch((er) => setNote(er.message)); }} className="h-6 w-11 cursor-pointer appearance-none rounded-full bg-white/25 transition checked:bg-[#f0a02a] after:block after:h-6 after:w-6 after:rounded-full after:bg-white after:transition checked:after:translate-x-5" />
          </label>
        </section>
      )}
      {editing && <Builder key={editing === "new" ? "new" : editing.id} rule={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

export default function RulesPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Automation" />
          <Rules />
        </div>
      </main>
    </ProtectedRoute>
  );
}
