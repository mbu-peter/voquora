"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FaWhatsapp } from "react-icons/fa6";
import { Archive, ArrowRight, BadgeCheck, Clock, Download, LayoutGrid, List, Mail, MapPin, MessageCircle, Phone, RefreshCw, Search, Sparkles, Star, Undo2, X } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { getLeadCounts, getLeads, Lead, updateLeadStatus } from "@/lib/website-analytics";

type Status = Lead["status"];
const PAGE = 25;
const firstPages = { new: 1, contacted: 1, qualified: 1, converted: 1, archived: 1 };
const noCounts = { new: 0, contacted: 0, qualified: 0, converted: 0, archived: 0, waiting: 0 };
const statuses: Status[] = ["new", "contacted", "qualified", "converted", "archived"];
const stages = {
  new: { name: "New", icon: Sparkles, color: "#2563eb", hint: "New enquiries land here." },
  contacted: { name: "Contacted", icon: MessageCircle, color: "#d97706", hint: "Drag a lead here once you’ve reached out." },
  qualified: { name: "Qualified", icon: Star, color: "#7c3aed", hint: "Serious buyers go here." },
  converted: { name: "Won", icon: BadgeCheck, color: "#15803d", hint: "Leads that became customers." },
  archived: { name: "Archived", icon: Archive, color: "#646875", hint: "Nothing archived." },
};
const button = "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground disabled:opacity-40";
const place = (lead: Lead) => [lead.city, lead.country].filter(Boolean).join(", ");
const hours = (lead: Lead) => (Date.now() - new Date(lead.created_at).getTime()) / 3600000;
const age = (lead: Lead) => (hours(lead) < 1 ? "just now" : hours(lead) < 24 ? `${Math.floor(hours(lead))}h ago` : `${Math.floor(hours(lead) / 24)}d ago`);

// WhatsApp needs a full international number. Only build the link when that is certain.
function whatsapp(lead: Lead) {
  const raw = (lead.phone ?? "").replace(/[^\d+]/g, "");
  if (/^\+\d{8,15}$/.test(raw)) return `https://wa.me/${raw.slice(1)}`;
  if (/^0\d{9}$/.test(raw) && lead.country === "KE") return `https://wa.me/254${raw.slice(1)}`;
  return null;
}

