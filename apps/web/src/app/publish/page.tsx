"use client";

import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, AtSign, CalendarClock, Check, ExternalLink, ImagePlus, RefreshCw, Send, X } from "lucide-react";

import { MediaLibrary } from "@/components/publishing/media-library";
import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { GuidedTour } from "@/components/onboarding/guided-tour";
import { rememberConnectReturn } from "@/lib/connect-return";
import { oauthStartUrl } from "@/lib/reputation";
import { Account, cancelPost, createPosts, getPerformance, getReadiness, listPosts, getPostCounts, POST_PAGE, PostFilter, Media, Performance, Post, Readiness, retryPost, uploadMedia } from "@/lib/publishing";

const field = "w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm outline-none focus:border-[var(--foreground)]";
const badge: Record<Post["status"], string> = { scheduled: "bg-sky-50 text-sky-800", publishing: "bg-amber-50 text-amber-800", published: "bg-emerald-50 text-emerald-800", failed: "bg-rose-50 text-rose-800", cancelled: "bg-stone-100 text-stone-600" };
const providerLabels: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", x: "X", linkedin: "LinkedIn", google: "Google Business Profile" };
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const when = (v: string | null) => (v ? new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

function Mark({ provider, size = 28 }: { provider: Account["provider"]; size?: number }) {
  return <span style={{ width: size, height: size }} className={`flex shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${provider === "facebook" ? "bg-[#1d4ed8]" : "bg-[#be185d]"}`}>{provider === "facebook" ? "f" : <AtSign size={size * 0.55} />}</span>;
}

function Preview({ provider, name, caption, image, link }: { provider: Account["provider"]; name: string; caption: string; image: string | null; link: string }) {
  const text = caption || "Your caption appears here.";
  return provider === "facebook" ? (
    <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-white text-sm shadow">
      <div className="flex items-center gap-3 p-4"><Mark provider="facebook" size={40} /><div><p className="font-semibold">{name}</p><p className="text-xs text-[var(--muted)]">Just now · Public</p></div></div>
      <p className="px-4 pb-3 break-words whitespace-pre-wrap">{text}{link && !image ? <span className="block text-[#1d4ed8]">{link}</span> : null}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image && <img src={image} alt="" className="max-h-[420px] w-full object-cover" />}
    </div>
  ) : (
    <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-white text-sm shadow">
      <div className="flex items-center gap-3 p-3"><Mark provider="instagram" size={32} /><b>{name}</b></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image ? <img src={image} alt="" className="aspect-[4/5] w-full object-cover" /> : <div className="flex aspect-[4/5] items-center justify-center bg-[var(--subtle)] text-xs text-[var(--muted)]">Instagram needs an image</div>}
      <p className="p-3 break-words whitespace-pre-wrap"><b>{name}</b> {text}</p>
    </div>
  );
}

