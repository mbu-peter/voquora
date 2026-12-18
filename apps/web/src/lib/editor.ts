import type { Design } from "@/lib/studio";

export type Kind = "bg" | "quote" | "author" | "brand" | "stars" | "text" | "rect" | "ellipse" | "image" | "pattern" | "shape" | "chart";

// x, y, w, h are fractions of the canvas, so layouts survive a size change.
export interface Layer {
  id: string; kind: Kind;
  x: number; y: number; w: number; h: number;
  rotate: number; opacity: number; color: string;
  color2?: string; text?: string; src?: string; radius?: number;
  size?: number; font?: keyof typeof fonts; bold?: boolean; italic?: boolean;
  align?: "left" | "center" | "right";
  hidden?: boolean; locked?: boolean;
  role?: string; role2?: string; spacing?: number; lh?: number; upper?: boolean; shadow?: boolean; sColor?: string; sBlur?: number; sY?: number; stroke?: string; strokeW?: number; blend?: string; angle?: number; valign?: "top" | "middle" | "bottom";
  shape?: string; chart?: "bar" | "donut" | "progress"; fit?: "cover" | "contain"; bright?: number; contrast?: number; sat?: number; blur?: number; gray?: boolean; pattern?: "dots" | "grid" | "lines";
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


const burst = (n: number, a: number, b: number) =>
  Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? b : a, t = (Math.PI / n) * i - Math.PI / 2; return `${i ? "L" : "M"}${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`; }).join(" ") + " Z";

// Shapes are drawn from paths in a 100 x 100 box, so they scale to any size.
export const SHAPES: Record<string, string> = {
  Star: "M50 5 L61 38 L95 38 L67 58 L78 92 L50 71 L22 92 L33 58 L5 38 L39 38 Z",
  Heart: "M50 88 C10 60 5 35 25 20 C38 10 50 22 50 30 C50 22 62 10 75 20 C95 35 90 60 50 88 Z",
  Arrow: "M5 40 H60 V15 L95 50 L60 85 V60 H5 Z",
  Check: "M10 55 L25 40 L42 57 L75 22 L90 37 L42 87 Z",
  Triangle: "M50 8 L95 90 L5 90 Z",
  Hexagon: "M25 8 H75 L98 50 L75 92 H25 L2 50 Z",
  Diamond: "M50 3 L97 50 L50 97 L3 50 Z",
  Bubble: "M12 10 H88 Q95 10 95 17 V62 Q95 69 88 69 H45 L25 90 L30 69 H12 Q5 69 5 62 V17 Q5 10 12 10 Z",
  Ribbon: "M0 20 H100 V80 H0 L12 50 Z",
  Plus: "M38 5 H62 V38 H95 V62 H62 V95 H38 V62 H5 V38 H38 Z",
  Pin: "M50 95 C20 60 15 45 15 35 A35 35 0 0 1 85 35 C85 45 80 60 50 95 Z",
  Bolt: "M58 3 L18 55 H45 L38 97 L82 40 H54 Z",
  Wave: "M0 50 C20 20 30 20 50 50 S80 80 100 50 V100 H0 Z",
  Burst: burst(14, 48, 38),
  Seal: burst(24, 48, 43),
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
    } else if (l.kind === "shape") {
      const path = new Path2D();
      path.addPath(new Path2D(SHAPES[l.shape ?? "Star"]), new DOMMatrix([w / 100, 0, 0, h / 100, 0, 0]));
      ctx.fill(path);
      if (l.stroke && l.strokeW) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeW * unit; ctx.stroke(path); }
    } else if (l.kind === "chart") {
      const rows = (l.text ?? "").split("\n").map((r) => r.split(":")).filter((r) => r[0].trim()).map((r) => [r[0].trim(), parseFloat(r[1]) || 0] as [string, number]);
      const n = Math.max(rows.length, 1), ink = l.color2 ?? "#202923", base = ctx.globalAlpha;
      ctx.textBaseline = "middle";
      if (l.chart === "donut") {
        const R = Math.min(w, h) / 2, r = R * 0.62, total = rows.reduce((a, b) => a + b[1], 0) || 1;
        ctx.fillStyle = l.color;
        let a0 = -Math.PI / 2;
        rows.forEach(([, v], i) => {
          const a1 = a0 + (v / total) * Math.PI * 2;
          ctx.globalAlpha = base * (1 - (i * 0.6) / n);
          ctx.beginPath(); ctx.arc(w / 2, h / 2, R, a0, a1); ctx.arc(w / 2, h / 2, r, a1, a0, true); ctx.closePath(); ctx.fill();
          a0 = a1;
        });
        ctx.globalAlpha = base; ctx.fillStyle = ink; ctx.textAlign = "center"; ctx.font = `700 ${R * 0.5}px ${fonts.Sans}`;
        ctx.fillText(rows.length === 1 ? `${rows[0][1]}%` : String(total), w / 2, h / 2);
      } else if (l.chart === "progress") {
        const v = Math.max(0, Math.min(100, rows[0]?.[1] ?? 0)), bh = h * 0.28;
        ctx.textAlign = "left"; ctx.fillStyle = ink;
        ctx.font = `700 ${h * 0.5}px ${fonts.Impact}`; ctx.fillText(`${v}%`, 0, h * 0.28);
        ctx.font = `400 ${h * 0.2}px ${fonts.Sans}`; ctx.fillText(rows[0]?.[0] ?? "", ctx.measureText(`${v}%`).width * 2.4, h * 0.3);
        ctx.fillStyle = l.color; ctx.globalAlpha = base * 0.15; ctx.beginPath(); ctx.roundRect(0, h - bh, w, bh, bh / 2); ctx.fill();
        ctx.globalAlpha = base; ctx.beginPath(); ctx.roundRect(0, h - bh, Math.max(bh, (w * v) / 100), bh, bh / 2); ctx.fill();
      } else {
        const rh = h / n, max = Math.max(...rows.map((r) => r[1]), 1), fs = Math.min(rh * 0.4, 40 * unit * 1.6);
        ctx.font = `600 ${fs}px ${fonts.Sans}`;
        rows.forEach(([label, v], i) => {
          const y = i * rh + rh / 2, bw = (w * 0.58 * v) / max;
          ctx.fillStyle = ink; ctx.textAlign = "left"; ctx.fillText(label, 0, y, w * 0.3);
          ctx.fillStyle = l.color; ctx.beginPath(); ctx.roundRect(w * 0.32, y - rh * 0.22, Math.max(bw, 4), rh * 0.44, rh * 0.22); ctx.fill();
          ctx.fillStyle = ink; ctx.fillText(String(v), w * 0.32 + bw + fs * 0.5, y);
        });
      }
    } else if (l.kind === "image") {
      const img = images.get(l.src!);
      if (img) {
        const s = (l.fit === "cover" ? Math.max : Math.min)(w / img.width, h / img.height);
        ctx.beginPath(); ctx.roundRect(0, 0, w, h, (l.radius ?? 0) * unit); ctx.clip();
        ctx.filter = `brightness(${l.bright ?? 1}) contrast(${l.contrast ?? 1}) saturate(${l.sat ?? 1}) blur(${(l.blur ?? 0) * unit}px) grayscale(${l.gray ? 1 : 0})`;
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
