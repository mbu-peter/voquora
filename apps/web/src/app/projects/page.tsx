"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Archive, ArchiveRestore, ArrowLeft, Briefcase, CalendarDays, ExternalLink, FilePlus2, FlaskConical, FolderOpen, Hammer, Mail, MessageSquare, Pencil, Plus, Quote, Search, Users } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { LaunchModal } from "@/components/projects/launch-modal";
import { getWorkspace } from "@/lib/auth";
import { setFormStatus } from "@/lib/forms";
import { getProjectHome, getProjectStats, listProjects, Project, ProjectHome, ProjectStats, updateProject } from "@/lib/projects";

const button = "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground disabled:opacity-40";
const primary = "inline-flex items-center justify-center gap-1.5 rounded-md bg-foreground px-3.5 py-2 text-xs font-medium text-white";
const icons: Record<string, typeof Briefcase> = { "Client project": Briefcase, Product: FlaskConical, Event: CalendarDays, "Internal initiative": Users, "Construction or field work": Hammer };
const formStatus = { draft: ["Draft", "bg-amber-100 text-amber-900"], published: ["Live", "bg-emerald-100 text-emerald-800"], closed: ["Closed", "bg-subtle text-muted"] } as const;
const day = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

// Where a project stands against its dates, in words the owner would use.
function schedule(project: Project) {
  const { starts, ends } = project.details ?? {};
  const now = Date.now();
  const from = starts ? new Date(`${starts}T00:00:00`).getTime() : null;
  const to = ends ? new Date(`${ends}T23:59:59`).getTime() : null;
  if (from && from > now) return { label: `Starts ${day(starts!)}`, done: 0, over: false };
  if (to && to < now) return { label: `Ended ${day(ends!)}`, done: 100, over: true };
  if (to) {
    const left = Math.max(0, Math.ceil((to - now) / 86400000) - 1);
    return { label: left === 0 ? "Ends today" : `${left} day${left === 1 ? "" : "s"} left`, done: from ? Math.round((100 * (now - from)) / (to - from)) : null, over: false };
  }
  return { label: from ? `Started ${day(starts!)}` : "No dates set", done: null, over: false };
}

function Badge({ project, size }: { project: Project; size: number }) {
  const Icon = icons[project.details?.kind ?? ""] ?? FolderOpen;
  return <span className="flex shrink-0 items-center justify-center rounded-lg text-white" style={{ background: project.details?.color ?? "#29483d", width: size, height: size }}><Icon size={size / 2} /></span>;
}

// 0 in progress, 1 ended, 2 coming up
function rank(project: Project) {
  const starts = project.details?.starts;
  return schedule(project).over ? 1 : starts && new Date(`${starts}T00:00:00`).getTime() > Date.now() ? 2 : 0;
}

