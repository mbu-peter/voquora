"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  ExternalLink,
  Gift,
  Globe2,
  Image as ImageIcon,
  LoaderCircle,
  MessageSquareHeart,
  MousePointerClick,
  PenLine,
  Rocket,
  Send,
  ShoppingBag,
  Sparkles,
  Tag,
  Users,
  WandSparkles,
  X,
} from "lucide-react";

import { Artwork } from "@/components/campaigns/artwork";
import { DesignEditor } from "@/components/campaigns/design-editor";
import { getAiStatus, type AiStatus } from "@/lib/ai";
import {
  Brief,
  Campaign,
  CampaignConcept,
  generateCampaignConcepts,
  channels,
  createCampaign,
  generateCampaignCopy,
  goals,
  socialChannelKeys,
} from "@/lib/campaigns";
import { Form } from "@/lib/forms";
import type { SocialConnection } from "@/lib/reputation";

const palette = [
  "#5145CD",
  "#2563EB",
  "#0F766E",
  "#DB2777",
  "#EA580C",
  "#1F2937",
];

const templates = [
  { id: "editorial-stack", name: "Editorial", description: "Refined typography and a clean layout.", tag: "Timeless" },
  { id: "bold-type", name: "Bold type", description: "High-impact colour and oversized headlines.", tag: "Statement" },
  { id: "quote-card", name: "Quote card", description: "Put the message at the centre.", tag: "Message-led" },
  { id: "minimal-grid", name: "Minimal grid", description: "Quiet structure with precise spacing.", tag: "Minimal" },
  { id: "split-panel", name: "Split panel", description: "A strong two-part composition.", tag: "Modern" },
  { id: "event-poster", name: "Event poster", description: "A dramatic layout for launches and events.", tag: "Expressive" },
] as const;

const steps = [
  { name: "Big idea", description: "The brief", icon: Rocket },
  { name: "Concepts", description: "Explore directions", icon: Sparkles },
  { name: "Design", description: "Make it yours", icon: PenLine },
  { name: "Distribution", description: "Where it goes", icon: Send },
];

const goalIcons = [Rocket, CalendarDays, Tag, Gift, MessageSquareHeart];

const blank: Brief = {
  name: "",
  headline: "",
  goal: goals[0],
  message: "",
  audience: "",
  starts: null,
  ends: null,
  color: palette[0],
  style: "editorial",
  template_id: "editorial-stack",
  cta_label: "Learn more",
  cta_url: "",
  media_url: "",
  form_id: null,
};

const input =
  "w-full rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 text-[13px] text-[#20212B] placeholder:text-[#A1A1AA] outline-none transition-all duration-200 hover:border-[#C7C9D4] focus:border-[#6558D3] focus:ring-4 focus:ring-[#6558D3]/10 disabled:bg-[#F8F8FA]";

const label =
  "mb-2 block text-[12px] font-semibold tracking-[0.01em] text-[#414152]";

const muted = "text-[12px] leading-5 text-[#858595]";

const primary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#5145CD] px-5 py-3 text-[13px] font-semibold text-white shadow-sm shadow-[#5145CD]/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#4338B5] hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0";

const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 text-[13px] font-semibold text-[#414152] transition-all hover:border-[#C7C9D4] hover:bg-[#FAFAFC] disabled:opacity-50";

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-7">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#6558D3]">
        {eyebrow}
      </p>
      <h2 className="text-[23px] font-bold tracking-[-0.8px] text-[#20212B] sm:text-[27px]">
        {title}
      </h2>
      <p className="mt-2 max-w-xl text-[13px] leading-6 text-[#858595]">
        {description}
      </p>
    </div>
  );
}

