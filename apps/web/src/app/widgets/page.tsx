"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CircleCheck, Monitor, Pause, Plus, Send, Smartphone, X } from "lucide-react";

import { button, field, primary, Shell } from "@/components/sites/shell";
import { getWorkspace } from "@/lib/auth";
import { createLeadForm, FormSettings, installed, LeadForm, listLeadForms, listSites, Site, updateLeadForm } from "@/lib/sites";

const starter: FormSettings = { headline: "Let’s talk", description: "Tell us what you need and we’ll get back to you.", button_text: "Send enquiry", launcher_text: "Get in touch", accent_color: "#1d4ed8", position: "bottom-right" };
const colors = ["#1d4ed8", "#15803d", "#be123c", "#6d28d9", "#c2410c", "#17181c"];
const texts = [["launcher_text", "Button on your site", 28], ["headline", "Heading", 90], ["description", "Short message", 240], ["button_text", "Send button", 32]] as const;

function Preview({ settings, phone }: { settings: FormSettings; phone: boolean }) {
  const [open, setOpen] = useState(true);
  const right = settings.position === "bottom-right";
  return (
    <div className={`relative mx-auto h-[540px] overflow-hidden rounded-xl border border-line bg-white ${phone ? "w-[300px] rounded-[28px] border-8 border-[#17181c]" : "w-full"}`}>
      {/* A stand-in for the visitor's page. */}
      <div aria-hidden="true" className="space-y-3 p-5"><div className="h-4 w-24 rounded bg-subtle" /><div className="h-28 rounded-lg bg-subtle" /><div className="h-3 w-3/4 rounded bg-subtle" /><div className="h-3 w-1/2 rounded bg-subtle" /><div className="h-3 w-2/3 rounded bg-subtle" /></div>
      <div className={`absolute bottom-4 flex flex-col gap-3 ${right ? "right-4 items-end" : "left-4 items-start"}`}>
        {open && (
          <div className="w-[260px] overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
            <div className="relative p-4 text-white" style={{ background: settings.accent_color }}>
              <p className="pr-6 text-base font-semibold break-words">{settings.headline}</p>
              <p className="mt-1 text-[11px] leading-4 break-words opacity-90">{settings.description}</p>
              <button type="button" aria-label="Close preview" onClick={() => setOpen(false)} className="absolute top-3 right-3"><X size={15} /></button>
            </div>
            <div className="space-y-2 p-3 text-[11px] text-muted">
              {["Your name", "Email address", "Phone (optional)", "How can we help? (optional)"].map((label) => <div key={label}>{label}<div className="mt-0.5 h-6 rounded-md border border-line" /></div>)}
              <div className="rounded-md py-2 text-center text-xs font-semibold text-white" style={{ background: settings.accent_color }}>{settings.button_text}</div>
            </div>
          </div>
        )}
        <button type="button" onClick={() => setOpen(!open)} className="rounded-full px-4 py-3 text-xs font-semibold text-white shadow-lg" style={{ background: settings.accent_color }}>{settings.launcher_text}</button>
      </div>
    </div>
  );
}

