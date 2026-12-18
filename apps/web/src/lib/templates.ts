import { Kind, Layer, layer } from "@/lib/editor";
import type { Design } from "@/lib/studio";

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

export interface Template { id: string; category: string; name: string; build: (p: Pal) => Layer[] }
export const categories = ["Testimonial", "Five-star", "Social proof", "Minimal", "Bold"];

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

// Suggests layouts from what is in the quote: short quotes suit big type, long ones need room.
export function recommend(d: Design): string[] {
  const n = d.quote.length;
  const ids = n < 90 ? ["statement", "poster", "quiet"] : n > 240 ? ["card", "editorial", "quiet"] : ["editorial", "split", "headline"];
  return d.rating === 5 ? ["stars-up", "night", ...ids].slice(0, 4) : ids;
}
