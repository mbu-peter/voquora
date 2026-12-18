"use client";

import { useState } from "react";
import { BadgeCheck, Download, Pencil, Trash2 } from "lucide-react";

import { downloadDesign, QuoteArt } from "@/components/studio/quote-art";
import { Asset, formats } from "@/lib/studio";

const button = "inline-flex items-center gap-1.5 rounded-lg border border-[#d9dbd3] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#faf9f6]";

export function Library({ assets, brand, onOpen, onStatus, onDelete }: {
  assets: Asset[]; brand: string;
  onOpen: (a: Asset) => void; onStatus: (a: Asset) => void; onDelete: (a: Asset) => void;
}) {
  const [filter, setFilter] = useState<"all" | Asset["status"]>("all");
  const [confirm, setConfirm] = useState<number | null>(null);
  const shown = assets.filter((a) => filter === "all" || a.status === filter);

  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="group" aria-label="Filter designs">
        {(["all", "draft", "approved"] as const).map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className="rounded-full border border-[#d9dbd3] bg-white px-3.5 py-1.5 text-xs font-medium capitalize aria-pressed:border-[#29483d] aria-pressed:bg-[#edf1ed] aria-pressed:text-[#29483d]">
            {f} {f === "all" ? assets.length : assets.filter((a) => a.status === f).length}
          </button>
        ))}
      </div>

      {!shown.length && <p className="rounded-2xl border border-[#e5e6df] bg-white p-12 text-center text-sm text-[#676d67]">{assets.length ? "Nothing here yet." : "Designs you save appear here, ready to reuse."}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => (
          <div key={a.id} className="flex flex-col overflow-hidden rounded-2xl border border-[#e5e6df] bg-white">
            <div className="flex h-[260px] items-center justify-center bg-[#f1f2ed] p-4">
              <QuoteArt design={a.config} brand={brand} className="h-auto max-h-full w-auto max-w-full rounded shadow-md" />
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <div>
                <p className="truncate text-sm font-semibold">{a.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#8a8f89]">
                  <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${a.status === "approved" ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>{a.status}</span>
                  {a.verified && <span className="inline-flex items-center gap-1 text-[#29483d]"><BadgeCheck size={13} /> Customer’s own words</span>}
                  <span>{formats[a.config.format].label}</span>
                </p>
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                <button onClick={() => onOpen(a)} className={button}><Pencil size={13} /> Edit</button>
                <button onClick={() => downloadDesign(a.config, brand, a.title)} className={button}><Download size={13} /> PNG</button>
                <button onClick={() => onStatus(a)} className={button}>{a.status === "approved" ? "Unapprove" : "Approve"}</button>
                {confirm === a.id ? (
                  <button onClick={() => { setConfirm(null); onDelete(a); }} className={`${button} !border-red-300 text-red-700`}>Confirm delete</button>
                ) : (
                  <button aria-label={`Delete ${a.title}`} onClick={() => setConfirm(a.id)} className={`${button} ml-auto`}><Trash2 size={13} /></button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
