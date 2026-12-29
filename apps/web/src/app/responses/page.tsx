"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, CheckCheck, ChevronLeft, ChevronRight, Download, Frown, Group as GroupIcon, Inbox, List, Mail, Meh, MessageSquare, Minus, Quote, Search, Smile, Trash2, X } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Form, listForms } from "@/lib/forms";
import { deleteResponse, downloadResponses, FeedbackResponse, Group, listGroups, listResponses, Mood, ResponsePage, reviewResponses, summariseForm, Summary } from "@/lib/responses";

const PAGE = 50;
const moods = { happy: [Smile, "text-emerald-700", "Happy"], okay: [Meh, "text-amber-600", "Okay"], unhappy: [Frown, "text-rose-700", "Unhappy"], none: [Minus, "text-muted", "No rating"] } as const;
const button = "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-subtle disabled:opacity-40";
const select = "rounded-md border border-line bg-white px-2 py-2 text-xs";
const blank = { q: "", form_id: "", mood: "", days: "", month: "", consent: "all", unread: "", comment: "" };
type Filters = typeof blank;
type View = "list" | "groups" | "summary";

const text = (value: string | string[]) => (Array.isArray(value) ? value.join(", ") : value);
const comment = (item: FeedbackResponse) => {
  const found = item.answers.find((a) => a.type === "long_text") ?? item.answers.find((a) => a.type === "text") ?? item.answers[0];
  return found ? text(found.answer) : "";
};
const dayName = (value: string) => {
  const date = new Date(value);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(value).setHours(0, 0, 0, 0)) / 86400000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
};
const groupLabel = (by: string, group: Group) =>
  by === "month" ? new Date(`${group.key}-15`).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : by === "mood" ? moods[group.key as Mood][2] : group.label;

// Only send filters that are switched on.
const clean = (filters: Filters) => Object.fromEntries(Object.entries(filters).filter(([key, value]) => value && !(key === "consent" && value === "all")));

function Face({ mood }: { mood: Mood }) {
  const [Icon, color, name] = moods[mood];
  return <Icon size={18} className={`shrink-0 ${color}`} aria-label={name} />;
}

