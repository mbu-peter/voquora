"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Briefcase, CalendarDays, Check, FlaskConical, Hammer, Trash2, UserPlus, Users, X } from "lucide-react";

import { createProject, Project, ProjectDetails, updateProject } from "@/lib/projects";

const kinds = [
  { name: "Client project", icon: Briefcase },
  { name: "Product", icon: FlaskConical },
  { name: "Event", icon: CalendarDays },
  { name: "Internal initiative", icon: Users },
  { name: "Construction or field work", icon: Hammer },
];
const roles = ["Project lead", "Team member", "Client contact", "Stakeholder", "Volunteer"];
const colors = ["#29483d", "#1d4ed8", "#6d28d9", "#be123c", "#b45309", "#1f2937"];
const steps = ["Identity", "Mission", "Team"];
const blank: ProjectDetails = { kind: kinds[0].name, client: "", goal: "", audience: "", starts: null, ends: null, color: colors[0], team: [] };
const input = "w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#29483d] focus:ring-4 focus:ring-[#29483d]/10";

export function LaunchModal({ project, onSaved, onClose, names }: { project?: Project; onSaved: () => void; onClose: () => void; names: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(project?.name ?? "");
  const [details, setDetails] = useState<ProjectDetails>(project?.details ?? blank);
  const [member, setMember] = useState({ name: "", email: "", role: roles[0] });
  const [launched, setLaunched] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<ProjectDetails>) => setDetails((d) => ({ ...d, ...patch }));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const changed = name !== (project?.name ?? "") || JSON.stringify(details) !== JSON.stringify(project?.details ?? blank) || member.name.trim() !== "";
  const duplicate = names.some((n) => n.trim().toLowerCase() === name.trim().toLowerCase());
  function close() {
    if (launched || !changed || window.confirm("Close without saving your changes?")) dialog.current?.close();
  }

  function addMember() {
    if (member.name.trim().length < 2) return setError("Enter the person’s name.");
    set({ team: [...details.team, { ...member, email: member.email || null }] });
    setMember({ name: "", email: "", role: member.role });
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step < 2 && !project) return setStep(step + 1); // editing can save from any step
    if (name.trim().length < 2) return setError("Give the project a name.");
    if (member.name.trim()) return setError("Press “Add” to include this person, or clear the name.");
    setSaving(true);
    setError("");
    const data = { name, description: details.goal || project?.description || null, details };
    try {
      const saved = project ? await updateProject(project.id, data) : await createProject(data);
      onSaved();
      if (project) dialog.current?.close();
      else setLaunched(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={project ? "Edit project" : "New project"}
      className="m-auto max-h-[92vh] w-[min(940px,94vw)] overflow-hidden rounded-xl p-0 shadow-2xl transition duration-500 backdrop:bg-[#0d1713]/70 backdrop:backdrop-blur-sm starting:open:translate-y-8 starting:open:scale-95 starting:open:opacity-0"
    >
      <div className="grid max-h-[92vh] md:grid-cols-[300px_1fr]">
        <aside className="hidden flex-col p-7 text-white transition-colors duration-700 md:flex" style={{ background: details.color }}>
          <Briefcase size={28} />
          <p className="mt-8 text-[11px] font-semibold tracking-[2px] uppercase opacity-70">{details.kind}</p>
          <p className="mt-2 font-semibold text-3xl leading-tight break-words">{name || "New project"}</p>
          {details.client && <p className="mt-2 text-sm opacity-80">for {details.client}</p>}
          {details.goal && <p className="mt-5 line-clamp-5 text-sm leading-6 opacity-80">{details.goal}</p>}
          <div className="mt-auto flex flex-wrap gap-1 pt-6">
            {details.team.slice(0, 8).map((m, i) => (
              <span key={i} title={`${m.name}, ${m.role}`} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-xs font-bold">{m.name.charAt(0).toUpperCase()}</span>
            ))}
          </div>
        </aside>

        <form onSubmit={submit} className="relative flex min-h-[520px] flex-col overflow-y-auto bg-[#ffffff] p-7">
          <button type="button" aria-label="Close" onClick={close} className="absolute top-4 right-4 rounded-full p-2 hover:bg-black/5"><X size={18} /></button>

          {launched ? (
            <div className="m-auto text-center transition duration-700 starting:scale-75 starting:opacity-0">
              <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full text-white" style={{ background: details.color }}><Check size={38} /></span>
              <h2 className="mt-6 font-semibold text-3xl">{launched.name} is ready</h2>
              <p className="mt-2 text-sm text-[var(--muted)]">What would you like to do first?</p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                {/* Full page load so the builder can read the project from the address. */}
                <a href={`/forms?project=${launched.id}`} className="rounded-full bg-[#29483d] px-5 py-3 text-sm font-medium text-white">Create a survey or form</a>
                <Link href="/campaigns" className="rounded-full border border-[var(--border)] bg-white px-5 py-3 text-sm font-medium">Plan a campaign</Link>
              </div>
            </div>
          ) : (
            <>
              <ol className="mr-10 flex gap-2">
                {steps.map((label, i) => (
                  <li key={label} onClick={() => project && setStep(i)} className={`flex-1 text-[11px] font-semibold text-[var(--muted)] ${project ? "cursor-pointer" : ""}`}>
                    <span className="mb-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--subtle)]">
                      <span className="block h-full transition-all duration-500" style={{ width: i <= step ? "100%" : 0, background: details.color }} />
                    </span>
                    {label}
                  </li>
                ))}
              </ol>

              <div key={step} className="mt-7 space-y-4 transition duration-500 starting:translate-x-6 starting:opacity-0">
                {step === 0 && (
                  <>
                    <h2 className="font-semibold text-2xl">What is this project?</h2>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {kinds.map(({ name: kind, icon: Icon }) => (
                        <label key={kind} className="cursor-pointer rounded-xl border border-[var(--border)] bg-white p-3 text-xs font-medium transition hover:-translate-y-0.5 hover:shadow-md has-checked:border-[#29483d] has-checked:ring-2 has-checked:ring-[#29483d]">
                          <input type="radio" name="kind" className="sr-only" checked={details.kind === kind} onChange={() => set({ kind })} />
                          <Icon size={20} className="mb-3" />{kind}
                        </label>
                      ))}
                    </div>
                    <input required autoFocus minLength={2} maxLength={150} placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
                    {duplicate && <p className="text-xs text-amber-800">You already have a project with this name.</p>}
                    <div className="flex gap-3" role="group" aria-label="Project colour">
                      {colors.map((color) => (
                        <button key={color} type="button" aria-label={`Colour ${color}`} aria-pressed={details.color === color} onClick={() => set({ color })} style={{ background: color }} className="h-8 w-8 rounded-full ring-offset-2 transition hover:scale-125 aria-pressed:ring-2 aria-pressed:ring-[var(--foreground)]" />
                      ))}
                    </div>
                  </>
                )}

                {step === 1 && (
                  <>
                    <h2 className="font-semibold text-2xl">Give it a mission</h2>
                    <input maxLength={150} placeholder="Client or department" value={details.client} onChange={(e) => set({ client: e.target.value })} className={input} />
                    <textarea maxLength={1000} rows={4} placeholder="What does success look like?" value={details.goal} onChange={(e) => set({ goal: e.target.value })} className={input} />
                    <input maxLength={200} placeholder="Who will you hear from?" value={details.audience} onChange={(e) => set({ audience: e.target.value })} className={input} />
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <label>Starts<input type="date" value={details.starts ?? ""} onChange={(e) => set({ starts: e.target.value || null })} className={input} /></label>
                      <label>Ends<input type="date" min={details.starts ?? undefined} value={details.ends ?? ""} onChange={(e) => set({ ends: e.target.value || null })} className={input} /></label>
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <h2 className="font-semibold text-2xl">Who is involved?</h2>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input aria-label="Person’s name" placeholder="Name" maxLength={100} value={member.name} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addMember(); } }} onChange={(e) => setMember({ ...member, name: e.target.value })} className={input} />
                      <input aria-label="Email" type="email" placeholder="Email (optional)" value={member.email} onChange={(e) => setMember({ ...member, email: e.target.value })} className={input} />
                      <select aria-label="Role" value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value })} className={input}>
                        {roles.map((r) => <option key={r}>{r}</option>)}
                      </select>
                      <button type="button" onClick={addMember} className="inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#29483d] text-sm font-medium"><UserPlus size={16} /> Add</button>
                    </div>
                    <ul className="max-h-44 space-y-2 overflow-y-auto">
                      {details.team.map((m, i) => (
                        <li key={i} className="flex items-center gap-3 rounded-xl bg-white px-4 py-2 text-sm">
                          <span className="min-w-0 flex-1 truncate"><b>{m.name}</b> <span className="text-[var(--muted)]">{m.email}</span></span>
                          <span className="rounded-full bg-[var(--subtle)] px-2.5 py-1 text-[11px]">{m.role}</span>
                          <button type="button" aria-label={`Remove ${m.name}`} onClick={() => set({ team: details.team.filter((_, x) => x !== i) })}><Trash2 size={14} /></button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

              <div className="mt-auto flex items-center justify-between pt-6">
                <button type="button" onClick={() => (step ? setStep(step - 1) : close())} className="text-sm font-medium text-[var(--muted)]">{step ? "Back" : "Cancel"}</button>
                <button disabled={saving} className="inline-flex items-center gap-2 rounded-md px-6 py-3 text-sm font-semibold text-white shadow-lg disabled:opacity-60" style={{ background: details.color }}>
                  {saving ? "Saving..." : project ? "Save changes" : step < 2 ? "Continue" : <><Check size={16} /> Create project</>}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </dialog>
  );
}
