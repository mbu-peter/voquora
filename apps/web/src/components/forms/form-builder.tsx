"use client";

import { FormEvent, ReactNode, useRef, useState } from "react";
import { closestCenter, DndContext, DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlignLeft, Calendar, CircleDot, ChevronsUpDown, Copy, Eye, GripVertical, Hash, Heading, ListChecks, Plus, Send, SlidersHorizontal, Star, ToggleLeft, Trash2, Type, X, type LucideIcon } from "lucide-react";

import { FormPreview, Stage } from "@/components/forms/preview";
import { buildQuestions, formKinds, Template, templates } from "@/lib/form-templates";
import { answersFor, Branding, colors, Form, hasOptions, newQuestion, Question, QuestionType, saveForm, setFormStatus } from "@/lib/forms";
import { Project } from "@/lib/projects";

const kinds: Record<QuestionType, [string, LucideIcon]> = {
  section: ["Section heading", Heading], text: ["Short answer", Type], long_text: ["Paragraph", AlignLeft],
  choice: ["Single choice", CircleDot], multi: ["Multiple choice", ListChecks], dropdown: ["Dropdown", ChevronsUpDown],
  rating: ["Rating scale", Star], yes_no: ["Yes or no", ToggleLeft], number: ["Number", Hash],
  date: ["Date", Calendar], range: ["Range bands", SlidersHorizontal],
};
const field = "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/10";
const ghost = "w-full bg-transparent outline-none placeholder:text-[#a3a7b0]";

// Rough seconds to answer each kind of question, for the time estimate.
export const seconds: Record<QuestionType, number> = { section: 0, text: 15, long_text: 45, choice: 7, multi: 12, dropdown: 8, rating: 5, yes_no: 4, number: 8, date: 8, range: 6 };
export const minutes = (questions: Question[]) => Math.max(1, Math.round(questions.reduce((n, q) => n + seconds[q.type], 0) / 60));

interface Props {
  form?: Form;
  template?: Template;
  projects: Project[];
  onSaved: (form: Form) => void;
  onCancel: () => void;
}

function OutlineItem({ q, index, active, onSelect }: { q: Question; index: number; active: boolean; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  const Icon = kinds[q.type][1];
  const section = q.type === "section";

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? "relative z-10" : ""}>
      <div className={`group flex items-center gap-1 rounded-lg ${active ? "bg-white shadow-sm ring-1 ring-[var(--foreground)]/15" : "hover:bg-white/60"} ${section ? "mt-3" : ""}`}>
        <button type="button" aria-label="Drag to reorder" {...attributes} {...listeners} className="cursor-grab touch-none p-2 text-[#a3a7b0] group-hover:text-[var(--muted)]"><GripVertical size={14} /></button>
        <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 py-2 pr-3 text-left text-[13px]">
          {section ? null : <span className="w-5 text-[11px] text-[var(--muted)]">{index}</span>}
          <Icon size={14} className="shrink-0 text-[var(--muted)]" />
          <span className={`truncate ${section ? "font-semibold" : ""} ${q.label ? "" : "text-[#a3a7b0]"}`}>{q.label || "Untitled"}</span>
        </button>
      </div>
    </li>
  );
}

