import type { Design } from "@/lib/studio";

export type Kind = "bg" | "quote" | "author" | "brand" | "stars" | "text" | "rect" | "ellipse" | "image" | "pattern";

// x, y, w, h are fractions of the canvas, so layouts survive a size change.
export interface Layer {
  id: string; kind: Kind;
  x: number; y: number; w: number; h: number;
  rotate: number; opacity: number; color: string;
  color2?: string; text?: string; src?: string; radius?: number;
  size?: number; font?: keyof typeof fonts; bold?: boolean; italic?: boolean;
  align?: "left" | "center" | "right";
  hidden?: boolean; locked?: boolean;
  role?: string; role2?: string; spacing?: number; lh?: number; upper?: boolean; shadow?: boolean; sColor?: string; sBlur?: number; sY?: number; stroke?: string; strokeW?: number; blend?: string; angle?: number; valign?: "top" | "middle" | "bottom"; pattern?: "dots" | "grid" | "lines";
}

export const fonts = {
  Serif: "Georgia, 'Times New Roman', serif",
  Sans: "system-ui, 'Segoe UI', sans-serif",
  Condensed: "'Arial Narrow', 'Roboto Condensed', sans-serif",
  Mono: "ui-monospace, Menlo, Consolas, monospace",
  Palatino: "Palatino Linotype, Palatino, 'Book Antiqua', serif",
  Impact: "Impact, 'Arial Black', sans-serif",
  Rounded: "'Trebuchet MS', 'Segoe UI', sans-serif",
  Script: "'Segoe Script', 'Bradley Hand', cursive",
};

export const layer = (kind: Kind, patch: Partial<Layer> = {}): Layer => ({
  id: Math.random().toString(36).slice(2, 9), kind,
  x: 0.2, y: 0.4, w: 0.6, h: 0.12, rotate: 0, opacity: 1, color: "#1c231f",
  size: 40, font: "Sans", align: "left", ...patch,
});

export const content = (l: Layer, d: Design, brand: string) =>
  l.kind === "quote" ? `“${d.quote.trim()}”` : l.kind === "author" ? d.author : l.kind === "brand" ? brand : l.text ?? "";

const images = new Map<string, HTMLImageElement>();

export function loadImages(layers: Layer[]) {
  return Promise.all(layers.filter((l) => l.src).map(async (l) => {
    if (images.has(l.src!)) return;
    const img = new Image();
    img.src = l.src!;
    await img.decode();
    images.set(l.src!, img);
  }));
}

function lines(ctx: CanvasRenderingContext2D, text: string, width: number) {
  return text.split("\n").flatMap((p) => {
    const rows = [""];
    for (const word of p.split(" ")) {
      const last = rows[rows.length - 1];
      const next = last ? `${last} ${word}` : word;
      if (last && ctx.measureText(next).width > width) rows.push(word);
      else rows[rows.length - 1] = next;
    }
    return rows;
  });
}

export function drawLayers(canvas: HTMLCanvasElement, layers: Layer[], d: Design, brand: string) {
  const ctx = canvas.getContext("2d")!;
  const W = canvas.width, H = canvas.height, unit = Math.min(W, H) / 1080;
  ctx.clearRect(0, 0, W, H);
  for (const l of layers) {
    if (l.hidden || (l.kind === "stars" && (!d.rating || !d.show_rating))) continue;
    const w = l.w * W, h = l.h * H;
    ctx.save();
    ctx.globalAlpha = l.opacity;
    ctx.translate(l.x * W + w / 2, l.y * H + h / 2);
    ctx.rotate((l.rotate * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);
    ctx.globalCompositeOperation = (l.blend as GlobalCompositeOperation) ?? "source-over";
    ctx.fillStyle = l.color;
    if (l.shadow) { ctx.shadowColor = l.sColor ?? "rgba(0,0,0,.28)"; ctx.shadowBlur = (l.sBlur ?? 48) * unit; ctx.shadowOffsetY = (l.sY ?? 18) * unit; }
    if (l.color2) {
      const a = ((l.angle ?? 45) * Math.PI) / 180, dx = (Math.cos(a) * w) / 2, dy = (Math.sin(a) * h) / 2;
      const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
      g.addColorStop(0, l.color);
      g.addColorStop(1, l.color2);
      ctx.fillStyle = g;
    }
    if (l.kind === "bg" || l.kind === "rect") {
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, (l.radius ?? 0) * unit);
      ctx.fill();
      if (l.stroke && l.strokeW) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeW * unit; ctx.stroke(); }
    } else if (l.kind === "ellipse") {
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      if (l.stroke && l.strokeW) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeW * unit; ctx.stroke(); }
    } else if (l.kind === "pattern") {
      const s = 44 * unit;
      ctx.strokeStyle = l.color; ctx.lineWidth = 2 * unit;
      for (let a = 0; a < w + h; a += s) {
        if (l.pattern === "lines") { ctx.beginPath(); ctx.moveTo(a, 0); ctx.lineTo(a - h, h); ctx.stroke(); }
        else for (let b = 0; b < h && a < w; b += s) {
          if (l.pattern === "grid") { ctx.strokeRect(a, b, s, s); } else { ctx.beginPath(); ctx.arc(a + s / 2, b + s / 2, 3 * unit, 0, 7); ctx.fill(); }
        }
      }
    } else if (l.kind === "image") {
      const img = images.get(l.src!);
      if (img) {
        const s = Math.min(w / img.width, h / img.height);
        ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
      }
    } else {
      const text = l.kind === "stars" ? "★".repeat(d.rating!) + "☆".repeat(5 - d.rating!) : content(l, d, brand);
      const shown = l.upper ? text.toUpperCase() : text;
      let size = (l.kind === "stars" ? h / unit : l.size!) * unit;
      let rows: string[] = [];
      for (; size > 8; size -= 2) {
        ctx.font = `${l.italic ? "italic " : ""}${l.bold ? 700 : 400} ${size}px ${fonts[l.font!]}`;
        ctx.letterSpacing = `${(l.spacing ?? 0) * unit}px`;
        rows = lines(ctx, shown, w);
        if (rows.length * size * (l.lh ?? 1.25) <= h + size * 0.25) break;
      }
      ctx.textAlign = l.align!;
      ctx.textBaseline = "top";
      const x = l.align === "center" ? w / 2 : l.align === "right" ? w : 0;
      const free = Math.max(0, h - rows.length * size * (l.lh ?? 1.25));
      const off = l.valign === "middle" ? free / 2 : l.valign === "bottom" ? free : 0;
      ctx.lineJoin = "round"; ctx.strokeStyle = l.stroke ?? "#000"; ctx.lineWidth = (l.strokeW ?? 0) * unit * 2;
      rows.forEach((row, i) => {
        const yy = off + i * size * (l.lh ?? 1.25);
        if (l.stroke && l.strokeW) ctx.strokeText(row, x, yy, w);
        ctx.fillText(row, x, yy, w);
      });
    }
    ctx.restore();
  }
}
