"use client";

import { useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import countries from "i18n-iso-countries";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "world-atlas/countries-50m.json";
import "flag-icons/css/flag-icons.min.css";

export interface Location { country: string; visitors: number; leads: number }

const names = new Intl.DisplayNames(["en"], { type: "region" });
const nameOf = (code: string) => (/^[A-Z]{2}$/.test(code) ? (names.of(code) ?? code) : code);

// Natural Earth boundaries (public domain). Antarctica is left out to give the rest more room.
const topology = atlas as unknown as Topology<{ countries: GeometryCollection }>;
const shapes = feature(topology, topology.objects.countries).features.filter((shape) => shape.id !== "010");
const draw = geoPath(geoNaturalEarth1().fitSize([1000, 500], { type: "FeatureCollection", features: shapes }));
const places = shapes.map((shape, i) => ({ key: i, id: (countries.numericToAlpha2(String(shape.id)) ?? "").toLowerCase(), path: draw(shape) ?? "" }));

export default function AudienceMap({ rows }: { rows: Location[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const byId = new Map(rows.map((row) => [row.country.toLowerCase(), row]));
  const peak = Math.max(1, ...rows.map((row) => row.visitors + row.leads));
  const active = hover ? byId.get(hover) : undefined;

  return (
    <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_240px]">
      <div>
        <svg viewBox="0 0 1000 500" role="img" aria-label="World map of visitors and leads" className="w-full">
          {places.map((place) => {
            const row = byId.get(place.id);
            const strength = row ? 0.3 + 0.7 * ((row.visitors + row.leads) / peak) : 0;
            return <path key={place.key} d={place.path} onMouseEnter={() => setHover(place.id)} onMouseLeave={() => setHover(null)} fill={row ? "#2563eb" : "#e4e6eb"} fillOpacity={row ? strength : 1} stroke="#fff" strokeWidth="0.6" />;
          })}
        </svg>
        <p aria-live="polite" className="mt-2 min-h-4 text-xs text-muted">{hover ? `${nameOf(hover.toUpperCase())}: ${active?.visitors ?? 0} visitors, ${active?.leads ?? 0} leads` : rows.length ? "Point at a country for its figures" : ""}</p>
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
