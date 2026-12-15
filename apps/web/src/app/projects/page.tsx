"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, FolderOpen, Pencil, Plus } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { getWorkspace } from "@/lib/auth";
import {
  createProject,
  listProjects,
  Project,
  updateProject,
} from "@/lib/projects";

const inputClass =
  "w-full rounded-lg border border-[#e4e5df] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/10";
const primaryClass =
  "inline-flex h-10 items-center gap-2 rounded-lg bg-[#29483d] px-4 text-[13px] font-medium text-white hover:bg-[#203a31] disabled:opacity-60";
const ghostClass =
  "inline-flex h-9 items-center gap-2 rounded-lg border border-[#e9e8e2] px-3 text-xs text-[#5d655f] hover:bg-[#faf9f6]";

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      listProjects(showArchived)
        .then(setProjects)
        .catch((error) => setError(message(error))),
    [showArchived],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    getWorkspace()
      .then(({ role }) =>
        setCanWrite(["owner", "admin", "manager"].includes(role)),
      )
      .catch((error) => setError(message(error)));
  }, []);

  function openForm(target: Project | "new") {
    setEditing(target);
    setName(target === "new" ? "" : target.name);
    setDescription(target === "new" ? "" : (target.description ?? ""));
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;

    setSaving(true);
    setError("");
    const data = { name, description: description.trim() || null };

    try {
      if (editing === "new") await createProject(data);
      else await updateProject(editing.id, data);
      setEditing(null);
      await load();
    } catch (error) {
      setError(message(error));
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(project: Project) {
    setError("");
    try {
      await updateProject(project.id, {
        status: project.status === "active" ? "archived" : "active",
      });
      await load();
    } catch (error) {
      setError(message(error));
    }
  }

  return (
    <div className="mx-auto max-w-[1000px] px-5 py-9 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">
          Projects
        </h1>
        {canWrite && (
          <button onClick={() => openForm("new")} className={primaryClass}>
            <Plus size={16} /> New project
          </button>
        )}
      </div>

      <label className="mt-4 flex w-fit items-center gap-2 text-xs text-[#777b76]">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(event) => setShowArchived(event.target.checked)}
        />
        Show archived
      </label>

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {editing && (
        <form
          onSubmit={handleSubmit}
          className="mt-5 space-y-3 rounded-xl border border-[#e9e8e2] bg-white p-5"
        >
          <input
            aria-label="Project name"
            placeholder="Project name"
            required
            autoFocus
            minLength={2}
            maxLength={150}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
          <textarea
            aria-label="Description"
            placeholder="Description (optional)"
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={inputClass}
          />
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className={primaryClass}>
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className={ghostClass}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="mt-5 space-y-3">
        {projects === null && !error && (
          <p className="text-sm text-[#92958f]">Loading projects...</p>
        )}

        {projects?.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#dcded6] p-10 text-center text-sm text-[#92958f]">
            <FolderOpen className="mx-auto mb-3" size={22} />
            No projects yet.
          </div>
        )}

        {projects?.map((project) => (
          <div
            key={project.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e9e8e2] bg-white p-5"
          >
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold break-words text-[#303630]">
                {project.name}
                {project.status === "archived" && (
                  <span className="ml-2 text-[11px] font-normal text-[#92958f]">
                    Archived
                  </span>
                )}
              </h2>
              {project.description && (
                <p className="mt-1 text-xs leading-5 break-words text-[#777b76]">
                  {project.description}
                </p>
              )}
            </div>
            {canWrite && (
              <div className="flex gap-2">
                <button onClick={() => openForm(project)} className={ghostClass}>
                  <Pencil size={14} /> Edit
                </button>
                <button
                  onClick={() => toggleArchive(project)}
                  className={ghostClass}
                >
                  {project.status === "active" ? (
                    <>
                      <Archive size={14} /> Archive
                    </>
                  ) : (
                    <>
                      <ArchiveRestore size={14} /> Restore
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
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
