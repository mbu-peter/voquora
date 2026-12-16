"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Activity, CircleCheck } from "lucide-react";

import { answersFor, getPublicForm, PublicForm, submitFeedback } from "@/lib/forms";

const input =
  "w-full rounded-lg border border-[#d9dbd3] bg-white px-4 py-3 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const card = "rounded-2xl border border-[#e5e6df] bg-white p-6 sm:p-8";
const pill =
  "flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-[#d9dbd3] px-4 text-sm transition hover:border-[#29483d] has-checked:border-[#29483d] has-checked:bg-[#29483d] has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-[#29483d]/40";

export default function PublicFeedbackForm() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [answers, setAnswers] = useState<Record<number, string | string[]>>({});
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [publish, setPublish] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    getPublicForm(token).then(setForm).catch((e) => setError(e.message));
  }, [token]);

  function isVisible(index: number): boolean {
    const rule = form?.questions[index].show_if;
    if (!rule) return true;
    const source = form.questions.findIndex((q) => q.id === rule.question);
    const value = [answers[source] ?? []].flat();
    return source >= 0 && isVisible(source) && value.includes(rule.equals);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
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
        consent_internal: true,
        consent_publish: publish,
      });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className={`${card} text-center`}>
        <CircleCheck size={40} className="mx-auto text-[#29483d]" />
        <h1 className="mt-4 font-serif text-3xl text-[#202923]">Thank you</h1>
        <p className="mt-2 text-sm text-[#676d67]">Your feedback has been sent.</p>
      </div>
    );
  }

  if (!form) {
    return <p className={`${card} text-center text-sm text-[#676d67]`}>{error || "Loading form..."}</p>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <header className={`${card} border-t-4 border-t-[#29483d]`}>
      <h1 className="font-serif text-3xl break-words text-[#202923]">{form.title}</h1>
      {form.description && <p className="mt-3 text-sm leading-6 text-[#676d67]">{form.description}</p>}
      </header>

      <div className={`${card} space-y-8`}>
        {form.questions.map((q, index) => {
          if (!isVisible(index)) return null;

          if (q.type === "section") {
            return (
              <div key={index} className="border-b border-[#e5e6df] pb-3 not-first:pt-4">
                <h2 className="font-serif text-2xl text-[#202923]">{q.label}</h2>
                {q.help && <p className="mt-1 text-sm text-[#676d67]">{q.help}</p>}
              </div>
            );
          }

          const value = answers[index];
          const set = (next: string | string[]) => setAnswers((all) => ({ ...all, [index]: next }));
          const picked = [value ?? []].flat();
          const shared = { "aria-label": q.label, required: q.required, className: input, value: (value as string) ?? "" };

          return (
            <fieldset key={index}>
              <legend className="text-[15px] font-medium text-[#2b332d]">
                {q.label}
                {!q.required && <span className="font-normal text-[#8a8f89]"> (optional)</span>}
              </legend>
              {q.help && <p className="mt-1 text-xs text-[#8a8f89]">{q.help}</p>}
              <div className="mt-3">
                {q.type === "long_text" ? (
                  <textarea {...shared} rows={4} maxLength={5000} onChange={(e) => set(e.target.value)} />
                ) : q.type === "text" || q.type === "number" || q.type === "date" ? (
                  <input {...shared} type={q.type} step="any" maxLength={5000} onChange={(e) => set(e.target.value)} />
                ) : q.type === "dropdown" ? (
                  <select {...shared} onChange={(e) => set(e.target.value)}>
                    <option value="">Select an option</option>
                    {q.options.map((o) => <option key={o}>{o}</option>)}
                  </select>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {answersFor(q).map((choice) => (
                      <label key={choice} className={pill}>
                        <input
                          type={q.type === "multi" ? "checkbox" : "radio"}
                          className="sr-only"
                          name={`q${index}`}
                          checked={picked.includes(choice)}
                          required={q.required && (q.type !== "multi" || picked.length === 0)}
                          onChange={() =>
                            set(q.type !== "multi" ? choice : picked.includes(choice) ? picked.filter((c) => c !== choice) : [...picked, choice])
                          }
                        />
                        {choice}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {q.type === "rating" && <p className="mt-2 text-xs text-[#8a8f89]">1 is very poor, 5 is excellent</p>}
            </fieldset>
          );
        })}
      </div>

      <div className={`${card} space-y-4`}>
      <input aria-label="Name" placeholder={form.allow_anonymous ? "Name (optional)" : "Name"} required={!form.allow_anonymous} value={name} onChange={(e) => setName(e.target.value)} className={input} />
      <input aria-label="Email" type="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />

      <label className="flex gap-3 text-sm leading-5 text-[#4f5751]">
        <input type="checkbox" required className="mt-0.5 accent-[#29483d]" />
        I agree that my response may be stored and analysed to improve this service.
      </label>
      <label className="flex gap-3 text-sm leading-5 text-[#4f5751]">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="mt-0.5 accent-[#29483d]" />
        My comments may be quoted publicly (optional).
      </label>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={sending} className="w-full rounded-lg bg-[#29483d] px-4 py-3.5 text-sm font-semibold text-white hover:bg-[#203a31] disabled:opacity-60">
        {sending ? "Sending..." : "Send feedback"}
      </button>
      </div>

      <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-[#8a8f89]">
        <Activity size={13} /> Powered by Voquora
      </p>
    </form>
  );
}
