"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FilePlus2, FileText, MessageSquareText, Quote, Star } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

interface Summary {
  responses: number;
  quotable: number;
  forms: number;
  published_forms: number;
  rating_percent: number | null;
  ratings: number;
  activity: { date: string; count: number }[];
}

const day = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

function Overview() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    request<Summary>("/overview").then(setData).catch((e) => setError(e.message));
  }, []);

  const metrics = [
    { label: "Responses", value: data?.responses, note: "All time", icon: MessageSquareText, href: "/responses" },
    { label: "Live forms", value: data?.published_forms, note: `${data?.forms ?? 0} created`, icon: FileText, href: "/forms" },
    { label: "Average rating", value: data?.rating_percent == null ? "—" : `${data.rating_percent}%`, note: `of the top score, from ${data?.ratings ?? 0} ${data?.ratings === 1 ? "rating" : "ratings"}`, icon: Star, href: "/responses" },
    { label: "Can be quoted", value: data?.quotable, note: "Respondent gave permission", icon: Quote, href: "/responses" },
  ];
  const peak = Math.max(1, ...(data?.activity.map((a) => a.count) ?? []));

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-5 py-9 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[36px] tracking-[-1.2px] text-[#202923]">Understand every voice.</h1>
          <p className="mt-1 text-sm text-[#676d67]">Your feedback at a glance.</p>
        </div>
        <Link href="/forms" className="inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#203a31]">
          <FilePlus2 size={16} /> {data?.forms ? "Manage forms" : "Create your first form"}
        </Link>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, note, icon: Icon, href }) => (
          <Link key={label} href={href} className="rounded-2xl border border-[#e5e6df] bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between text-xs text-[#676d67]">
              {label}
              <span className="rounded-lg bg-[#edf1ed] p-2 text-[#29483d]"><Icon size={16} /></span>
            </div>
            <div className="mt-3 text-[32px] font-semibold tracking-[-1px] text-[#202923]">{value ?? "—"}</div>
            <div className="mt-1 text-[11px] text-[#8a8f89]">{note}</div>
          </Link>
        ))}
      </section>

      <section className="rounded-2xl border border-[#e5e6df] bg-white p-6">
        <h2 className="text-[15px] font-semibold text-[#2b332d]">Responses in the last 14 days</h2>
        <div className="mt-6 flex h-48 items-end gap-1.5 sm:gap-3">
          {data?.activity.map((a) => (
            <div key={a.date} title={`${day(a.date)}: ${a.count}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] text-[#676d67]">{a.count || ""}</span>
              <div className={`w-full rounded-t-md transition-all duration-700 ${a.count ? "bg-[#29483d]" : "bg-[#e9ebe4]"}`} style={{ height: a.count ? `${(a.count / peak) * 85}%` : 4 }} />
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-[#8a8f89]">
          {data && <><span>{day(data.activity[0].date)}</span><span>Today (UTC)</span></>}
        </div>
      </section>
    </div>
  );
}

export default function Home() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader />
          <Overview />
        </div>
      </main>
    </ProtectedRoute>
  );
}
