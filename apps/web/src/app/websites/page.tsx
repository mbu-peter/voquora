"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FaShopify, FaSquarespace, FaWix, FaWordpress } from "react-icons/fa6";
import { AlertTriangle, ArrowRight, Check, CircleCheck, Code, Copy, ExternalLink, Globe, LoaderCircle, Mail, Pause, Play, Plus } from "lucide-react";

import { button, field, primary, Shell } from "@/components/sites/shell";
import { getWorkspace } from "@/lib/auth";
import { addSite, installed, listSites, setSiteActive, Site } from "@/lib/sites";
import { GuidedTour } from "@/components/onboarding/guided-tour";

const platforms = [
  { key: "html", name: "Any website", icon: Code, steps: ["Open the file or template that appears on every page.", "Paste the code just before </body>.", "Save and publish your site."] },
  { key: "wordpress", name: "WordPress", icon: FaWordpress, steps: ["Install a plugin for adding header and footer code.", "Paste the code into its Footer box.", "Save, then clear your site’s cache if you use one."] },
  { key: "shopify", name: "Shopify", icon: FaShopify, steps: ["Go to Online Store, Themes, then Edit code.", "Open layout/theme.liquid and paste the code just before </body>.", "Save."] },
  { key: "wix", name: "Wix", icon: FaWix, steps: ["Go to Settings, then Custom code.", "Add the code to All pages, at the end of the body.", "Publish. Wix needs a plan with your own domain for this."] },
  { key: "squarespace", name: "Squarespace", icon: FaSquarespace, steps: ["Go to Settings, Advanced, then Code injection.", "Paste the code into Footer.", "Save. This needs a paid plan."] },
];

function snippet(site: Site, countNow: boolean) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const consent = countNow ? "<script>window.voquoraConsent = true;</script>\n" : "";
  return `${consent}<script src="${origin}/voquora.js" data-key="${site.tracking_key}" data-api="${process.env.NEXT_PUBLIC_API_URL ?? ""}"></script>`;
}

function Step({ number, title, done, children }: { number: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="flex gap-4">
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-emerald-600 text-white" : "border border-line bg-white"}`}>{done ? <Check size={14} /> : number}</span>
      <div className="min-w-0 flex-1 rounded-xl border border-line bg-white p-4">
        <h3 className="mb-3 text-sm font-semibold">{title}</h3>
        {children}
      </div>
    </section>
  );
}