function Folder({ project, stats, onOpen }: { project: Project; stats?: ProjectStats; onOpen: () => void }) {
  const details = project.details;
  const color = details?.color ?? "#29483d";
  const when = schedule(project);
  const warn = when.over && (stats?.live_forms ?? 0) > 0;
  const team = details?.team ?? [];
  return (
    <button type="button" onClick={onOpen} className="group flex w-full min-w-0 flex-col text-left">
      {/* The tab that makes it read as a folder. */}
      <span className="ml-3 h-2.5 w-20 rounded-t-lg" style={{ background: color }} />
      <span className="flex flex-1 flex-col rounded-xl border border-line bg-white p-4 transition group-hover:-translate-y-0.5 group-hover:shadow-lg" style={{ borderTop: `3px solid ${color}` }}>
        <span className="flex items-start gap-3">
          <Badge project={project} size={36} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm font-semibold break-words" title={project.name}>{project.name}</span>
            <span className="block truncate text-xs text-muted">{details?.client || details?.kind || "Project"}</span>
          </span>
        </span>
        <span className="mt-3 line-clamp-2 min-h-9 text-xs leading-[18px] text-muted">{details?.goal || project.description || "No goal written yet."}</span>
        <span className="mt-3 flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5" title="Forms"><FilePlus2 size={13} />{stats?.forms ?? 0}</span>
          <span className="flex items-center gap-1.5" title="Answers"><MessageSquare size={13} />{(stats?.answers ?? 0).toLocaleString()}</span>
          {(stats?.live_forms ?? 0) > 0 && <span className="flex items-center gap-1.5 font-medium text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />{stats!.live_forms} live</span>}
        </span>
        <span className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <span className={`flex min-w-0 items-center gap-1.5 text-xs ${warn ? "font-medium text-amber-800" : "text-muted"}`}>{warn ? <AlertTriangle size={12} /> : <CalendarDays size={12} />}<span className="truncate">{when.label}</span></span>
          <span className="flex shrink-0 -space-x-1.5">
            {team.slice(0, 3).map((m, i) => <span key={i} title={`${m.name}, ${m.role}`} className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-subtle text-[10px] font-semibold">{m.name.charAt(0).toUpperCase()}</span>)}
            {team.length > 3 && <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-foreground text-[9px] text-white">+{team.length - 3}</span>}
          </span>
        </span>
        <span className="mt-2 block h-1 rounded-full bg-subtle">{when.done !== null && <span className="block h-1 rounded-full" style={{ width: `${Math.min(100, when.done)}%`, background: color }} />}</span>
      </span>
    </button>
  );
}

function Home({ project, stats, canWrite, onEdit, onChanged, onBack }: { project: Project; stats?: ProjectStats; canWrite: boolean; onEdit: () => void; onChanged: () => Promise<unknown>; onBack: () => void }) {
  const [home, setHome] = useState<ProjectHome | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const details = project.details;
  const when = schedule(project);
  const live = home?.forms.filter((f) => f.status === "published") ?? [];
  const emails = details?.team.flatMap((m) => (m.email ? [m.email] : [])) ?? [];
  const archived = project.status === "archived";

  useEffect(() => {
    getProjectHome(project.id).then(setHome).catch((e) => setError(e.message));
  }, [project.id, project.status]);

  async function setArchived(next: boolean, closeForms = false) {
    setBusy(true);
    setError("");
    try {
      if (closeForms) await Promise.all(live.map((f) => setFormStatus(f.id, "closed")));
      await updateProject(project.id, { status: next ? "archived" : "active" });
      setAsking(false);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const figures = [
    ["Answers", stats?.answers ?? 0],
    ["Average rating", home?.rating == null ? "—" : `${home.rating}%`],
    ["Live forms", stats?.live_forms ?? 0],
    ["Last answer", stats?.last_answer_at ? day(stats.last_answer_at) : "None yet"],
  ] as const;

  return (
    <div className="mx-auto min-w-0 max-w-[1100px] text-[13px]">
      <header className="border-b border-line px-5 py-4" style={{ borderTop: `4px solid ${details?.color ?? "#29483d"}` }}>
        <button type="button" onClick={onBack} className={`${button} mb-3`}><ArrowLeft size={14} />All projects</button>
        <div className="flex flex-wrap items-start gap-3">
          <Badge project={project} size={36} />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold break-words">{project.name}</h2>
            <p className="text-xs text-muted">{[details?.kind, details?.client, archived && "Archived"].filter(Boolean).join(" · ")}</p>
          </div>
          {canWrite && (
            <div className="flex flex-wrap gap-1.5">
              {!archived && <a href={`/forms?project=${project.id}`} className={primary}><FilePlus2 size={13} />New form</a>}
              <button type="button" className={button} onClick={onEdit}><Pencil size={13} />Edit</button>
              {archived ? <button type="button" className={button} disabled={busy} onClick={() => void setArchived(false)}><ArchiveRestore size={13} />Restore</button> : <button type="button" className={button} disabled={busy || !home} onClick={() => (live.length ? setAsking(true) : void setArchived(true))}><Archive size={13} />Archive</button>}
            </div>
          )}
        </div>
        {asking && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            <span className="mr-auto">{live.length} form{live.length === 1 ? " is" : "s are"} still collecting answers.</span>
            <button type="button" className={primary} disabled={busy} onClick={() => void setArchived(true, true)}>Close forms and archive</button>
            <button type="button" className={button} disabled={busy} onClick={() => void setArchived(true)}>Archive, keep forms open</button>
            <button type="button" className={button} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        )}
        {(when.over || archived) && live.length > 0 && <p className="mt-3 flex items-center gap-2 text-sm text-amber-800"><AlertTriangle size={14} />This project {archived ? "is archived" : "has ended"}, but {live.length} form{live.length === 1 ? " is" : "s are"} still open.</p>}
        <div className="mt-4 flex items-center gap-3 text-xs">
          <span className={when.over ? "font-semibold text-amber-800" : "text-muted"}>{when.label}</span>
          {when.done !== null && <span className="h-2 max-w-xs flex-1 rounded-full bg-subtle"><span className="block h-2 rounded-full" style={{ width: `${Math.min(100, when.done)}%`, background: details?.color }} /></span>}
        </div>
      </header>
      {error && <p role="alert" className="bg-rose-50 px-5 py-2 text-sm text-rose-800">{error}</p>}

      <dl className="grid grid-cols-2 border-b border-line md:grid-cols-4">
        {figures.map(([name, value]) => <div key={name} className="px-5 py-3"><dt className="text-xs text-muted">{name}</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</dd></div>)}
      </dl>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-6">
          <section>
            <h3 className="mb-2 text-sm font-semibold">Forms and surveys</h3>
            {!home ? <p className="text-sm text-muted">{error ? "Could not load." : "Loading..."}</p> : home.forms.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line p-6 text-center">
                <p className="text-sm font-medium">Start collecting answers</p>
                <p className="mt-1 text-xs text-muted">Make a form for this project, then share its link.</p>
                {canWrite && !archived && <a href={`/forms?project=${project.id}`} className={`${primary} mt-3`}><Plus size={13} />Create a form</a>}
              </div>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {home.forms.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <span className={`w-14 shrink-0 rounded-full py-0.5 text-center text-[11px] font-medium ${formStatus[f.status][1]}`}>{formStatus[f.status][0]}</span>
                    <span className="min-w-0 flex-1 truncate" title={f.title}>{f.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted">{f.answers.toLocaleString()} answers</span>
                    {f.status === "published" && <a href={`/f/${f.public_token}`} target="_blank" rel="noreferrer" aria-label={`Open ${f.title}`} className="text-muted hover:text-link"><ExternalLink size={14} /></a>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {home && home.latest.length > 0 && (
            <section>
              <div className="mb-2 flex justify-between"><h3 className="text-sm font-semibold">Latest comments</h3><Link href="/responses" className="text-xs font-medium text-link">All responses</Link></div>
              <ul className="space-y-2">
                {home.latest.map((c) => (
                  <li key={c.id} className="flex gap-3 rounded-lg bg-subtle p-3 text-sm">
                    <Quote size={14} className="mt-1 shrink-0 text-muted" />
                    <span className="min-w-0"><span className="line-clamp-3 break-words">{c.text}</span><span className="mt-1 block text-xs text-muted">{c.name || "Anonymous"} · {c.form} · {day(c.at)}</span></span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-6 text-sm">
          <section>
            <h3 className="mb-2 font-semibold">Goal</h3>
            <p className="leading-6 break-words whitespace-pre-line text-muted">{details?.goal || project.description || "No goal written yet."}</p>
            {details?.audience && <p className="mt-3 flex gap-2 text-muted"><MessageSquare size={14} className="mt-1 shrink-0" />Hearing from {details.audience}</p>}
          </section>
          <section>
            <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Team</h3>{emails.length > 0 && <a href={`mailto:${emails.join(",")}`} className="flex items-center gap-1 text-xs font-medium text-link"><Mail size={12} />Email all</a>}</div>
            {!details?.team.length ? <p className="text-muted">No one added yet.</p> : (
              <ul className="space-y-2.5">
                {details.team.map((m, i) => (
                  <li key={i} className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-semibold">{m.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0"><span className="block truncate">{m.name}</span><span className="block text-xs text-muted">{m.role}</span></span>
                    {m.email && <a href={`mailto:${m.email}`} aria-label={`Email ${m.name}`} className="ml-auto text-muted hover:text-link"><Mail size={14} /></a>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [stats, setStats] = useState<Record<string, ProjectStats>>({});
  const [canWrite, setCanWrite] = useState(false);
  const [archived, setArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(() => (typeof window === "undefined" ? null : Number(new URLSearchParams(window.location.search).get("p")) || null));
  const [modal, setModal] = useState<Project | "new" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(0);

  const load = useCallback(async () => {
    try {
      const [all, figures] = await Promise.all([listProjects(true), getProjectStats()]);
      setProjects(all);
      setStats(figures);
      setError("");
      setSaved((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    getWorkspace().then(({ role }) => setCanWrite(["owner", "admin", "manager"].includes(role))).catch((e) => setError(e.message));
  }, [load]);

  function choose(id: number | null) {
    setSelected(id);
    window.history.replaceState({}, "", id ? `?p=${id}` : window.location.pathname);
  }

  const inView = (projects ?? []).filter((p) => (p.status === "archived") === archived);
  const shown = inView.filter((p) => `${p.name} ${p.details?.client ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const current = projects?.find((p) => p.id === selected);
  const order = [0, 2, 1]; // in progress, coming up, ended
  const ordered = [...shown].sort((a, b) => order.indexOf(rank(a)) - order.indexOf(rank(b)));

  if (projects && projects.length === 0) {
    return (
      <div className="mx-auto max-w-md px-5 py-20 text-center">
        <FolderOpen size={36} className="mx-auto text-muted" />
        <h1 className="mt-4 text-xl font-semibold">Create your first project</h1>
        <p className="mt-2 text-sm leading-6 text-muted">A project keeps the forms, answers and people for one client, product or event together.</p>
        {canWrite && <button type="button" onClick={() => setModal("new")} className={`${primary} mt-5`}><Plus size={14} />New project</button>}
        {modal && <LaunchModal onSaved={load} onClose={() => setModal(null)} names={[]} />}
      </div>
    );
  }

  const dialog = modal && <LaunchModal project={modal === "new" ? undefined : modal} onSaved={load} onClose={() => setModal(null)} names={(projects ?? []).filter((p) => p !== modal).map((p) => p.name)} />;
  const problem = error && <p role="alert" className="flex items-center gap-3 rounded-md bg-rose-50 px-4 py-2 text-sm text-rose-800">{error}<button type="button" className="font-semibold underline" onClick={() => void load()}>Try again</button></p>;

  if (current) {
    return (
      <>
        {problem}
        <Home key={`${current.id}-${saved}`} project={current} stats={stats[current.id]} canWrite={canWrite} onEdit={() => setModal(current)} onChanged={load} onBack={() => choose(null)} />
        {dialog}
      </>
    );
  }

  return (
    <div className="min-h-[calc(100vh-76px)] bg-[#f7f8fa] px-5 py-5">
      <div className="mx-auto max-w-[1200px] space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-base font-semibold">Projects</h1>
          <label className="flex items-center gap-2 rounded-md border border-line bg-white px-2.5 focus-within:border-foreground"><Search size={14} className="text-muted" /><input type="search" aria-label="Find a project" placeholder="Find a project or client" value={query} onChange={(e) => setQuery(e.target.value)} className="w-48 py-1.5 text-[13px] outline-none" /></label>
          {[false, true].map((value) => <button key={String(value)} type="button" aria-pressed={archived === value} onClick={() => setArchived(value)} className={`${button} aria-pressed:border-foreground`}>{value ? "Archived" : "Active"} <span className="text-muted">{(projects ?? []).filter((p) => (p.status === "archived") === value).length}</span></button>)}
          {canWrite && <button type="button" className={primary} onClick={() => setModal("new")}><Plus size={13} />New project</button>}
        </div>
        {problem}
        {!projects && !error && <p className="py-10 text-center text-sm text-muted">Loading...</p>}
        {projects && !shown.length && <p className="py-10 text-center text-sm text-muted">{query ? "No matches" : archived ? "Nothing archived." : "No active projects."}</p>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-5">
          {ordered.map((p) => <li key={p.id} className="flex"><Folder project={p} stats={stats[p.id]} onOpen={() => choose(p.id)} /></li>)}
        </ul>
      </div>
      {dialog}
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Projects" />
          <Projects />
        </div>
      </main>
    </ProtectedRoute>
  );
}