function exportCsv(leads: Lead[]) {
  const columns = ["Name", "Email", "Phone", "Message", "Status", "Source page", "Location", "Source", "Campaign", "Created"];
  const rows = leads.map((l) => [l.name, l.email, l.phone ?? "", l.message ?? "", l.status, l.source_page ?? "", place(l), l.utm_source ?? "", l.utm_campaign ?? "", l.created_at]);
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    // Spreadsheet apps can still evaluate formulas after leading whitespace
    // or control characters, not only when the first character is "=".
    if (/^\s*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const url = URL.createObjectURL(new Blob([[columns, ...rows].map((row) => row.map(cell).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "voquora-leads.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function Contact({ lead, labels = false }: { lead: Lead; labels?: boolean }) {
  const wa = whatsapp(lead);
  return (
    <span className="flex flex-wrap gap-1.5">
      <a className={button} href={`mailto:${lead.email}`} aria-label={`Email ${lead.name}`} title={lead.email}><Mail size={13} />{labels && "Email"}</a>
      {lead.phone && <a className={button} href={`tel:${lead.phone}`} aria-label={`Call ${lead.name}`} title={lead.phone}><Phone size={13} />{labels && "Call"}</a>}
      {wa && <a className={button} href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${lead.name}`} title="WhatsApp"><FaWhatsapp size={13} color="#15803d" />{labels && "WhatsApp"}</a>}
    </span>
  );
}

function Leads() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"board" | "list">("board");
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState<Lead | null>(null);
  const [pages, setPages] = useState<Record<Status, number>>(firstPages);
  const [counts, setCounts] = useState(noCounts);
  const [query, setQuery] = useState(""); // search text once typing pauses
  const [exporting, setExporting] = useState(false);
  const latest = useRef(0);
  const [over, setOver] = useState<Status | null>(null);
  const [moved, setMoved] = useState<{ lead: Lead; to: Status } | null>(null);

  const load = useCallback(async () => {
    const current = ++latest.current;
    setLoading(true);
    try {
      const [totals, ...columns] = await Promise.all([
        getLeadCounts(query),
        ...statuses.map(async (status) => (await Promise.all(Array.from({ length: pages[status] }, (_, i) => getLeads(status, { q: query, offset: i * PAGE, limit: PAGE })))).flat()),
      ]);
      if (current !== latest.current) return;
      setCounts(totals);
      setLeads(columns.flat());
      setError("");
    } catch (e) {
      if (current === latest.current) setError((e as Error).message);
    } finally {
      if (current === latest.current) setLoading(false);
    }
  }, [query, pages]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() === query) return;
      setQuery(search.trim());
      setPages(firstPages);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function move(lead: Lead, to: Status, undoable = true) {
    if (lead.status === to) return;
    const set = (status: Status) => {
      setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, status } : l)));
      setOpen((current) => (current?.id === lead.id ? { ...current, status } : current));
      const from = status === to ? lead.status : to;
      setCounts((c) => ({ ...c, [from]: c[from] - 1, [status]: c[status] + 1 }));
    };
    set(to); // show it straight away, put it back if saving fails
    setMoved(undoable ? { lead, to } : null);
    try {
      await updateLeadStatus(lead.id, to);
      await load(); // refill the columns and totals
    } catch (e) {
      set(lead.status);
      setMoved(null);
      setError((e as Error).message);
    }
  }

  async function exportAll() {
    setExporting(true);
    try {
      const rows: Lead[] = [];
      for (let offset = 0; ; offset += 100) {
        const batch = await getLeads(undefined, { q: query, offset, limit: 100 });
        rows.push(...batch);
        if (batch.length < 100) break;
      }
      exportCsv(rows.filter((l) => archived || l.status !== "archived"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  const shown = statuses.filter((s) => s !== "archived" || archived);
  const total = shown.reduce((n, s) => n + counts[s], 0);
  const more = (status: Status) => setPages((p) => ({ ...p, [status]: p[status] + 1 }));

  return (
    <div className="flex flex-col lg:h-[calc(100vh-76px)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">Leads</h1>
          <p className={`text-xs ${counts.waiting ? "font-medium text-amber-700" : "text-muted"}`}>{loading && !total ? "Loading..." : counts.waiting ? `${counts.waiting.toLocaleString()} waiting more than a day for a first reply` : "No one has been waiting over a day"}</p>
        </div>
        <label className="flex items-center gap-2 rounded-md border border-line bg-white px-2.5 focus-within:border-foreground"><Search size={14} className="text-muted" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search leads" aria-label="Search leads" className="w-44 py-1.5 text-sm outline-none" /></label>
        <span className="flex">
          {([["board", LayoutGrid], ["list", List]] as const).map(([key, Icon]) => <button key={key} type="button" aria-pressed={view === key} aria-label={`${key} view`} title={`${key} view`} onClick={() => setView(key)} className={`${button} aria-pressed:border-foreground aria-pressed:bg-subtle`}><Icon size={14} /></button>)}
        </span>
        <button type="button" className={button} aria-pressed={archived} onClick={() => setArchived(!archived)}><Archive size={14} />{archived ? "Hide archived" : "Show archived"}</button>
        <button type="button" className={button} aria-label="Refresh" onClick={() => void load()}><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
        <button type="button" className={button} disabled={!total || exporting} onClick={() => void exportAll()}><Download size={14} />{exporting ? "Exporting..." : "Export"}</button>
      </header>
      {error && <p role="alert" className="bg-rose-50 px-4 py-2 text-sm text-rose-800">{error}</p>}

      {view === "board" ? (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto bg-subtle p-4">
          {shown.map((status) => {
            const { name, icon: Icon, color, hint } = stages[status];
            const cards = leads.filter((l) => l.status === status);
            return (
              <section key={status} aria-label={name}
                onDragOver={(e) => { e.preventDefault(); setOver(status); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
                onDrop={(e) => { e.preventDefault(); setOver(null); const lead = leads.find((l) => l.id === Number(e.dataTransfer.getData("text/lead"))); if (lead) void move(lead, status); }}
                className={`flex min-h-0 w-72 shrink-0 flex-col rounded-lg border-t-[3px] p-2 xl:w-auto xl:min-w-56 xl:flex-1 ${over === status ? "bg-blue-50 outline-2 outline-blue-300 outline-dashed" : "bg-[#eff0f3]"}`} style={{ borderTopColor: color }}>
                <h2 className="flex items-center gap-2 px-1 py-1.5 text-sm font-semibold"><Icon size={15} color={color} />{name}<span className="ml-auto text-xs font-medium text-muted">{counts[status].toLocaleString()}</span></h2>
                <ul className="mt-1 max-h-[70vh] min-h-0 flex-1 space-y-2 overflow-y-auto lg:max-h-none">
                  {cards.map((lead) => {
                    const next = statuses[statuses.indexOf(lead.status) + 1];
                    return (
                      <li key={lead.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/lead", String(lead.id))} className="cursor-grab rounded-md border border-line bg-white p-3 shadow-sm hover:shadow-md active:cursor-grabbing">
                        <button type="button" onClick={() => setOpen(lead)} className="block w-full text-left">
                          <span className="block truncate text-sm font-semibold">{lead.name}</span>
                          <span className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted">{lead.message || lead.email}</span>
                          <span className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted">
                            <span className="truncate capitalize">{lead.utm_source || "Direct"}</span>
                            <span className={`flex shrink-0 items-center gap-1 ${lead.status === "new" && hours(lead) >= 24 ? "font-semibold text-amber-700" : ""}`}><Clock size={11} />{age(lead)}</span>
                          </span>
                        </button>
                        <span className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
                          <Contact lead={lead} />
                          {next && next !== "archived" && <button type="button" className={button} title={`Move to ${stages[next].name}`} aria-label={`Move ${lead.name} to ${stages[next].name}`} onClick={() => void move(lead, next)}><ArrowRight size={13} /></button>}
                        </span>
                      </li>
                    );
                  })}
                  {!cards.length && !loading && <li className="rounded-md border border-dashed border-[#d5d7de] px-3 py-6 text-center text-xs text-muted">{query ? "No matches" : hint}</li>}
                  {cards.length < counts[status] && <li><button type="button" className={`${button} w-full`} onClick={() => more(status)}>Show more ({(counts[status] - cards.length).toLocaleString()} left)</button></li>}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted"><tr>{["Name", "Stage", "Source", "Received", "Contact"].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
            {shown.map((status) => {
              const group = leads.filter((l) => l.status === status);
              return (
                <tbody key={status}>
                  <tr><th colSpan={5} className="bg-subtle px-4 py-2 text-xs font-semibold" style={{ color: stages[status].color }}>{stages[status].name} ({counts[status].toLocaleString()})</th></tr>
                  {group.map((lead) => (
                <tr key={lead.id} className="border-b border-line hover:bg-subtle">
                  <td className="px-4 py-2.5"><button type="button" onClick={() => setOpen(lead)} className="font-semibold hover:text-link">{lead.name}</button></td>
                  <td className="px-4 py-2.5"><select aria-label={`Stage for ${lead.name}`} value={lead.status} onChange={(e) => void move(lead, e.target.value as Status)} className="rounded-md border border-line bg-white px-2 py-1 text-xs">{statuses.map((s) => <option key={s} value={s}>{stages[s].name}</option>)}</select></td>
                  <td className="px-4 py-2.5 capitalize">{lead.utm_source || "Direct"}</td>
                  <td className="px-4 py-2.5 text-muted">{age(lead)}</td>
                  <td className="px-4 py-2.5"><Contact lead={lead} /></td>
                </tr>
                  ))}
                  {group.length < counts[status] && <tr><td colSpan={5} className="px-4 py-2"><button type="button" className={button} onClick={() => more(status)}>Show more</button></td></tr>}
                </tbody>
              );
            })}
          </table>
          {!total && !loading && <p className="py-10 text-center text-sm text-muted">{query ? "No leads match that search." : "Enquiries from your website will appear here."}</p>}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setOpen(null)} onKeyDown={(e) => e.key === "Escape" && setOpen(null)}>
          <div role="dialog" aria-modal="true" aria-label={open.name} onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-md space-y-5 overflow-y-auto bg-white p-5 text-sm shadow-2xl">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate text-lg font-semibold">{open.name}</h2><p className="break-all text-muted">{open.email}{open.phone ? ` · ${open.phone}` : ""}</p></div><button type="button" autoFocus aria-label="Close" onClick={() => setOpen(null)}><X size={18} /></button></div>
            <Contact lead={open} labels />
            <div className="flex flex-wrap gap-1.5">
              {statuses.map((s) => { const Icon = stages[s].icon; return <button key={s} type="button" aria-pressed={open.status === s} onClick={() => void move(open, s)} className={`${button} aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-white`}><Icon size={13} />{stages[s].name}</button>; })}
            </div>
            <p className="rounded-lg bg-subtle p-4 leading-6 break-words whitespace-pre-wrap">{open.message || "No message was left."}</p>
            <dl className="space-y-3">
              {([["Received", new Date(open.created_at).toLocaleString()], ["Source", open.utm_source], ["Campaign", open.utm_campaign], ["Page", open.source_page], ["Location", place(open)]] as const).map(([k, v]) => (v ? <div key={k}><dt className="flex items-center gap-1 text-xs text-muted">{k === "Location" && <MapPin size={12} />}{k}</dt><dd className="break-all">{v}</dd></div> : null))}
            </dl>
          </div>
        </div>
      )}

      {moved && (
        <div role="status" className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-lg bg-foreground px-4 py-2.5 text-sm whitespace-nowrap text-white shadow-xl">
          {moved.lead.name} moved to {stages[moved.to].name}
          <button type="button" onClick={() => void move({ ...moved.lead, status: moved.to }, moved.lead.status, false)} className="flex items-center gap-1 font-semibold underline"><Undo2 size={13} />Undo</button>
          <button type="button" aria-label="Dismiss" onClick={() => setMoved(null)}><X size={14} /></button>
        </div>
      )}
    </div>
  );
}

export default function LeadsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block"><AppSidebar /></div>
        <div className="min-w-0 flex-1"><AppHeader title="Leads" /><Leads /></div>
      </main>
    </ProtectedRoute>
  );
}
