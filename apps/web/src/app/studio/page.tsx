"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Editor } from "@/components/studio/editor";
import { Library } from "@/components/studio/library";
import { copyDesign } from "@/components/studio/quote-art";
import { getWorkspace } from "@/lib/auth";
import { Campaign, listCampaigns } from "@/lib/campaigns";
import { FeedbackResponse, listResponses } from "@/lib/responses";
import {
  Asset, AssetInput, Attribution, authorFor, caption, CaptionChannel, captionChannels, createAsset, deleteAsset, Design,
  isFaithful, listAssets, palette, Quote, quotesFrom, setAssetStatus, shareUrl, shorten, sourceTextOf, starsOf, updateAsset,
} from "@/lib/studio";

const field = "w-full rounded-md border border-[var(--border)] bg-white px-2 py-2 text-xs text-[var(--foreground)]";
const btn = "rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--foreground)] hover:bg-[var(--subtle)] disabled:opacity-30";

interface Draft extends Design { id: number | null; title: string; responseId: number | null; status: Asset["status"] }

const blank: Draft = {
  id: null, title: "", responseId: null, status: "draft", quote: "", attribution: "first", author: "", rating: null,
  show_rating: true, template: "editorial", format: "square", color: palette[0],
};

function Studio() {
  const [responses, setResponses] = useState<FeedbackResponse[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [brand, setBrand] = useState("Your business");
  const [draft, setDraft] = useState<Draft>(blank);
  const [session, setSession] = useState(0); // a new number gives the editor a fresh history
  const [library, setLibrary] = useState(false);
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState<CaptionChannel>("instagram");
  const [campaignId, setCampaignId] = useState(0);
  const [notice, setNotice] = useState("");

  const fail = (e: unknown) => setNotice((e as Error).message);

  useEffect(() => {
    getWorkspace().then((w) => setBrand(w.name)).catch(() => {});
    listResponses({ consent: "publish", limit: "100" }).then((p) => setResponses(p.items)).catch(fail);
    listAssets().then(setAssets).catch(fail);
    listCampaigns().then(setCampaigns).catch(() => {});
  }, []);

  const quotes = useMemo(() => quotesFrom(responses), [responses]);
  const source = responses.find((r) => r.id === draft.responseId);
  const design: Design = {
    quote: draft.quote || "Your customer’s words appear here.", attribution: draft.attribution, template: draft.template,
    format: draft.format, color: draft.color, show_rating: draft.show_rating, layers: draft.layers,
    author: source ? authorFor(draft.attribution, source.name) : draft.author || "A customer",
    rating: source ? starsOf(source.answers) : draft.rating,
  };
  const faithful = source ? isFaithful(draft.quote, sourceTextOf(source)) : null;
  const quoteFree = !!draft.layers?.length && !draft.layers.some((l) => l.kind === "quote");
  const ready = (quoteFree || (draft.quote.trim().length >= 10 && faithful !== false));
  const set = (patch: Partial<Draft>) => { setDraft((d) => ({ ...d, ...patch })); setNotice(""); };

  const options = campaigns.filter((c) => c.links.some((l) => l.channel === channel));
  const token = options.find((c) => c.id === campaignId)?.links.find((l) => l.channel === channel)?.token;
  const link = token ? `${window.location.origin}/c/${token}` : "";
  const text = caption(channel, design, brand, link);
  const share = shareUrl(channel, text, link, `What ${design.author} said about ${brand}`);

  const pick = (q: Quote) => set({ id: null, status: "draft", responseId: q.responseId, quote: shorten(q.text, 220), title: `${authorFor("first", q.name)} — ${q.form}`.slice(0, 120) });
  const fresh = (next: Draft) => { setDraft(next); setSession((n) => n + 1); setLibrary(false); setNotice(""); };

  async function save(status: Asset["status"]) {
    const body: AssetInput = { ...design, quote: draft.quote, title: draft.title.trim() || "Untitled quote", response_id: quoteFree ? null : draft.responseId, status };
    try {
      const saved = draft.id ? await updateAsset(draft.id, body) : await createAsset(body);
      setAssets((all) => [saved, ...all.filter((a) => a.id !== saved.id)]);
      setDraft((d) => ({ ...d, id: saved.id, status: saved.status }));
      setNotice(status === "approved" ? "Saved and approved." : "Saved.");
    } catch (e) { fail(e); }
  }

  const words = (
    <div className="space-y-3">
      <textarea aria-label="Quote" rows={7} maxLength={600} placeholder="Pick a customer quote or write your own" value={draft.quote} onChange={(e) => set({ quote: e.target.value })} className={field} />
      {faithful === false && <p role="alert" className="text-red-700">Reworded. You can trim a customer’s quote, not change it.</p>}
      {faithful === true && <p className="text-[var(--foreground)]">Matches the customer’s words.</p>}
      {source ? (
        <select aria-label="Show name as" value={draft.attribution} onChange={(e) => set({ attribution: e.target.value as Attribution })} className={field}>
          <option value="full">Full name</option><option value="first">First name and initial</option><option value="anonymous">Anonymous</option>
        </select>
      ) : (
        <>
          <input aria-label="Attributed to" placeholder="Attributed to" maxLength={80} value={draft.author} onChange={(e) => set({ author: e.target.value })} className={field} />
          <select aria-label="Stars" value={draft.rating ?? 0} onChange={(e) => set({ rating: Number(e.target.value) || null })} className={field}>
            {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n ? `${n} stars` : "No stars"}</option>)}
          </select>
        </>
      )}
    </div>
  );

  const list = (
    <div className="space-y-2">
      <input aria-label="Search quotes" placeholder="Search quotes" value={search} onChange={(e) => setSearch(e.target.value)} className={field} />
      {quotes.filter((q) => `${q.text} ${q.name ?? ""}`.toLowerCase().includes(search.toLowerCase())).map((q) => (
        <button key={q.key} onClick={() => pick(q)} className={`${btn} block w-full text-left`}>
          <span className="line-clamp-3">{q.text}</span>
          <span className="mt-1 block text-[var(--muted)]">{q.name || "Anonymous"}{q.rating ? `, ${q.rating}★` : ""}</span>
        </button>
      ))}
      {!quotes.length && <p className="text-[var(--muted)]">No customer has agreed to be quoted yet. <Link href="/forms" className="underline">Open your forms</Link>, or write your own in Words.</p>}
    </div>
  );

  const share_ = (
    <div className="space-y-3">
      <select aria-label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as CaptionChannel)} className={field}>
        {(Object.keys(captionChannels) as CaptionChannel[]).map((c) => <option key={c} value={c}>{captionChannels[c]}</option>)}
      </select>
      <select aria-label="Tracked link" value={campaignId} onChange={(e) => setCampaignId(Number(e.target.value))} className={field}>
        <option value={0}>No link</option>
        {options.map((c) => <option key={c.id} value={c.id}>{c.brief.name}</option>)}
      </select>
      <textarea key={text} aria-label="Caption" id="caption" rows={10} defaultValue={text} className={field} />
      <div className="flex flex-wrap gap-2">
        <button disabled={!ready} className={btn} onClick={() => navigator.clipboard.writeText((document.getElementById("caption") as HTMLTextAreaElement).value).then(() => setNotice("Caption copied.")).catch(fail)}>Copy caption</button>
        <button disabled={!ready} className={btn} onClick={() => copyDesign(design, brand).then(() => setNotice("Image copied.")).catch(fail)}>Copy image</button>
        {ready && share && <a href={share} target="_blank" rel="noreferrer" className={btn}>Share</a>}
      </div>
    </div>
  );

  const actions = (
    <>
      <Link href="/" className={btn} aria-label="Back to Voquora" title="Back to Voquora">←</Link>
      <input aria-label="Design name" placeholder="Untitled design" maxLength={120} value={draft.title} onChange={(e) => set({ title: e.target.value })} className="w-40 rounded-md border border-transparent px-2 py-1.5 text-sm font-semibold hover:border-line focus:border-foreground focus:outline-none" />
      <button className={btn} onClick={() => { setNotice(""); setLibrary(true); }}>Library ({assets.length})</button>
      <button className={btn} onClick={() => { if (!draft.quote || draft.id || window.confirm("Start a new design? Unsaved work will be lost.")) fresh(blank); }}>New</button>
      <button disabled={!ready} className={btn} onClick={() => save(draft.status)}>Save</button>
      <button disabled={!ready} className={btn} onClick={() => save("approved")}>Approve</button>
      <span role="status" className="text-xs text-[var(--foreground)]">{notice}</span>
    </>
  );

  if (library) return (
    <main className="flex min-h-screen bg-[var(--subtle)]">
      <div className="hidden lg:block"><AppSidebar /></div>
      <div className="min-w-0 flex-1">
        <AppHeader title="Content studio / Library" />
        <div className="mx-auto max-w-[1280px] space-y-4 px-5 py-8">
          <button className="rounded-md border px-3 py-1.5 text-sm" onClick={() => setLibrary(false)}>Back to editor</button>
          {notice && <p role="status">{notice}</p>}
          <Library assets={assets} brand={brand}
            onOpen={(a) => fresh({ ...a.config, id: a.id, title: a.title, responseId: a.response_id, status: a.status })}
            onStatus={(a) => setAssetStatus(a.id, a.status === "approved" ? "draft" : "approved").then((n) => setAssets((all) => all.map((x) => (x.id === n.id ? n : x)))).catch(fail)}
            onDelete={(a) => deleteAsset(a.id).then(() => { setAssets((all) => all.filter((x) => x.id !== a.id)); if (draft.id === a.id) set({ id: null }); }).catch(fail)} />
        </div>
      </div>
    </main>
  );

  return (
    <main className="flex h-dvh flex-col">
      <Editor key={session} design={design} brand={brand} title={draft.title} ready={ready} actions={actions}
        tabs={{ Quotes: list, Words: words, Share: share_ }}
        onChange={(layers) => setDraft((d) => ({ ...d, layers }))}
        onFormat={(format) => set({ format })} />
    </main>
  );
}

export default function StudioPage() {
  return <ProtectedRoute><Studio /></ProtectedRoute>;
}
