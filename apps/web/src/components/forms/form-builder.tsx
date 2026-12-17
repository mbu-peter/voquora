"use client";

import { FormEvent, useState } from "react";
import { closestCenter, DndContext, DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Copy, Eye, Heading, Plus, Trash2 } from "lucide-react";

import { FormPreview } from "@/components/forms/preview";
import { SortableCard } from "@/components/forms/sortable-card";

import { templates } from "@/lib/form-templates";
import { answersFor, Branding, colors, Form, hasOptions, newQuestion, Question, QuestionType, saveForm } from "@/lib/forms";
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
  ["range", "Ranges (e.g. age bands)"],
];

interface Props {
  form?: Form;
  projects: Project[];
  onSaved: (form: Form) => void;
  onCancel: () => void;
}

export function FormBuilder({ form, projects, onSaved, onCancel }: Props) {
  const [projectId, setProjectId] = useState(String(form?.project_id ?? new URLSearchParams(window.location.search).get("project") ?? ""));
  const [title, setTitle] = useState(form?.title ?? "");
  const [description, setDescription] = useState(form?.description ?? "");
  const [questions, setQuestions] = useState<Question[]>(() =>
    form ? form.questions.map((q, i) => ({ ...q, id: q.id ?? `q${i}` })) : templates[0].build(),
  );
  const [template, setTemplate] = useState(templates[0].name);
  const [error, setError] = useState("");
  const [fullPreview, setFullPreview] = useState(false);
  const [docked, setDocked] = useState(true);
  const [branding, setBranding] = useState<Branding>(form?.branding ?? { color: colors[0], logo: "", thank_you: "" });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const change = (id: string, patch: Partial<Question>) =>
    setQuestions((all) => all.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    setDirty(true);
    setQuestions((all) =>
      arrayMove(all, all.findIndex((q) => q.id === active.id), all.findIndex((q) => q.id === over.id)),
    );
  }

  function chooseLogo(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 200_000) {
      setError("Use a PNG, JPG or WebP logo under 200 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setBranding((b) => ({ ...b, logo: reader.result as string }));
    reader.readAsDataURL(file);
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
          { project_id: Number(projectId), title, description: description || null, questions: cleaned, branding },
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
    <div className={`grid items-start gap-6 ${docked ? "xl:grid-cols-2" : "mx-auto max-w-3xl"}`}>
    <form onSubmit={handleSubmit} className="min-w-0 space-y-4">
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

      <details className="rounded-xl border border-[#e5e6df] bg-white p-5">
        <summary className="cursor-pointer text-sm font-semibold text-[#2b332d]">Branding and thank-you message</summary>
        <div className="mt-4 space-y-4">
          <div className="flex gap-3" role="group" aria-label="Brand colour">
            {colors.map((color) => (
              <button key={color} type="button" aria-label={`Colour ${color}`} aria-pressed={branding.color === color} onClick={() => setBranding({ ...branding, color })} style={{ background: color }} className="h-8 w-8 rounded-full ring-offset-2 transition hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-[#202923]" />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={`${button} cursor-pointer`}>
              Upload logo
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => chooseLogo(e.target.files?.[0])} />
            </label>
            {branding.logo && <button type="button" onClick={() => setBranding({ ...branding, logo: "" })} className={button}>Remove logo</button>}
          </div>
          <textarea maxLength={500} rows={2} placeholder="Thank-you message (optional)" value={branding.thank_you} onChange={(e) => setBranding({ ...branding, thank_you: e.target.value })} className={input} />
        </div>
      </details>

      <DndContext id="builder" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
      <div className="space-y-4" onChange={() => setDirty(true)} onClickCapture={() => setDirty(true)}>
      {questions.map((q, index) => {
        const section = q.type === "section";
        const sources = questions.slice(0, index).filter((s) => answersFor(s).length > 0);
        const source = sources.find((s) => s.id === q.show_if?.question);

        return (
          <SortableCard key={q.id} id={q.id} className={`space-y-3 rounded-xl border border-[#e5e6df] p-5 pt-2 ${section ? "bg-[#edf1ed]" : "bg-white"}`}>
            <div className="flex flex-wrap gap-2">
              <input required minLength={2} maxLength={300} placeholder={section ? "Section heading" : "Question"} value={q.label} onChange={(e) => change(q.id, { label: e.target.value })} className={`${input} min-w-[220px] flex-1 ${section ? "font-semibold" : ""}`} />
              {!section && (
                <select aria-label="Answer type" value={q.type} onChange={(e) => change(q.id, { type: e.target.value as QuestionType, ...(e.target.value === "range" && !q.options.some(Boolean) && { options: ["Under 18", "18-35", "36-50", "51 and above"] }) })} className={`${input} !w-auto`}>
                  {types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              )}
            </div>
            <input maxLength={500} placeholder={section ? "Subheading (optional)" : "Help text (optional)"} value={q.help ?? ""} onChange={(e) => change(q.id, { help: e.target.value })} className={input} />

            {q.type === "rating" && (
              <label className="flex items-center gap-3 text-xs text-[#4f5751]">
                Scale: 1 to
                <select value={q.scale ?? 5} onChange={(e) => change(q.id, { scale: Number(e.target.value) })} className={`${input} !w-auto`}>
                  {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            )}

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
              <button type="button" aria-label="Duplicate" onClick={() => setQuestions(questions.toSpliced(index + 1, 0, { ...q, id: newQuestion(q.type).id }))} className={icon}><Copy size={15} /></button>
              <button type="button" aria-label="Delete" disabled={questions.length === 1} onClick={() => setQuestions(questions.filter((x) => x.id !== q.id))} className={icon}><Trash2 size={15} /></button>
            </div>
          </SortableCard>
        );
      })}

      </div>
      </SortableContext>
      </DndContext>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="sticky bottom-0 flex flex-wrap gap-2 rounded-xl border border-[#e5e6df] bg-white p-3 shadow-sm">
        <button type="button" onClick={() => { setDirty(true); setQuestions([...questions, newQuestion("text")]); }} className={button}><Plus size={14} /> Question</button>
        <button type="button" onClick={() => { setDirty(true); setQuestions([...questions, newQuestion("section")]); }} className={button}><Heading size={14} /> Section</button>
        <button type="button" onClick={() => (window.matchMedia("(min-width: 1280px)").matches ? setDocked(!docked) : setFullPreview(true))} className={button}><Eye size={14} /> <span className="xl:hidden">Preview</span><span className="hidden xl:inline">{docked ? "Hide preview" : "Show preview"}</span></button>
        <button type="button" onClick={onCancel} className={`${button} ml-auto`}>Cancel</button>
        <button disabled={saving} className="rounded-lg bg-[#29483d] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#203a31] disabled:opacity-60">
          {saving ? "Saving..." : "Save draft"}
        </button>
      </div>
    </form>

    <FormPreview
      form={{ title: title || "Untitled form", description, questions, branding, allow_anonymous: true }}
      full={fullPreview}
      docked={docked}
      onHide={() => setDocked(false)}
      onFull={setFullPreview}
    />
    </div>
  );
}
