"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ExternalLink, Eye, LoaderCircle, Plus, Save, Send, Sparkles } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { WebsiteProperty, listWebsites } from "@/lib/websites";
import { createWebsiteWidget, defaultLeadWidgetSettings, LeadWidgetSettings, listWebsiteWidgets, updateWebsiteWidget, WebsiteWidget } from "@/lib/widgets";

const inputClass = "mt-1.5 w-full rounded-xl border border-[#e3e6df] bg-white px-3 py-2.5 text-sm text-[#29342d] outline-none transition focus:border-[#789284] focus:ring-2 focus:ring-[#29483d]/10";
const labelClass = "block text-xs font-semibold text-[#59645b]";
const primaryClass = "inline-flex items-center justify-center gap-2 rounded-xl bg-[#29483d] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#203a31] disabled:opacity-50";
const secondaryClass = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#e2e5de] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#4c5a50] transition hover:bg-[#f7f8f5] disabled:opacity-50";

function WidgetBuilder() {
  const [websites, setWebsites] = useState<WebsiteProperty[]>([]);
  const [websiteId, setWebsiteId] = useState<number | null>(null);
  const [widgets, setWidgets] = useState<WebsiteWidget[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState("Website enquiry");
  const [settings, setSettings] = useState<LeadWidgetSettings>(defaultLeadWidgetSettings);
  const [loading, setLoading] = useState(true);
  const [widgetsLoading, setWidgetsLoading] = useState(false);
  const [widgetsReady, setWidgetsReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedWidget = useMemo(() => widgets.find((widget) => widget.id === selectedId) ?? null, [widgets, selectedId]);

  useEffect(() => {
    listWebsites().then((rows) => {
      setWebsites(rows);
      const first = rows[0]?.id ?? null;
      setWebsiteId(first);
      if (first) {
        setWidgetsLoading(true);
        setWidgetsReady(false);
      }
    }).catch((e) => setError((e as Error).message)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!websiteId) return;
    let cancelled = false;
    listWebsiteWidgets(websiteId).then((rows) => {
      if (cancelled) return;
      setWidgets(rows);
      setSelectedId((current) => rows.some((row) => row.id === current) ? current : null);
      setWidgetsReady(true);
    }).catch((e) => {
      if (cancelled) return;
      setError((e as Error).message);
      setWidgetsReady(false);
    }).finally(() => {
      if (!cancelled) setWidgetsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [websiteId]);

  function chooseWebsite(nextWebsiteId: number) {
    if (nextWebsiteId === websiteId) return;
    setWebsiteId(nextWebsiteId);
    setWidgets([]);
    setSelectedId(null);
    setWidgetsLoading(true);
    setWidgetsReady(false);
    setName("Website enquiry");
    setSettings(defaultLeadWidgetSettings);
    setError("");
    setNotice("");
  }

  function chooseWidget(widget: WebsiteWidget) {
    setSelectedId(widget.id);
    setName(widget.name);
    setSettings(widget.settings);
    setError("");
    setNotice("");
  }

  function newWidget() {
    setSelectedId(null);
    setName("Website enquiry");
    setSettings(defaultLeadWidgetSettings);
    setError("");
    setNotice("");
  }

  async function save(publish: boolean) {
    if (!websiteId || !widgetsReady || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let saved: WebsiteWidget;
      if (selectedWidget) saved = await updateWebsiteWidget(selectedWidget.id, { name, settings });
      else saved = await createWebsiteWidget(websiteId, name, settings);
      setWidgets((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setSelectedId(saved.id);
      if (publish && !saved.is_active) {
        try {
          saved = await updateWebsiteWidget(saved.id, { is_active: true });
        } catch (e) {
          setError("Your form was saved, but it could not be published. " + (e as Error).message);
          return;
        }
        setWidgets((current) => current.map((item) => item.id === saved.id ? saved : item));
      }
      setNotice(publish ? "Your lead form is published. It will appear on your connected website." : "Your changes have been saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(widget: WebsiteWidget) {
    setError("");
    try {
      const updated = await updateWebsiteWidget(widget.id, { is_active: !widget.is_active });
      setWidgets((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(updated.is_active ? "Widget published." : "Widget paused.");
    } catch (e) { setError((e as Error).message); }
  }

  function update<K extends keyof LeadWidgetSettings>(key: K, value: LeadWidgetSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="mx-auto max-w-[1220px] space-y-6 px-5 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#829087]">Collect enquiries while visitors browse</p>
          <h1 className="mt-1 font-serif text-[34px] tracking-[-1px] text-[#202923]">Lead capture</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#727a72]">Create a small contact form for your website. No coding is needed once your website is connected.</p>
        </div>
        <Link href="/leads" className={secondaryClass}>View leads <ExternalLink size={13} /></Link>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={15} />{notice}</div>}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center text-sm text-[#899087]"><LoaderCircle className="mr-2 animate-spin" size={17} />Loading your websites...</div>
      ) : websites.length === 0 ? (
        <section className="rounded-2xl border border-[#e7e9e2] bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef2ed] text-[#29483d]"><Sparkles size={21} /></span>
          <h2 className="mt-4 text-base font-semibold text-[#2c382f]">Connect your website first</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#7b857c]">Voquora needs to know which website should display your lead form. Connect your domain once, then publish widgets without adding more code.</p>
          <Link href="/websites" className={primaryClass + " mt-5"}>Connect a website <ExternalLink size={13} /></Link>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7e9e2] bg-white p-4">
            <div><p className="text-xs font-semibold text-[#435047]">Website</p><p className="mt-1 text-xs text-[#899087]">Choose where this form should appear.</p></div>
            <select value={websiteId ?? ""} onChange={(event) => chooseWebsite(Number(event.target.value))} className="min-w-[220px] rounded-xl border border-[#e3e6df] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#789284]">
              {websites.map((website) => <option key={website.id} value={website.id}>{website.name} · {website.domain}</option>)}
            </select>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.9fr)]">
            <section className="space-y-5 rounded-2xl border border-[#e7e9e2] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div><h2 className="text-sm font-semibold text-[#2d392f]">Form settings</h2><p className="mt-1 text-xs text-[#899087]">Change the text and colour to match your website.</p></div>
                <button type="button" onClick={newWidget} className={secondaryClass}><Plus size={14} /> New form</button>
              </div>
              {widgetsLoading && <p className="flex items-center gap-2 border-b border-[#eff0eb] pb-4 text-xs text-[#899087]"><LoaderCircle className="animate-spin" size={14} />Loading this website&apos;s forms...</p>}
              {!widgetsLoading && !widgetsReady && <p className="border-b border-[#eff0eb] pb-4 text-xs text-[#a34a3d]">Existing forms could not be loaded. Refresh the page before saving to avoid creating a duplicate.</p>}
              {widgets.length > 0 && <div className="flex flex-wrap gap-2 border-b border-[#eff0eb] pb-4">{widgets.map((widget) => <button key={widget.id} type="button" onClick={() => chooseWidget(widget)} className={"rounded-full border px-3 py-1.5 text-xs transition " + (selectedId === widget.id ? "border-[#29483d] bg-[#eef2ed] text-[#29483d]" : "border-[#e5e7e0] text-[#68736a] hover:bg-[#f8f9f6]")}>{widget.name} · {widget.is_active ? "Live" : "Paused"}</button>)}</div>}

              <div className="space-y-4">
                <label className={labelClass}>Form name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputClass} placeholder="Website enquiry" /></label>
                <label className={labelClass}>Heading<input value={settings.headline} onChange={(e) => update("headline", e.target.value)} maxLength={90} className={inputClass} /></label>
                <label className={labelClass}>Short introduction<textarea value={settings.description} onChange={(e) => update("description", e.target.value)} maxLength={240} rows={3} className={inputClass + " resize-y"} /></label>
                <label className={labelClass}>Button wording<input value={settings.button_text} onChange={(e) => update("button_text", e.target.value)} maxLength={32} className={inputClass} /></label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={labelClass}>Brand colour<div className="mt-1.5 flex items-center gap-2 rounded-xl border border-[#e3e6df] p-2"><input type="color" value={settings.accent_color} onChange={(e) => update("accent_color", e.target.value)} className="h-8 w-10 cursor-pointer border-0 bg-transparent p-0" /><span className="text-xs font-medium text-[#59645b]">{settings.accent_color.toUpperCase()}</span></div></label>
                  <label className={labelClass}>Form position<select value={settings.position} onChange={(e) => update("position", e.target.value as LeadWidgetSettings["position"])} className={inputClass}><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option></select></label>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-[#eff0eb] pt-5">
                <button type="button" disabled={saving || !widgetsReady || !name.trim() || !settings.headline.trim() || !settings.button_text.trim()} onClick={() => void save(false)} className={secondaryClass}><Save size={14} />{saving ? "Saving..." : "Save changes"}</button>
                <button type="button" disabled={saving || !widgetsReady || !name.trim() || !settings.headline.trim() || !settings.button_text.trim()} onClick={() => void save(true)} className={primaryClass}><Send size={14} />{saving ? "Publishing..." : selectedWidget?.is_active ? "Save & keep live" : "Save & publish"}</button>
                {selectedWidget && <button type="button" onClick={() => void toggle(selectedWidget)} className="rounded-xl px-3 py-2 text-xs font-semibold text-[#7b6650] hover:bg-[#faf6ef]">{selectedWidget.is_active ? "Pause widget" : "Resume widget"}</button>}
              </div>
            </section>

            <section className="space-y-4">
              <div className="rounded-2xl border border-[#e7e9e2] bg-white p-5">
                <div className="flex items-center justify-between"><div><h2 className="text-sm font-semibold text-[#2d392f]">Live preview</h2><p className="mt-1 text-xs text-[#899087]">A preview of the form visitors will see.</p></div><span className="flex items-center gap-1.5 rounded-full bg-[#f1f3ef] px-2.5 py-1 text-[10px] font-semibold text-[#637067]"><Eye size={12} /> Preview</span></div>
                <div className="relative mt-4 flex min-h-[420px] items-end justify-end overflow-hidden rounded-xl border border-[#e8e9e2] bg-[#f2f2ed] p-4" style={{backgroundImage:"linear-gradient(135deg,#f6f5f0 25%,#eeefe9 25%,#eeefe9 50%,#f6f5f0 50%,#f6f5f0 75%,#eeefe9 75%)",backgroundSize:"32px 32px"}}>
                  <div className="absolute top-5 left-5 max-w-[210px] rounded-lg border border-white/70 bg-white/75 p-3 shadow-sm"><div className="h-2 w-20 rounded bg-[#d8ded7]" /><div className="mt-3 h-2 w-32 rounded bg-[#e2e5df]" /><div className="mt-2 h-2 w-24 rounded bg-[#e2e5df]" /><div className="mt-5 h-7 w-20 rounded bg-[#e5e9e3]" /></div>
                  <div className="w-full max-w-[310px] overflow-hidden rounded-2xl border border-[#e5e8e2] bg-white shadow-xl">
                    <div className="p-4 text-white" style={{backgroundColor:settings.accent_color}}><p className="text-base font-semibold">{settings.headline || "Let's talk"}</p><p className="mt-1 text-xs leading-5 text-white/85">{settings.description || "Your short introduction will appear here."}</p></div>
                    <div className="space-y-3 p-4">{["Your name","Email address","Phone (optional)","How can we help? (optional)"].map((text, index) => <div key={text}><p className="mb-1 text-[10px] font-semibold text-[#59645b]">{text}</p><div className={"rounded-lg border border-[#e2e5df] " + (index === 3 ? "h-14" : "h-9")} /></div>)}<div className="flex items-start gap-2"><div className="mt-0.5 h-3.5 w-3.5 rounded border border-[#b9c1b8]" /><p className="text-[9px] leading-4 text-[#788178]">I agree that this business may contact me about this enquiry.</p></div><div className="rounded-lg py-2.5 text-center text-xs font-semibold text-white" style={{backgroundColor:settings.accent_color}}>{settings.button_text || "Send enquiry"}</div></div>
                  </div>
                  <div className={"absolute bottom-4 rounded-full px-3 py-2 text-[10px] font-semibold text-white shadow-lg " + (settings.position === "bottom-left" ? "left-4" : "right-4")} style={{backgroundColor:settings.accent_color}}>Get in touch</div>
                </div>
                <p className="mt-3 text-[11px] leading-5 text-[#899087]">The preview is illustrative. Your published form opens when a visitor selects the button.</p>
              </div>
              <div className="rounded-2xl border border-[#e7e9e2] bg-[#f4f6f2] p-5">
                <h3 className="text-xs font-semibold text-[#405047]">One-time website connection</h3>
                <p className="mt-1.5 text-xs leading-5 text-[#748076]">Your website needs the Voquora tracking script installed once. After that, publish and change forms here without asking a developer to edit the website again.</p>
                <Link href="/websites" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#29483d] hover:underline">Check website connection <ExternalLink size={12} /></Link>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function LeadCapturePage() {
  return <ProtectedRoute><main className="flex min-h-screen bg-[#faf9f6]"><div className="hidden lg:block"><AppSidebar /></div><div className="min-w-0 flex-1"><AppHeader title="Lead capture" /><WidgetBuilder /></div></main></ProtectedRoute>;
}