function Responses() {
  const [forms, setForms] = useState<Form[]>([]);
  const [filters, setFilters] = useState<Filters>(() => ({ ...blank, q: typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("q") ?? "") }));
  const [view, setView] = useState<View>("list");
  const [by, setBy] = useState("form");
  const [pages, setPages] = useState(1);
  const [data, setData] = useState<ResponsePage | null>(null);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    listForms().then(setForms).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const current = ++latest.current;
    const timer = setTimeout(async () => {
      const params = clean(filters);
      try {
        const [rows, grouped, summed] = await Promise.all([
          Promise.all(Array.from({ length: pages }, (_, i) => listResponses({ ...params, offset: String(i * PAGE), limit: String(PAGE) }))),
          view === "groups" ? listGroups(by, params) : null,
          view === "summary" && filters.form_id ? summariseForm(params) : null,
        ]);
        if (current !== latest.current) return;
        setData({ ...rows[0], items: rows.flatMap((r) => r.items) });
        setGroups(grouped);
        setSummary(summed);
        setError("");
      } catch (e) {
        if (current === latest.current) setError((e as Error).message);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [filters, pages, view, by, version]);

  function filter(patch: Partial<Filters>) {
    setFilters((f) => ({ ...f, ...patch }));
    setPages(1);
    setPicked([]);
    setOpenId(null);
  }

  const items = data?.items ?? [];
  const open = items.find((i) => i.id === openId);
  const openIndex = items.findIndex((i) => i.id === openId);

  const mark = useCallback(async (ids: number[] | null, read: boolean) => {
    try {
      await reviewResponses(clean(filters), ids, read);
      setPicked([]);
      setVersion((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [filters]);

  function show(item: FeedbackResponse) {
    setOpenId(item.id);
    setConfirming(false);
    if (item.read) return;
    // Mark it read on screen at once; do not reload, so it stays put even under "Unread".
    setData((d) => d && { ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((i) => (i.id === item.id ? { ...i, read: true } : i)) });
    reviewResponses({}, [item.id], true).catch((e) => setError(e.message));
  }

  async function remove(id: number) {
    try {
      await deleteResponse(id);
      setOpenId(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function drill(group: Group) {
    filter(by === "form" ? { form_id: group.key } : by === "mood" ? { mood: group.key } : by === "month" ? { month: group.key, days: "" } : { q: group.key });
    setView("list");
  }

  const active = Object.keys(clean(filters)).length > 0;
  const quick = [
    ["All", !filters.unread && !filters.mood, () => filter({ unread: "", mood: "" }), undefined],
    ["Unread", filters.unread === "true", () => filter({ unread: "true", mood: "" }), data?.unread],
    ["Unhappy", filters.mood === "unhappy", () => filter({ mood: "unhappy", unread: "" }), data?.unhappy],
  ] as const;

  return (
    <div className="flex min-h-[calc(100vh-76px)] flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">All responses</h1>
          <p className="text-xs text-muted">{data ? `${data.total.toLocaleString()} ${active ? "matching" : "in total"}, ${data.publishable.toLocaleString()} can be quoted` : "Loading..."}</p>
        </div>
        {([["list", "List", List], ["groups", "Grouped", GroupIcon], ["summary", "Summary", BarChart3]] as const).map(([key, name, Icon]) => (
          <button key={key} type="button" className={button} aria-pressed={view === key} onClick={() => setView(key)}><Icon size={14} />{name}</button>
        ))}
        <button type="button" className={button} disabled={!data?.total} onClick={() => downloadResponses(clean(filters)).catch((e) => setError(e.message))}><Download size={14} />Export</button>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        {quick.map(([name, on, apply, count]) => <button key={name} type="button" className={button} aria-pressed={on} onClick={apply}>{name}{count ? <span className="text-muted">{count.toLocaleString()}</span> : null}</button>)}
        <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-md border border-line px-2.5 focus-within:border-foreground"><Search size={14} className="text-muted" /><input type="search" aria-label="Search responses" placeholder="Search answers, names or emails" maxLength={100} value={filters.q} onChange={(e) => filter({ q: e.target.value })} className="min-w-0 flex-1 py-1.5 text-sm outline-none" /></label>
        <select aria-label="Form" value={filters.form_id} onChange={(e) => filter({ form_id: e.target.value })} className={`${select} max-w-48`}><option value="">All forms</option>{forms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}</select>
        <select aria-label="Mood" value={filters.mood} onChange={(e) => filter({ mood: e.target.value })} className={select}><option value="">Any mood</option>{Object.entries(moods).map(([key, m]) => <option key={key} value={key}>{m[2]}</option>)}</select>
        <select aria-label="Period" value={filters.days} onChange={(e) => filter({ days: e.target.value, month: "" })} className={select}><option value="">Any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
        <select aria-label="Consent" value={filters.consent} onChange={(e) => filter({ consent: e.target.value })} className={select}><option value="all">Any consent</option><option value="publish">Can be quoted</option><option value="internal">Internal only</option></select>
        <button type="button" className={button} aria-pressed={filters.comment === "true"} onClick={() => filter({ comment: filters.comment ? "" : "true" })}><MessageSquare size={13} />Has comment</button>
        {active && <button type="button" className="text-xs font-medium text-link" onClick={() => filter(blank)}>Clear{filters.month ? ` (${filters.month})` : ""}</button>}
      </div>
      {error && <p role="alert" className="bg-rose-50 px-4 py-2 text-sm text-rose-800">{error}</p>}

      {data && data.total === 0 ? (
        <div className="py-20 text-center"><Inbox size={28} className="mx-auto text-muted" /><p className="mt-3 font-semibold">{active ? "Nothing matches" : "No answers yet"}</p><p className="mt-1 text-sm text-muted">{active ? "Try removing a filter." : "Publish a form and share its link."}</p></div>
      ) : view === "list" ? (
        <>
          <div className="flex min-h-11 items-center gap-3 border-b border-line px-4 text-xs">
            <input type="checkbox" aria-label="Select all shown" checked={items.length > 0 && picked.length === items.length} onChange={(e) => setPicked(e.target.checked ? items.slice(0, 500).map((i) => i.id) : [])} />
            {picked.length ? (
              <><b>{picked.length} selected</b><button type="button" className={button} onClick={() => void mark(picked, true)}>Mark read</button><button type="button" className={button} onClick={() => void mark(picked, false)}>Mark unread</button></>
            ) : data?.unread ? (
              <button type="button" className={button} onClick={() => { if (window.confirm(`Mark all ${data.unread.toLocaleString()} matching unread answers as read?`)) void mark(null, true); }}><CheckCheck size={13} />Mark all read</button>
            ) : <span className="text-muted">All read</span>}
          </div>
          <ul>
            {items.map((item, i) => {
              const day = dayName(item.submitted_at);
              return (
                <Fragment key={item.id}>
                  {(i === 0 || dayName(items[i - 1].submitted_at) !== day) && <li className="border-b border-line bg-subtle px-4 py-1.5 text-xs font-semibold text-muted">{day}</li>}
                  <li className={`flex items-center gap-3 border-b border-line px-4 hover:bg-subtle ${openId === item.id ? "bg-blue-50" : ""}`}>
                    <input type="checkbox" aria-label={`Select answer from ${item.name || "Anonymous"}`} checked={picked.includes(item.id)} onChange={() => setPicked((all) => (all.includes(item.id) ? all.filter((x) => x !== item.id) : [...all, item.id]))} />
                    <button type="button" onClick={() => show(item)} title={comment(item)} className={`grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-left text-sm md:grid-cols-[auto_160px_minmax(0,1fr)_160px_60px] ${item.read ? "" : "font-semibold"}`}>
                      <Face mood={item.mood} />
                      <span className="hidden truncate md:block">{item.name || "Anonymous"}</span>
                      <span className="truncate"><span className="md:hidden">{item.name || "Anonymous"}: </span><span className="font-normal text-muted">{comment(item)}</span></span>
                      <span className="hidden truncate text-xs font-normal text-muted md:block">{item.form_title}</span>
                      <span className="text-right text-xs font-normal text-muted">{new Date(item.submitted_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
                    </button>
                  </li>
                </Fragment>
              );
            })}
          </ul>
          {data && items.length < data.total && <button type="button" onClick={() => setPages((n) => n + 1)} className="py-4 text-sm font-medium text-link">Show more ({(data.total - items.length).toLocaleString()} left)</button>}
        </>
      ) : view === "groups" ? (
        <div className="p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">Group by{[["form", "Form"], ["mood", "Mood"], ["month", "Month"], ["person", "Person"]].map(([key, name]) => <button key={key} type="button" className={button} aria-pressed={by === key} onClick={() => setBy(key)}>{name}</button>)}</div>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {groups?.map((group) => (
              <li key={group.key}>
                <button type="button" onClick={() => drill(group)} className="flex w-full flex-wrap items-center gap-4 px-4 py-3 text-left hover:bg-subtle">
                  <span className="min-w-[160px] flex-1"><span className="block truncate text-sm font-semibold">{groupLabel(by, group)}</span><span className="mt-1.5 block h-1.5 rounded-full bg-subtle"><span className="block h-1.5 rounded-full bg-blue-600" style={{ width: `${(100 * group.count) / Math.max(1, ...groups.map((g) => g.count))}%` }} /></span></span>
                  <span className="w-20 text-right"><b className="block tabular-nums">{group.count.toLocaleString()}</b><span className="text-[11px] text-muted">answers</span></span>
                  <span className="w-20 text-right"><b className="block tabular-nums">{group.score === null ? "—" : `${group.score}%`}</b><span className="text-[11px] text-muted">rating</span></span>
                  <span className={`w-20 text-right ${group.unhappy ? "text-rose-700" : "text-muted"}`}><b className="block tabular-nums">{group.unhappy}</b><span className="text-[11px]">unhappy</span></span>
                  <span className="w-16 text-right text-muted"><b className="block tabular-nums">{group.unread}</b><span className="text-[11px]">unread</span></span>
                </button>
              </li>
            ))}
            {!groups?.length && <li className="px-4 py-8 text-center text-sm text-muted">{groups ? "No one left an email address." : "Loading..."}</li>}
          </ul>
          {groups?.length === 100 && <p className="mt-2 text-xs text-muted">Showing the 100 largest groups. Use search to find others.</p>}
        </div>
      ) : !filters.form_id ? (
        <div className="p-6"><p className="font-semibold">Choose a form to summarise</p><div className="mt-3 flex flex-wrap gap-2">{forms.map((f) => <button key={f.id} type="button" className={button} onClick={() => filter({ form_id: String(f.id) })}>{f.title}</button>)}</div></div>
      ) : (
        <div className="grid items-start gap-4 p-4 lg:grid-cols-2">
          {summary?.questions.map((q) => {
            const total = q.counts.reduce((n, c) => n + c[1], 0);
            return (
              <section key={q.question} className="rounded-lg border border-line p-4">
                <h2 className="text-sm font-semibold">{q.question}</h2>
                <p className="text-xs text-muted">{q.answered.toLocaleString()} answered</p>
                {q.counts.map(([answer, count]) => (
                  <div key={answer} className="mt-2.5 text-sm">
                    <div className="flex justify-between gap-3"><span className="truncate">{answer}</span><span className="shrink-0 tabular-nums text-muted">{count.toLocaleString()} ({Math.round((100 * count) / Math.max(1, total))}%)</span></div>
                    <div className="mt-1 h-2 rounded-full bg-subtle"><div className="h-2 rounded-full bg-blue-600" style={{ width: `${(100 * count) / Math.max(1, total)}%` }} /></div>
                  </div>
                ))}
                {q.samples.map((sample, i) => <p key={i} className="mt-2 flex gap-2 rounded-md bg-subtle p-3 text-sm break-words"><Quote size={13} className="mt-1 shrink-0 text-muted" />{sample}</p>)}
                {q.samples.length > 0 && <button type="button" className="mt-2 text-xs font-medium text-link" onClick={() => { filter({ comment: "true" }); setView("list"); }}>Read all comments</button>}
              </section>
            );
          })}
          {!summary && <p className="text-sm text-muted">Adding up the answers...</p>}
        </div>
      )}

      {open && (
        <aside aria-label="Full answer" onKeyDown={(e) => e.key === "Escape" && setOpenId(null)} className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-line bg-white p-5 shadow-2xl">
          <div className="flex items-center gap-2">
            <button type="button" className={button} aria-label="Newer" disabled={openIndex <= 0} onClick={() => show(items[openIndex - 1])}><ChevronLeft size={14} /></button>
            <button type="button" className={button} aria-label="Older" disabled={openIndex >= items.length - 1} onClick={() => show(items[openIndex + 1])}><ChevronRight size={14} /></button>
            <button type="button" autoFocus className="ml-auto" aria-label="Close" onClick={() => setOpenId(null)}><X size={18} /></button>
          </div>
          <div className="mt-4 flex items-center gap-3"><Face mood={open.mood} /><h2 className="min-w-0 text-lg font-semibold break-words">{open.name || "Anonymous"}</h2></div>
          <p className="mt-1 text-xs text-muted">{open.form_title} · {new Date(open.submitted_at).toLocaleString()} · {open.consent_publish ? "Can be quoted" : "Internal only"}</p>
          {open.email && <a href={`mailto:${open.email}`} className={`${button} mt-3`}><Mail size={13} />{open.email}</a>}
          <dl className="mt-5 space-y-4 border-t border-line pt-5">
            {open.answers.map((a, i) => <div key={i}><dt className="text-xs text-muted">{a.question}</dt><dd className="mt-1 text-sm leading-6 break-words whitespace-pre-wrap">{a.type === "rating" ? `${a.answer} out of ${a.scale ?? 5}` : text(a.answer)}</dd></div>)}
          </dl>
          <div className="mt-6 flex justify-between border-t border-line pt-4">
            <button type="button" className={button} onClick={() => { setOpenId(null); void mark([open.id], false); }}>Mark unread</button>
            <button type="button" className={`${button} ${confirming ? "!border-rose-700 !bg-rose-700 text-white" : "text-rose-700"}`} onClick={() => (confirming ? void remove(open.id) : setConfirming(true))}><Trash2 size={13} />{confirming ? "Delete for good" : "Delete"}</button>
          </div>
        </aside>
      )}
    </div>
  );
}

export default function ResponsesPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="All responses" />
          <Responses />
        </div>
      </main>
    </ProtectedRoute>
  );
}
