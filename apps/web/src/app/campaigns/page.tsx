"use client";

import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, Megaphone, Plus, Send } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { Poster } from "@/components/campaigns/poster";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Brief, Campaign, channels, createCampaign, goals, listCampaigns, saveMaterial } from "@/lib/campaigns";
import { Form, listForms } from "@/lib/forms";

const input = "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const card = "rounded-2xl border border-[#e5e6df] bg-white p-5";
const button = "inline-flex items-center gap-2 rounded-lg border border-[#d9dbd3] bg-white px-3 py-2 text-xs font-medium hover:bg-[#faf9f6]";
const primary = "inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31]";
const chip = "cursor-pointer rounded-full border border-[#d9dbd3] px-4 py-2 text-xs has-checked:border-[#29483d] has-checked:bg-[#29483d] has-checked:text-white";
const badge = { live: "bg-emerald-50 text-emerald-800", scheduled: "bg-amber-50 text-amber-800", ended: "bg-stone-100 text-stone-600" };
const blank: Brief = { name: "", goal: goals[0], message: "", audience: "", starts: null, ends: null, color: "#29483d", cta_label: "Learn more", cta_url: "", form_id: null };

function Create({ forms, onDone }: { forms: Form[]; onDone: (campaign?: Campaign) => void }) {
  const [brief, setBrief] = useState(blank);
  const [selected, setSelected] = useState(["whatsapp", "email", "poster"]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Brief>) => setBrief({ ...brief, ...patch });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      onDone(await createCampaign({ ...brief, channels: selected }));
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${card} grid gap-4 sm:grid-cols-2`}>
      <input required minLength={2} maxLength={120} placeholder="Campaign name" value={brief.name} onChange={(e) => set({ name: e.target.value })} className={input} />
      <select aria-label="Goal" value={brief.goal} onChange={(e) => set({ goal: e.target.value })} className={input}>
        {goals.map((g) => <option key={g}>{g}</option>)}
      </select>
      <textarea required minLength={10} maxLength={1000} rows={3} placeholder="Key message: what should people know?" value={brief.message} onChange={(e) => set({ message: e.target.value })} className={`${input} sm:col-span-2`} />
      <input maxLength={100} placeholder="Audience, e.g. parents" value={brief.audience} onChange={(e) => set({ audience: e.target.value })} className={input} />
      <label className="flex items-center gap-3 text-xs">Brand colour <input type="color" value={brief.color} onChange={(e) => set({ color: e.target.value })} className="h-9 w-14" /></label>
      <label className="text-xs">Starts <input type="date" value={brief.starts ?? ""} onChange={(e) => set({ starts: e.target.value || null })} className={input} /></label>
      <label className="text-xs">Ends <input type="date" min={brief.starts ?? undefined} value={brief.ends ?? ""} onChange={(e) => set({ ends: e.target.value || null })} className={input} /></label>
      <input required minLength={2} maxLength={40} aria-label="Button text" placeholder="Button text" value={brief.cta_label} onChange={(e) => set({ cta_label: e.target.value })} className={input} />
      <input type="url" maxLength={500} placeholder="Button link (https://…)" value={brief.cta_url} onChange={(e) => set({ cta_url: e.target.value })} className={input} />
      <select aria-label="Feedback form" value={brief.form_id ?? ""} onChange={(e) => set({ form_id: Number(e.target.value) || null })} className={`${input} sm:col-span-2`}>
        <option value="">No feedback form</option>
        {forms.map((f) => <option key={f.id} value={f.id}>Attach form: {f.title} ({f.status})</option>)}
      </select>
      <fieldset className="flex flex-wrap gap-2 sm:col-span-2">
        <legend className="mb-2 text-xs font-medium">Channels</legend>
        {Object.entries(channels).map(([key, label]) => (
          <label key={key} className={chip}>
            <input type="checkbox" className="sr-only" checked={selected.includes(key)} onChange={() => setSelected(selected.includes(key) ? selected.filter((c) => c !== key) : [...selected, key])} />
            {label}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={saving || !selected.length} className={`${primary} disabled:opacity-50`}>{saving ? "Generating..." : "Generate campaign"}</button>
        <button type="button" onClick={() => onDone()} className={button}>Cancel</button>
      </div>
    </form>
  );
}

function Detail({ campaign, onSaved }: { campaign: Campaign; onSaved: (c: Campaign) => void }) {
  const [channel, setChannel] = useState(campaign.links[0].channel);
  const [drafts, setDrafts] = useState(campaign.materials);
  const [notice, setNotice] = useState("");
  const link = campaign.links.find((l) => l.channel === channel)!;
  const url = `${window.location.origin}/c/${link.token}`;
  const text = drafts[channel].replaceAll("{link}", url);
  const enc = encodeURIComponent;
  const share: Record<string, string> = {
    whatsapp: `https://wa.me/?text=${enc(text)}`,
    email: `mailto:?subject=${enc(campaign.brief.name)}&body=${enc(text.replace(/^Subject:.*\n+/, ""))}`,
    sms: `sms:?body=${enc(text)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
    x: `https://twitter.com/intent/tweet?text=${enc(text)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
  };

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("Copied.");
    } catch {
      setNotice(value);
    }
  }

  async function save() {
    try {
      onSaved(await saveMaterial(campaign.id, channel, drafts[channel]));
      setNotice("Saved.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {campaign.links.map((l) => (
          <button key={l.channel} onClick={() => { setChannel(l.channel); setNotice(""); }} className={`${card} min-w-[130px] text-left transition ${l.channel === channel ? "!border-[#29483d] ring-1 ring-[#29483d]" : ""}`}>
            <span className="text-xs font-semibold">{channels[l.channel]}</span>
            <span className="mt-1 block text-[11px] text-[#8a8f89]">{l.visits} visits · {l.responses} responses</span>
          </button>
        ))}
      </div>

      <div className={`${card} grid gap-6 ${channel === "poster" ? "lg:grid-cols-2" : ""}`}>
        <div className="space-y-3">
          <textarea aria-label="Content" rows={10} maxLength={3000} value={drafts[channel]} onChange={(e) => setDrafts({ ...drafts, [channel]: e.target.value })} className={input} />
          <p className="text-xs text-[#8a8f89]">{"{link}"} becomes this channel’s tracked link.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={save} className={primary}>Save</button>
            <button onClick={() => copy(text)} className={button}><Copy size={14} /> Copy text</button>
            <button onClick={() => copy(url)} className={button}><Copy size={14} /> Copy link</button>
            {share[channel] && <a href={share[channel]} target="_blank" rel="noreferrer" className={button}><Send size={14} /> Share</a>}
            <a href={url} target="_blank" rel="noreferrer" className={button}><ExternalLink size={14} /> Landing page</a>
          </div>
          {notice && <p role="status" className="text-xs break-all text-[#29483d]">{notice}</p>}
        </div>
        {channel === "poster" && <Poster brief={campaign.brief} text={drafts.poster} link={url} />}
      </div>
    </div>
  );
}