function Field({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className={label}>{title}</label>
      {children}
      {hint && <p className={`mt-2 ${muted}`}>{hint}</p>}
    </div>
  );
}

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
  const [concepts, setConcepts] = useState<CampaignConcept[]>([]);
  const [generatingConcepts, setGeneratingConcepts] = useState(false);
  const [selectedConcept, setSelectedConcept] = useState<number | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showCopy, setShowCopy] = useState(false);
  const [activeDesignLayer, setActiveDesignLayer] = useState<"title" | "message">("title");

  const set = (patch: Partial<Brief>) =>
    setBrief((current) => ({ ...current, ...patch }));

  useEffect(() => {
    getAiStatus()
      .then(setAiStatus)
      .catch(() => setAiStatus(null));
  }, []);

  const chosenChannels = Array.from(new Set(selected));
  const hasDrafts = chosenChannels.some((key) => drafts[key] !== undefined);

  const connectedProviders = new Set(connections.map((item) => item.provider));

  const otherChannels = Object.entries(channels).filter(
    ([key]) => !socialChannelKeys.includes(key) || !connectedProviders.has(key),
  );

  const includesInstagram = selectedConnections.some(
    (id) =>
      connections.find((item) => item.id === id)?.provider === "instagram",
  );

  const selectedCount = chosenChannels.length;
  const selectedAccounts = selectedConnections.length;

  function toggleChannel(key: string) {
    setSelected((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    );
  }

  function toggleConnection(connection: SocialConnection) {
    const wasSelected = selectedConnections.includes(connection.id);

    const nextConnections = wasSelected
      ? selectedConnections.filter((id) => id !== connection.id)
      : [...selectedConnections, connection.id];

    setSelectedConnections(nextConnections);

    const channel = connection.provider;

    if (!wasSelected) {
      setSelected((current) =>
        current.includes(channel) ? current : [...current, channel],
      );
      return;
    }

    const stillUsed = nextConnections.some(
      (id) => connections.find((item) => item.id === id)?.provider === channel,
    );

    if (!stillUsed) {
      setSelected((current) => current.filter((key) => key !== channel));
    }
  }

  async function generateCopy() {
    if (!chosenChannels.length) {
      setCopyNotice("Choose at least one channel first.");
      return;
    }

    setGenerating(true);
    setCopyNotice("");

    try {
      const result = await generateCampaignCopy({
        ...brief,
        channels: chosenChannels,
      });

      setDrafts((current) => ({
        ...current,
        ...result.materials,
      }));

      setCopyNotice(
        `Drafts created with ${result.provider}${
          result.model ? ` (${result.model})` : ""
        }. You can edit each version below.`,
      );
    } catch (e) {
      setCopyNotice((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function generateConcepts() {
    if (!brief.name.trim() || brief.message.trim().length < 10) {
      setError("Add a campaign name and describe your idea in at least 10 characters first.");
      return;
    }
    setGeneratingConcepts(true);
    setError("");
    try {
      const result = await generateCampaignConcepts({
        name: brief.name,
        goal: brief.goal,
        message: brief.message,
        audience: brief.audience,
      });
      setConcepts(result.concepts);
      setSelectedConcept(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGeneratingConcepts(false);
    }
  }

  function chooseConcept(concept: CampaignConcept, index: number) {
    setSelectedConcept(index);
    set({
      headline: concept.headline,
      message: concept.message,
      cta_label: concept.cta || "Learn more",
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (step < 3) {
      setStep(step + 1);
      setError("");
      return;
    }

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
    <div className="mx-auto w-full max-w-[1250px]">
      {/* Workspace heading */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-[#9292A1]">
            <span>Marketing</span>
            <ChevronRight size={12} />
            <span className="text-[#5145CD]">Campaign Studio</span>
          </div>

          <h1 className="text-[25px] font-bold tracking-[-1px] text-[#20212B] sm:text-[30px]">
            Create a campaign
          </h1>

          <p className="mt-1 text-[13px] text-[#858595]">
            Bring your next marketing idea to life.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[#EAEAF0] bg-white px-3 py-2">
          <span className="h-2 w-2 rounded-full bg-[#EAB45A]" />
          <span className="text-[11px] font-semibold text-[#747484]">
            Draft in progress
          </span>
        </div>
      </div>

      {/* Main workspace */}
      <div className={step === 0 ? "grid items-start gap-5" : "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]"}>
        <form
          onSubmit={submit}
          className="min-w-0 overflow-hidden rounded-2xl border border-[#E9E9F0] bg-white shadow-[0_3px_18px_rgba(25,25,45,0.035)]"
        >
          {/* Step navigation */}
          <div className="border-b border-[#EEEEF3] px-5 py-5 sm:px-8">
            <div className="flex items-center">
              {steps.map((item, index) => {
                const Icon = item.icon;
                const active = index === step;
                const completed = index < step;

                return (
                  <div key={item.name} className="flex flex-1 items-center">
                    <button
                      type="button"
                      onClick={() => {
                        if (index < step) {
                          setStep(index);
                          setError("");
                        }
                      }}
                      disabled={index > step}
                      className="group flex min-w-0 items-center gap-2.5 text-left disabled:cursor-default"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                          active
                            ? "bg-[#5145CD] text-white shadow-md shadow-[#5145CD]/20"
                            : completed
                              ? "bg-[#EEECFF] text-[#5145CD]"
                              : "bg-[#F3F3F7] text-[#A0A0AD]"
                        }`}
                      >
                        {completed ? <Check size={16} /> : <Icon size={16} />}
                      </span>

                      <span className="hidden min-w-0 sm:block">
                        <span
                          className={`block truncate text-[12px] font-bold ${
                            active || completed
                              ? "text-[#303044]"
                              : "text-[#A0A0AD]"
                          }`}
                        >
                          {item.name}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-[#A0A0AD]">
                          {item.description}
                        </span>
                      </span>
                    </button>

                    {index !== steps.length - 1 && (
                      <div
                        className={`mx-3 h-px min-w-3 flex-1 ${
                          completed ? "bg-[#5145CD]" : "bg-[#EAEAF0]"
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Form content */}
          <div className="px-5 py-7 sm:px-8 sm:py-9">
            {step === 0 && (
              <div className="space-y-7">
                <SectionHeading
                  eyebrow="01 / Campaign strategy"
                  title="Start with the big idea."
                  description="Tell us what you're promoting and what you want to achieve. We'll use this to shape the campaign."
                />

                <Field
                  title="What's the main objective?"
                  hint="Choose the outcome that matters most for this campaign."
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {goals.map((goal, index) => {
                      const Icon = goalIcons[index % goalIcons.length];
                      const active = brief.goal === goal;

                      return (
                        <label
                          key={goal}
                          className={`group relative flex min-h-[112px] cursor-pointer flex-col justify-between rounded-xl border p-4 transition-all duration-200 ${
                            active
                              ? "border-[#6558D3] bg-[#F7F6FF] ring-2 ring-[#6558D3]/10"
                              : "border-[#E9E9F0] bg-white hover:-translate-y-0.5 hover:border-[#C9C5F0] hover:shadow-sm"
                          }`}
                        >
                          <input
                            type="radio"
                            name="goal"
                            className="sr-only"
                            checked={active}
                            onChange={() => set({ goal })}
                          />

                          <div className="flex items-center justify-between">
                            <Icon
                              size={21}
                              className={
                                active
                                  ? "text-[#5145CD]"
                                  : "text-[#9292A1] group-hover:text-[#5145CD]"
                              }
                            />

                            {active && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#5145CD] text-white">
                                <Check size={12} />
                              </span>
                            )}
                          </div>

                          <span
                            className={`mt-4 text-[12px] font-bold ${
                              active ? "text-[#5145CD]" : "text-[#414152]"
                            }`}
                          >
                            {goal}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </Field>

                <Field
                  title="Name this campaign"
                  hint="This is an internal name to help you find and manage the campaign later."
                >
                  <input
                    required
                    autoFocus
                    minLength={2}
                    maxLength={120}
                    placeholder="e.g. Summer collection launch"
                    value={brief.name}
                    onChange={(e) => set({ name: e.target.value })}
                    className={input}
                  />
                </Field>

                <Field
                  title="What's the message?"
                  hint="Describe the offer, announcement or story you want customers to remember."
                >
                  <textarea
                    required
                    minLength={10}
                    maxLength={1000}
                    rows={5}
                    placeholder="We're launching our new collection this summer. It features..."
                    value={brief.message}
                    onChange={(e) => set({ message: e.target.value })}
                    className={`${input} resize-y`}
                  />
                  <div className="mt-1.5 text-right text-[10px] text-[#A1A1AA]">
                    {brief.message.length}/1000
                  </div>
                </Field>

                <Field
                  title="Who are you trying to reach?"
                  hint="Optional. A little audience context helps make the campaign more relevant."
                >
                  <div className="relative">
                    <Users
                      size={16}
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A1A1AA]"
                    />
                    <input
                      maxLength={100}
                      placeholder="e.g. Young professionals, parents, existing customers"
                      value={brief.audience}
                      onChange={(e) => set({ audience: e.target.value })}
                      className={`${input} pl-10`}
                    />
                  </div>
                </Field>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-7">
                <SectionHeading
                  eyebrow="02 / Creative strategy"
                  title="Explore your campaign directions."
                  description="Voquora will turn your brief into four distinct creative routes. Compare the thinking, choose one, or generate a fresh set."
                />
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E5F4] bg-[#FAF9FF] p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEECFF] text-[#5145CD]"><WandSparkles size={19} /></span>
                    <div>
                      <p className="text-[12px] font-bold text-[#303044]">Creative strategy assistant</p>
                      <p className="mt-1 max-w-lg text-[11px] leading-5 text-[#858595]">Different angles, not just rewritten headlines. Each route includes its own message, tone, audience angle and visual direction.</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => void generateConcepts()} disabled={generatingConcepts} className={primary}>
                    {generatingConcepts ? <LoaderCircle size={15} className="animate-spin" /> : <Sparkles size={15} />}
                    {generatingConcepts ? "Developing ideas..." : concepts.length ? "Generate new directions" : "Generate campaign ideas"}
                  </button>
                </div>
                {concepts.length > 0 ? (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {concepts.map((concept, index) => {
                      const active = selectedConcept === index;
                      const accents = ["#5145CD", "#0F766E", "#C05A35", "#2563EB"];
                      return (
                        <button key={index} type="button" onClick={() => chooseConcept(concept, index)} className={`group relative overflow-hidden rounded-2xl border bg-white p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${active ? "border-[#6558D3] ring-2 ring-[#6558D3]/15 shadow-md" : "border-[#E9E9F0] hover:border-[#C9C5F0]"}`}>
                          <div className="mb-4 flex items-center justify-between gap-3">
                            <span className="rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-[0.12em]" style={{ backgroundColor: accents[index % accents.length] + "14", color: accents[index % accents.length] }}>Direction 0{index + 1}</span>
                            {active ? <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#5145CD] text-white"><Check size={15} /></span> : <span className="text-[10px] font-semibold text-[#A1A1AA] group-hover:text-[#5145CD]">Choose direction <ArrowRight size={12} className="ml-1 inline" /></span>}
                          </div>
                          <h3 className="text-[17px] font-bold tracking-tight text-[#252538]">{concept.name}</h3>
                          <p className="mt-1 text-[11px] font-medium leading-5 text-[#6558D3]">{concept.angle}</p>
                          <div className="my-4 rounded-xl p-4" style={{ background: `linear-gradient(135deg, ${accents[index % accents.length]}12, #F8F8FC)` }}>
                            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#9292A1]">Suggested headline</p>
                            <p className="mt-2 text-[20px] font-bold leading-tight tracking-[-0.5px] text-[#252538]">{concept.headline}</p>
                            <p className="mt-2 text-[11px] leading-5 text-[#666678]">{concept.message}</p>
                            <span className="mt-3 inline-flex rounded-lg px-3 py-2 text-[10px] font-bold text-white" style={{ backgroundColor: accents[index % accents.length] }}>{concept.cta || "Learn more"}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 text-[10px]">
                            <div><p className="font-bold uppercase tracking-wide text-[#A1A1AA]">Tone</p><p className="mt-1 font-medium text-[#414152]">{concept.tone}</p></div>
                            <div><p className="font-bold uppercase tracking-wide text-[#A1A1AA]">Audience angle</p><p className="mt-1 font-medium text-[#414152]">{concept.audience_angle}</p></div>
                          </div>
                          <div className="mt-3 border-t border-[#EEEEF3] pt-3"><p className="text-[9px] font-bold uppercase tracking-wide text-[#A1A1AA]">Visual direction</p><p className="mt-1 text-[10px] leading-5 text-[#666678]">{concept.visual_direction}</p></div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#DCD9EF] bg-[#FCFBFF] px-6 py-12 text-center">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEECFF] text-[#6558D3]"><Sparkles size={22} /></span>
                    <h3 className="mt-4 text-[15px] font-bold text-[#303044]">Your ideas start here</h3>
                    <p className="mx-auto mt-2 max-w-md text-[12px] leading-6 text-[#858595]">Generate four creative directions from your campaign brief. Compare their strategic angles before choosing the one to develop.</p>
                    <button type="button" onClick={() => void generateConcepts()} disabled={generatingConcepts} className={primary + " mt-5"}>
                      {generatingConcepts ? <LoaderCircle size={15} className="animate-spin" /> : <WandSparkles size={15} />}
                      {generatingConcepts ? "Developing ideas..." : "Create my campaign directions"}
                    </button>
                  </div>
                )}
                {selectedConcept !== null && <p className="rounded-xl bg-[#F1F9F5] px-4 py-3 text-[11px] font-medium text-[#28734E]"><CheckCircle2 size={14} className="mr-2 inline" /> Direction selected. Your headline and message will carry into the design step.</p>}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-7">
                <SectionHeading
                  eyebrow="03 / Creative direction"
                  title="Give it a look and feel."
                  description="Choose how your campaign should come across. Keep it consistent with your brand."
                />

                <Field
                  title="Choose a starting template"
                  hint="Pick a layout that fits your message. You can change the colour and refine the design next."
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {templates.map((template) => {
                      const active = brief.template_id === template.id;
                      return (
                        <label key={template.id} className={`group cursor-pointer overflow-hidden rounded-xl border bg-white text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${active ? "border-[#6558D3] ring-2 ring-[#6558D3]/15" : "border-[#E9E9F0] hover:border-[#C9C5F0]"}`}>
                          <input type="radio" name="template" className="sr-only" checked={active} onChange={() => set({ template_id: template.id })} />
                          <div className="relative overflow-hidden bg-[#F1F1F5] p-3">
                            <div className="mx-auto max-w-[190px] overflow-hidden rounded-md bg-white shadow-sm">
                              <Artwork format="square" brief={{ ...brief, template_id: template.id }} by={by} />
                            </div>
                            {active && <span className="absolute right-5 top-5 flex h-7 w-7 items-center justify-center rounded-full bg-[#5145CD] text-white shadow"><Check size={15} /></span>}
                          </div>
                          <div className="p-3.5">
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <p className="text-[12px] font-bold text-[#303044]">{template.name}</p>
                              <span className="rounded-md bg-[#F3F2FA] px-2 py-1 text-[9px] font-semibold text-[#77728F]">{template.tag}</span>
                            </div>
                            <p className="text-[10px] leading-4 text-[#9292A1]">{template.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </Field>

                <DesignEditor brief={brief} onChange={set} activeLayer={activeDesignLayer} onLayerChange={setActiveDesignLayer} />

                <Field
                  title="Campaign colour"
                  hint="Choose an accent colour for your campaign artwork."
                >
                  <div className="flex flex-wrap items-center gap-3">
                    {palette.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Select colour ${color}`}
                        aria-pressed={brief.color === color}
                        onClick={() => set({ color })}
                        style={{ backgroundColor: color }}
                        className={`flex h-10 w-10 items-center justify-center rounded-full transition-all hover:scale-110 ${
                          brief.color === color
                            ? "ring-2 ring-[#303044] ring-offset-4"
                            : ""
                        }`}
                      >
                        {brief.color === color && (
                          <Check size={16} className="text-white" />
                        )}
                      </button>
                    ))}
                  </div>
                </Field>

                <div className="rounded-xl border border-[#E9E9F0] bg-[#FAFAFC] p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <CalendarDays size={16} className="text-[#6558D3]" />
                    <span className="text-[12px] font-bold text-[#414152]">
                      Campaign schedule
                    </span>
                    <span className="ml-auto text-[10px] text-[#A1A1AA]">
                      Optional
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field title="Start date">
                      <input
                        type="date"
                        value={brief.starts ?? ""}
                        onChange={(e) =>
                          set({ starts: e.target.value || null })
                        }
                        className={input}
                      />
                    </Field>

                    <Field title="End date">
                      <input
                        type="date"
                        min={brief.starts ?? undefined}
                        value={brief.ends ?? ""}
                        onChange={(e) => set({ ends: e.target.value || null })}
                        className={input}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-7">
                <SectionHeading
                  eyebrow="04 / Distribution"
                  title="Where should it go?"
                  description="Select your social accounts and other channels. Your campaign materials will be prepared for the channels you choose."
                />

                {connections.length > 0 ? (
                  <Field
                    title="Connected social accounts"
                    hint="Choose the accounts where you want to publish this campaign."
                  >
                    <div className="space-y-2">
                      {connections.map((connection) => {
                        const available =
                          connection.is_active && !connection.needs_reconnect;
                        const active = selectedConnections.includes(
                          connection.id,
                        );

                        return (
                          <label
                            key={connection.id}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-all ${
                              active
                                ? "border-[#6558D3] bg-[#F7F6FF]"
                                : "border-[#E9E9F0] hover:border-[#C9C5F0]"
                            } ${!available ? "cursor-not-allowed opacity-50" : ""}`}
                          >
                            <input
                              type="checkbox"
                              className="sr-only"
                              disabled={!available}
                              checked={active}
                              onChange={() => toggleConnection(connection)}
                            />

                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                active
                                  ? "bg-[#EAE7FF] text-[#5145CD]"
                                  : "bg-[#F2F2F6] text-[#858595]"
                              }`}
                            >
                              <Globe2 size={17} />
                            </span>

                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12px] font-bold text-[#303044]">
                                {connection.name}
                              </span>
                              <span className="mt-0.5 block truncate text-[10px] text-[#9292A1]">
                                {channels[connection.provider] ??
                                  connection.provider}
                                {connection.handle
                                  ? ` · ${connection.handle}`
                                  : ""}
                                {!available ? " · Reconnect required" : ""}
                              </span>
                            </span>

                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                active
                                  ? "border-[#5145CD] bg-[#5145CD] text-white"
                                  : "border-[#D9D9E2] bg-white"
                              }`}
                            >
                              {active && <Check size={12} />}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </Field>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#D9D9E2] bg-[#FAFAFC] p-5">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEECFF] text-[#5145CD]">
                      <Globe2 size={20} />
                    </div>
                    <p className="text-[13px] font-bold text-[#303044]">
                      No social accounts connected yet
                    </p>
                    <p className={`mt-1 ${muted}`}>
                      Connect your social accounts to publish campaigns directly
                      and track their performance.
                    </p>
                    <Link
                      href="/reputation"
                      className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-bold text-[#5145CD] hover:underline"
                    >
                      Connect your socials
                      <ExternalLink size={12} />
                    </Link>
                  </div>
                )}

                <Field
                  title="Other channels"
                  hint="Select additional ways to distribute your campaign."
                >
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {otherChannels.map(([key, name]) => {
                      const active = selected.includes(key);

                      return (
                        <label
                          key={key}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-3 transition-all ${
                            active
                              ? "border-[#6558D3] bg-[#F7F6FF]"
                              : "border-[#E9E9F0] hover:border-[#C9C5F0]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={active}
                            onChange={() => toggleChannel(key)}
                          />

                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              active
                                ? "border-[#5145CD] bg-[#5145CD] text-white"
                                : "border-[#D9D9E2]"
                            }`}
                          >
                            {active && <Check size={11} />}
                          </span>

                          <span className="truncate text-[11px] font-semibold text-[#414152]">
                            {name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </Field>

                <div className="rounded-xl border border-[#E9E9F0] p-4">
                  <div className="mb-4 flex items-center gap-2">
                    <MousePointerClick size={17} className="text-[#6558D3]" />
                    <span className="text-[12px] font-bold text-[#303044]">
                      Campaign call to action
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field title="Button text">
                      <input
                        required
                        minLength={2}
                        maxLength={40}
                        placeholder="Learn more"
                        value={brief.cta_label}
                        onChange={(e) => set({ cta_label: e.target.value })}
                        className={input}
                      />
                    </Field>

                    <Field title="Destination URL">
                      <input
                        type="url"
                        maxLength={500}
                        placeholder="https://yourwebsite.com"
                        value={brief.cta_url}
                        onChange={(e) => set({ cta_url: e.target.value })}
                        className={input}
                      />
                    </Field>
                  </div>
                </div>

                {includesInstagram && (
                  <Field
                    title="Instagram image URL"
                    hint="A publicly accessible image URL is required to publish an Instagram post."
                  >
                    <div className="relative">
                      <ImageIcon
                        size={16}
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A1A1AA]"
                      />
                      <input
                        type="url"
                        maxLength={500}
                        placeholder="https://example.com/poster.png"
                        value={brief.media_url ?? ""}
                        onChange={(e) => set({ media_url: e.target.value })}
                        className={`${input} pl-10`}
                      />
                    </div>
                  </Field>
                )}

                <Field
                  title="Feedback form"
                  hint="Optionally attach a form to collect customer responses."
                >
                  <select
                    value={brief.form_id ?? ""}
                    onChange={(e) =>
                      set({ form_id: Number(e.target.value) || null })
                    }
                    className={input}
                  >
                    <option value="">No feedback form</option>
                    {forms.map((form) => (
                      <option key={form.id} value={form.id}>
                        {form.title} ({form.status})
                      </option>
                    ))}
                  </select>
                </Field>

                {/* Optional copywriting workspace */}
                <div className="overflow-hidden rounded-xl border border-[#E7E5F4] bg-[#FBFAFF]">
                  <button
                    type="button"
                    onClick={() => setShowCopy(!showCopy)}
                    className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-[#F7F5FF]"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEECFF] text-[#5145CD]">
                      <PenLine size={19} />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-bold text-[#303044]">
                        Campaign copywriting
                      </span>
                      <span className="mt-1 block text-[11px] text-[#858595]">
                        Prepare and edit messages for each selected channel.
                      </span>
                    </span>

                    <span className="text-[11px] font-semibold text-[#6558D3]">
                      {showCopy ? "Close" : "Open"}
                    </span>
                    {showCopy ? (
                      <X size={15} className="text-[#858595]" />
                    ) : (
                      <ChevronRight size={16} className="text-[#858595]" />
                    )}
                  </button>

                  {showCopy && (
                    <div className="space-y-4 border-t border-[#E7E5F4] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="max-w-md">
                          <p className="text-[12px] font-semibold text-[#414152]">
                            Prepare channel-specific messages
                          </p>
                          <p className={`mt-1 ${muted}`}>
                            Generate a starting draft, then make it sound
                            exactly how you want.
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void generateCopy()}
                          disabled={generating || !selectedCount}
                          className={primary}
                        >
                          {generating ? (
                            <LoaderCircle size={15} className="animate-spin" />
                          ) : (
                            <WandSparkles size={15} />
                          )}
                          {generating
                            ? "Preparing..."
                            : hasDrafts
                              ? "Regenerate"
                              : "Prepare drafts"}
                        </button>
                      </div>

                      {aiStatus && !aiStatus.configured && (
                        <p className="rounded-lg bg-[#F2F2F6] p-3 text-[11px] leading-5 text-[#858595]">
                          AI copy is not configured on this server yet.
                          Campaigns can still be created using the existing
                          templates.
                        </p>
                      )}

                      {aiStatus?.configured && (
                        <p className="text-[10px] text-[#9292A1]">
                          Writing service: {aiStatus.provider}
                          {aiStatus.model ? ` · ${aiStatus.model}` : ""}
                        </p>
                      )}

                      {copyNotice && (
                        <p
                          role="status"
                          className="rounded-lg bg-white p-3 text-[11px] leading-5 text-[#5145CD]"
                        >
                          {copyNotice}
                        </p>
                      )}

                      {hasDrafts && (
                        <div className="space-y-4">
                          {chosenChannels
                            .filter((key) => drafts[key] !== undefined)
                            .map((key) => (
                              <Field key={key} title={channels[key] ?? key}>
                                <textarea
                                  rows={
                                    key === "email" || key === "linkedin"
                                      ? 6
                                      : 3
                                  }
                                  maxLength={3000}
                                  value={drafts[key]}
                                  onChange={(e) => {
                                    setDrafts((current) => ({
                                      ...current,
                                      [key]: e.target.value,
                                    }));
                                    setCopyNotice("");
                                  }}
                                  className={`${input} resize-y`}
                                />
                              </Field>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-6 flex items-start gap-2 rounded-xl border border-[#F3CACA] bg-[#FFF6F6] p-3.5 text-[12px] leading-5 text-[#B42318]"
              >
                <CircleHelp size={16} className="mt-0.5 shrink-0" />
                {error}
              </div>
            )}
          </div>

          {/* Footer navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEEEF3] bg-[#FCFCFD] px-5 py-4 sm:px-8">
            <button
              type="button"
              onClick={() => {
                if (step) {
                  setStep(step - 1);
                  setError("");
                } else {
                  onDone();
                }
              }}
              className={secondary}
            >
              <ArrowLeft size={15} />
              {step ? "Back" : "Cancel"}
            </button>

            <div className="flex items-center gap-3">
              <span className="hidden text-[10px] text-[#A1A1AA] sm:block">
                Step {step + 1} of 4
              </span>

              <button
                type="submit"
                disabled={saving || (step === 1 && selectedConcept === null) || (step === 3 && !selectedCount)}
                className={primary}
              >
                {saving ? (
                  <>
                    <LoaderCircle size={15} className="animate-spin" />
                    Creating campaign...
                  </>
                ) : step === 3 ? (
                  <>
                    <CheckCircle2 size={16} />
                    Create campaign
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Campaign preview workspace */}
        {step > 0 && <aside className="space-y-4 xl:sticky xl:top-5">
          <div className="overflow-hidden rounded-2xl border border-[#E9E9F0] bg-white shadow-[0_3px_18px_rgba(25,25,45,0.035)]">
            <div className="flex items-center justify-between border-b border-[#EEEEF3] px-4 py-4">
              <div>
                <p className="text-[12px] font-bold text-[#303044]">
                  Campaign preview
                </p>
                <p className="mt-1 text-[10px] text-[#9292A1]">
                  Updates as you build
                </p>
              </div>
              <span className="flex items-center gap-1.5 rounded-full bg-[#EDF9F2] px-2.5 py-1 text-[9px] font-bold text-[#218653]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#36B878]" />
                LIVE
              </span>
            </div>

            <div className="bg-[#F3F3F7] p-3 sm:p-4">
              <div className="overflow-hidden rounded-xl bg-white shadow-sm">
                <Artwork format="square" brief={brief} by={by} onSelectElement={setActiveDesignLayer} />
              </div>
            </div>

            <div className="space-y-4 p-4">
              <div>
                <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.13em] text-[#A1A1AA]">
                  Campaign name
                </p>
                <p className="text-[13px] font-bold text-[#303044]">
                  {brief.name || "Your campaign name"}
                </p>
              </div>

              <div>
                <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.13em] text-[#A1A1AA]">
                  Objective
                </p>
                <span className="inline-flex rounded-lg bg-[#F1EFFF] px-2.5 py-1 text-[10px] font-semibold text-[#5145CD]">
                  {brief.goal}
                </span>
              </div>

              <div>
                <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.13em] text-[#A1A1AA]">
                  Audience
                </p>
                <p className="text-[11px] text-[#555568]">
                  {brief.audience || "Not specified"}
                </p>
              </div>

              <div>
                <p className="mb-2 text-[9px] font-bold uppercase tracking-[0.13em] text-[#A1A1AA]">
                  Distribution
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {chosenChannels.length ? (
                    chosenChannels.map((key) => (
                      <span
                        key={key}
                        className="rounded-lg border border-[#E9E9F0] bg-[#FAFAFC] px-2 py-1 text-[10px] font-medium text-[#555568]"
                      >
                        {channels[key] ?? key}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-[#A1A1AA]">
                      No channels selected
                    </span>
                  )}
                </div>
              </div>

              <div className="border-t border-[#EEEEF3] pt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#858595]">Selected channels</span>
                  <span className="font-bold text-[#303044]">
                    {selectedCount}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px]">
                  <span className="text-[#858595]">Connected accounts</span>
                  <span className="font-bold text-[#303044]">
                    {selectedAccounts}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E9E9F0] bg-white p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F1EFFF] text-[#6558D3]">
                <Clock3 size={16} />
              </span>
              <div>
                <p className="text-[11px] font-bold text-[#414152]">
                  A little planning goes a long way
                </p>
                <p className="mt-1 text-[11px] leading-5 text-[#9292A1]">
                  Review your message, artwork and selected channels before
                  creating your campaign.
                </p>
              </div>
            </div>
          </div>
        </aside>}
      </div>
    </div>
  );
}
