"use client";

import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { DndContext, DragEndEvent, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { CalendarClock, Link2, Plus, Quote, Zap } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Action, createAction, getImpact, Impact, listActions, listTeam, Member, patchAction } from "@/lib/loop";

const columns = [["todo", "To do", "#b45309"], ["doing", "In progress", "#1d4ed8"], ["done", "Done", "#2f7d5b"]] as const;
const priority = { urgent: "bg-[#c2410c] text-white", high: "bg-[#fde8d9] text-[#9a3412]", medium: "bg-[#fdf3d7] text-[#8a5a00]", low: "bg-[var(--subtle)] text-[var(--foreground)]" };
const field = "w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--foreground)]";

function due(value: string | null, done: boolean) {
  if (!value) return null;
  const days = Math.ceil((new Date(`${value}T23:59:59`).getTime() - Date.now()) / 86400000);
  const late = !done && days < 0;
  return { text: late ? `${-days}d overdue` : days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }), late };
}

function Card({ action, team, onOpen }: { action: Action; team: Member[]; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: action.id });
  const when = due(action.due_date, action.status === "done");
  const owner = team.find((m) => m.user_id === action.owner_id);

  return (
    <article ref={setNodeRef} style={{ transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined }} {...attributes} {...listeners} onClick={onOpen} className={`cursor-grab rounded-lg border border-[var(--border)] bg-white p-4 shadow-sm transition active:cursor-grabbing ${isDragging ? "relative z-20 rotate-2 shadow-2xl" : "hover:shadow-md"}`}>
      <div className="flex items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${priority[action.priority]}`}>{action.priority}</span>
        {action.origin === "rule" && <span title="Created automatically by a rule" className="flex items-center gap-1 text-[10px] text-[var(--muted)]"><Zap size={11} /> Auto</span>}
      </div>
      <h3 className="mt-2 text-sm leading-snug font-semibold break-words">{action.title}</h3>
      <div className="mt-3 flex items-center gap-3 text-[11px] text-[var(--muted)]">
        {when && <span className={`flex items-center gap-1 ${when.late ? "font-semibold text-[#c2410c]" : ""}`}><CalendarClock size={12} />{when.text}</span>}
        {action.evidence.length > 0 && <span className="flex items-center gap-1"><Link2 size={12} />{action.evidence.length}</span>}
        {owner && <span title={owner.name} className="ml-auto flex h-6 w-6 items-center justify-center rounded-full bg-[var(--foreground)] text-[10px] font-bold text-white">{owner.name.charAt(0).toUpperCase()}</span>}
      </div>
    </article>
  );
}

function Column({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} className={`min-h-[260px] space-y-3 rounded-lg p-2 transition ${isOver ? "bg-[var(--border)]" : ""}`}>{children}</div>;
}