function Campaigns() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [forms, setForms] = useState<Form[]>([]);
  const [view, setView] = useState<number | "new" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    listCampaigns().then(setList).catch((e) => setError(e.message));
    listForms().then(setForms).catch((e) => setError(e.message));
  }, []);

  const open = list?.find((c) => c.id === view);
  const put = (c: Campaign) => setList((all) => [c, ...(all ?? []).filter((x) => x.id !== c.id)].sort((a, b) => b.id - a.id));

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-5 py-9">
      {view !== null && <button onClick={() => { setView(null); listCampaigns().then(setList); }} className={button}><ArrowLeft size={14} /> All campaigns</button>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">{open?.brief.name ?? "Campaigns"}</h1>
          <p className="mt-1 text-sm text-[#676d67]">{open ? `${open.brief.goal} · ${open.status}` : "Promote a product, event or occasion across your channels."}</p>
        </div>
        {view === null && <button onClick={() => setView("new")} className={primary}><Plus size={16} /> New campaign</button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {view === "new" && <Create forms={forms} onDone={(c) => { if (c) put(c); setView(c?.id ?? null); }} />}
      {open && <Detail key={open.id} campaign={open} onSaved={put} />}

      {view === null && list?.length === 0 && (
        <div className={`${card} p-12 text-center`}>
          <Megaphone size={24} className="mx-auto text-[#62766b]" />
          <p className="mt-3 text-sm">No campaigns yet.</p>
        </div>
      )}
      {view === null && (
        <div className="grid gap-4 sm:grid-cols-2">
          {list?.map((c) => (
            <button key={c.id} onClick={() => setView(c.id)} className={`${card} overflow-hidden !p-0 text-left transition hover:-translate-y-0.5 hover:shadow-lg`}>
              <span className="block h-2" style={{ background: c.brief.color }} />
              <span className="block p-5">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${badge[c.status]}`}>{c.status}</span>
                <span className="mt-3 block text-base font-semibold">{c.brief.name}</span>
                <span className="mt-1 block text-xs text-[#8a8f89]">
                  {c.brief.goal} · {c.links.length} channels · {c.links.reduce((n, l) => n + l.visits, 0)} visits
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CampaignsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Campaigns" />
          <Campaigns />
        </div>
      </main>
    </ProtectedRoute>
  );
}
