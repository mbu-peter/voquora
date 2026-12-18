"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Mail, Phone, RefreshCw, Search, UserRoundPlus } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { getLeads, Lead, updateLeadStatus } from "@/lib/website-analytics";

const statuses: Lead["status"][] = ["new", "contacted", "qualified", "converted", "archived"];
const leadLocation = (lead: Lead) => [lead.city, lead.country].filter(Boolean).join(", ");
const statusStyle: Record<Lead["status"], string> = {
  new: "bg-blue-50 text-blue-700",
  contacted: "bg-amber-50 text-amber-800",
  qualified: "bg-violet-50 text-violet-700",
  converted: "bg-emerald-50 text-emerald-700",
  archived: "bg-stone-100 text-stone-600",
};

function Leads() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<number | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    setLeads([]);
    try {
      const rows = await getLeads(filter === "all" ? undefined : filter);
      if (currentRequest !== requestId.current) return;
      setLeads(rows);
    } catch (e) {
      if (currentRequest !== requestId.current) return;
      setError((e as Error).message);
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [filter]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter((lead) => [lead.name, lead.email, lead.message ?? "", lead.utm_source ?? "", leadLocation(lead)].some((v) => v.toLowerCase().includes(q)));
  }, [leads, search]);

  async function changeStatus(lead: Lead, status: Lead["status"]) {
    setSaving(lead.id);
    try {
      const updated = await updateLeadStatus(lead.id, status);
      setLeads((current) => filter === "all" ? current.map((item) => item.id === updated.id ? updated : item) : current.filter((item) => item.id !== updated.id));
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(null); }
  }

  function exportCsv() {
    const columns = ["Name", "Email", "Phone", "Message", "Status", "Source page", "Location", "Source", "Campaign", "Created"];
    const rows = visible.map((lead) => [lead.name, lead.email, lead.phone ?? "", lead.message ?? "", lead.status, lead.source_page ?? "", leadLocation(lead), lead.utm_source ?? "", lead.utm_campaign ?? "", lead.created_at]);
    const csvCell = (value: unknown) => {
      let text = String(value ?? "");
      // Spreadsheet apps can still evaluate formulas after leading whitespace
      // or control characters, not only when the first character is "=".
      if (/^\s*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = "'" + text;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "voquora-leads.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return <div className="mx-auto max-w-[1180px] space-y-6 px-5 py-8">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#829087]">Turn interest into business</p><h1 className="mt-1 font-serif text-[34px] tracking-[-1px] text-[#202923]">Leads</h1><p className="mt-1 text-sm text-[#727a72]">Every enquiry in one place. Follow up, update its progress and keep track of where it came from.</p></div><div className="flex gap-2"><button onClick={() => void load()} className="rounded-xl border border-[#e3e5de] bg-white p-2.5 text-[#667168]" aria-label="Refresh leads"><RefreshCw size={15} /></button><button onClick={exportCsv} disabled={!visible.length} className="inline-flex items-center gap-2 rounded-xl bg-[#29483d] px-3.5 py-2.5 text-xs font-medium text-white disabled:opacity-40"><Download size={14} /> Export</button></div></div>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e8e9e2] bg-white p-4">
      <div className="relative min-w-[200px] flex-1"><Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#929a91]" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search names, emails or enquiries..." className="w-full rounded-xl border border-[#e5e7e0] py-2.5 pr-3 pl-9 text-sm outline-none focus:border-[#789284]" /></div>
      <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter leads by status" className="rounded-xl border border-[#e5e7e0] bg-white px-3 py-2.5 text-xs text-[#4f5a51] outline-none"><option value="all">All leads</option>{statuses.map((s) => <option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select>
    </div>
    <section className="overflow-hidden rounded-2xl border border-[#e8e9e2] bg-white">
      <div className="flex items-center justify-between border-b border-[#eff0eb] px-5 py-4"><div><h2 className="text-sm font-semibold text-[#28332b]">Enquiries received</h2><p className="mt-1 text-xs text-[#899087]">{visible.length} {visible.length === 1 ? "lead" : "leads"} shown</p></div><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0f3ef] text-[#29483d]"><UserRoundPlus size={17} /></span></div>
      {loading ? <div className="space-y-3 p-5">{[1,2,3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-[#f0f1ec]" />)}</div> : visible.length ? <div className="divide-y divide-[#eff0eb]">{visible.map((lead) => <article key={lead.id} className="grid gap-3 px-5 py-4 transition-colors hover:bg-[#fcfcfa] md:grid-cols-[1.2fr_1.2fr_1fr_auto] md:items-center">
        <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#344239]">{lead.name}</p><a href={`mailto:${lead.email}`} className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#758078] hover:text-[#29483d]"><Mail size={12} />{lead.email}</a>{lead.phone && <a href={`tel:${lead.phone}`} className="mt-1 flex items-center gap-1.5 text-xs text-[#758078]"><Phone size={12} />{lead.phone}</a>}</div>
        <div className="min-w-0"><p className="line-clamp-2 text-xs leading-5 text-[#5e685f]">{lead.message || "No message provided."}</p><p className="mt-1 truncate text-[10px] text-[#9aa198]" title={lead.source_page ?? ""}>{lead.source_page ?? "Website enquiry"}{lead.widget_id ? " · Form #" + lead.widget_id : ""}</p></div>
        <div className="min-w-0"><p className="text-xs text-[#647067]">{lead.utm_source ? `From ${lead.utm_source}` : "Direct / untagged"}</p>{leadLocation(lead) && <p className="mt-1 truncate text-[10px] text-[#9aa198]">{leadLocation(lead)}</p>}<p className="mt-1 text-[10px] text-[#9aa198]">{new Date(lead.created_at).toLocaleString()}</p></div>
        <select aria-label={`Update status for ${lead.name}`} value={lead.status} disabled={saving === lead.id} onChange={(e) => void changeStatus(lead, e.target.value as Lead["status"])} className={`rounded-full border-0 px-3 py-2 text-[11px] font-medium capitalize outline-none disabled:opacity-50 ${statusStyle[lead.status]}`}>{statuses.map((s) => <option key={s} value={s}>{s}</option>)}</select>
      </article>)}</div> : <div className="px-5 py-14 text-center"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#f0f3ef] text-[#29483d]"><UserRoundPlus size={20} /></span><h3 className="mt-3 text-sm font-semibold text-[#344239]">{search || filter !== "all" ? "No matching leads" : "Your first lead is waiting"}</h3><p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#899087]">{search || filter !== "all" ? "Try a different search or status filter." : "Once someone submits an enquiry through your website, their details will appear here. You can then follow up and track progress."}</p></div>}
    </section>
  </div>;
}

export default function LeadsPage() {
  return <ProtectedRoute><main className="flex min-h-screen bg-[#faf9f6]"><div className="hidden lg:block"><AppSidebar /></div><div className="min-w-0 flex-1"><AppHeader title="Leads" /><Leads /></div></main></ProtectedRoute>;
}
