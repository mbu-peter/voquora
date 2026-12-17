"use client";

import { useEffect, useState } from "react";
import { Copy, FileText, Plus } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { FormBuilder } from "@/components/forms/form-builder";
import { Form, listForms, setFormStatus } from "@/lib/forms";
import { listProjects, Project } from "@/lib/projects";

const button = "inline-flex items-center gap-2 rounded-lg border border-[#d9dbd3] px-3 py-2 text-xs font-medium text-[#4f5751] hover:bg-[#faf9f6]";
const primary = "inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31]";
const badge = {
  draft: "bg-amber-50 text-amber-800",
  published: "bg-emerald-50 text-emerald-800",
  closed: "bg-stone-100 text-stone-600",
};

function Forms() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [notice, setNotice] = useState("");
  const [building, setBuilding] = useState<Form | "new" | null>(() =>
    typeof window !== "undefined" && window.location.search.includes("project=") ? "new" : null,
  );

  const fail = (error: Error) => setNotice(error.message);

  useEffect(() => {
    listForms().then(setForms).catch(fail);
    listProjects().then(setProjects).catch(fail);
  }, []);

  function saved(form: Form) {
    const others = (forms ?? []).filter((f) => f.id !== form.id);
    setForms([form, ...others].sort((a, b) => b.id - a.id));
    setBuilding(null);
    setNotice("Draft saved. Publish it when you are ready.");
  }

  async function update(form: Form, status: "published" | "closed") {
    try {
      const saved = await setFormStatus(form.id, status);
      setForms((forms ?? []).map((f) => (f.id === saved.id ? saved : f)));
    } catch (error) {
      fail(error as Error);
    }
  }

  async function copy(form: Form) {
    const link = `${window.location.origin}/f/${form.public_token}`;
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied.");
    } catch {
      setNotice(link);
    }
  }

  return (
    <div className={`mx-auto space-y-5 px-5 py-9 ${building ? "max-w-[1320px]" : "max-w-[900px]"}`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">Collection forms</h1>
          <p className="mt-1 text-sm text-[#676d67]">Create a form, publish it and share the link.</p>
        </div>
        {!building && (
          <button onClick={() => setBuilding("new")} className={primary}>
            <Plus size={16} /> New form
          </button>
        )}
      </div>
      {notice && <p className="rounded-lg bg-[#edf1ed] px-3 py-2 text-sm break-all">{notice}</p>}

      {building && (
        <FormBuilder
          key={building === "new" ? "new" : building.id}
          form={building === "new" ? undefined : building}
          projects={projects}
          onSaved={saved}
          onCancel={() => setBuilding(null)}
        />
      )}

      {forms?.length === 0 && !building && (
        <div className="rounded-xl border border-dashed border-[#d9dbd3] bg-white p-12 text-center">
          <FileText size={24} className="mx-auto text-[#62766b]" />
          <h2 className="mt-3 text-sm font-semibold">No forms yet</h2>
          <p className="mt-1 text-xs text-[#8a8f89]">Create your first form to start collecting feedback.</p>
        </div>
      )}

      {forms?.map((form) => (
        <div key={form.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-[#e5e6df] bg-white p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#edf1ed] text-[#29483d]">
            <FileText size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold break-words text-[#2b332d]">{form.title}</h2>
            <p className="mt-1 flex items-center gap-2 text-xs text-[#8a8f89]">
              <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${badge[form.status]}`}>{form.status}</span>
              {projects.find((p) => p.id === form.project_id)?.name}
            </p>
          </div>
          {form.status === "published" ? (
            <div className="flex gap-2">
              <button onClick={() => copy(form)} className={button}><Copy size={14} /> Copy link</button>
              <button onClick={() => update(form, "closed")} className={button}>Close</button>
            </div>
          ) : (
            <div className="flex gap-2">
              {form.status === "draft" && (
                <button onClick={() => setBuilding(form)} className={button}>Edit</button>
              )}
            <button onClick={() => update(form, "published")} className={primary}>
              {form.status === "closed" ? "Reopen" : "Publish"}
            </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function FormsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Collection forms" />
          <Forms />
        </div>
      </main>
    </ProtectedRoute>
  );
}
