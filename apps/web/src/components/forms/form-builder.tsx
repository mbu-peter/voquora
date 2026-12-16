"use client";

import { FormEvent, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Heading, Plus, Trash2 } from "lucide-react";

import { templates } from "@/lib/form-templates";
import { answersFor, Form, hasOptions, newQuestion, Question, QuestionType, saveForm } from "@/lib/forms";
import { Project } from "@/lib/projects";

const input =
  "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const button =
  "inline-flex items-center gap-2 rounded-lg border border-[#d9dbd3] bg-white px-3 py-2 text-xs font-medium text-[#4f5751] hover:bg-[#faf9f6]";
const icon = "rounded-md p-2 text-[#676d67] hover:bg-[#f1f3ef] disabled:opacity-30";

const types: [QuestionType, string][] = [
  ["text", "Short answer"],
  ["long_text", "Paragraph"],
  ["choice", "Single choice"],
  ["multi", "Multiple choice"],
  ["dropdown", "Dropdown"],
  ["rating", "Rating 1–5"],
  ["yes_no", "Yes / No"],
  ["number", "Number"],
  ["date", "Date"],
];

interface Props {
  form?: Form;
  projects: Project[];
  onSaved: (form: Form) => void;
  onCancel: () => void;
}

export function FormBuilder({ form, projects, onSaved, onCancel }: Props) {
  const [projectId, setProjectId] = useState(String(form?.project_id ?? ""));
  const [title, setTitle] = useState(form?.title ?? "");
  const [description, setDescription] = useState(form?.description ?? "");
  const [questions, setQuestions] = useState<Question[]>(() =>
    form ? form.questions.map((q, i) => ({ ...q, id: q.id ?? `q${i}` })) : templates[0].build(),
  );
  const [template, setTemplate] = useState(templates[0].name);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const change = (id: string, patch: Partial<Question>) =>
    setQuestions((all) => all.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  function move(index: number, by: number) {
    const next = [...questions];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setQuestions(next);
  }

  function applyTemplate(name: string) {
    const chosen = templates.find((t) => t.name === name);
    if (!chosen) return;
    if (dirty && !window.confirm("Replace your questions with this template?")) return;
    setTemplate(name);
    setQuestions(chosen.build());
    setDirty(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const cleaned = questions.map((q, index) => ({
        ...q,
        show_if: questions
          .slice(0, index)
          .some((s) => s.id === q.show_if?.question && answersFor(s).includes(q.show_if.equals))
          ? q.show_if
          : null,
        options: hasOptions(q.type) ? q.options.map((o) => o.trim()).filter(Boolean) : [],
      }));
      onSaved(
        await saveForm(
          { project_id: Number(projectId), title, description: description || null, questions: cleaned },
          form?.id,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!form && (
        <div className="flex flex-wrap gap-2" aria-label="Templates">
          {templates.map((t) => (
            <button
              key={t.name}
              type="button"
              aria-pressed={template === t.name}
              onClick={() => applyTemplate(t.name)}
              className={`${button} aria-pressed:border-[#29483d] aria-pressed:bg-[#edf1ed]`}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-[#e5e6df] border-t-4 border-t-[#29483d] bg-white p-5">
        <input required minLength={2} maxLength={150} placeholder="Form title" value={title} onChange={(e) => setTitle(e.target.value)} className={`${input} text-base font-semibold`} />
        <textarea maxLength={2000} rows={2} placeholder="Introduction shown to respondents (optional)" value={description} onChange={(e) => setDescription(e.target.value)} className={input} />
        <select required aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={input}>
          <option value="">{projects.length ? "Choose a project" : "Create a project first"}</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      <div className="space-y-4" onChange={() => setDirty(true)} onClickCapture={() => setDirty(true)}>
      {questions.map((q, index) => {
        const section = q.type === "section";
        const sources = questions.slice(0, index).filter((s) => answersFor(s).length > 0);
        const source = sources.find((s) => s.id === q.show_if?.question);

        return (
          <div key={q.id} className={`space-y-3 rounded-xl border border-[#e5e6df] p-5 ${section ? "bg-[#edf1ed]" : "bg-white"}`}>
            <div className="flex flex-wrap gap-2">
              <input required minLength={2} maxLength={300} placeholder={section ? "Section heading" : "Question"} value={q.label} onChange={(e) => change(q.id, { label: e.target.value })} className={`${input} min-w-[220px] flex-1 ${section ? "font-semibold" : ""}`} />
              {!section && (
                <select aria-label="Answer type" value={q.type} onChange={(e) => change(q.id, { type: e.target.value as QuestionType })} className={`${input} !w-auto`}>
                  {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              )}
            </div>
            <input maxLength={500} placeholder={section ? "Subheading (optional)" : "Help text (optional)"} value={q.help ?? ""} onChange={(e) => change(q.id, { help: e.target.value })} className={input} />

            {hasOptions(q.type) && (
              <textarea required rows={3} placeholder="One option per line" value={q.options.join("\n")} onChange={(e) => change(q.id, { options: e.target.value.split("\n") })} className={input} />
            )}

            {!section && sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#676d67]">
                Show
                <select aria-label="Show when" value={source?.id ?? ""} onChange={(e) => {
                  const next = sources.find((s) => s.id === e.target.value);
                  change(q.id, { show_if: next ? { question: next.id, equals: answersFor(next)[0] } : null });
                }} className={`${input} !w-auto max-w-full`}>
                  <option value="">always</option>
                  {sources.map((s) => <option key={s.id} value={s.id}>when “{s.label || "Untitled"}”</option>)}
                </select>
                {source && (
                  <>
                    is
                    <select aria-label="Answer equals" value={q.show_if?.equals} onChange={(e) => change(q.id, { show_if: { question: source.id, equals: e.target.value } })} className={`${input} !w-auto`}>
                      {answersFor(source).map((a) => <option key={a}>{a}</option>)}
                    </select>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-1 border-t border-[#e5e6df] pt-2">
              {!section && (
                <label className="mr-auto flex items-center gap-2 text-xs text-[#4f5751]">
                  <input type="checkbox" checked={q.required} onChange={(e) => change(q.id, { required: e.target.checked })} className="accent-[#29483d]" />
                  Required
                </label>
              )}
              <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} className={icon}><ArrowUp size={15} /></button>
              <button type="button" aria-label="Move down" disabled={index === questions.length - 1} onClick={() => move(index, 1)} className={icon}><ArrowDown size={15} /></button>
              <button type="button" aria-label="Duplicate" onClick={() => setQuestions(questions.toSpliced(index + 1, 0, { ...q, id: newQuestion(q.type).id }))} className={icon}><Copy size={15} /></button>
              <button type="button" aria-label="Delete" disabled={questions.length === 1} onClick={() => setQuestions(questions.filter((x) => x.id !== q.id))} className={icon}><Trash2 size={15} /></button>
            </div>
          </div>
        );
      })}

      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="sticky bottom-0 flex flex-wrap gap-2 rounded-xl border border-[#e5e6df] bg-white p-3 shadow-sm">
        <button type="button" onClick={() => { setDirty(true); setQuestions([...questions, newQuestion("text")]); }} className={button}><Plus size={14} /> Question</button>
        <button type="button" onClick={() => { setDirty(true); setQuestions([...questions, newQuestion("section")]); }} className={button}><Heading size={14} /> Section</button>
        <button type="button" onClick={onCancel} className={`${button} ml-auto`}>Cancel</button>
        <button disabled={saving} className="rounded-lg bg-[#29483d] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#203a31] disabled:opacity-60">
          {saving ? "Saving..." : "Save draft"}
        </button>
      </div>
    </form>
  );
}
