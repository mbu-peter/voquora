"use client";

import { useState } from "react";
import world from "@svg-maps/world";
import "flag-icons/css/flag-icons.min.css";

export interface Location { country: string; visitors: number; leads: number }

const names = new Intl.DisplayNames(["en"], { type: "region" });
const nameOf = (code: string) => (/^[A-Z]{2}$/.test(code) ? (names.of(code) ?? code) : code);

export default function AudienceMap({ rows }: { rows: Location[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const byId = new Map(rows.map((row) => [row.country.toLowerCase(), row]));
  const peak = Math.max(1, ...rows.map((row) => row.visitors + row.leads));
  const active = hover ? byId.get(hover) : undefined;

  return (
    <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_240px]">
      <div>
        <svg viewBox={world.viewBox} role="img" aria-label="World map of visitors and leads" className="w-full">
          {world.locations.map((place) => {
            const row = byId.get(place.id);
            const strength = row ? 0.3 + 0.7 * ((row.visitors + row.leads) / peak) : 0;
            return <path key={place.id} d={place.path} onMouseEnter={() => setHover(place.id)} onMouseLeave={() => setHover(null)} fill={row ? "#2563eb" : "#e4e6eb"} fillOpacity={row ? strength : 1} stroke="#fff" strokeWidth="0.6" />;
          })}
        </svg>
        <p className="mt-2 flex justify-between gap-3 text-xs text-muted">
          <span aria-live="polite">{hover ? `${nameOf(hover.toUpperCase())}: ${active?.visitors ?? 0} visitors, ${active?.leads ?? 0} leads` : rows.length ? "Point at a country for its figures" : ""}</span>
          <a href="https://www.npmjs.com/package/@svg-maps/world" target="_blank" rel="noreferrer" className="shrink-0">Map: svg-maps, CC BY 4.0</a>
        </p>
      </div>
      <table className="h-fit w-full text-right text-sm tabular-nums">
        <thead className="text-xs text-muted"><tr><th className="pb-2 text-left font-medium">Country</th><th className="pb-2 font-medium">Visitors</th><th className="pb-2 font-medium">Leads</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr className="border-t border-line"><td colSpan={3} className="py-6 text-center text-muted">No locations yet</td></tr>}
          {rows.slice(0, 7).map((row) => (
            <tr key={row.country} onMouseEnter={() => setHover(row.country.toLowerCase())} onMouseLeave={() => setHover(null)} className="border-t border-line hover:bg-subtle">
              <td className="py-2 text-left"><span className={`fi fi-${row.country.toLowerCase()} mr-2 rounded-sm`} aria-hidden="true" />{nameOf(row.country)}</td>
              <td>{row.visitors.toLocaleString()}</td>
              <td>{row.leads.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
