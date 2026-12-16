"use client";

import { FormEvent, useEffect, useState } from "react";
import { Copy, FileText, Plus } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { createForm, Form, listForms, Question, setFormStatus } from "@/lib/forms";
import { listProjects, Project } from "@/lib/projects";

const input = "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const button = "inline-flex items-center gap-2 rounded-lg border border-[#d9dbd3] px-3 py-2 text-xs font-medium text-[#4f5751] hover:bg-[#faf9f6]";
const primary = "inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31]";
const badge = {
  draft: "bg-amber-50 text-amber-800",
  published: "bg-emerald-50 text-emerald-800",
  closed: "bg-stone-100 text-stone-600",
};
const blank: Question = { label: "", type: "text", required: true, options: [] };

function Forms() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([blank]);
  const [notice, setNotice] = useState("");
  const [building, setBuilding] = useState(false);

  const fail = (error: Error) => setNotice(error.message);

  useEffect(() => {
    listForms().then(setForms).catch(fail);
    listProjects().then(setProjects).catch(fail);
  }, []);

  const change = (index: number, patch: Partial<Question>) =>
    setQuestions(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setNotice("");
    try {
      const form = await createForm({
        project_id: Number(projectId),
        title,
        questions: questions.map((q) => ({
          ...q,
          options: q.options.map((o) => o.trim()).filter(Boolean),
        })),
      });
      setForms([form, ...(forms ?? [])]);
      setBuilding(false);
      setTitle("");
      setQuestions([blank]);
    } catch (error) {
      fail(error as Error);
    }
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
    <div className="mx-auto max-w-[900px] space-y-5 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">Collection forms</h1>
          <p className="mt-1 text-sm text-[#676d67]">Create a form, publish it and share the link.</p>
        </div>
        {!building && (
          <button onClick={() => setBuilding(true)} className={primary}>
            <Plus size={16} /> New form
          </button>
        )}
      </div>
      {notice && <p className="rounded-lg bg-[#edf1ed] px-3 py-2 text-sm break-all">{notice}</p>}

      {building && (
      <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-[#e5e6df] bg-white p-6">
        <h2 className="text-[15px] font-semibold text-[#2b332d]">New form</h2>
        <select required aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={input}>
          <option value="">{projects.length ? "Choose a project" : "Create a project first"}</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <input required minLength={2} maxLength={150} placeholder="Form title" value={title} onChange={(e) => setTitle(e.target.value)} className={input} />

        {questions.map((q, index) => (
          <div key={index} className="space-y-2 border-t border-[#e9e8e2] pt-3">
            <div className="flex flex-wrap gap-2">
              <input required minLength={2} maxLength={300} placeholder={`Question ${index + 1}`} value={q.label} onChange={(e) => change(index, { label: e.target.value })} className={`${input} min-w-[200px] flex-1`} />
              <select aria-label="Answer type" value={q.type} onChange={(e) => change(index, { type: e.target.value as Question["type"] })} className={`${input} !w-auto`}>
                <option value="text">Text</option>
                <option value="rating">Rating 1–5</option>
                <option value="yes_no">Yes / No</option>
                <option value="choice">Single choice</option>
              </select>
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={q.required} onChange={(e) => change(index, { required: e.target.checked })} />
                Required
              </label>
              {questions.length > 1 && (
                <button type="button" onClick={() => setQuestions(questions.filter((_, i) => i !== index))} className={button}>Remove</button>
              )}
            </div>
            {q.type === "choice" && (
              <textarea required placeholder="One option per line" value={q.options.join("\n")} onChange={(e) => change(index, { options: e.target.value.split("\n") })} className={input} />
            )}
          </div>
        ))}

        <div className="flex gap-2">
          <button type="button" onClick={() => setQuestions([...questions, blank])} className={button}>Add question</button>
          <button type="button" onClick={() => setBuilding(false)} className={button}>Cancel</button>
          <button type="submit" className={`${primary} ml-auto`}>Save draft</button>
        </div>
      </form>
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
            <button onClick={() => update(form, "published")} className={primary}>
              {form.status === "closed" ? "Reopen" : "Publish"}
            </button>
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
