"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Activity, Angry, ArrowLeft, ArrowRight, Check, CircleCheck, Clock, Frown, Laugh, Meh, Smile } from "lucide-react";

import { startedAt, track } from "@/lib/track";
import { answersFor, getPublicForm, PublicForm, submitFeedback } from "@/lib/forms";

const input =
  "w-full rounded-xl border border-[#d5d8de] bg-white px-4 py-3.5 text-base outline-none focus:border-(--brand) focus:ring-4 focus:ring-(--brand)/15";
const choiceStyle =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-[#d5d8de] bg-white px-4 text-base transition hover:border-(--brand) has-checked:border-(--brand) has-checked:bg-(--brand)/8 has-checked:font-semibold has-focus-visible:ring-4 has-focus-visible:ring-(--brand)/30";
const faces = [[Angry, "Very poor"], [Frown, "Poor"], [Meh, "Okay"], [Smile, "Good"], [Laugh, "Excellent"]] as const;
const perQuestion: Record<string, number> = { text: 15, long_text: 45, choice: 7, multi: 12, dropdown: 8, rating: 5, yes_no: 4, number: 8, date: 8, range: 6 };

export default function PublicFeedbackForm({ preview, showDone }: { preview?: PublicForm; showDone?: boolean }) {
  const { token } = useParams<{ token: string }>();
  const [loaded, setForm] = useState<PublicForm | null>(null);
  const form = preview ?? loaded;
  const [answers, setAnswers] = useState<Record<number, string | string[]>>({});
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [publish, setPublish] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [step, setStep] = useState(-1); // -1 is the welcome screen
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const storageKey = preview ? null : `voquora-answers-${token}`;

  useEffect(() => {
    if (preview) return;
    getPublicForm(token).then((next) => {
      setForm(next);
      try {
        // Pick up where they left off. Name and email are never kept on the device.
        const saved = JSON.parse(sessionStorage.getItem(`voquora-answers-${token}`) ?? "null");
        if (saved?.count === next.questions.length) {
          setAnswers(saved.answers);
          setStep(saved.step);
        }
      } catch {
        // Storage is blocked or damaged: start from the beginning.
      }
      track(token, "form_view");
    }).catch((e) => setError(e.message));
  }, [token, preview]);

  useEffect(() => {
    if (!storageKey || !loaded || done) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ count: loaded.questions.length, answers, step }));
    } catch {
      // Not being able to save progress must not stop the form.
    }
  }, [storageKey, loaded, answers, step, done]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function isVisible(index: number): boolean {
    const rule = form?.questions[index].show_if;
    if (!rule) return true;
    const source = form.questions.findIndex((q) => q.id === rule.question);
    const value = [answers[source] ?? []].flat();
    return source >= 0 && source < index && isVisible(source) && value.includes(rule.equals);
  }

  async function send() {
    if (preview) return;
    setSending(true);
    setError("");
    try {
      const shown = Object.fromEntries(
        Object.entries(answers).filter(([i]) => isVisible(Number(i))),
      );
      await submitFeedback(token, {
        name: name || null,
        email: email || null,
        answers: shown,
        website,
        ref: new URLSearchParams(window.location.search).get("ref"),
        consent_internal: true,
        consent_publish: publish,
      });
      track(token, "form_submit");
      setDone(true);
      try {
        sessionStorage.removeItem(`voquora-answers-${token}`);
      } catch {
        // Nothing to clear.
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const asked = (form?.questions ?? []).flatMap((q, i) => (q.type !== "section" && isVisible(i) ? [i] : []));
  const current = Math.min(step, asked.length); // equal to asked.length on the final screen
  const index = current >= 0 ? asked[current] : undefined;
  const brand = { "--brand": form?.branding?.color ?? "#29483d" } as React.CSSProperties;
  const length = Math.max(1, Math.round(asked.reduce((n, i) => n + (perQuestion[form!.questions[i].type] ?? 10), 0) / 60));

  function go(next: number) {
    window.clearTimeout(timer.current);
    setError("");
    setStep(next);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault(); // the browser has already checked the fields on this screen
    window.clearTimeout(timer.current);
    if (current < asked.length) go(current + 1);
    else void send();
  }

  // A tap on a single choice moves on by itself. Keyboard users press Enter, so arrow keys stay safe.
  function tapped(event: React.MouseEvent) {
    if (preview || event.detail === 0) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => formRef.current?.requestSubmit(), 350);
  }

  if (done || showDone) {
    return (
      <div style={brand} className="rounded-2xl bg-white p-10 text-center shadow-sm">
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-(--brand)/10 transition duration-500 starting:scale-50 starting:opacity-0">
          <CircleCheck size={44} className="text-(--brand)" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold">Thank you</h1>
        <p className="mt-2 text-base whitespace-pre-line text-[#646875]">{form?.branding?.thank_you || "Your answers have been sent."}</p>
      </div>
    );
  }

  if (!form) {
    return <p className="rounded-2xl bg-white p-8 text-center text-sm text-[#646875]">{error || "Loading..."}</p>;
  }

  const q = index === undefined ? null : form.questions[index];
  const section = index === undefined ? undefined : form.questions.slice(current > 0 ? asked[current - 1] + 1 : 0, index).find((x) => x.type === "section");
  const value = index === undefined ? undefined : answers[index];
  const picked = [value ?? []].flat();
  const set = (next: string | string[]) => index !== undefined && setAnswers((all) => ({ ...all, [index]: next }));

  const logo = form.branding?.logo && (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={form.branding.logo} alt="" className="max-h-12 max-w-40 object-contain" />
  );

  function field() {
    if (!q) return null;
    const shared = { "aria-label": q.label, required: q.required, className: input, value: (value as string) ?? "" };
    if (q.type === "long_text") return <textarea {...shared} rows={5} maxLength={5000} placeholder="Type your answer" onChange={(e) => set(e.target.value)} />;
    if (q.type === "text" || q.type === "number" || q.type === "date") return <input {...shared} type={q.type} step="any" maxLength={5000} placeholder="Type your answer" onChange={(e) => set(e.target.value)} />;
    if (q.type === "dropdown") {
      return (
        <select {...shared} onChange={(e) => set(e.target.value)}>
          <option value="">Choose one</option>
          {q.options.map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    }
    const choices = answersFor(q);
    const useFaces = q.type === "rating" && choices.length === 5;
    const numeric = q.type === "rating" && !useFaces;
    return (
      <>
        <div className={useFaces ? "grid grid-cols-5 gap-2" : numeric ? "flex flex-wrap gap-2" : "grid gap-2.5"}>
          {choices.map((choice, n) => {
            const [Face, word] = faces[n] ?? faces[0];
            return (
              <label key={choice} onClick={(e) => q.type !== "multi" && e.target instanceof HTMLInputElement === false && tapped(e)} className={useFaces ? `${choiceStyle} min-h-24 flex-col justify-center gap-1.5 !px-1 text-center text-xs` : numeric ? `${choiceStyle} min-w-14 justify-center` : choiceStyle}>
                <input type={q.type === "multi" ? "checkbox" : "radio"} className="peer sr-only" name={`q${index}`} checked={picked.includes(choice)} required={q.required && (q.type !== "multi" || picked.length === 0)} aria-label={useFaces ? `${choice}, ${word}` : undefined}
                  onChange={() => set(q.type !== "multi" ? choice : picked.includes(choice) ? picked.filter((c) => c !== choice) : [...picked, choice])} />
                {useFaces ? (
                  <>
                    <Face size={32} strokeWidth={1.6} className={picked.includes(choice) ? "text-(--brand)" : "text-[#646875]"} />
                    {word}
                  </>
                ) : numeric ? (
                  choice
                ) : (
                  <>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center border ${q.type === "multi" ? "rounded" : "rounded-full"} ${picked.includes(choice) ? "border-(--brand) bg-(--brand) text-white" : "border-[#c4c8d0]"}`}>{picked.includes(choice) && <Check size={13} />}</span>
                    {choice}
                  </>
                )}
              </label>
            );
          })}
        </div>
        {numeric && <p className="mt-2 text-sm text-[#646875]">1 is very poor, {q.scale ?? 5} is excellent</p>}
        {q.type === "multi" && <p className="mt-2 text-sm text-[#646875]">Pick all that apply.</p>}
      </>
    );
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} onChange={() => !preview && startedAt(token)} style={brand} className="flex min-h-full flex-col">
      <input tabIndex={-1} aria-hidden="true" autoComplete="off" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} className="absolute -left-[9999px]" />

      {current >= 0 && (
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm text-[#646875]">
            <button type="button" onClick={() => go(current - 1)} className="-ml-2 flex items-center gap-1 rounded-md px-2 py-1 font-medium hover:bg-black/5"><ArrowLeft size={16} />Back</button>
            <span aria-live="polite">{current < asked.length ? `${current + 1} of ${asked.length}` : "Last step"}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-black/10" aria-hidden="true"><div className="h-full rounded-full bg-(--brand) transition-all duration-500" style={{ width: `${(100 * current) / Math.max(1, asked.length)}%` }} /></div>
        </div>
      )}

      <div key={current} className="transition duration-300 starting:translate-y-3 starting:opacity-0">
        {current < 0 ? (
          <div className="rounded-2xl border-t-8 border-(--brand) bg-white p-7 shadow-sm">
            {logo}
            <h1 className={`text-3xl font-semibold tracking-tight break-words ${logo ? "mt-5" : ""}`}>{form.title}</h1>
            {form.description && <p className="mt-3 text-base leading-7 whitespace-pre-line text-[#646875]">{form.description}</p>}
            <p className="mt-5 flex items-center gap-2 text-sm text-[#646875]"><Clock size={16} />{asked.length} question{asked.length === 1 ? "" : "s"}, about {length} min</p>
          </div>
        ) : q ? (
          <fieldset>
            {section && <p className="mb-2 text-sm font-semibold text-(--brand)">{section.label}{section.help ? `. ${section.help}` : ""}</p>}
            <legend className="text-2xl leading-snug font-semibold tracking-tight">{q.label}{!q.required && <span className="text-base font-normal text-[#646875]"> (optional)</span>}</legend>
            {q.help && <p className="mt-2 text-base text-[#646875]">{q.help}</p>}
            <div className="mt-6">{field()}</div>
          </fieldset>
        ) : (
          <div className="space-y-4">
            <h2 className="text-2xl font-semibold tracking-tight">Almost done</h2>
            <input aria-label="Name" autoComplete="name" placeholder={form.allow_anonymous ? "Your name (optional)" : "Your name"} required={!form.allow_anonymous} value={name} onChange={(e) => setName(e.target.value)} className={input} />
            <input aria-label="Email" type="email" autoComplete="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
            <label className="flex gap-3 text-sm leading-6"><input type="checkbox" required className="mt-1 h-4 w-4 accent-(--brand)" />I agree that my response may be stored and analysed to improve this service.</label>
            <label className="flex gap-3 text-sm leading-6"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="mt-1 h-4 w-4 accent-(--brand)" />My comments may be quoted publicly (optional).</label>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={sending} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-(--brand) px-4 py-4 text-base font-semibold text-white hover:brightness-90 disabled:opacity-60">
        {current < 0 ? "Start" : current < asked.length ? (q && !q.required && !picked.join("") ? "Skip" : "Continue") : sending ? "Sending..." : "Send"}
        {current < asked.length && <ArrowRight size={18} />}
      </button>

      <p className="mt-auto flex items-center justify-center gap-1.5 pt-8 text-xs text-[#8a8f89]"><Activity size={13} /> Powered by Voquora</p>
    </form>
  );
}