function Editor({ site, form, canWrite, onSaved }: { site: Site; form?: LeadForm; canWrite: boolean; onSaved: (form: LeadForm) => void }) {
  const [settings, setSettings] = useState<FormSettings>({ ...starter, ...form?.settings });
  const [name, setName] = useState(form?.name ?? "Website enquiries");
  const [phone, setPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id, setId] = useState(form?.id);
  const changed = !form || name !== form.name || JSON.stringify(settings) !== JSON.stringify({ ...starter, ...form.settings });
  const valid = name.trim().length >= 2 && settings.headline.trim().length >= 2 && settings.button_text.trim().length >= 2 && settings.launcher_text.trim().length >= 2;

  async function save(active?: boolean) {
    setBusy(true);
    setError("");
    try {
      // Create once; if publishing then fails, trying again updates the same form.
      const target = id ?? (await createLeadForm(site.id, name.trim(), settings)).id;
      setId(target);
      onSaved(await updateLeadForm(target, { name: name.trim(), settings, ...(active === undefined ? {} : { is_active: active }) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
      <div className="space-y-3 rounded-xl border border-line bg-white p-4 text-xs">
        <label className="block space-y-1 font-medium">Name (only you see this)<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} className={field} /></label>
        {texts.map(([key, label, max]) => <label key={key} className="block space-y-1 font-medium">{label}<input value={settings[key]} maxLength={max} onChange={(e) => setSettings({ ...settings, [key]: e.target.value })} className={field} /></label>)}
        <div className="font-medium">Colour
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {colors.map((c) => <button key={c} type="button" aria-label={`Use colour ${c}`} aria-pressed={settings.accent_color === c} onClick={() => setSettings({ ...settings, accent_color: c })} className="h-7 w-7 rounded-full aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2" style={{ background: c }} />)}
            <input type="color" aria-label="Your brand colour" value={settings.accent_color} onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })} className="h-7 w-9" />
          </div>
        </div>
        <div className="flex gap-1.5">{(["bottom-left", "bottom-right"] as const).map((p) => <button key={p} type="button" aria-pressed={settings.position === p} onClick={() => setSettings({ ...settings, position: p })} className={button}>{p === "bottom-left" ? "Bottom left" : "Bottom right"}</button>)}</div>
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        {canWrite && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {form?.is_active ? (
              <>
                <button type="button" className={primary} disabled={busy || !changed || !valid} onClick={() => void save()}>{changed ? "Update live form" : "Up to date"}</button>
                <button type="button" className={button} disabled={busy} onClick={() => void save(false)}><Pause size={13} />Take offline</button>
              </>
            ) : (
              <>
                <button type="button" className={primary} disabled={busy || !valid} onClick={() => void save(true)}><Send size={13} />{busy ? "Saving..." : "Publish"}</button>
                <button type="button" className={button} disabled={busy || !changed || !valid} onClick={() => void save()}>Save draft</button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Live preview</span>
          <span className="flex gap-1.5"><button type="button" className={button} aria-pressed={!phone} aria-label="Desktop preview" onClick={() => setPhone(false)}><Monitor size={13} /></button><button type="button" className={button} aria-pressed={phone} aria-label="Phone preview" onClick={() => setPhone(true)}><Smartphone size={13} /></button></span>
        </div>
        <Preview settings={settings} phone={phone} />
      </div>
    </div>
  );
}

function LeadCapture() {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [siteId, setSiteId] = useState<number | null>(null);
  const [forms, setForms] = useState<{ site: number; items: LeadForm[] } | null>(null);
  const [formId, setFormId] = useState<number | "new" | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [error, setError] = useState("");
  const site = sites?.find((s) => s.id === siteId) ?? sites?.[0];

  useEffect(() => {
    listSites().then(setSites).catch((e) => setError(e.message));
    getWorkspace().then(({ role }) => setCanWrite(["owner", "admin", "manager"].includes(role))).catch(() => {});
  }, []);

  const load = useCallback(async (id: number) => {
    try {
      setForms({ site: id, items: await listLeadForms(id) });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const key = site?.id;
  useEffect(() => {
    if (key) void Promise.resolve().then(() => load(key));
  }, [key, load]);

  const items = forms && forms.site === key ? forms.items : null;
  const current = formId === "new" ? undefined : (items?.find((f) => f.id === formId) ?? items?.[0]);
  const live = items?.filter((f) => f.is_active).length ?? 0;

  if (sites && !sites.length) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-base font-semibold">Connect your website first</h1>
        <p className="mt-2 text-sm text-muted">Your lead form appears on your own site, so we need its address.</p>
        <Link href="/websites" className={`${primary} mt-4`}><Plus size={13} />Add my website</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-base font-semibold">Lead capture</h1>
          <p className="text-xs text-muted">A button on your site that turns visitors into <Link href="/leads" className="text-link">leads</Link>.</p>
        </div>
        {(sites?.length ?? 0) > 1 && <select aria-label="Website" value={key} onChange={(e) => { setSiteId(Number(e.target.value)); setFormId(null); }} className="rounded-md border border-line bg-white px-2 py-2 text-xs">{sites!.map((s) => <option key={s.id} value={s.id}>{s.domain}</option>)}</select>}
        {items?.map((f) => <button key={f.id} type="button" className={button} aria-pressed={current?.id === f.id} onClick={() => setFormId(f.id)}><span className={`h-2 w-2 rounded-full ${f.is_active ? "bg-emerald-500" : "bg-line"}`} title={f.is_active ? "Live" : "Not published"} />{f.name}</button>)}
        {canWrite && Boolean(items?.length) && <button type="button" className={button} onClick={() => setFormId("new")}><Plus size={13} />New form</button>}
      </div>
      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {site && items && (
        !site.is_active ? <Notice warn text={`${site.domain} is paused, so no form is showing.`} link="Resume it" />
        : !installed(site) ? <Notice warn text={`The code isn’t on ${site.domain} yet. You can design and publish now; the form appears once it’s added.`} link="Finish website setup" />
        : live > 1 ? <Notice warn text={`${live} forms are live, so visitors see ${live} buttons. Take one offline unless that’s what you want.`} />
        : live === 1 ? <Notice text={`Your form is live on ${site.domain}. Changes can take up to a minute to appear.`} />
        : null
      )}
      {site && items ? (
        formId === "new" || current || canWrite ? <Editor key={`${site.id}-${current?.id ?? "new"}`} site={site} form={current} canWrite={canWrite} onSaved={(f) => { setFormId(f.id); void load(site.id); }} /> : <p className="text-sm text-muted">No lead form yet.</p>
      ) : !error && <p className="py-10 text-center text-sm text-muted">Loading...</p>}
    </div>
  );
}

function Notice({ text, warn, link }: { text: string; warn?: boolean; link?: string }) {
  const Icon = warn ? AlertTriangle : CircleCheck;
  return <p className={`flex flex-wrap items-center gap-2 rounded-md p-3 text-[13px] ${warn ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}><Icon size={15} />{text}{link && <Link href="/websites" className="font-semibold underline">{link}</Link>}</p>;
}

export default function WidgetsPage() {
  return (
    <Shell title="Lead capture">
      <LeadCapture />
    </Shell>
  );
}
