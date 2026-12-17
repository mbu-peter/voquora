"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, FilePlus2, Pencil, Rocket, Search } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { LaunchModal } from "@/components/projects/launch-modal";
import { getWorkspace } from "@/lib/auth";
import { listProjects, Project, updateProject } from "@/lib/projects";

const icon = "rounded-lg p-2 text-[#676d67] hover:bg-[#edf1ed]";
const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function timeline(starts?: string | null, ends?: string | null) {
  if (!starts || !ends) return null;
  const from = new Date(`${starts}T00:00:00`).getTime();
  const to = new Date(`${ends}T23:59:59`).getTime();
  return Math.round(Math.min(100, Math.max(0, (100 * (Date.now() - from)) / (to - from))));
}

function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [archived, setArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<Project | "new" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () => listProjects(archived).then(setProjects).catch((e) => setError(e.message)),
    [archived],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    getWorkspace()
      .then(({ role }) => setCanWrite(["owner", "admin", "manager"].includes(role)))
      .catch((e) => setError(e.message));
  }, []);

  async function toggle(project: Project) {
    try {
      await updateProject(project.id, { status: project.status === "active" ? "archived" : "active" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const shown = projects?.filter((p) => `${p.name} ${p.details?.client ?? ""}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="mx-auto max-w-[1150px] space-y-5 px-5 py-9">
      <section className="flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-[#1d332b] p-8 text-white">
        <div>
          <h1 className="font-serif text-4xl">Projects</h1>
          <p className="mt-2 text-sm text-white/70">Every piece of work, its people and its timeline.</p>
        </div>
        {canWrite && (
          <button onClick={() => setModal("new")} className="group inline-flex items-center gap-3 rounded-full bg-[#f0a02a] px-7 py-4 text-sm font-bold text-[#14241e] shadow-lg transition hover:scale-105">
            <Rocket size={18} className="transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" /> Launch New Project
          </button>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <label className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute top-3 left-3 text-[#8a8f89]" />
          <input type="search" aria-label="Find a project" placeholder="Find a project or client" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-full border border-[#d9dbd3] bg-white py-2.5 pr-4 pl-9 text-sm" />
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
        </label>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {shown?.length === 0 && <p className="rounded-3xl border border-dashed border-[#d9dbd3] p-12 text-center text-sm text-[#8a8f89]">Nothing here yet.</p>}

      <ul className="space-y-3">
        {shown?.map((p) => {
          const d = p.details;
          const done = timeline(d?.starts, d?.ends);

          return (
            <li key={p.id} className="group relative flex flex-wrap items-center gap-5 rounded-2xl border border-[#e5e6df] bg-white p-4 transition hover:shadow-lg">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-xl font-bold text-white" style={{ background: d?.color ?? "#29483d" }}>{p.name.charAt(0).toUpperCase()}</span>

              <div className="min-w-[180px] flex-1">
                <h2 tabIndex={0} className="peer w-fit cursor-help font-semibold break-words">{p.name}</h2>
                <p className="text-xs text-[#8a8f89]">{[d?.kind, d?.client, p.status === "archived" && "Archived"].filter(Boolean).join(" · ")}</p>
                <div role="tooltip" className="invisible absolute top-[72px] left-24 z-20 w-72 rounded-xl border border-[#ddd] bg-white p-4 text-xs leading-5 opacity-0 shadow-2xl transition peer-hover:visible peer-hover:opacity-100 peer-focus:visible peer-focus:opacity-100">
                  <p>{d?.goal || p.description || "No goal written yet."}</p>
                  {d?.audience && <p className="mt-2"><b>Hearing from:</b> {d.audience}</p>}
                </div>
              </div>

              <div className="w-44 text-[11px] text-[#676d67]">
                {done === null ? "No dates set" : (
                  <>
                    <div className="h-2 overflow-hidden rounded-full bg-[#eef0ea]"><div className="h-full rounded-full" style={{ width: `${done}%`, background: d!.color }} /></div>
                    <p className="mt-1">{date(d!.starts!)} to {date(d!.ends!)} · {done}% of time used</p>
                  </>
                )}
              </div>

              <div className="flex w-32 -space-x-2">
                {d?.team.slice(0, 4).map((m, i) => (
                  <span key={i} title={`${m.name}, ${m.role}`} className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#e9e6dd] text-xs font-bold">{m.name.charAt(0).toUpperCase()}</span>
                ))}
                {(d?.team.length ?? 0) > 4 && <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#29483d] text-[10px] text-white">+{d!.team.length - 4}</span>}
              </div>

              {canWrite && (
                <div className="flex">
                  <a href={`/forms?project=${p.id}`} title="Create a form" aria-label="Create a form" className={icon}><FilePlus2 size={17} /></a>
                  <button title="Edit" aria-label="Edit" onClick={() => setModal(p)} className={icon}><Pencil size={17} /></button>
                  <button title={p.status === "active" ? "Archive" : "Restore"} aria-label={p.status === "active" ? "Archive" : "Restore"} onClick={() => toggle(p)} className={icon}>
                    {p.status === "active" ? <Archive size={17} /> : <ArchiveRestore size={17} />}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {modal && <LaunchModal project={modal === "new" ? undefined : modal} onSaved={load} onClose={() => setModal(null)} />}
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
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
