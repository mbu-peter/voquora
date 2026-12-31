"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FaFacebook, FaGoogle, FaInstagram, FaLinkedin, FaXTwitter } from "react-icons/fa6";
import { ArrowUpRight, Check, CircleAlert, CircleCheck, Globe2, Mail, Megaphone, RefreshCw, ShieldCheck } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { GuidedTour } from "@/components/onboarding/guided-tour";
import { getChannelReadiness, listConnections, oauthStartUrl, type ProviderReadiness, type SocialConnection } from "@/lib/reputation";
import { installed, listSites, type Site } from "@/lib/sites";

const providerIcons = {
  meta: [FaFacebook, "#1877f2"],
  facebook: [FaFacebook, "#1877f2"],
  instagram: [FaInstagram, "#d62976"],
  x: [FaXTwitter, "#111111"],
  linkedin: [FaLinkedin, "#0a66c2"],
  google: [FaGoogle, "#ea4335"],
} as const;

function Icon({ name }: { name: string }) {
  const entry = providerIcons[name as keyof typeof providerIcons];
  if (!entry) return <Globe2 size={18} className="text-muted" aria-hidden="true" />;
  const [Brand, color] = entry;
  return <Brand size={18} color={color} aria-hidden="true" />;
}

function relativeTime(value: string | null) {
  if (!value) return "Not checked yet";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 2) return "Checked just now";
  if (minutes < 60) return `Checked ${minutes} min ago`;
  if (minutes < 1440) return `Checked ${Math.round(minutes / 60)} hr ago`;
  return `Checked ${Math.round(minutes / 1440)} days ago`;
}

function connectionState(connection: SocialConnection) {
  if (connection.needs_reconnect || connection.status === "reconnect") return "Reconnect needed";
  if (!connection.is_active || connection.status === "paused") return "Paused";
  if (connection.status === "error") return "Needs attention";
  return "Connected";
}

