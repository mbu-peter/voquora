"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Check, ClipboardList, Globe, MessageSquare, Share2, X } from "lucide-react";

const KEY = "voquora:hide-getting-started";

export function GettingStarted({ done }: { done: { business: boolean; form: boolean; answer: boolean; website: boolean; social: boolean } }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  const steps = [
    { key: "business", icon: Building2, title: "Describe your business", why: "So suggestions fit what you sell.", href: "/settings", action: "Add details" },
    { key: "form", icon: ClipboardList, title: "Publish your first survey", why: "Start from a template and change the words.", href: "/forms", action: "Create survey" },
    { key: "answer", icon: MessageSquare, title: "Collect your first answer", why: "Share the link or print its QR code.", href: "/forms", action: "Share it" },
    { key: "website", icon: Globe, title: "Connect your website", why: "See visitors and collect enquiries.", href: "/websites", action: "Connect" },
    { key: "social", icon: Share2, title: "Connect Facebook or Google", why: "Reply to comments and reviews in one place.", href: "/reputation", action: "Connect" },
  ] as const;
  const finished = steps.filter((s) => done[s.key]).length;
  const next = steps.find((s) => !done[s.key]);
  if (hidden || !next) return null;

  return (
    <section aria-label="Getting started" className="rounded-lg border border-line bg-white">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">Get set up</h2>
        <span className="text-xs text-muted">{finished} of {steps.length} done</span>
        <span className="h-1.5 max-w-48 flex-1 rounded-full bg-subtle"><span className="block h-1.5 rounded-full bg-emerald-600" style={{ width: `${(100 * finished) / steps.length}%` }} /></span>
        <button type="button" aria-label="Hide getting started" title="Hide" className="ml-auto text-muted hover:text-foreground" onClick={() => { setHidden(true); try { localStorage.setItem(KEY, "1"); } catch {} }}><X size={15} /></button>
      </div>
      <ul>
        {steps.map(({ key, icon: Icon, title, why, href, action }) => (
          <li key={key} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${done[key] ? "bg-emerald-50 text-emerald-700" : "bg-subtle text-muted"}`}>{done[key] ? <Check size={16} /> : <Icon size={16} />}</span>
            <span className="min-w-0 flex-1"><span className={`block text-sm font-medium ${done[key] ? "text-muted line-through" : ""}`}>{title}</span>{!done[key] && <span className="block text-xs text-muted">{why}</span>}</span>
            {!done[key] && <Link href={href} className={`flex shrink-0 items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium ${key === next.key ? "bg-foreground text-white" : "border border-line hover:border-foreground"}`}>{action}{key === next.key && <ArrowRight size={12} />}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