function Editor({ action, team, onClose, onSaved }: { action: Action | "new"; team: Member[]; onClose: () => void; onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const existing = action === "new" ? null : action;
  const [error, setError] = useState("");
  const [impact, setImpact] = useState<Impact | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    if (existing && existing.status === "done") getImpact(existing.id).then(setImpact).catch(() => {});
  }, [existing]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const data = { title: String(f.get("title")), detail: String(f.get("detail")), priority: f.get("priority") as Action["priority"], owner_id: f.get("owner") ? Number(f.get("owner")) : null, due_date: String(f.get("due")) || null, ...(existing ? { status: f.get("status") as Action["status"], outcome: String(f.get("outcome")) } : {}) };
    try {
      await (existing ? patchAction(existing.id, data) : createAction(data));
      onSaved();
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()} className="m-auto w-[min(560px,94vw)] rounded-lg p-0 shadow-2xl transition duration-300 backdrop:bg-[var(--foreground)]/60 starting:open:translate-y-4 starting:open:opacity-0">
      <form onSubmit={submit} className="space-y-4 p-7">
        <h2 className="font-semibold tracking-tight text-2xl">{existing ? "Action" : "New action"}</h2>
        <input name="title" aria-label="Title" required minLength={3} maxLength={160} placeholder="What needs to happen?" defaultValue={existing?.title} className={field} />
        <textarea name="detail" aria-label="Details" rows={3} maxLength={2000} placeholder="Details" defaultValue={existing?.detail} className={field} />
        <div className="grid grid-cols-2 gap-3">
          <select name="priority" aria-label="Priority" defaultValue={existing?.priority ?? "medium"} className={field}>{["low", "medium", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</select>
          <input name="due" type="date" aria-label="Due date" defaultValue={existing?.due_date ?? ""} className={field} />
          <select name="owner" aria-label="Owner" defaultValue={existing?.owner_id ?? ""} className={field}><option value="">Unassigned</option>{team.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</select>
          {existing && <select name="status" aria-label="Status" defaultValue={existing.status} className={field}>{[["todo", "To do"], ["doing", "In progress"], ["done", "Done"], ["dismissed", "Dismissed"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
        </div>
        {existing && <textarea name="outcome" aria-label="Outcome" rows={2} maxLength={2000} placeholder="What happened? (shows what worked)" defaultValue={existing.outcome} className={field} />}
        {existing && existing.evidence.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-[var(--muted)]"><Quote size={12} /> Why this exists</p>
            <ul className="space-y-2">{existing.evidence.map((e) => <li key={e.id} className="rounded-xl bg-[var(--subtle)] p-3 text-xs"><b>{e.label}:</b> {e.text || "Rating only"}</li>)}</ul>
          </div>
        )}
        {impact && (
          <div className="rounded-lg bg-[var(--foreground)] p-5 text-white">
            <p className="text-[11px] font-semibold tracking-wider text-white/60 uppercase">Did it work?{impact.theme ? ` · ${impact.theme}` : ""}</p>
            {impact.status === "ready" && impact.before && impact.after ? (
              <>
                <p className="mt-2 font-semibold tracking-tight text-2xl">{impact.verdict === "improved" ? "Complaints fell" : impact.verdict === "worse" ? "Complaints rose" : "No clear change"} {impact.change_pct !== undefined && `(${impact.change_pct > 0 ? "+" : ""}${impact.change_pct}%)`}</p>
                {([["Before", impact.before], ["After", impact.after]] as const).map(([label, m]) => (
                  <div key={label} className="mt-3 text-xs">
                    <div className="mb-1 flex justify-between"><span>{label}</span><span>{m.mentions} of {m.total} items ({m.rate}%)</span></div>
                    <div className="h-2 rounded-full bg-white/15"><div className={`h-full rounded-full ${label === "After" ? "bg-[#f0a02a]" : "bg-white/60"}`} style={{ width: `${Math.min(100, m.rate)}%` }} /></div>
                  </div>
                ))}
              </>
            ) : <p className="mt-2 text-sm text-white/80">{impact.note}</p>}
            {impact.status === "ready" && <p className="mt-3 text-[11px] text-white/50">{impact.note}</p>}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-full px-5 py-2.5 text-sm text-[var(--muted)]">Cancel</button>
          <button className="rounded-full bg-[var(--foreground)] px-6 py-2.5 text-sm font-semibold text-white">Save</button>
        </div>
      </form>
    </dialog>
  );
}

function Board() {
  const [actions, setActions] = useState<Action[] | null>(null);
  const [team, setTeam] = useState<Member[]>([]);
  const [editing, setEditing] = useState<Action | "new" | null>(null);
  const [error, setError] = useState("");
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const load = () => listActions().then(setActions).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    listTeam().then(setTeam).catch((e) => setError(e.message));
  }, []);

  async function drop({ active, over }: DragEndEvent) {
    const status = over?.id as Action["status"] | undefined;
    const moved = actions?.find((a) => a.id === active.id);
    if (!status || !moved || moved.status === status) return;
    setActions((all) => all?.map((a) => (a.id === moved.id ? { ...a, status } : a)) ?? null);
    try {
      await patchAction(moved.id, { status });
    } catch (e) {
      setError((e as Error).message);
    }
    load();
  }

  const open = actions?.filter((a) => a.status === "todo" || a.status === "doing") ?? [];
  const overdue = open.filter((a) => due(a.due_date, false)?.late).length;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-semibold tracking-tight text-lg tracking-tight text-[var(--foreground)]">Actions</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{actions ? `${open.length} open${overdue ? `, ${overdue} overdue` : ""}. Every action keeps the customer words that caused it.` : "Loading..."}</p>
        </div>
        <button onClick={() => setEditing("new")} className="inline-flex items-center gap-2 rounded-full bg-[var(--foreground)] px-5 py-3 text-sm font-semibold text-white"><Plus size={16} /> New action</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <DndContext sensors={sensors} onDragEnd={drop}>
        <div className="grid gap-4 md:grid-cols-3">
          {columns.map(([id, label, color]) => {
            const items = actions?.filter((a) => a.status === id) ?? [];
            return (
              <section key={id} className="rounded-lg bg-[var(--subtle)] p-3">
                <h2 className="flex items-center gap-2 px-2 py-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{label}<span className="ml-auto text-xs font-normal text-[var(--muted)]">{items.length}</span></h2>
                <Column id={id}>
                  {items.map((a) => <Card key={a.id} action={a} team={team} onOpen={() => setEditing(a)} />)}
                  {items.length === 0 && <p className="px-3 py-8 text-center text-xs text-[var(--muted)]">{id === "todo" ? "Nothing waiting. Alerts create actions here automatically." : "Drag a card here."}</p>}
                </Column>
              </section>
            );
          })}
        </div>
      </DndContext>
      {editing && <Editor key={editing === "new" ? "new" : editing.id} action={editing} team={team} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

export default function ActionsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Actions" />
          <Board />
        </div>
      </main>
    </ProtectedRoute>
  );
}
