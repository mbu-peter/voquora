"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { track } from "@/lib/track";
import { request } from "@/lib/auth";
import { Brief } from "@/lib/campaigns";

interface Landing {
  brief: Brief;
  status: string;
  channel: string;
  form_token: string | null;
}

function campaignUrl(raw: string, name: string, channel: string, token: string) {
  try {
    const url = new URL(raw);
    url.searchParams.set("utm_source", channel);
    url.searchParams.set("utm_medium", "campaign");
    url.searchParams.set("utm_campaign", name.slice(0, 150));
    url.searchParams.set("utm_content", token);
    return url.toString();
  } catch {
    return raw;
  }
}

const visits = new Map<string, Promise<Landing>>();

export default function CampaignLanding() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Landing | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    // Shared promise so React's development double-run counts one visit.
    const pending = visits.get(token) ?? request<Landing>(`/public/campaigns/${token}/visit`, { method: "POST" });
    visits.set(token, pending);
    pending.then((next) => {
      setData(next);
      if (next.status === "live") track(token, "visit");
    }).catch((e) => setError(e.message));
  }, [token]);

  if (!data) return <p className="p-10 text-center text-sm">{error || "Loading..."}</p>;

  const { brief, status, channel, form_token } = data;
  const action = "rounded-full bg-white px-8 py-4 text-sm font-semibold text-[#17201b] shadow-lg transition hover:scale-105";
  const ctaHref = brief.cta_url ? campaignUrl(brief.cta_url, brief.name, channel, token) : "";

  return (
    <main className="flex min-h-screen items-center justify-center p-6 text-center text-white" style={{ background: `linear-gradient(150deg, ${brief.color}, #0d1210)` }}>
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-[3px] uppercase opacity-80">{brief.goal}</p>
        <h1 className="mt-4 font-serif text-5xl break-words sm:text-6xl">{brief.name}</h1>
        <p className="mt-6 text-lg leading-8 whitespace-pre-line text-white/85">{brief.message}</p>
        {brief.starts && <p className="mt-4 text-sm opacity-75">{brief.starts}{brief.ends && ` to ${brief.ends}`}</p>}
        {status === "live" ? (
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            {brief.cta_url && <a href={ctaHref} rel="noreferrer" onClick={() => track(token, "cta_click")} className={action}>{brief.cta_label}</a>}
            {form_token && <a href={`/f/${form_token}?ref=${token}`} onClick={() => track(token, "cta_click")} className={action}>{brief.cta_url ? "Share feedback" : brief.cta_label}</a>}
          </div>
        ) : (
          <p className="mt-10 inline-block rounded-full border border-white/40 px-6 py-3 text-sm">
            {status === "ended" ? "This campaign has ended" : "Coming soon"}
          </p>
        )}
        <p className="mt-16 text-xs opacity-60">Powered by Voquora</p>
      </div>
    </main>
  );
}
