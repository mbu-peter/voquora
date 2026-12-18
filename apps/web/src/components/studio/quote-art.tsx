"use client";

import { useEffect, useRef } from "react";

import { drawLayers, loadImages } from "@/lib/editor";
import { Design, formats } from "@/lib/studio";

const serif = "Georgia, 'Times New Roman', serif";
const sans = "system-ui, 'Segoe UI', sans-serif";

function mix(hex: string, other: string, amount: number) {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(other.slice(i, i + 2), 16));
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * amount)).join(",")})`;
}

function theme(d: Design) {
  switch (d.template) {
    case "bold": return { paper: d.color, ink: "#ffffff", accent: "#ffffff", soft: "rgba(255,255,255,.75)", font: (s: number) => `700 ${s}px ${serif}` };
    case "night": return { paper: "#141a17", ink: "#f4f3ee", accent: mix(d.color, "#ffffff", 0.45), soft: "rgba(244,243,238,.65)", font: (s: number) => `italic 400 ${s}px ${serif}` };
    case "spotlight": return { paper: d.color, ink: "#ffffff", accent: "#ffffff", soft: "rgba(255,255,255,.8)", font: (s: number) => `400 ${s}px ${serif}` };
    default: return { paper: "#faf8f3", ink: "#1c231f", accent: d.color, soft: "rgba(28,35,31,.6)", font: (s: number) => `italic 400 ${s}px ${serif}` };
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const rows: string[] = [];
  for (const paragraph of text.split("\n")) {
    let row = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = row ? `${row} ${word}` : word;
      if (ctx.measureText(next).width > width && row) { rows.push(row); row = word; } else row = next;
    }
    rows.push(row);
  }
  return rows;
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, filled: boolean) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? r * 0.4 : r;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    ctx.lineTo(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
  }
  ctx.closePath();
  if (filled) ctx.fill();
  else { ctx.lineWidth = 3; ctx.stroke(); }
}

export function draw(canvas: HTMLCanvasElement, d: Design, brand: string) {
  // Designs made in the editor are drawn from their layers.
  if (d.layers?.length) return drawLayers(canvas, d.layers, d, brand);

  const ctx = canvas.getContext("2d")!;
  const [w, h] = formats[d.format].size;
  const wide = d.format === "wide";
  const t = theme(d);
  const pad = wide ? 64 : 96;
  const center = d.template === "spotlight";
  const x = center ? w / 2 : pad;
  const width = w - pad * 2;

  if (center) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, d.color);
    g.addColorStop(1, mix(d.color, "#000000", 0.45));
    ctx.fillStyle = g;
  } else ctx.fillStyle = t.paper;
  ctx.fillRect(0, 0, w, h);
  if (d.template === "editorial") { ctx.fillStyle = t.accent; ctx.fillRect(0, 0, 20, h); }
  if (d.template === "night") { ctx.fillStyle = t.accent; ctx.fillRect(0, 0, w, 10); }

  ctx.textAlign = center ? "center" : "left";
  ctx.textBaseline = "alphabetic";
  let y = pad;

  // Header: stars when there is a rating, otherwise a large quotation mark.
  const showStars = d.show_rating && d.rating;
  let header = wide ? 70 : 110;
  if (showStars) {
    const r = wide ? 20 : 30;
    const gap = r * 2.5;
    const start = center ? x - (gap * 4) / 2 : x + r;
    ctx.fillStyle = t.accent;
    ctx.strokeStyle = t.accent;
    for (let i = 0; i < 5; i++) star(ctx, start + i * gap, y + r, r, i < d.rating!);
    header = r * 2 + (wide ? 24 : 40);
  } else {
    ctx.fillStyle = t.accent;
    ctx.font = `700 ${wide ? 150 : 220}px ${serif}`;
    ctx.fillText("“", center ? x : x - 6, y + (wide ? 110 : 160));
  }

  // Footer: rule, author, brand.
  const footer = wide ? 120 : 170;
  const footTop = h - pad - footer;
  ctx.fillStyle = t.accent;
  if (center) ctx.fillRect(x - 36, footTop, 72, 6); else ctx.fillRect(x, footTop, 72, 6);
  ctx.fillStyle = t.ink;
  ctx.font = `700 ${wide ? 32 : 40}px ${sans}`;
  ctx.fillText(d.author, x, footTop + (wide ? 54 : 70), width);
  ctx.fillStyle = t.soft;
  ctx.font = `600 ${wide ? 22 : 26}px ${sans}`;
  ctx.fillText(brand.toUpperCase().split("").join("\u200a"), x, footTop + (wide ? 96 : 120), width);

  // Quote: biggest type that fits between header and footer.
  const top = y + header + (wide ? 8 : 24);
  const room = footTop - top - (wide ? 16 : 40);
  const max = ({ square: 84, poster: 88, story: 100, wide: 54 } as Record<string, number>)[d.format] ?? 84;
  let size = max;
  let rows: string[] = [];
  const text = d.quote.trim() || "Your customer’s words appear here.";
  for (; size >= 24; size -= 2) {
    ctx.font = t.font(size);
    rows = wrap(ctx, text, width);
    if (rows.length * size * 1.28 <= room) break;
  }
  const block = rows.length * size * 1.28;
  y = center ? top + Math.max(0, (room - block) / 2) : top;
  ctx.fillStyle = t.ink;
  ctx.font = t.font(size);
  rows.forEach((row, i) => ctx.fillText(row, x, y + size + i * size * 1.28, width));
}

export function QuoteArt({ design, brand, className = "" }: { design: Design; brand: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [w, h] = formats[design.format].size;

  useEffect(() => {
    loadImages(design.layers ?? []).then(() => ref.current && draw(ref.current, design, brand));
  }, [design, brand]);

  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      role="img"
      aria-label={`Quote from ${design.author}: ${design.quote}`}
      className={`block ${className}`}
    />
  );
}

export interface ExportOptions { scale: number; type: "png" | "jpeg" }

async function render(design: Design, brand: string, o: ExportOptions = { scale: 1, type: "png" }) {
  await loadImages(design.layers ?? []);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = formats[design.format].size.map((n) => n * o.scale);
  draw(canvas, design, brand);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not make the image."))), `image/${o.type}`, 0.92));
}

export async function downloadDesign(design: Design, brand: string, name: string, o?: ExportOptions) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await render(design, brand, o));
  link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "quote"}-${design.format}.${o?.type === "jpeg" ? "jpg" : "png"}`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export async function copyDesign(design: Design, brand: string) {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": render(design, brand) })]);
}
