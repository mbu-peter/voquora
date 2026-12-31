"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

import { deleteMedia, listMedia, Media, MEDIA_PAGE } from "@/lib/publishing";

export function MediaLibrary({ onPick, onDeleted }: { onPick: (media: Media) => void; onDeleted: (id: number) => void }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Media[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      listMedia(query)
        .then((rows) => {
          if (stale) return;
          setItems(rows);
          setMore(rows.length === MEDIA_PAGE);
          setError("");
        })
        .catch((e) => !stale && setError(e.message))
        .finally(() => !stale && setLoading(false));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  async function loadMore() {
    try {
      const rows = await listMedia(query, items[items.length - 1]?.id);
      setItems((current) => [...current, ...rows]);
      setMore(rows.length === MEDIA_PAGE);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(id: number) {
    try {
      await deleteMedia(id);
      setItems((current) => current.filter((m) => m.id !== id));
      setConfirming(null);
      onDeleted(id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-[var(--border)] p-3">
      <input aria-label="Search images by file name" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by file name" className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-[var(--foreground)]" />
      {error && <p role="alert" className="text-xs text-rose-800">{error}</p>}
      {items.length === 0 ? (
        <p className="p-4 text-center text-sm text-[var(--muted)]">{loading ? "Loading images..." : query ? "No images match that name." : "No previous uploads."}</p>
      ) : (
        <ul className="grid max-h-80 grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-3 overflow-y-auto p-1">
          {items.map((m) => (
            <li key={m.id} className="relative aspect-square">
              <button type="button" aria-label={`Use ${m.filename}`} title={m.filename} onClick={() => onPick(m)} className="h-full w-full overflow-hidden rounded-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
              {confirming === m.id ? (
                <button type="button" onClick={() => remove(m.id)} onBlur={() => setConfirming(null)} autoFocus className="absolute inset-x-1 bottom-1 rounded-lg bg-rose-700 py-1 text-[11px] font-semibold text-white">Delete?</button>
              ) : (
                <button type="button" aria-label={`Delete ${m.filename}`} onClick={() => setConfirming(m.id)} className="absolute top-1 right-1 rounded-lg bg-white/90 p-1.5 text-[var(--foreground)] shadow hover:text-rose-700"><Trash2 size={13} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      {more && <button type="button" onClick={loadMore} className="w-full rounded-xl border border-[var(--border)] py-2 text-xs font-medium">Load more</button>}
    </div>
  );
}
