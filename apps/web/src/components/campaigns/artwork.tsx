"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";

import { Brief } from "@/lib/campaigns";

export type Format = "poster" | "square" | "wide";
const sizes = { poster: [1080, 1350], square: [1080, 1080], wide: [1200, 630] };
const serif = "Georgia, 'Times New Roman', serif";
const sans = "system-ui, 'Segoe UI', sans-serif";

function lines(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const out = [""];
  for (const word of text.split(/\s+/)) {
    const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (ctx.measureText(next).width > width && out.at(-1)) out.push(word);
    else out[out.length - 1] = next;
  }
  return out;
}

// Shrinks the type until the text fits, so long names never spill off the artwork.
function block(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number, max: number, font: (s: number) => string) {
  let rows: string[];
  do {
    ctx.font = font(size);
    rows = lines(ctx, text, width);
    if (rows.length <= max) break;
    size -= 4;
  } while (size > 24);
  rows.slice(0, max).forEach((row, i) => ctx.fillText(row, x, y + size + i * size * 1.15, width));
  return y + Math.min(rows.length, max) * size * 1.15 + size * 0.5;
}

const niceDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

function draw(canvas: HTMLCanvasElement, format: Format, brief: Brief, text: string, by: string, qr?: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const [w, h] = sizes[format];
  const style = brief.style ?? "editorial";
  const solid = style === "bold";
  const paper = solid ? brief.color : "#faf8f3";
  const ink = solid ? "#ffffff" : "#1c231f";
  const accent = solid ? "#ffffff" : brief.color;
  const pad = 88;
  const wide = format === "wide";

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  if (style === "editorial") ctx.fillRect(0, 0, 20, h);

  ctx.textAlign = "left";
  ctx.font = `700 26px ${sans}`;
  ctx.fillText(brief.goal.toUpperCase().split("").join("\u200a"), pad, pad + 10);

  let y = pad + (wide ? 30 : 70);
  if (style === "quote") {
    ctx.font = `700 ${wide ? 150 : 260}px ${serif}`;
    ctx.fillText("“", pad - 8, y + (wide ? 120 : 210));
    y += wide ? 70 : 150;
    ctx.fillStyle = ink;
    y = block(ctx, text || brief.message, pad, y, w - pad * 2, wide ? 46 : 66, wide ? 4 : 6, (s) => `italic 400 ${s}px ${serif}`);
    ctx.fillStyle = accent;
    ctx.fillRect(pad, y + 6, 72, 6);
    ctx.fillStyle = ink;
    block(ctx, brief.name, pad, y + 26, w - pad * 2, 34, 1, (s) => `700 ${s}px ${sans}`);
  } else {
    ctx.fillStyle = ink;
    y = block(ctx, brief.name || "Your campaign", pad, y, w - pad * 2, wide ? 84 : 128, 3, (s) => `700 ${s}px ${serif}`);
    ctx.fillStyle = accent;
    ctx.fillRect(pad, y, 96, 8);
    ctx.fillStyle = ink;
    block(ctx, text || brief.message, pad, y + 34, w - pad * 2, wide ? 32 : 40, wide ? 3 : 4, (s) => `400 ${s}px ${sans}`);
  }

  ctx.fillStyle = ink;
  const foot = h - pad;
  if (qr) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(w - pad - 264, foot - 264, 264, 264);
    ctx.drawImage(qr, w - pad - 252, foot - 252, 240, 240);
    ctx.fillStyle = ink;
    block(ctx, `Scan to ${brief.cta_label.toLowerCase()}`, pad, foot - 190, 560, 40, 2, (s) => `700 ${s}px ${sans}`);
  }
  ctx.font = `400 28px ${sans}`;
  if (brief.starts) ctx.fillText(niceDate(brief.starts), pad, foot - 46, 600);
  ctx.font = `700 30px ${sans}`;
  ctx.fillText(by, pad, foot, 600);
}

interface Props {
  format: Format;
  brief: Brief;
  by: string;
  text?: string;
  link?: string;
  download?: boolean;
}

export function Artwork({ format, brief, by, text = "", link, download }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let current = true;
    async function render() {
      let qr: HTMLCanvasElement | undefined;
      if (format === "poster" && link) {
        qr = document.createElement("canvas");
        await QRCode.toCanvas(qr, link, { width: 240, margin: 1 });
      }
      if (current && ref.current) {
        draw(ref.current, format, brief, text, by, qr);
        setReady(true);
      }
    }
    render();
    return () => {
      current = false;
    };
  }, [format, brief, by, text, link]);

  return (
    <div className="contents">
      <canvas ref={ref} width={sizes[format][0]} height={sizes[format][1]} aria-label={`${brief.name} artwork`} className="block h-auto w-full" />
      {download && (
        <button
          disabled={!ready}
          onClick={() => {
            const anchor = document.createElement("a");
            anchor.href = ref.current!.toDataURL("image/png");
            anchor.download = `${format}.png`;
            anchor.click();
          }}
          className="order-last m-3 inline-flex self-start items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-xs font-medium text-white disabled:opacity-50"
        >
          <Download size={14} /> Download image
        </button>
      )}
    </div>
  );
}
