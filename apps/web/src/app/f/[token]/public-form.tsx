"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { getPublicForm, PublicForm, submitFeedback } from "@/lib/forms";

const input = "w-full rounded-lg border border-[#e4e5df] bg-white px-3 py-2.5 text-sm";

export default function PublicFeedbackForm() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [publish, setPublish] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    getPublicForm(token).then(setForm).catch((e) => setError(e.message));
  }, [token]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      await submitFeedback(token, {
        name: name || null,
        email: email || null,
        answers,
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

  if (done) return <p className="text-center text-lg">Thank you for your feedback.</p>;
  if (!form) return <p className="text-center text-sm">{error || "Loading..."}</p>;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <h1 className="font-serif text-3xl text-[#202923]">{form.title}</h1>
      {form.description && <p className="text-sm">{form.description}</p>}

      {form.questions.map((q, index) => {
        const choices = { rating: ["1", "2", "3", "4", "5"], yes_no: ["Yes", "No"], choice: q.options, text: [] }[q.type];
        const set = (value: string) => setAnswers({ ...answers, [index]: value });

        return (
          <fieldset key={index} className="space-y-2">
            <legend className="mb-2 text-sm font-medium">
              {q.label}
              {!q.required && <span className="text-[#92958f]"> (optional)</span>}
            </legend>
            {q.type === "text" ? (
              <textarea aria-label={q.label} rows={4} maxLength={5000} required={q.required} onChange={(e) => set(e.target.value)} className={input} />
            ) : (
              <div className="flex flex-wrap gap-4">
                {choices.map((choice) => (
                  <label key={choice} className="flex items-center gap-2 text-sm">
                    <input type="radio" name={`q${index}`} required={q.required} onChange={() => set(choice)} />
                    {choice}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        );
      })}

      <input aria-label="Name" placeholder={form.allow_anonymous ? "Name (optional)" : "Name"} required={!form.allow_anonymous} value={name} onChange={(e) => setName(e.target.value)} className={input} />
      <input aria-label="Email" type="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />

      <label className="flex gap-2 text-sm">
        <input type="checkbox" required />
        I agree that my response may be stored and analysed to improve this service.
      </label>
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
        My comments may be quoted publicly (optional).
      </label>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={sending} className="w-full rounded-lg bg-[#243b35] px-4 py-3 text-sm font-medium text-white disabled:opacity-60">
        {sending ? "Sending..." : "Send feedback"}
      </button>
    </form>
  );
}
