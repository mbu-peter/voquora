"use client";

import { FormEvent, useEffect, useState } from "react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { createForm, Form, listForms, Question, setFormStatus } from "@/lib/forms";
import { listProjects, Project } from "@/lib/projects";

const input = "w-full rounded-lg border border-[#e4e5df] bg-white px-3 py-2 text-sm";
const button = "rounded-lg border border-[#e9e8e2] px-3 py-2 text-xs hover:bg-[#faf9f6]";
const primary = "rounded-lg bg-[#29483d] px-4 py-2 text-[13px] font-medium text-white";
const blank: Question = { label: "", type: "text", required: true, options: [] };

function Forms() {
  const [forms, setForms] = useState<Form[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([blank]);
  const [notice, setNotice] = useState("");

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
      setForms([form, ...forms]);
      setTitle("");
      setQuestions([blank]);
    } catch (error) {
      fail(error as Error);
    }
  }

  async function update(form: Form, status: "published" | "closed") {
    try {
      const saved = await setFormStatus(form.id, status);
      setForms(forms.map((f) => (f.id === saved.id ? saved : f)));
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
      <h1 className="font-serif text-[34px] text-[#202923]">Collection forms</h1>
      {notice && <p className="rounded-lg bg-[#edf1ed] px-3 py-2 text-sm break-all">{notice}</p>}

      <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-[#e9e8e2] bg-white p-5">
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
          <button type="submit" className={primary}>Save draft</button>
        </div>
      </form>

      {forms.map((form) => (
        <div key={form.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e9e8e2] bg-white p-4">
          <div>
            <h2 className="text-sm font-semibold">{form.title}</h2>
            <p className="text-xs text-[#92958f] capitalize">{form.status}</p>
          </div>
          {form.status === "published" ? (
            <div className="flex gap-2">
              <button onClick={() => copy(form)} className={button}>Copy link</button>
              <button onClick={() => update(form, "closed")} className={button}>Close</button>
            </div>
          ) : (
            <button onClick={() => update(form, "published")} className={primary}>Publish</button>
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