function Composer({ readiness, onPublished }: { readiness: Readiness; onPublished: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [caption, setCaption] = useState("");
  const [link, setLink] = useState("");
  const [media, setMedia] = useState<Media | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [schedule, setSchedule] = useState(false);
  const [at, setAt] = useState(() => localInput(new Date(Date.now() + 3600000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [earliest] = useState(() => localInput(new Date(Date.now() + 120000)));

  const chosen = readiness.accounts.filter((a) => picked.includes(a.id));
  const hasIg = chosen.some((a) => a.provider === "instagram");
  const campaignOnly = readiness.publishing.campaign_post.filter((provider) => !readiness.publishing.direct_post.includes(provider));
  const hashtags = (caption.match(/#\w+/g) ?? []).length;

  function toggle(a: Account) {
    if (a.ready) setPicked((p) => (p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p, a.id]));
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const f = event.target.files?.[0];
    event.target.value = "";
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) return setError("Choose an image under 8 MB.");
    setError("");
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(f);
    });
    try {
      const asset = await uploadMedia(f.name, data);
      setMedia(asset);
      setBrowsing(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function publish() {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await createPosts({ connection_ids: picked, caption, link: link.trim() || null, media_id: media?.id ?? null, scheduled_at: schedule ? new Date(at).toISOString() : null });
      setDone(schedule ? "Scheduled. It will go out at the time you chose." : "Publishing now. Check the Queue tab for progress.");
      setCaption("");
      setLink("");
      setMedia(null);
      onPublished();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const previewAccount = chosen[0] ?? readiness.accounts[0];
  const xText = [caption.trim(), link.trim()].filter(Boolean).join("\n\n");

  function postOnX() {
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(xText)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="space-y-5 rounded-lg border border-[var(--border)] bg-white p-6">
        <div data-tour="publish-accounts">
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">Post to</p>
          <div className="flex flex-wrap gap-2">
            {readiness.accounts.map((a) => (
              <button key={a.id} type="button" disabled={!a.ready} aria-pressed={picked.includes(a.id)} title={a.reason ?? `${a.provider === "instagram" ? "Instagram" : "Facebook"} is ready for direct publishing.`} onClick={() => toggle(a)} className="flex items-center gap-2.5 rounded-full border border-[var(--border)] py-1.5 pr-3 pl-1.5 text-sm transition aria-pressed:border-[var(--foreground)] aria-pressed:bg-[var(--foreground)] aria-pressed:text-white disabled:opacity-50">
                <Mark provider={a.provider} />
                <span className="text-left"><span className="block leading-4">{a.name}</span>{!a.ready && <span className="block text-[10px] opacity-70">{a.status === "paused" ? "Paused" : "Reconnect"}</span>}</span>
                {picked.includes(a.id) && <Check size={14} />}
              </button>
            ))}
          </div>
          {readiness.accounts.length === 0 && <p className="text-sm text-[var(--muted)]">No accounts connected yet. You can still write a post and send it to X.</p>}
          <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">This composer publishes directly to {readiness.publishing.direct_post.map((provider) => providerLabels[provider] ?? provider).join(" and ")}. {campaignOnly.map((provider) => providerLabels[provider] ?? provider).join(", ")} publish through campaigns. <a href="/channels" className="font-medium text-[var(--foreground)] underline">View channel status</a>.</p>
        </div>

        <div data-tour="publish-copy">
          <textarea aria-label="Caption" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="What do you want to say?" className={field} />
          <p className="mt-1.5 flex justify-between text-[11px] text-[var(--muted)]"><span>{hasIg ? `Instagram: ${caption.length.toLocaleString()} / 2,200 characters · ${hashtags} / 30 hashtags` : `${caption.length.toLocaleString()} characters`}</span></p>
        </div>

        <div data-tour="publish-media">
          <p className="mb-2 text-xs font-semibold text-[var(--muted)]">Image {hasIg && <span className="font-normal text-[#be185d]">(required for Instagram)</span>}</p>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload image" onChange={choose} />
          <div className="flex flex-wrap items-center gap-3">
            {media ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={media.url} alt="Attached image" className="h-24 w-24 rounded-lg object-cover" />
                <button type="button" onClick={() => file.current?.click()} className="rounded-full border border-[var(--border)] px-4 py-2 text-xs font-medium">Replace</button>
                <button type="button" onClick={() => setMedia(null)} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-4 py-2 text-xs font-medium"><X size={12} />Remove</button>
              </>
            ) : (
              <button type="button" onClick={() => file.current?.click()} className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-[var(--border)] text-[11px] text-[var(--muted)] hover:border-[var(--foreground)]"><ImagePlus size={20} />Upload</button>
            )}
            <button type="button" aria-expanded={browsing} onClick={() => setBrowsing((open) => !open)} className="text-xs font-medium text-[var(--foreground)] underline">{browsing ? "Close previous uploads" : "Choose from previous uploads"}</button>
          </div>
          {browsing && <MediaLibrary onPick={(m) => { setMedia(m); setBrowsing(false); }} onDeleted={(id) => setMedia((current) => (current?.id === id ? null : current))} />}
          {media && <p className={`mt-2 text-xs ${hasIg && !media.instagram_ok ? "font-semibold text-[#be185d]" : "text-[var(--muted)]"}`}>{media.width} × {media.height}{hasIg && !media.instagram_ok ? ". Instagram needs a shape between 4:5 (portrait) and 1.91:1 (landscape)." : media.instagram_ok ? ". Works for Instagram and Facebook." : ""}</p>}
        </div>

        <input data-tour="publish-link" aria-label="Link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional). Facebook shows it; Instagram captions cannot hold clickable links." className={field} />

        <div data-tour="publish-schedule" className="flex flex-wrap items-center gap-4 border-t border-[var(--subtle)] pt-5">
          <div className="flex rounded-full bg-[var(--subtle)] p-1 text-xs font-medium">
            {[[false, "Now"], [true, "Schedule"]].map(([v, l]) => <button key={String(l)} type="button" aria-pressed={schedule === v} onClick={() => setSchedule(Boolean(v))} className="rounded-full px-4 py-2 aria-pressed:bg-white aria-pressed:shadow">{String(l)}</button>)}
          </div>
          {schedule && <input aria-label="Publish at" type="datetime-local" min={earliest} value={at} onChange={(e) => setAt(e.target.value)} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm" />}
          <button type="button" disabled={!xText} onClick={postOnX} className="ml-auto inline-flex items-center gap-2 rounded-full border border-[var(--border)] px-5 py-3 text-sm font-semibold text-[var(--foreground)] hover:border-[var(--foreground)] disabled:opacity-40"><ExternalLink size={16} />Post on X</button>
          <button disabled={busy || !picked.length} onClick={publish} className="inline-flex items-center gap-2 rounded-full bg-[var(--foreground)] px-6 py-3 text-sm font-semibold text-white disabled:opacity-40">{schedule ? <CalendarClock size={16} /> : <Send size={16} />}{busy ? "Working..." : schedule ? "Schedule post" : "Publish now"}</button>
        </div>
        <p className="text-[11px] text-[var(--muted)]">Post on X opens X with your text and link filled in. You press Post there and add any image yourself. X posts are not scheduled or tracked here.</p>
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {done && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{done}</p>}
      </section>

      <aside aria-label="Preview" className="space-y-3 xl:sticky xl:top-4 xl:self-start">
        <p className="text-xs font-semibold text-[var(--muted)]">Preview</p>
        {previewAccount ? <Preview provider={previewAccount.provider} name={previewAccount.name} caption={caption} image={media?.url ?? null} link={link} /> : <p className="rounded-lg border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--muted)]">Select an account to preview.</p>}
        {chosen.length > 1 && <p className="text-[11px] text-[var(--muted)]">Previewing {chosen[0].name}. Each account gets the same post.</p>}
      </aside>
    </div>
  );
}

function PostList({ view, title, empty, accounts, version, reload }: { view: PostFilter["view"]; title: string; empty: string; accounts: Account[]; version: number; reload: () => void }) {
  const [error, setError] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [pages, setPages] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [connectionId, setConnectionId] = useState<number | null>(null);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      Promise.all(Array.from({ length: pages }, (_, i) => listPosts({ view, q, connectionId }, i * POST_PAGE)))
        .then((results) => {
          if (stale) return;
          setPosts(results.flat());
          setMore(results[results.length - 1].length === POST_PAGE);
          setError("");
        })
        .catch((e) => !stale && setError(e.message))
        .finally(() => !stale && setLoading(false));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [view, q, connectionId, pages, version]);
  const act = async (task: () => Promise<unknown>) => {
    try {
      await task();
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="sr-only">{title}</h2>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search captions" type="search" value={q} onChange={(e) => { setQ(e.target.value); setPages(1); }} placeholder="Search captions" className="min-w-[200px] flex-1 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--foreground)]" />
        <select aria-label="Account" value={connectionId ?? ""} onChange={(e) => { setConnectionId(Number(e.target.value) || null); setPages(1); }} className="rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm">
          <option value="">All accounts</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.provider})</option>)}
        </select>
      </div>
      {posts.length === 0 && <p className="rounded-lg border border-dashed border-[var(--border)] p-10 text-center text-sm text-[var(--muted)]">{loading ? "Loading posts..." : q || connectionId ? "No posts match these filters." : empty}</p>}
      {posts.length > 0 && <ul className="divide-y divide-[var(--subtle)] overflow-hidden rounded-lg border border-[var(--border)] bg-white">
        {posts.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-4 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.image ? <img src={p.image} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <Mark provider={p.provider} size={56} />}
            <div className="min-w-[200px] flex-1">
              <p className="line-clamp-2 text-sm break-words">{p.caption || "Image post"}</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]"><Mark provider={p.provider} size={16} />{p.account_name} · {p.status === "scheduled" ? `goes out ${when(p.scheduled_at)}` : when(p.published_at ?? p.scheduled_at)}</p>
              {p.error && <p className="mt-1 flex items-start gap-1.5 text-xs text-rose-800"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{p.error}</p>}
            </div>
            {p.status === "published" && p.metrics && <p className="text-xs text-[var(--foreground)]">{p.metrics.likes ?? 0} reactions · {p.metrics.comments ?? 0} comments · {p.metrics.shares ?? 0} shares</p>}
            <span className={`rounded-full px-3 py-1 text-[11px] font-semibold capitalize ${badge[p.status]}`}>{p.status}</span>
            {p.url && <a href={p.url} target="_blank" rel="noreferrer" aria-label="Open the post" className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--subtle)]"><ExternalLink size={15} /></a>}
            {p.status === "failed" && <button onClick={() => act(() => retryPost(p.id))} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium"><RefreshCw size={12} />Retry</button>}
            {p.status === "scheduled" && <button onClick={() => act(() => cancelPost(p.id))} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium"><X size={12} />Cancel</button>}
          </li>
        ))}
      </ul>}
      {more && <button type="button" onClick={() => setPages((n) => n + 1)} className="w-full rounded-xl border border-[var(--border)] bg-white py-2.5 text-sm font-medium">Load more</button>}
    </section>
  );
}

