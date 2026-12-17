"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, Megaphone, Plus, Send } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { CreateCampaign } from "@/components/campaigns/create";
import { Mockup } from "@/components/campaigns/mockup";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Campaign, channels, listCampaigns, saveMaterial, saveMetrics } from "@/lib/campaigns";
import { getWorkspace } from "@/lib/auth";
import { Form, listForms } from "@/lib/forms";

const input = "w-full rounded-lg border border-[#d9dbd3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const card = "rounded-2xl border border-[#e5e6df] bg-white p-5";
const button = "inline-flex items-center gap-2 rounded-lg border border-[#d9dbd3] bg-white px-3 py-2 text-xs font-medium hover:bg-[#faf9f6]";
const primary = "inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31]";
const badge = { live: "bg-emerald-50 text-emerald-800", scheduled: "bg-amber-50 text-amber-800", ended: "bg-stone-100 text-stone-600" };
function Detail({ campaign, by, onSaved }: { campaign: Campaign; by: string; onSaved: (c: Campaign) => void }) {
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

      <div className={`${card} grid items-start gap-6 lg:grid-cols-2`}>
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
          <form
            key={channel}
            onSubmit={async (event) => {
              event.preventDefault();
              const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, Number(v)]));
              try {
                onSaved(await saveMetrics(campaign.id, channel, values));
                setNotice("Numbers saved.");
              } catch (e) {
                setNotice((e as Error).message);
              }
            }}
            className="rounded-xl bg-[#f6f7f3] p-4"
          >
            <p className="text-xs font-semibold">Post performance</p>
            <p className="mb-3 text-[11px] text-[#8a8f89]">Copy these from the platform’s own statistics.</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[["reach", "Reach"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["negative", "Negative"]].map(([key, label]) => (
                <label key={key} className="text-[11px]">
                  {label}
                  <input name={key} type="number" min={0} defaultValue={link.metrics[key] ?? 0} className={input} />
                </label>
              ))}
            </div>
            <button className={`${button} mt-3`}>Save numbers</button>
          </form>
          {notice && <p role="status" className="text-xs break-all text-[#29483d]">{notice}</p>}
        </div>
        <div className="rounded-2xl bg-[#f1f2ed] p-4">
          <p className="mb-3 text-xs font-medium text-[#676d67]">How it will look</p>
          <Mockup channel={channel} brief={campaign.brief} text={text} poster={drafts.poster ?? ""} link={url} by={by} />
        </div>
      </div>
    </div>
  );
}

function Campaigns() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [forms, setForms] = useState<Form[]>([]);
  const [view, setView] = useState<number | "new" | null>(null);
  const [error, setError] = useState("");
  const [by, setBy] = useState("Your business");

  useEffect(() => {
    getWorkspace().then((w) => setBy(w.name)).catch(() => {});
  }, []);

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

      {view === "new" && <CreateCampaign forms={forms} by={by} onDone={(c) => { if (c) put(c); setView(c?.id ?? null); }} />}
      {open && <Detail key={open.id} campaign={open} by={by} onSaved={put} />}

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
