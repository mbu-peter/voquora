"use client";

import { FormEvent, useState } from "react";
import { CalendarDays, Gift, MessageSquareHeart, Rocket, Tag } from "lucide-react";

import { Artwork } from "@/components/campaigns/artwork";
import { Brief, Campaign, channels, createCampaign, goals } from "@/lib/campaigns";
import { Form } from "@/lib/forms";

const input = "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-3 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const tile = "cursor-pointer rounded-xl border border-[#d9dbd3] p-4 text-xs font-medium transition hover:border-[#29483d] has-checked:border-[#29483d] has-checked:bg-[#edf1ed] has-focus-visible:ring-2 has-focus-visible:ring-[#29483d]/40";
const icons = [Rocket, CalendarDays, Tag, Gift, MessageSquareHeart];
const palette = ["#29483d", "#1d4ed8", "#6d28d9", "#be123c", "#b45309", "#1f2937"];
const styles = ["editorial", "bold", "quote"] as const;
const steps = ["The idea", "The look", "Channels"];
const blank: Brief = { name: "", goal: goals[0], message: "", audience: "", starts: null, ends: null, color: palette[0], style: "editorial", cta_label: "Learn more", cta_url: "", form_id: null };

export function CreateCampaign({ forms, by, onDone }: { forms: Form[]; by: string; onDone: (campaign?: Campaign) => void }) {
  const [brief, setBrief] = useState(blank);
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(["whatsapp", "instagram", "facebook", "poster"]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Brief>) => setBrief({ ...brief, ...patch });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step < 2) return setStep(step + 1);
    setSaving(true);
    setError("");
    try {
      onDone(await createCampaign({ ...brief, channels: selected }));
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-[#e5e6df] bg-white p-6">
        <ol className="grid grid-cols-3 gap-2">
          {steps.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className="text-xs font-medium text-[#676d67]">
              <span className={`mb-2 block h-1.5 rounded-full transition-colors duration-500 ${i <= step ? "bg-[#29483d]" : "bg-[#e9ebe4]"}`} />
              {i + 1}. {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {goals.map((goal, i) => {
                const Icon = icons[i];
                return (
                  <label key={goal} className={tile}>
                    <input type="radio" name="goal" className="sr-only" checked={brief.goal === goal} onChange={() => set({ goal })} />
                    <Icon size={20} className="mb-3 text-[#29483d]" />
                    {goal}
                  </label>
                );
              })}
            </div>
            <input required autoFocus minLength={2} maxLength={120} placeholder="Campaign name" value={brief.name} onChange={(e) => set({ name: e.target.value })} className={input} />
            <textarea required minLength={10} maxLength={1000} rows={4} placeholder="Key message: what should people know?" value={brief.message} onChange={(e) => set({ message: e.target.value })} className={input} />
            <input maxLength={100} placeholder="Who is it for? e.g. parents" value={brief.audience} onChange={(e) => set({ audience: e.target.value })} className={input} />
          </>
        )}

        {step === 1 && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {styles.map((style) => (
                <label key={style} className={`${tile} capitalize`}>
                  <input type="radio" name="style" className="sr-only" checked={brief.style === style} onChange={() => set({ style })} />
                  {style}
                </label>
              ))}
            </div>
            <div className="flex gap-3" role="group" aria-label="Brand colour">
              {palette.map((color) => (
                <button key={color} type="button" aria-label={`Colour ${color}`} aria-pressed={brief.color === color} onClick={() => set({ color })} style={{ background: color }} className="h-9 w-9 rounded-full ring-offset-2 transition hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-[#202923]" />
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs">Starts <input type="date" value={brief.starts ?? ""} onChange={(e) => set({ starts: e.target.value || null })} className={input} /></label>
              <label className="text-xs">Ends <input type="date" min={brief.starts ?? undefined} value={brief.ends ?? ""} onChange={(e) => set({ ends: e.target.value || null })} className={input} /></label>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(channels).map(([key, label]) => (
                <label key={key} className={tile}>
                  <input type="checkbox" className="sr-only" checked={selected.includes(key)} onChange={() => setSelected(selected.includes(key) ? selected.filter((c) => c !== key) : [...selected, key])} />
                  {label}
                </label>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required minLength={2} maxLength={40} aria-label="Button text" placeholder="Button text" value={brief.cta_label} onChange={(e) => set({ cta_label: e.target.value })} className={input} />
              <input type="url" maxLength={500} placeholder="Button link (https://…)" value={brief.cta_url} onChange={(e) => set({ cta_url: e.target.value })} className={input} />
            </div>
            <select aria-label="Feedback form" value={brief.form_id ?? ""} onChange={(e) => set({ form_id: Number(e.target.value) || null })} className={input}>
              <option value="">No feedback form</option>
              {forms.map((f) => <option key={f.id} value={f.id}>Attach form: {f.title} ({f.status})</option>)}
            </select>
          </>
        )}

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <div className="flex gap-2 border-t border-[#e5e6df] pt-4">
          <button type="button" onClick={() => (step ? setStep(step - 1) : onDone())} className="rounded-lg border border-[#d9dbd3] px-4 py-2.5 text-xs font-medium">
            {step ? "Back" : "Cancel"}
          </button>
          <button disabled={saving || (step === 2 && !selected.length)} className="ml-auto rounded-lg bg-[#29483d] px-5 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31] disabled:opacity-50">
            {step < 2 ? "Continue" : saving ? "Creating..." : "Create campaign"}
          </button>
        </div>
      </form>

      <aside aria-label="Artwork preview" className="rounded-2xl bg-[#141a17] p-5 lg:sticky lg:top-4">
        <p className="mb-3 text-xs font-medium text-white/60">Live preview</p>
        <div className="overflow-hidden rounded-lg shadow-2xl">
          <Artwork format="square" brief={brief} by={by} />
        </div>
      </aside>
    </div>
  );
}
