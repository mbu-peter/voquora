"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";

import { Brief } from "@/lib/campaigns";

function wrap(ctx: CanvasRenderingContext2D, text: string, y: number, height: number, maxLines: number) {
  let line = "";
  let lines = 0;
  for (const word of text.split(/\s+/)) {
    if (line && ctx.measureText(`${line} ${word}`).width > 900) {
      ctx.fillText(line, 90, y, 900);
      y += height;
      line = word;
      if (++lines === maxLines - 1) break;
    } else line = line ? `${line} ${word}` : word;
  }
  ctx.fillText(line, 90, y, 900);
  return y + height;
}

export function Poster({ brief, text, link }: { brief: Brief; text: string; link: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let current = true;
    const qr = document.createElement("canvas");
    QRCode.toCanvas(qr, link, { width: 420, margin: 2 }).then(() => {
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!current || !canvas || !ctx) return;

      const fill = ctx.createLinearGradient(0, 0, 1080, 1350);
      fill.addColorStop(0, brief.color);
      fill.addColorStop(1, "#0d1210");
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, 1080, 1350);

      ctx.fillStyle = "#ffffff";
      ctx.font = "600 32px sans-serif";
      ctx.fillText(brief.goal.toUpperCase(), 90, 140);
      ctx.font = "700 92px Georgia, serif";
      const y = wrap(ctx, brief.name, 270, 104, 3);
      ctx.font = "400 40px sans-serif";
      wrap(ctx, text, y + 20, 56, 4);

      ctx.drawImage(qr, 90, 840);
      ctx.font = "700 44px sans-serif";
      ctx.fillText("Scan to", 560, 1010);
      ctx.fillText(brief.cta_label.toLowerCase(), 560, 1070, 430);
      if (brief.starts) {
        ctx.font = "400 34px sans-serif";
        ctx.fillText(brief.starts, 560, 1140);
      }
      setReady(true);
    });
    return () => {
      current = false;
    };
  }, [brief, text, link]);

  function download() {
    const anchor = document.createElement("a");
    anchor.href = ref.current!.toDataURL("image/png");
    anchor.download = "poster.png";
    anchor.click();
  }

  return (
    <div>
      <canvas ref={ref} width={1080} height={1350} aria-label="Campaign poster" className="w-full max-w-sm rounded-2xl shadow-xl" />
      <button disabled={!ready} onClick={download} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#29483d] px-4 py-2.5 text-xs font-medium text-white disabled:opacity-50">
        <Download size={14} /> Download PNG
      </button>
    </div>
  );
}