function State({ value }: { value: string }) {
  const good = value === "Connected" || value === "Ready" || value === "Share links available";
  const attention = value === "Needs attention" || value === "Reconnect needed";
  const IconComponent = good ? CircleCheck : attention ? CircleAlert : ShieldCheck;
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${good ? "bg-emerald-50 text-emerald-800" : attention ? "bg-amber-50 text-amber-900" : "bg-[#f0f1ed] text-[#555a54]"}`}><IconComponent size={13} />{value}</span>;
}

function ProviderCard({ provider, accounts }: { provider: ProviderReadiness; accounts: SocialConnection[] }) {
  const attention = accounts.some((item) => item.needs_reconnect || item.status === "error");
  const somePaused = accounts.some((item) => !item.is_active);
  const status = attention ? "Needs attention" : somePaused ? "Partly paused" : accounts.length ? "Connected" : provider.configured ? "Not connected" : "Setup needed";
  const capabilities = [
    ...(provider.capabilities.includes("monitoring") ? ["Monitor feedback"] : []),
    ...(provider.capabilities.includes("campaign_publishing") ? ["Publish campaigns"] : []),
    ...(provider.direct_publishing ? ["Publish posts"] : []),
  ];

  return (
    <article className="rounded-2xl border border-line bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f6f7f4]"><Icon name={provider.key} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{provider.label}</h2>
          <p className="mt-0.5 text-xs text-muted">{accounts.length ? `${accounts.length} connected ${accounts.length === 1 ? "account" : "accounts"}` : provider.configured ? "Connect an account to get started." : "This channel is not available yet."}</p>
        </div>
        <State value={status} />
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {capabilities.map((capability) => <span key={capability} className="rounded-full bg-[#f5f6f3] px-2.5 py-1 text-[10px] font-medium text-[#555a54]">{capability}</span>)}
      </div>

      {accounts.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {accounts.map((account) => (
            <li key={account.id} className="flex items-center gap-2.5 py-3">
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm">{account.name}</b>
                <span className="block text-[11px] text-muted">{account.handle ? `${account.handle} · ${relativeTime(account.last_synced_at)}` : relativeTime(account.last_synced_at)}</span>
              </span>
              <State value={connectionState(account)} />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {provider.configured ? (
          <a href={oauthStartUrl(provider.key)} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"><Check size={13} />{accounts.length ? "Connect another" : "Connect"}</a>
        ) : (
          <span className="text-xs text-muted">Connection setup is not available right now.</span>
        )}
        {accounts.length > 0 && <Link href="/reputation" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-xs font-medium hover:border-foreground">Manage accounts<ArrowUpRight size={13} /></Link>}
      </div>
      {provider.key === "meta" && <p className="mt-3 text-[11px] leading-5 text-muted">Instagram direct posts need an image. Campaign posts use the media and copy selected in the campaign.</p>}
      {provider.key === "google" && <p className="mt-3 text-[11px] leading-5 text-muted">Google Business Profile publishes local posts and collects customer reviews.</p>}
      {provider.key === "x" && <p className="mt-3 text-[11px] leading-5 text-muted">Direct posts open X for you to publish. Campaigns can publish to a connected X account.</p>}
      {provider.key === "linkedin" && <p className="mt-3 text-[11px] leading-5 text-muted">LinkedIn publishing is available from campaigns to connected organization pages.</p>}
    </article>
  );
}

function WebsiteCard({ sites }: { sites: Site[] }) {
  const connected = sites.filter((site) => site.is_active && installed(site)).length;
  const status = connected ? "Connected" : sites.length ? "Needs setup" : "Not connected";
  return (
    <article data-tour="channels-website" className="rounded-2xl border border-line bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f6f7f4]"><Globe2 size={18} className="text-foreground" /></span>
        <div className="min-w-0 flex-1"><h2 className="font-semibold">Your website</h2><p className="mt-0.5 text-xs text-muted">Visitor analytics and lead capture</p></div>
        <State value={status} />
      </div>
      <p className="mt-4 text-sm text-muted">{sites.length ? `${connected} of ${sites.length} ${sites.length === 1 ? "site is" : "sites are"} installed and active.` : "Add your website and install the small tracking script to collect visits and enquiries."}</p>
      {sites.length > 0 && <ul className="mt-3 space-y-1.5">{sites.slice(0, 4).map((site) => <li key={site.id} className="flex items-center gap-2 text-xs"><span className={`h-2 w-2 rounded-full ${site.is_active && installed(site) ? "bg-emerald-500" : "bg-amber-500"}`} />{site.domain}<span className="ml-auto text-muted">{!site.is_active ? "Paused" : installed(site) ? "Tracking" : "Install script"}</span></li>)}</ul>}
      <Link href="/websites" className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-xs font-medium hover:border-foreground">Website setup<ArrowUpRight size={13} /></Link>
    </article>
  );
}

function EmailCard({ ready }: { ready: boolean }) {
  return (
    <article data-tour="channels-email" className="rounded-2xl border border-line bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f6f7f4]"><Mail size={18} className="text-foreground" /></span>
        <div className="min-w-0 flex-1"><h2 className="font-semibold">Email</h2><p className="mt-0.5 text-xs text-muted">Send form invitations</p></div>
        <State value={ready ? "Ready" : "Not configured"} />
      </div>
      <p className="mt-4 text-sm leading-6 text-muted">{ready ? "Voquora can send a published form invitation to addresses you enter." : "Email delivery is not configured yet, so invitations cannot be sent."} It does not yet provide audience lists, campaign scheduling, or unsubscribe management for marketing campaigns.</p>
      <Link href="/forms" className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-xs font-medium hover:border-foreground">Share a form<ArrowUpRight size={13} /></Link>
    </article>
  );
}

function Channels() {
  const [providers, setProviders] = useState<ProviderReadiness[] | null>(null);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [emailReady, setEmailReady] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let current = true;
    Promise.all([getChannelReadiness(), listConnections(), listSites()])
      .then(([providerResult, connectionResult, siteResult]) => {
        if (!current) return;
        setProviders(providerResult.providers);
        setEmailReady(providerResult.email_sending);
        setConnections(connectionResult.items);
        setSites(siteResult);
      })
      .catch((cause: unknown) => {
        if (current) setError((cause as Error).message || "Channels could not be loaded. Please try again.");
      })
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, []);

  const accountCount = useMemo(() => connections.filter((item) => item.is_active && !item.needs_reconnect).length, [connections]);

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 px-5 py-7">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-xl font-semibold tracking-tight">Channels</h1><p className="mt-1 max-w-2xl text-sm text-muted">See what’s connected, where Voquora can publish, and what needs attention.</p></div>
        <GuidedTour id="channels" label="Walk me through it" steps={[
          { target: "channels-social", title: "Connect a social account", body: "Connect once, then Voquora can monitor customer feedback and publish campaigns where the provider permits it." },
          { target: "channels-website", title: "Connect your website when ready", body: "Website tracking is optional. Add the domain and install the script to see visits and collect enquiries." },
          { target: "channels-email", title: "Send form invitations by email", body: "Voquora queues invitations to addresses you enter. This is for form invitations; marketing campaigns need audience consent and unsubscribe management." },
        ]} />
        <Link href="/publish" className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-sm font-semibold text-white">Open publishing<Megaphone size={15} /></Link>
      </header>

      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-muted"><RefreshCw size={14} className="animate-spin" />Loading channels…</p>}

      {!loading && !error && providers && (
        <>
          <section className="grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3">
            <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><CircleCheck size={17} /></span><div><p className="text-lg font-semibold">{accountCount}</p><p className="text-xs text-muted">Active social accounts</p></div></div>
            <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f6f7f4] text-foreground"><Globe2 size={17} /></span><div><p className="text-lg font-semibold">{sites.filter((site) => site.is_active && installed(site)).length}</p><p className="text-xs text-muted">Websites sending data</p></div></div>
            <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f6f7f4] text-foreground"><Mail size={17} /></span><div><p className="text-sm font-semibold">Email invites</p><p className="text-xs text-muted">{emailReady ? "Queued by Voquora" : "Delivery not configured"}</p></div></div>
          </section>

          <section data-tour="channels-social" className="space-y-3">
            <div><h2 className="text-sm font-semibold">Social accounts</h2><p className="mt-1 text-xs text-muted">Monitoring and campaign publishing depend on each provider’s permissions. Direct post publishing is available for Facebook and Instagram accounts.</p></div>
            <div className="grid gap-4 md:grid-cols-2">{providers.map((provider) => {
              const names = provider.key === "meta" ? ["facebook", "instagram"] : [provider.key];
              const accountRows = connections.filter((item) => names.includes(item.provider));
              return <ProviderCard key={provider.key} provider={provider} accounts={accountRows} />;
            })}</div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <WebsiteCard sites={sites} />
            <EmailCard ready={emailReady} />
          </section>

          <p className="text-[11px] leading-5 text-muted">Provider access can depend on your account type, approved permissions, and region. Voquora shows whether the integration is configured; a successful connection still needs a live provider check.</p>
        </>
      )}
    </div>
  );
}

export default function ChannelsPage() {
  return <ProtectedRoute><main className="flex min-h-screen bg-subtle"><div className="hidden lg:block"><AppSidebar /></div><div className="min-w-0 flex-1"><AppHeader title="Channels" /><Channels /></div></main></ProtectedRoute>;
}
