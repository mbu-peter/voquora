"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Gift, LoaderCircle, MessageSquareHeart, Rocket, Sparkles, Tag } from "lucide-react";

import { Artwork } from "@/components/campaigns/artwork";
import { getAiStatus, type AiStatus } from "@/lib/ai";
import {
  Brief,
  Campaign,
  channels,
  createCampaign,
  generateCampaignCopy,
  goals,
  socialChannelKeys,
} from "@/lib/campaigns";
import { Form } from "@/lib/forms";
import type { SocialConnection } from "@/lib/reputation";

const input = "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-3 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const tile = "cursor-pointer rounded-xl border border-[#d9dbd3] p-4 text-xs font-medium transition hover:border-[#29483d] has-checked:border-[#29483d] has-checked:bg-[#edf1ed] has-focus-visible:ring-2 has-focus-visible:ring-[#29483d]/40";
const icons = [Rocket, CalendarDays, Tag, Gift, MessageSquareHeart];
const palette = ["#29483d", "#1d4ed8", "#6d28d9", "#be123c", "#b45309", "#1f2937"];
const styles = ["editorial", "bold", "quote"] as const;
const steps = ["The idea", "The look", "Channels"];
const blank: Brief = { name: "", goal: goals[0], message: "", audience: "", starts: null, ends: null, color: palette[0], style: "editorial", cta_label: "Learn more", cta_url: "", media_url: "", form_id: null };

export function CreateCampaign({
  forms,
  by,
  connections,
  onDone,
}: {
  forms: Form[];
  by: string;
  connections: SocialConnection[];
  onDone: (campaign?: Campaign) => void;
}) {
  const [brief, setBrief] = useState(blank);
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(["whatsapp", "poster"]);
  const [selectedConnections, setSelectedConnections] = useState<number[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [copyNotice, setCopyNotice] = useState("");
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Brief>) => setBrief({ ...brief, ...patch });

  useEffect(() => {
    getAiStatus().then(setAiStatus).catch(() => setAiStatus(null));
  }, []);

  const chosenChannels = Array.from(new Set(selected));
  const hasDrafts = chosenChannels.some((key) => drafts[key] !== undefined);
  const connectedProviders = new Set(connections.map((item) => item.provider));
  const otherChannels = Object.entries(channels).filter(
    ([key]) => !socialChannelKeys.includes(key) || !connectedProviders.has(key),
  );
  const includesInstagram = selectedConnections.some(
    (id) => connections.find((item) => item.id === id)?.provider === "instagram",
  );

  function toggleConnection(connection: SocialConnection) {
    const wasSelected = selectedConnections.includes(connection.id);
    const nextConnections = wasSelected
      ? selectedConnections.filter((id) => id !== connection.id)
      : [...selectedConnections, connection.id];
    setSelectedConnections(nextConnections);
    const channel = connection.provider;
    if (!wasSelected) {
      if (!selected.includes(channel)) setSelected([...selected, channel]);
      return;
    }
    const stillUsed = nextConnections.some(
      (id) => connections.find((item) => item.id === id)?.provider === channel,
    );
    if (!stillUsed) setSelected(selected.filter((key) => key !== channel));
  }

  async function generateCopy() {
    if (!chosenChannels.length) {
      setCopyNotice("Choose at least one channel first.");
      return;
    }
    setGenerating(true);
    setCopyNotice("");
    try {
      const result = await generateCampaignCopy({ ...brief, channels: chosenChannels });
      setDrafts((current) => ({ ...current, ...result.materials }));
      setCopyNotice(
        `AI copy generated with ${result.provider}${result.model ? ` (${result.model})` : ""}. Edit any channel before creating.`,
      );
    } catch (e) {
      setCopyNotice((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step < 2) return setStep(step + 1);
    if (!chosenChannels.length) {
      setError("Choose at least one channel or connected account.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const chosenMaterials = Object.fromEntries(
        chosenChannels
          .filter((key) => drafts[key]?.trim())
          .map((key) => [key, drafts[key]]),
      );
      onDone(
        await createCampaign({
          ...brief,
          channels: chosenChannels,
          connection_ids: selectedConnections,
          materials: chosenMaterials,
        }),
      );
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
            <div>
              <p className="text-sm font-semibold text-[#202923]">Where do you want to send this promotion?</p>
              <p className="mt-1 text-xs leading-5 text-[#676d67]">
                Pick the connected accounts and channels for this campaign. Voquora sends it through the accounts you choose, then collects the resulting comments, mentions, reviews and engagement automatically.
              </p>
            </div>
            {connections.length > 0 ? (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#8a8f89]">Your connected accounts</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {connections.map((connection) => {
                    const available = connection.is_active && !connection.needs_reconnect;
                    return (
                      <label key={connection.id} className={`${tile} flex items-start gap-3 ${available ? "" : "cursor-not-allowed opacity-60"}`}>
                        <input
                          type="checkbox"
                          className="sr-only"
                          disabled={!available}
                          checked={selectedConnections.includes(connection.id)}
                          onChange={() => toggleConnection(connection)}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-[#202923]">{connection.name}</span>
                          <span className="mt-0.5 block text-[11px] font-normal text-[#7a817a]">
                            {channels[connection.provider] ?? connection.provider}
                            {connection.handle ? ` · ${connection.handle}` : ""}
                            {available ? "" : " · reconnect needed"}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#d9dbd3] bg-[#fafbf8] p-4 text-xs leading-5 text-[#676d67]">
                No social accounts connected yet.{" "}
                <Link href="/reputation" className="font-semibold text-[#29483d] underline">
                  Connect your socials
                </Link>{" "}
                once and they will appear here so you can send campaigns through them and see their results automatically.
              </div>
            )}
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#8a8f89]">Other channels</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {otherChannels.map(([key, label]) => (
                  <label key={key} className={tile}>
                    <input type="checkbox" className="sr-only" checked={selected.includes(key)} onChange={() => setSelected(selected.includes(key) ? selected.filter((c) => c !== key) : [...selected, key])} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required minLength={2} maxLength={40} aria-label="Button text" placeholder="Button text" value={brief.cta_label} onChange={(e) => set({ cta_label: e.target.value })} className={input} />
              <input type="url" maxLength={500} placeholder="Button link (https://…)" value={brief.cta_url} onChange={(e) => set({ cta_url: e.target.value })} className={input} />
            </div>
            {includesInstagram && (
              <label className="block text-xs text-[#5f675f]">
                Public image URL (optional — required to publish an Instagram post)
                <input type="url" maxLength={500} placeholder="https://example.com/poster.png" value={brief.media_url ?? ""} onChange={(e) => set({ media_url: e.target.value })} className={`${input} mt-1`} />
              </label>
            )}
            <select aria-label="Feedback form" value={brief.form_id ?? ""} onChange={(e) => set({ form_id: Number(e.target.value) || null })} className={input}>
              <option value="">No feedback form</option>
              {forms.map((f) => <option key={f.id} value={f.id}>Attach form: {f.title} ({f.status})</option>)}
            </select>

            <div className="rounded-xl border border-[#d9dbd3] bg-[#fafbf8] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#202923]">
                    <Sparkles size={15} className="text-[#29483d]" /> AI campaign copy
                  </p>
                  <p className="mt-1 max-w-md text-xs leading-5 text-[#676d67]">
                    Writes channel-specific copy from your brief and brand voice. You can edit every version before creating.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void generateCopy()}
                  disabled={generating || chosenChannels.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#29483d] bg-white px-3 py-2 text-xs font-medium text-[#29483d] hover:bg-[#edf1ed] disabled:opacity-50"
                >
                  {generating ? <LoaderCircle className="animate-spin" size={14} /> : <Sparkles size={14} />}
                  {generating ? "Writing..." : hasDrafts ? "Regenerate copy" : "Generate copy"}
                </button>
              </div>
              {aiStatus && !aiStatus.configured && (
                <p className="mt-2 text-[11px] leading-4 text-[#8a8f89]">
                  AI copy is not configured on this server yet, so campaigns fall back to templates. Add the LLM provider settings to enable AI writing.
                </p>
              )}
              {aiStatus?.configured && !copyNotice && (
                <p className="mt-2 text-[11px] leading-4 text-[#8a8f89]">
                  Ready with {aiStatus.provider} · {aiStatus.model}. If you skip this, Voquora writes AI copy when you create the campaign.
                </p>
              )}
              {copyNotice && <p role="status" className="mt-2 text-xs leading-5 text-[#29483d]">{copyNotice}</p>}
              {hasDrafts && (
                <div className="mt-4 space-y-3">
                  {chosenChannels
                    .filter((key) => drafts[key] !== undefined)
                    .map((key) => (
                      <label key={key} className="block text-xs font-medium text-[#4b554e]">
                        {channels[key] ?? key}
                        <textarea
                          rows={key === "email" || key === "linkedin" ? 6 : 3}
                          maxLength={3000}
                          value={drafts[key]}
                          onChange={(e) => {
                            setDrafts((current) => ({ ...current, [key]: e.target.value }));
                            setCopyNotice("");
                          }}
                          className={`${input} mt-1 font-normal`}
                        />
                      </label>
                    ))}
                </div>
              )}
            </div>
          </>
        )}

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <div className="flex gap-2 border-t border-[#e5e6df] pt-4">
          <button type="button" onClick={() => (step ? setStep(step - 1) : onDone())} className="rounded-lg border border-[#d9dbd3] px-4 py-2.5 text-xs font-medium">
            {step ? "Back" : "Cancel"}
          </button>
          <button disabled={saving || (step === 2 && !selected.length && !selectedConnections.length)} className="ml-auto rounded-lg bg-[#29483d] px-5 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31] disabled:opacity-50">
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
