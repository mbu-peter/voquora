import { Kind, Layer, layer } from "@/lib/editor";
import type { Design, Format } from "@/lib/studio";

export interface Pal { name: string; paper: string; deep: string; ink: string; onDeep: string; accent: string; pop: string }
export type Role = Exclude<keyof Pal, "name">;

export const palettes: Pal[] = [
  { name: "Forest", paper: "#faf8f3", deep: "#14201a", ink: "#1c231f", onDeep: "#f4f3ee", accent: "#29483d", pop: "#c8a24a" },
  { name: "Ink and gold", paper: "#f7f4ee", deep: "#0f1115", ink: "#16181d", onDeep: "#f5f1e8", accent: "#b8892b", pop: "#d9ae52" },
  { name: "Ocean", paper: "#f4f8fb", deep: "#0b1f33", ink: "#0f2438", onDeep: "#eef5fb", accent: "#1d4ed8", pop: "#38bdf8" },
  { name: "Plum", paper: "#faf5f8", deep: "#2a1030", ink: "#2a1030", onDeep: "#fbeff7", accent: "#6d28d9", pop: "#f472b6" },
  { name: "Rosewood", paper: "#fbf6f4", deep: "#2b0f16", ink: "#2b0f16", onDeep: "#fdf0f2", accent: "#be123c", pop: "#f59e0b" },
  { name: "Slate", paper: "#f5f6f7", deep: "#111827", ink: "#111827", onDeep: "#f9fafb", accent: "#334155", pop: "#22c55e" },
];

export const pairings = [
  { name: "Classic", head: "Serif", body: "Sans" },
  { name: "Editorial", head: "Palatino", body: "Rounded" },
  { name: "Modern", head: "Sans", body: "Sans" },
  { name: "Impact", head: "Impact", body: "Sans" },
  { name: "Typewriter", head: "Mono", body: "Mono" },
] as const;

export const applyPalette = (layers: Layer[], p: Pal) =>
  layers.map((l) => (l.role ? { ...l, color: p[l.role as Role], ...(l.role2 ? { color2: p[l.role2 as Role] } : {}) } : l));

export const applyPairing = (layers: Layer[], head: Layer["font"], body: Layer["font"]) =>
  layers.map((l) => (l.kind === "quote" || l.kind === "text" ? { ...l, font: head } : l.kind === "author" || l.kind === "brand" ? { ...l, font: body } : l));

export interface Template { id: string; category: string; name: string; format?: Format; build: (p: Pal) => Layer[] }
export const categories = ["Start", "Poster", "Infographic", "Logo", "Promo", "Testimonial", "Five-star", "Social proof", "Minimal", "Bold"];

type L = (kind: Kind, role: Role, patch?: Partial<Layer>) => Layer;
const U = (p: Pal): L => (kind, role, patch = {}) => layer(kind, { role, color: p[role], ...patch });
const bg = (p: Pal, role: Role, role2?: Role) => layer("bg", { role, color: p[role], ...(role2 ? { role2, color2: p[role2] } : {}), x: 0, y: 0, w: 1, h: 1, locked: true });
type O = Partial<Record<"stars" | "quote" | "author" | "brand", Partial<Layer>>>;
const std = (L: L, ink: Role, mark: Role, o: O = {}) => [
  L("stars", mark, { x: 0.09, y: 0.09, w: 0.82, h: 0.06, ...o.stars }),
  L("quote", ink, { x: 0.09, y: 0.2, w: 0.82, h: 0.52, size: 84, font: "Serif", ...o.quote }),
  L("author", ink, { x: 0.09, y: 0.77, w: 0.82, h: 0.06, size: 40, bold: true, ...o.author }),
  L("brand", mark, { x: 0.09, y: 0.85, w: 0.82, h: 0.04, size: 26, bold: true, upper: true, spacing: 4, ...o.brand }),
];
const mid = { x: 0.12, w: 0.76, align: "center" as const };
const centre = (patch: Partial<Layer> = {}) => ({ x: 0.09, w: 0.82, align: "center" as const, ...patch });
const all = (patch: Partial<Layer>): O => ({ stars: patch, quote: patch, author: patch, brand: patch });