function Works({ data }: { data: Performance }) {
  const bars = (rows: Performance["by_weekday"]) => {
    const peak = Math.max(1, ...rows.map((r) => r.average));
    return rows.map((r) => (
      <div key={r.label}>
        <div className="mb-1 flex justify-between text-xs"><span>{r.label}</span><span className="text-[var(--muted)]">{r.average} avg · {r.posts} post{r.posts === 1 ? "" : "s"}</span></div>
        <div className="h-2 rounded-full bg-[var(--subtle)]"><div className="h-full rounded-full bg-[var(--foreground)]" style={{ width: `${(r.average / peak) * 100}%` }} /></div>
      </div>
    ));
  };

  return (
    <section className="space-y-4 rounded-lg bg-[var(--foreground)] p-6 text-white">
      <div>
        <h2 className="font-semibold tracking-tight text-2xl">What works for you</h2>
        <p className="mt-1 text-xs text-white/60">Based on {data.posts} of your own published post{data.posts === 1 ? "" : "s"}. Engagement means reactions, comments and shares.</p>
      </div>
      {data.needed > 0 ? (
        <p className="rounded-lg bg-white/10 p-4 text-sm">Publish {data.needed} more post{data.needed === 1 ? "" : "s"} through Voquora to see which days and times work best. Patterns from fewer posts would mislead you.</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2"><div className="space-y-3 text-white [&_.bg-\[\#eef0ea\]]:bg-white/15 [&_.bg-\[\#29483d\]]:bg-[#f0a02a]"><p className="text-xs font-semibold text-white/60 uppercase">By day</p>{bars(data.by_weekday)}</div><div className="space-y-3 [&_.bg-\[\#eef0ea\]]:bg-white/15 [&_.bg-\[\#29483d\]]:bg-[#f0a02a]"><p className="text-xs font-semibold text-white/60 uppercase">By time of day</p>{bars(data.by_slot)}</div></div>
      )}
      {data.top.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold text-white/60 uppercase">Top posts</p>
          <ol className="space-y-2">{data.top.map((t) => <li key={t.id} className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5 text-sm"><span className="line-clamp-1 flex-1">{t.caption || "Image post"}</span><b>{t.engagement}</b></li>)}</ol>
        </div>
      )}
    </section>
  );
}

type Tab = "create" | "queue" | "history";
const tabs: [Tab, string][] = [["create", "Create"], ["queue", "Queue"], ["history", "History"]];

function Publish() {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [counts, setCounts] = useState({ queue: 0, publishing: 0 });
  const [version, setVersion] = useState(0);
  const [perf, setPerf] = useState<Performance | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("create");
  const [connectNote, setConnectNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const params = new URLSearchParams(window.location.search);
      const failed = params.get("connect_error");
      if (failed) setConnectNote({ ok: false, text: failed });
      else if (params.has("connected")) setConnectNote({ ok: true, text: "Account connected. Choose it below and write your first post." });
      else return;
      window.history.replaceState({}, "", window.location.pathname);
    });
  }, []);

  const reload = useCallback(() => {
    getPostCounts()
      .then((next) => {
        setCounts(next);
        setVersion((v) => v + 1);
      })
      .catch((e) => setError(e.message));
    getPerformance().then(setPerf).catch(() => {});
  }, []);

  useEffect(() => {
    getReadiness().then(setReadiness).catch((e) => setError(e.message));
    reload();
  }, [reload]);

  const waiting = counts.publishing > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reload, 4000);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-5 py-9">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="font-semibold tracking-tight text-lg text-[var(--foreground)]">Publish</h1><p className="mt-1 text-sm text-[var(--muted)]">Write once, post to Facebook and Instagram, and learn what your audience responds to.</p></div>
        <GuidedTour id="publish" label="Walk me through it" onStart={() => setTab("create")} steps={[
          { target: "publish-accounts", title: "Choose where to post", body: "Only active Facebook and Instagram accounts are available in this direct post composer. Other connected providers publish through campaigns." },
          { target: "publish-copy", title: "Write the message", body: "Add the text you want customers to see. Voquora checks Instagram’s caption and hashtag limits when you select Instagram." },
          { target: "publish-media", title: "Add an image when needed", body: "Instagram requires an image with a supported shape. Facebook can publish text without one." },
          { target: "publish-link", title: "Add a destination link", body: "Facebook can show a link with the post. Instagram captions don’t create clickable links, so include the destination in your profile or campaign flow." },
          { target: "publish-schedule", title: "Publish now or schedule", body: "Publish now, or choose a time and find the queued post under Queue. The History tab keeps published posts." },
        ]} />
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {connectNote && <p role={connectNote.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm ${connectNote.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{connectNote.text}</p>}

      <nav aria-label="Publish sections" className="flex gap-6 border-b border-[var(--border)]">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)} className="-mb-px border-b-2 border-transparent pb-3 text-sm font-medium text-[var(--muted)] aria-[current=page]:border-[var(--foreground)] aria-[current=page]:text-[var(--foreground)]">
            {label}{key === "queue" && counts.queue > 0 ? ` (${counts.queue})` : ""}
          </button>
        ))}
      </nav>

      {/* Hidden rather than removed, so a draft survives switching tabs. */}
      <div hidden={tab !== "create"} className="space-y-5">
        {readiness && readiness.accounts.length === 0 && (
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[var(--border)] bg-white p-6">
            <div className="min-w-[220px] flex-1">
              <h2 className="font-semibold tracking-tight text-2xl text-[var(--foreground)]">Connect your first account</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Link a Facebook Page to publish directly here. Connect X, LinkedIn, or Google Business Profile for campaign publishing.</p>
            </div>
          <div className="flex flex-wrap gap-2"><a href={oauthStartUrl("meta")} onClick={rememberConnectReturn} className="rounded-full bg-[var(--foreground)] px-6 py-3 text-sm font-semibold text-white">Connect Facebook and Instagram</a><a href="/channels" className="rounded-full border border-[var(--border)] px-5 py-3 text-sm font-semibold">See all channels</a></div>
          </div>
        )}
        {readiness && !readiness.images_reachable && readiness.accounts.some((a) => a.provider === "instagram") && (
          <div role="alert" className="flex gap-3 rounded-lg bg-[#fff6e5] p-4 text-sm text-[#7a4d00]">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <p>Instagram posting isn’t available right now. You can still post to Facebook. If this continues, contact support.</p>
          </div>
        )}
        {readiness && <Composer readiness={readiness} onPublished={reload} />}
      </div>

      {tab === "queue" && <PostList key="queue" view="queue" title="Queue" empty="Nothing waiting. Posts you schedule appear here, along with any that need your attention." accounts={readiness?.accounts ?? []} version={version} reload={reload} />}
      {tab === "history" && (
        <>
          <PostList key="history" view="history" title="History" empty="No posts yet. Publish your first one from the Create tab." accounts={readiness?.accounts ?? []} version={version} reload={reload} />
          {perf && <Works data={perf} />}
        </>
      )}
    </div>
  );
}

export default function PublishPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Publish" />
          <Publish />
        </div>
      </main>
    </ProtectedRoute>
  );
}