function Connect({ site, canWrite, reload }: { site: Site; canWrite: boolean; reload: () => Promise<unknown> }) {
  const [platform, setPlatform] = useState("html");
  const [countNow, setCountNow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const ready = installed(site);
  const chosen = platforms.find((p) => p.key === platform)!;
  const code = snippet(site, countNow);
  const address = `https://${site.domain}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setError("Copying was blocked. Select the code and copy it yourself.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><Globe size={20} /></span>
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-base font-semibold">{site.name}</h2>
          <a href={address} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted hover:text-link">{site.domain}<ExternalLink size={11} /></a>
        </div>
        {canWrite && <button type="button" className={button} onClick={() => setSiteActive(site.id, !site.is_active).then(reload).catch((e) => setError(e.message))}>{site.is_active ? <Pause size={13} /> : <Play size={13} />}{site.is_active ? "Pause" : "Resume"}</button>}
      </div>
      {!site.is_active && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">This website is paused. Visits and lead forms are switched off.</p>}
      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <Step number={1} title="Copy your code" done={ready}>
        <pre data-tour="website-code" className="break-all whitespace-pre-wrap rounded-md bg-[#17181c] p-3 text-[11px] leading-5 text-white">{code}</pre>
        <label className="mt-3 flex gap-2 text-xs leading-5">
          <input type="checkbox" checked={countNow} onChange={(e) => { setCountNow(e.target.checked); setCopied(false); }} className="mt-1" />
          <span><b>Count visits straight away.</b> Tick this only if your site doesn’t need visitors’ permission for analytics. With a cookie banner, leave it unticked and have the banner call <code>voquoraEnable()</code> when someone accepts.</span>
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={() => void copy()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Copied" : "Copy code"}</button>
          <a className={button} href={`mailto:?subject=${encodeURIComponent(`Please add this code to ${site.domain}`)}&body=${encodeURIComponent(`Hello,\n\nPlease paste this just before </body> on every page of ${site.domain}:\n\n${code}\n\nThank you.`)}`}><Mail size={13} />Email it to my developer</a>
        </div>
      </Step>

      <Step number={2} title="Paste it into your website" done={ready}>
        <div className="flex flex-wrap gap-1.5">{platforms.map(({ key, name, icon: Icon }) => <button key={key} type="button" aria-pressed={platform === key} onClick={() => setPlatform(key)} className={button}><Icon size={13} />{name}</button>)}</div>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[13px]">{chosen.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </Step>

      <section data-tour="website-check">
      <Step number={3} title="Check it works" done={ready}>
        {ready ? (
          <div className="text-[13px]">
            <p className="flex items-center gap-2 font-semibold text-emerald-700"><CircleCheck size={16} />Connected to {site.domain}</p>
            <p className="mt-1 text-muted">{site.events_count ? `${site.events_count.toLocaleString()} visitor ${site.events_count === 1 ? "event" : "events"} recorded.` : "The code is on your site. No visits are being counted yet: that starts once a visitor gives permission, or if you tick the box in step 1 and paste the code again."}</p>
            <div className="mt-3 flex flex-wrap gap-2"><Link href="/widgets" className={primary}>Add a lead form<ArrowRight size={13} /></Link><Link href="/analytics" className={button}>See website performance</Link></div>
          </div>
        ) : site.blocked_host ? (
          <p role="alert" className="flex gap-2 text-[13px] text-amber-900"><AlertTriangle size={16} className="shrink-0 text-amber-600" />The code is running on <b>{site.blocked_host}</b>, but you added <b>{site.domain}</b>. Add {site.blocked_host} as its own website, or move the code.</p>
        ) : (
          <div className="text-[13px]">
            <p className="flex items-center gap-2"><LoaderCircle size={15} className="animate-spin text-muted" />Waiting for the first signal from your website...</p>
            <a href={address} target="_blank" rel="noreferrer" className={`${button} mt-3`}><ExternalLink size={13} />Open my website to test</a>
            <p className="mt-3 text-xs text-muted">Still waiting after opening it? Check the code is published, clear any cache, and turn off ad blockers for the test.</p>
          </div>
        )}
      </Step>
      </section>
    </div>
  );
}

function Websites() {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setSites(await listSites());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    getWorkspace().then(({ role }) => setCanWrite(["owner", "admin", "manager"].includes(role))).catch(() => {});
  }, [load]);

  const current = sites?.find((s) => s.id === selected) ?? sites?.[0];
  const waiting = current && !installed(current);

  // Keep checking while we wait, so the page turns green by itself.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 4000);
    return () => clearInterval(timer);
  }, [waiting, load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const host = domain.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#:]/)[0];
      const site = await addSite(name.trim() || (host.length >= 2 ? host.slice(0, 120) : "My website"), domain.trim());
      setSelected(site.id);
      setAdding(false);
      setName("");
      setDomain("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const showForm = adding || sites?.length === 0;

  return (
    <div className="mx-auto max-w-[900px] space-y-5 px-4 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-base font-semibold">Website setup</h1>
          <p className="text-xs text-muted">Connect your site to see visitors and collect enquiries.</p>
        </div>
        <GuidedTour id="website" label="Walk me through it" steps={[
          { target: "website-add", title: "Add your website", body: "Enter the domain customers use. Voquora uses it to check that the tracking script is installed on the right site." },
          { target: "website-code", title: "Install the tracking code", body: "Copy this snippet into your website footer. The instructions cover common site builders too." },
          { target: "website-check", title: "Check the first signal", body: "Open your published site and wait for the connection check. Then add a lead form if you want visitors to contact you." },
        ]} />
        {sites?.map((s) => <button key={s.id} type="button" aria-pressed={current?.id === s.id && !adding} onClick={() => { setSelected(s.id); setAdding(false); }} className={button}><span className={`h-2 w-2 rounded-full ${!s.is_active ? "bg-line" : installed(s) ? "bg-emerald-500" : "bg-amber-500"}`} title={!s.is_active ? "Paused" : installed(s) ? "Connected" : "Not connected yet"} />{s.domain}</button>)}
        {canWrite && !showForm && <button data-tour="website-add" type="button" className={button} onClick={() => setAdding(true)}><Plus size={13} />Add website</button>}
      </div>
      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {!sites && !error && <p className="py-10 text-center text-sm text-muted">Loading...</p>}
      {showForm ? (
        canWrite ? (
          <form data-tour="website-add" onSubmit={add} className="space-y-3 rounded-xl border border-line bg-white p-5">
            <h2 className="text-sm font-semibold">What’s your website address?</h2>
            <input required autoFocus aria-label="Website address" placeholder="www.yourbusiness.co.ke" value={domain} onChange={(e) => setDomain(e.target.value)} className={field} />
            <input aria-label="Name" placeholder="A name for it (optional)" minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={field} />
            <div className="flex gap-2"><button disabled={saving} className={primary}>{saving ? "Adding..." : "Continue"}</button>{adding && <button type="button" className={button} onClick={() => setAdding(false)}>Cancel</button>}</div>
          </form>
        ) : <p className="rounded-xl border border-line bg-white p-5 text-sm text-muted">No website yet. Ask an owner or manager to add one.</p>
      ) : current && <Connect key={current.id} site={current} canWrite={canWrite} reload={load} />}
    </div>
  );
}

export default function WebsitesPage() {
  return (
    <Shell title="Website setup">
      <Websites />
    </Shell>
  );
}