export const templates: Template[] = [
  { id: "editorial", category: "Testimonial", name: "Editorial", build: (p) => { const L = U(p); return [bg(p, "paper"), L("rect", "accent", { x: 0, y: 0, w: 0.018, h: 1 }), ...std(L, "ink", "accent")]; } },
  { id: "card", category: "Testimonial", name: "Classic card", build: (p) => { const L = U(p); return [bg(p, "accent", "deep"), L("rect", "paper", { x: 0.06, y: 0.05, w: 0.88, h: 0.9, radius: 40, shadow: true }), ...std(L, "ink", "accent", all(mid))]; } },
  { id: "statement", category: "Testimonial", name: "Statement", build: (p) => { const L = U(p); return [bg(p, "deep"), L("text", "pop", { text: "“", x: 0.07, y: 0.02, w: 0.3, h: 0.2, size: 280, font: "Serif", bold: true }), ...std(L, "onDeep", "pop", { quote: { y: 0.24, h: 0.5, size: 96 } }).slice(1)]; } },
  { id: "split", category: "Testimonial", name: "Split", build: (p) => { const L = U(p); const r = { x: 0.42, w: 0.5 }; return [bg(p, "paper"), L("rect", "accent", { x: 0, y: 0, w: 0.36, h: 1 }), L("text", "paper", { text: "“", x: 0.05, y: 0.04, w: 0.26, h: 0.3, size: 320, font: "Serif", bold: true }), ...std(L, "ink", "accent", { stars: { ...r, y: 0.12 }, quote: { ...r, y: 0.2, size: 64 }, author: r, brand: r })]; } },
  { id: "stars-up", category: "Five-star", name: "Stars first", build: (p) => { const L = U(p); return [bg(p, "paper"), ...std(L, "ink", "accent", { stars: centre({ y: 0.1, h: 0.1 }), quote: centre({ y: 0.28, h: 0.42, size: 64, font: "Sans" }), author: centre(), brand: centre() })]; } },
  { id: "night", category: "Five-star", name: "Night review", build: (p) => { const L = U(p); return [bg(p, "deep"), L("ellipse", "pop", { x: 0.55, y: -0.2, w: 0.7, h: 0.5, opacity: 0.18 }), ...std(L, "onDeep", "pop", { stars: centre(), quote: centre({ italic: true, size: 72 }), author: centre(), brand: centre() })]; } },
  { id: "headline", category: "Social proof", name: "Headline", build: (p) => { const L = U(p); return [bg(p, "accent", "deep"), L("text", "onDeep", { text: "What our customers say", x: 0.09, y: 0.08, w: 0.82, h: 0.05, size: 34, bold: true, upper: true, spacing: 6, font: "Sans" }), ...std(L, "onDeep", "pop", { quote: { y: 0.18, h: 0.54 } }).slice(1)]; } },
  { id: "quiet", category: "Minimal", name: "Quiet", build: (p) => { const L = U(p); return [bg(p, "paper"), L("quote", "ink", { ...centre({ x: 0.14, w: 0.72 }), y: 0.28, h: 0.34, size: 58, font: "Serif" }), L("rect", "accent", { x: 0.46, y: 0.67, w: 0.08, h: 0.004 }), L("author", "ink", { ...centre(), y: 0.71, h: 0.04, size: 30, bold: true }), L("brand", "accent", { ...centre(), y: 0.9, h: 0.03, size: 22, bold: true, upper: true, spacing: 5 })]; } },
  { id: "mono", category: "Minimal", name: "Typewriter", build: (p) => { const L = U(p); const m = { font: "Mono" as const }; return [bg(p, "paper"), L("rect", "ink", { x: 0.09, y: 0.09, w: 0.82, h: 0.004 }), ...std(L, "ink", "accent", { stars: { y: 0.12 }, quote: { ...m, y: 0.2, size: 56 }, author: m, brand: m })]; } },
  { id: "poster", category: "Bold", name: "Poster", build: (p) => { const L = U(p); return [bg(p, "deep"), L("ellipse", "accent", { x: 0.45, y: -0.15, w: 0.85, h: 0.6, opacity: 0.7 }), ...std(L, "onDeep", "pop", { quote: { font: "Impact", y: 0.24, size: 96 } })]; } },
  { id: "pop", category: "Bold", name: "Offset", build: (p) => { const L = U(p); return [bg(p, "accent"), L("rect", "pop", { x: 0.09, y: 0.09, w: 0.86, h: 0.86, radius: 24 }), L("rect", "paper", { x: 0.05, y: 0.05, w: 0.86, h: 0.86, radius: 24, shadow: true }), ...std(L, "ink", "accent", all({ x: 0.1, w: 0.76, align: "center" }))]; } },
];


const T = (L: L, role: Role, text: string, patch: Partial<Layer> = {}) => L("text", role, { text, size: 48, ...patch });
const pillBtn = (L: L, p: Pal, label: string, x: number, y: number, w: number, h: number) => [
  L("rect", "pop", { x, y, w, h, radius: 80 }), T(L, "deep", label, { x, y, w, h, size: 44, bold: true, align: "center", valign: "middle" }),
];
const centred = { align: "center" as const };