export function FormBuilder({ form, template = templates[0], projects, onSaved, onCancel }: Props) {
  const [title, setTitle] = useState(form?.title ?? (template === templates[0] ? "" : template.name));
  const [kind, setKind] = useState(form?.kind ?? template.kind);
  const [projectId, setProjectId] = useState(String(form?.project_id ?? new URLSearchParams(window.location.search).get("project") ?? ""));
  const [description, setDescription] = useState(form?.description ?? "");
  const [questions, setQuestions] = useState<Question[]>(() => (form ? form.questions.map((q, i) => ({ ...q, id: q.id ?? `q${i}` })) : buildQuestions(template)));
  const [branding, setBranding] = useState<Branding>(form?.branding ?? { color: colors[0], logo: "", thank_you: "" });
  const [selected, setSelected] = useState(questions[0]?.id);
  const [panel, setPanel] = useState<"question" | "look" | "try">("question");
  const [palette, setPalette] = useState(false); // small screens only
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const savedId = useRef(form?.id);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const index = questions.findIndex((q) => q.id === selected);
  const current = questions[index];
  const change = (patch: Partial<Question>) => setQuestions((all) => all.map((q) => (q.id === selected ? { ...q, ...patch } : q)));

  function add(type: QuestionType) {
    const next = newQuestion(type, "", hasOptions(type) ? { options: type === "range" ? ["Under 18", "18-35", "36-50", "51 and above"] : ["Option 1", "Option 2"] } : {});
    setQuestions((all) => [...all.slice(0, index + 1), next, ...all.slice(index + 1)]);
    setSelected(next.id);
    setPanel("question");
    setPalette(false);
    setTimeout(() => document.getElementById(`block-${next.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }

  function remove() {
    const next = questions[index + 1] ?? questions[index - 1];
    setQuestions(questions.filter((q) => q.id !== selected));
    setSelected(next?.id);
  }

  function dragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) setQuestions((all) => arrayMove(all, all.findIndex((q) => q.id === active.id), all.findIndex((q) => q.id === over.id)));
  }

  function logo(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 200_000) return setError("Use a PNG, JPG or WebP logo under 200 KB.");
    const reader = new FileReader();
    reader.onload = () => setBranding((b) => ({ ...b, logo: reader.result as string }));
    reader.readAsDataURL(file);
  }

  async function save(event?: FormEvent, publish = false) {
    event?.preventDefault();
    const blank = questions.find((q) => q.label.trim().length < 2);
    if (title.trim().length < 2) return setError("Give your form a title.");
    if (!projectId) return setError("Choose which project this belongs to.");
    if (blank) {
      setSelected(blank.id);
      return setError("Every question and heading needs some text.");
    }
    setSaving(true);
    setError("");
    try {
      const cleaned = questions.map((q, i) => ({
        ...q,
        options: hasOptions(q.type) ? q.options.map((o) => o.trim()).filter(Boolean) : [],
        show_if: questions.slice(0, i).some((s) => s.id === q.show_if?.question && answersFor(s).includes(q.show_if.equals)) ? q.show_if : null,
      }));
      const saved = await saveForm({ project_id: Number(projectId), title, description: description || null, questions: cleaned, branding, kind }, savedId.current);
      savedId.current = saved.id; // a retry after a failed publish must not create a second copy
      onSaved(publish ? await setFormStatus(saved.id, "published") : saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const earlier = questions.slice(0, Math.max(index, 0)).filter((s) => answersFor(s).length > 0);
  const rule = earlier.find((s) => s.id === current?.show_if?.question);
  const number = (i: number) => questions.slice(0, i + 1).filter((q) => q.type !== "section").length;

  function body(q: Question, editing: boolean): ReactNode {
    const options = q.options;
    if (q.type === "section") return null;
    if (hasOptions(q.type)) {
      return (
        <ul className="space-y-2">
          {options.map((o, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className={`h-4 w-4 shrink-0 border border-[#a3a7b0] ${q.type === "multi" ? "rounded" : "rounded-full"}`} />
              {editing ? (
                <>
                  <input aria-label={`Option ${i + 1}`} value={o} onChange={(e) => change({ options: options.map((x, n) => (n === i ? e.target.value : x)) })} onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); change({ options: [...options.slice(0, i + 1), "", ...options.slice(i + 1)] }); }
                    if (e.key === "Backspace" && !o && options.length > 2) { e.preventDefault(); change({ options: options.filter((_, n) => n !== i) }); }
                  }} className={`${ghost} border-b border-transparent py-1 text-sm focus:border-[var(--border)]`} />
                  {options.length > 2 && <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => change({ options: options.filter((_, n) => n !== i) })} className="text-[#a3a7b0] hover:text-[#be123c]"><X size={14} /></button>}
                </>
              ) : <span className="text-sm text-[var(--foreground)]">{o || "Option"}</span>}
            </li>
          ))}
          {editing && <li><button type="button" onClick={() => change({ options: [...options, ""] })} className="text-xs font-medium text-[var(--foreground)]">+ Add option</button></li>}
        </ul>
      );
    }
    if (q.type === "rating" || q.type === "yes_no") return <div className="flex flex-wrap gap-2">{answersFor(q).map((a) => <span key={a} className="flex h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border)] px-3 text-sm">{a}</span>)}</div>;
    return <div className={`rounded-lg border border-dashed border-[var(--border)] px-3 text-sm text-[#a3a7b0] ${q.type === "long_text" ? "h-20 py-2" : "py-2"}`}>{kinds[q.type][0]}</div>;
  }

  const tab = (name: "question" | "look" | "try", label: string) => (
    <button type="button" aria-pressed={panel === name} onClick={() => setPanel(name)} className="flex-1 border-b-2 border-transparent py-3 text-xs font-semibold text-[var(--muted)] aria-pressed:border-[var(--foreground)] aria-pressed:text-[var(--foreground)]">{label}</button>
  );

  return (
    <form onSubmit={save} className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-2.5">
        <button type="button" aria-label="Close studio" onClick={onCancel} className="rounded-md p-2 hover:bg-subtle"><X size={18} /></button>
        <input aria-label="Form title" placeholder="Form title" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} className="min-w-[160px] flex-1 bg-transparent text-base font-semibold outline-none placeholder:text-muted" />
        <span className="text-xs text-muted">{number(questions.length - 1)} questions, about {minutes(questions)} min</span>
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-md border border-line bg-white px-2 py-1.5 text-xs">{formKinds.map((k) => <option key={k}>{k}</option>)}</select>
        <select aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className="max-w-[180px] rounded-md border border-line bg-white px-2 py-1.5 text-xs">
          <option value="">{projects.length ? "Choose project" : "No projects yet"}</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {error && <span role="alert" className="text-xs font-medium text-rose-700">{error}</span>}
        <button type="button" onClick={() => setPreview(true)} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-xs font-medium hover:border-foreground"><Eye size={14} /> Full preview</button>
        <button disabled={saving} className="rounded-md border border-line px-3 py-2 text-xs font-medium hover:border-foreground disabled:opacity-60">{saving ? "Saving..." : "Save draft"}</button>
        <button type="button" disabled={saving} onClick={() => void save(undefined, true)} className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-xs font-medium text-white disabled:opacity-60"><Send size={13} /> Publish</button>
      </header>

      <div className={`grid min-h-0 flex-1 ${panel === "try" ? "lg:grid-cols-[250px_1fr_380px]" : "lg:grid-cols-[250px_1fr_300px]"}`}>
        <nav aria-label="Outline" className="relative hidden overflow-y-auto border-r border-[var(--border)] bg-[var(--subtle)] p-3 lg:block">
          <p className="px-2 pb-2 text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">Outline</p>
          <DndContext id="outline" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
            <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
              <ul>{questions.map((q, i) => <OutlineItem key={q.id} q={q} index={number(i)} active={q.id === selected} onSelect={() => { setSelected(q.id); document.getElementById(`block-${q.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />)}</ul>
            </SortableContext>
          </DndContext>
          <p className="mt-5 flex items-center gap-1 px-2 pb-2 text-xs font-semibold text-muted"><Plus size={13} /> Add a question</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(kinds) as QuestionType[]).map((type) => {
                const [label, Icon] = kinds[type];
                return <button key={type} type="button" onClick={() => add(type)} className="flex flex-col items-start gap-1.5 rounded-lg bg-white p-2.5 text-left text-[11px] font-medium hover:ring-2 hover:ring-[var(--foreground)]"><Icon size={15} />{label}</button>;
              })}
            </div>
        </nav>

        <main ref={canvas} className="min-w-0 overflow-y-auto bg-[#eef0f3] p-5 sm:p-10">
          <div className="mx-auto max-w-[640px] space-y-3">
            <div className="rounded-lg p-7 text-white" style={{ background: branding.color }}>
              {branding.logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={branding.logo} alt="" className="mb-4 max-h-12 rounded bg-white p-1" />}
              <p className="font-semibold text-3xl break-words">{title || "Untitled form"}</p>
              <textarea aria-label="Introduction" rows={2} maxLength={2000} placeholder="Add an introduction for respondents" value={description} onChange={(e) => setDescription(e.target.value)} className={`${ghost} mt-2 resize-none text-sm text-white placeholder:text-white/60`} />
            </div>

            {questions.map((q, i) => {
              const active = q.id === selected;
              const section = q.type === "section";
              return (
                <div key={q.id} id={`block-${q.id}`} onClick={() => !active && setSelected(q.id)} className={`rounded-lg bg-white p-6 transition ${active ? "shadow-xl ring-2 ring-[var(--foreground)]" : "cursor-pointer opacity-80 hover:opacity-100 hover:shadow-md"} ${section ? "!bg-transparent !p-2 !shadow-none" : ""}`}>
                  <input aria-label={section ? "Heading" : `Question ${number(i)}`} placeholder={section ? "Section heading" : "Type your question"} value={q.label} maxLength={300} readOnly={!active} onChange={(e) => change({ label: e.target.value })} className={`${ghost} ${section ? "border-b border-[var(--border)] pb-2 font-semibold text-2xl" : "text-[17px] font-medium"}`} />
                  {(active || q.help) && <input aria-label="Help text" placeholder={section ? "Add a subheading" : "Add helper text"} value={q.help ?? ""} maxLength={500} readOnly={!active} onChange={(e) => change({ help: e.target.value })} className={`${ghost} mt-1 text-xs text-[var(--muted)]`} />}
                  <div className={section ? "" : "mt-4"}>{body(q, active)}</div>
                  {q.show_if && <p className="mt-3 text-[11px] text-[var(--muted)]">Only shown when an earlier answer matches</p>}
                </div>
              );
            })}
            <button type="button" onClick={() => setPalette(!palette)} className="w-full rounded-lg border-2 border-dashed border-[var(--border)] py-5 text-sm text-[var(--muted)] hover:border-[var(--foreground)] hover:text-[var(--foreground)] lg:hidden">+ Add block</button>
            <div className="grid grid-cols-3 gap-2 lg:hidden">{palette && (Object.keys(kinds) as QuestionType[]).map((t) => <button key={t} type="button" onClick={() => add(t)} className="rounded-lg bg-white p-2 text-[11px]">{kinds[t][0]}</button>)}</div>
          </div>
        </main>

        <aside aria-label="Inspector" className="overflow-y-auto border-l border-[var(--border)] bg-white">
          <div className="flex border-b border-[var(--border)]">{tab("question", "Question")}{tab("look", "Look & feel")}{tab("try", "Try it")}</div>
          {panel === "try" && <div className="h-[calc(100dvh-7.5rem)] p-2"><Stage form={{ title: title || "Untitled form", description, questions, branding, allow_anonymous: true }} full={false} onFull={setPreview} /></div>}
          <div className="space-y-5 p-5">
            {panel === "question" && current && (
              <>
                {current.type !== "section" && (
                  <div>
                    <p className="mb-2 text-[11px] font-semibold text-[var(--muted)] uppercase">Answer type</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(kinds) as QuestionType[]).filter((t) => t !== "section").map((type) => {
                        const [label, Icon] = kinds[type];
                        return (
                          <button key={type} type="button" aria-pressed={current.type === type} onClick={() => change({ type, options: hasOptions(type) && !current.options.some(Boolean) ? ["Option 1", "Option 2"] : current.options })} className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-2 text-left text-[11px] transition hover:border-[var(--foreground)] aria-pressed:border-[var(--foreground)] aria-pressed:bg-[var(--foreground)] aria-pressed:text-white"><Icon size={13} />{label}</button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {current.type === "rating" && (
                  <label className="block text-xs font-medium">Scale: 1 to {current.scale ?? 5}
                    <input type="range" min={3} max={10} value={current.scale ?? 5} onChange={(e) => change({ scale: Number(e.target.value) })} className="mt-2 w-full accent-[var(--foreground)]" />
                  </label>
                )}
                {current.type !== "section" && (
                  <label className="flex items-center justify-between text-sm font-medium">
                    Required
                    <input type="checkbox" role="switch" checked={current.required} onChange={(e) => change({ required: e.target.checked })} className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-[var(--border)] transition checked:bg-[var(--foreground)] after:block after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition checked:after:translate-x-4" />
                  </label>
                )}
                {current.type !== "section" && earlier.length > 0 && (
                  <div>
                    <p className="mb-2 text-[11px] font-semibold text-[var(--muted)] uppercase">Show this question</p>
                    <select aria-label="Show when" value={rule?.id ?? ""} onChange={(e) => { const s = earlier.find((x) => x.id === e.target.value); change({ show_if: s ? { question: s.id, equals: answersFor(s)[0] } : null }); }} className={field}>
                      <option value="">Always</option>
                      {earlier.map((s) => <option key={s.id} value={s.id}>When “{s.label || "Untitled"}”</option>)}
                    </select>
                    {rule && <select aria-label="Answer equals" value={current.show_if?.equals} onChange={(e) => change({ show_if: { question: rule.id, equals: e.target.value } })} className={`${field} mt-2`}>{answersFor(rule).map((a) => <option key={a}>{a}</option>)}</select>}
                  </div>
                )}
                <div className="flex gap-2 border-t border-[var(--border)] pt-4">
                  <button type="button" onClick={() => { const copy = { ...current, id: newQuestion(current.type).id }; setQuestions(questions.toSpliced(index + 1, 0, copy)); setSelected(copy.id); }} className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--border)] py-2 text-xs"><Copy size={13} /> Duplicate</button>
                  <button type="button" disabled={questions.length === 1} onClick={remove} className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--border)] py-2 text-xs text-[#be123c] disabled:opacity-40"><Trash2 size={13} /> Delete</button>
                </div>
              </>
            )}
            {panel === "question" && !current && <p className="text-sm text-[var(--muted)]">Select a block on the canvas to edit it.</p>}
            {panel === "look" && (
              <>
                <div>
                  <p className="mb-2 text-[11px] font-semibold text-[var(--muted)] uppercase">Brand colour</p>
                  <div className="flex gap-2.5">{colors.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={branding.color === c} onClick={() => setBranding({ ...branding, color: c })} style={{ background: c }} className="h-8 w-8 rounded-full ring-offset-2 transition hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-[var(--foreground)]" />)}</div>
                </div>
                <div>
                  <p className="mb-2 text-[11px] font-semibold text-[var(--muted)] uppercase">Logo</p>
                  <label className="inline-block cursor-pointer rounded-lg border border-[var(--border)] px-3 py-2 text-xs">Upload<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => logo(e.target.files?.[0])} /></label>
                  {branding.logo && <button type="button" onClick={() => setBranding({ ...branding, logo: "" })} className="ml-2 text-xs text-[#be123c]">Remove</button>}
                </div>
                <label className="block text-[11px] font-semibold text-[var(--muted)] uppercase">Thank-you message
                  <textarea maxLength={500} rows={4} placeholder="Shown after someone submits" value={branding.thank_you} onChange={(e) => setBranding({ ...branding, thank_you: e.target.value })} className={`${field} mt-2 font-normal normal-case`} />
                </label>
              </>
            )}
          </div>
        </aside>
      </div>

      <FormPreview form={{ title: title || "Untitled form", description, questions, branding, allow_anonymous: true }} full={preview} onFull={setPreview} docked={false} onHide={() => {}} />
    </form>
  );
}
