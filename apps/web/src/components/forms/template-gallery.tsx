"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";

import { Template, templates } from "@/lib/form-templates";

const tones: Record<string, string> = {
  "Start fresh": "#4b5563", Customers: "#0f766e", Projects: "#29483d", People: "#7c3aed",
  Education: "#1d4ed8", Events: "#c2410c", Health: "#be123c", Research: "#a16207", Operations: "#334155",
};

export function TemplateGallery({ onPick, onClose }: { onPick: (template: Template) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(templates[1]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const shown = templates.filter(
    (t) => (category === "All" || t.category === category) && `${t.name} ${t.kind} ${t.about}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label="Choose a template"
      className="mt-auto mb-0 h-[92vh] max-h-none w-screen max-w-none overflow-hidden rounded-t-[32px] bg-[#101815] p-0 text-white transition duration-500 backdrop:bg-black/60 starting:open:translate-y-full"
    >
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center gap-4 px-7 pt-6">
          <h2 className="font-serif text-3xl">What do you want to find out?</h2>
          <label className="relative ml-auto">
            <Search size={15} className="absolute top-2.5 left-3 text-white/50" />
            <input type="search" aria-label="Search templates" placeholder="Search templates" value={query} onChange={(e) => setQuery(e.target.value)} className="rounded-full bg-white/10 py-2 pr-4 pl-9 text-sm outline-none focus:ring-2 focus:ring-[#f0a02a]" />
          </label>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rounded-full bg-white/10 p-2 hover:bg-white/20"><X size={18} /></button>
        </div>

        <div className="flex gap-2 overflow-x-auto px-7 py-5">
          {["All", ...Object.keys(tones)].map((c) => (
            <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)} className="shrink-0 rounded-full border border-white/20 px-4 py-1.5 text-xs aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-[#101815]">{c}</button>
          ))}
        </div>

        <div className="grid min-h-0 flex-1 gap-6 px-7 pb-7 lg:grid-cols-[1fr_320px]">
          <div className="grid auto-rows-max grid-cols-1 gap-4 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((t) => (
              <button key={t.name} onClick={() => onPick(t)} onMouseEnter={() => setFocused(t)} onFocus={() => setFocused(t)} style={{ background: tones[t.category] }} className="group relative h-40 overflow-hidden rounded-2xl p-5 text-left transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <span className="rounded-full bg-black/25 px-2.5 py-1 text-[10px] font-semibold uppercase">{t.kind}</span>
                <span className="mt-6 block font-serif text-2xl">{t.name}</span>
                <span className="mt-1 block text-xs text-white/75">{t.about}</span>
                <ArrowRight size={18} className="absolute top-5 right-5 opacity-0 transition group-hover:translate-x-1 group-hover:opacity-100" />
              </button>
            ))}
            {shown.length === 0 && <p className="text-sm text-white/60">No template matches that search.</p>}
          </div>

          <aside className="hidden overflow-y-auto rounded-2xl bg-white p-5 text-[#1c231f] lg:block">
            <p className="text-[11px] font-semibold tracking-widest text-[#8a8f89] uppercase">Inside</p>
            <p className="mt-1 font-serif text-2xl">{focused.name}</p>
            <ol key={focused.name} className="mt-4 space-y-2 transition duration-300 starting:opacity-0">
              {focused.specs.map(([type, label], i) => (
                <li key={i} className="rounded-xl bg-[#f4f5f1] p-3 text-sm">
                  {label || "Your first question"}
                  <span className="block text-[11px] text-[#8a8f89] capitalize">{type.replace("_", " ")}</span>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </div>
    </dialog>
  );
}