export const extra: Template[] = [
  { id: "blank", category: "Start", name: "Blank canvas", build: (p) => [bg(p, "paper")] },
  { id: "event", category: "Poster", name: "Event poster", format: "a4", build: (p) => { const L = U(p); return [bg(p, "deep"),
    L("ellipse", "accent", { x: 0.25, y: 0.42, w: 1, h: 0.55, opacity: 0.55 }),
    L("shape", "pop", { shape: "Burst", x: 0.66, y: 0.05, w: 0.26, h: 0.18 }), T(L, "deep", "NEW", { x: 0.66, y: 0.1, w: 0.26, h: 0.08, size: 64, font: "Impact", ...centred }),
    T(L, "onDeep", "SUMMER\nFEST", { x: 0.08, y: 0.2, w: 0.84, h: 0.32, size: 260, font: "Impact", lh: 0.95 }),
    T(L, "onDeep", "Live music · Food · Friends", { x: 0.08, y: 0.55, w: 0.84, h: 0.05, size: 52 }),
    ...pillBtn(L, p, "SAT 14 JUNE · 6 PM", 0.08, 0.66, 0.6, 0.065),
    T(L, "onDeep", "Westlands Gardens, Nairobi", { x: 0.08, y: 0.78, w: 0.84, h: 0.04, size: 40 }),
    L("brand", "pop", { x: 0.08, y: 0.9, w: 0.84, h: 0.03, size: 28, bold: true, upper: true, spacing: 6 })]; } },
  { id: "sale", category: "Poster", name: "Big sale", format: "poster", build: (p) => { const L = U(p); return [bg(p, "accent"),
    L("shape", "pop", { shape: "Burst", x: 0.58, y: 0.04, w: 0.36, h: 0.28 }),
    T(L, "paper", "END OF SEASON", { x: 0.08, y: 0.07, w: 0.5, h: 0.04, size: 44, bold: true, spacing: 8 }),
    T(L, "paper", "50%", { x: 0.06, y: 0.14, w: 0.88, h: 0.4, size: 480, font: "Impact" }),
    T(L, "paper", "OFF", { x: 0.08, y: 0.52, w: 0.84, h: 0.2, size: 230, font: "Impact" }),
    ...pillBtn(L, p, "SHOP NOW", 0.08, 0.78, 0.5, 0.08),
    L("brand", "paper", { x: 0.08, y: 0.92, w: 0.84, h: 0.03, size: 28, bold: true, upper: true, spacing: 6 })]; } },
  { id: "stats", category: "Infographic", name: "Key numbers", format: "infographic", build: (p) => { const L = U(p); const lab = (t: string, x: number, y: number) => T(L, "ink", t, { x, y, w: 0.4, h: 0.03, size: 40, opacity: 0.7 }); return [bg(p, "paper"),
    L("rect", "accent", { x: 0, y: 0, w: 1, h: 0.14 }), T(L, "paper", "2026 AT A GLANCE", { x: 0.08, y: 0.04, w: 0.84, h: 0.07, size: 110, font: "Impact" }),
    T(L, "accent", "85%", { x: 0.08, y: 0.17, w: 0.4, h: 0.09, size: 200, font: "Impact" }), lab("Customer satisfaction", 0.08, 0.26),
    T(L, "accent", "3.2k", { x: 0.55, y: 0.17, w: 0.4, h: 0.09, size: 200, font: "Impact" }), lab("Orders delivered", 0.55, 0.26),
    T(L, "ink", "Sales by city", { x: 0.08, y: 0.33, w: 0.84, h: 0.03, size: 56, bold: true, font: "Serif" }),
    L("chart", "accent", { chart: "bar", text: "Nairobi: 72\nMombasa: 54\nKisumu: 41\nNakuru: 30", color2: p.ink, x: 0.08, y: 0.37, w: 0.84, h: 0.2 }),
    T(L, "ink", "Where customers buy", { x: 0.08, y: 0.6, w: 0.84, h: 0.03, size: 56, bold: true, font: "Serif" }),
    L("chart", "accent", { chart: "donut", text: "Online: 55\nStore: 30\nOther: 15", color2: p.ink, x: 0.08, y: 0.64, w: 0.4, h: 0.18 }),
    T(L, "ink", "Online 55%\nStore 30%\nOther 15%", { x: 0.54, y: 0.68, w: 0.4, h: 0.1, size: 48, lh: 1.5 }),
    L("chart", "accent", { chart: "progress", text: "Yearly goal: 78", color2: p.ink, x: 0.08, y: 0.86, w: 0.84, h: 0.07 }),
    L("brand", "ink", { x: 0.08, y: 0.96, w: 0.84, h: 0.02, size: 24, bold: true, upper: true, spacing: 6, opacity: 0.6 })]; } },
  { id: "steps", category: "Infographic", name: "How it works", format: "infographic", build: (p) => { const L = U(p); const rows = [["Choose", "Pick the plan that fits you."], ["Set up", "We configure everything for you."], ["Launch", "Go live in under a day."], ["Grow", "Track results and improve."]];
    return [bg(p, "paper"), T(L, "ink", "HOW IT WORKS", { x: 0.08, y: 0.05, w: 0.84, h: 0.06, size: 120, font: "Serif", bold: true }),
      L("rect", "accent", { x: 0.08, y: 0.125, w: 0.15, h: 0.004 }),
      ...rows.flatMap(([a, b], i) => { const y = 0.18 + i * 0.19; return [L("ellipse", "accent", { x: 0.08, y, w: 0.18, h: 0.081 }), T(L, "paper", String(i + 1), { x: 0.08, y, w: 0.18, h: 0.081, size: 110, font: "Impact", valign: "middle", ...centred }),
        T(L, "ink", a, { x: 0.32, y: y + 0.005, w: 0.6, h: 0.035, size: 64, bold: true }), T(L, "ink", b, { x: 0.32, y: y + 0.045, w: 0.6, h: 0.05, size: 42, opacity: 0.7 })]; }),
      L("brand", "accent", { x: 0.08, y: 0.95, w: 0.84, h: 0.02, size: 26, bold: true, upper: true, spacing: 6 })]; } },
  { id: "badge", category: "Logo", name: "Badge", format: "logo", build: (p) => { const L = U(p); return [bg(p, "paper"),
    L("ellipse", "accent", { x: 0.12, y: 0.12, w: 0.76, h: 0.76 }), L("ellipse", "paper", { x: 0.16, y: 0.16, w: 0.68, h: 0.68, opacity: 0.18 }),
    T(L, "paper", "AB", { x: 0.12, y: 0.24, w: 0.76, h: 0.32, size: 330, font: "Impact", ...centred, valign: "middle" }),
    L("brand", "paper", { x: 0.14, y: 0.62, w: 0.72, h: 0.07, size: 54, bold: true, upper: true, spacing: 10, align: "center" })]; } },
  { id: "wordmark", category: "Logo", name: "Wordmark", format: "logo", build: (p) => { const L = U(p); return [bg(p, "paper"),
    L("shape", "accent", { shape: "Seal", x: 0.38, y: 0.2, w: 0.24, h: 0.24 }),
    L("brand", "ink", { x: 0.06, y: 0.5, w: 0.88, h: 0.14, size: 130, bold: true, font: "Serif", align: "center" }),
    T(L, "ink", "YOUR TAGLINE HERE", { x: 0.1, y: 0.7, w: 0.8, h: 0.04, size: 40, upper: true, spacing: 8, opacity: 0.6, ...centred })]; } },
  { id: "flash", category: "Promo", name: "Flash sale", build: (p) => { const L = U(p); return [bg(p, "deep"),
    L("shape", "pop", { shape: "Bolt", x: 0.36, y: 0.07, w: 0.28, h: 0.3 }),
    T(L, "onDeep", "FLASH SALE", { x: 0.05, y: 0.4, w: 0.9, h: 0.2, size: 190, font: "Impact", ...centred }),
    T(L, "onDeep", "Up to 40% off · 48 hours only", { x: 0.1, y: 0.62, w: 0.8, h: 0.05, size: 54, ...centred }),
    ...pillBtn(L, p, "SHOP NOW", 0.3, 0.76, 0.4, 0.09),
    L("brand", "pop", { x: 0.1, y: 0.91, w: 0.8, h: 0.03, size: 26, bold: true, upper: true, spacing: 6, align: "center" })]; } },
  { id: "banner", category: "Promo", name: "Announcement banner", format: "banner", build: (p) => { const L = U(p); return [bg(p, "accent", "deep"),
    T(L, "paper", "Now open in Westlands", { x: 0.05, y: 0.16, w: 0.65, h: 0.4, size: 190, font: "Serif", bold: true }),
    T(L, "paper", "Visit us this weekend for a free tasting.", { x: 0.05, y: 0.62, w: 0.65, h: 0.15, size: 80, opacity: 0.85 }),
    L("shape", "pop", { shape: "Arrow", x: 0.78, y: 0.28, w: 0.16, h: 0.44 })]; } },
];
templates.push(...extra);

// Suggests layouts from what is in the quote: short quotes suit big type, long ones need room.
export function recommend(d: Design): string[] {
  const n = d.quote.length;
  const ids = n < 90 ? ["statement", "poster", "quiet"] : n > 240 ? ["card", "editorial", "quiet"] : ["editorial", "split", "headline"];
  return d.rating === 5 ? ["stars-up", "night", ...ids].slice(0, 4) : ids;
}
