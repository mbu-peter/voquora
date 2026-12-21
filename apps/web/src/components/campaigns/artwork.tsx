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
  const id = brief.template_id ?? (brief.style === "bold" ? "bold-type" : brief.style === "quote" ? "quote-card" : "editorial-stack");
  const pad = 88, wide = format === "wide", title = brief.headline || brief.name || "Your campaign";
  const message = text || brief.message || "Your message goes here.";
  const fontFamily = brief.font_family || "system-ui";
  const titleScale = brief.title_scale || 1;
  const bodyScale = brief.body_scale || 1;
  const textAlign = brief.text_align || "left";
  const color = brief.color || "#5145CD", ink = "#20212B", paper = "#F8F5EF";
  const wrap = (value: string, x: number, y: number, width: number, size: number, max: number, font: (n: number) => string) => {
    let rows: string[] = [];
    do {
      ctx.font = font(size).replace(/Georgia|system-ui/g, fontFamily);
      rows = [""];
      for (const word of value.split(/\s+/)) {
        const next = rows[rows.length - 1] ? rows[rows.length - 1] + " " + word : word;
        if (ctx.measureText(next).width > width && rows[rows.length - 1]) rows.push(word);
        else rows[rows.length - 1] = next;
      }
      if (rows.length <= max || size <= 24) break;
      size -= 4;
    } while (true);
    const isTitle = value === title || value === title.toUpperCase();
    const offsetX = isTitle ? (brief.title_offset_x || 0) : value === message ? (brief.body_offset_x || 0) : 0;
    const offsetY = isTitle ? (brief.title_offset_y || 0) : value === message ? (brief.body_offset_y || 0) : 0;
    const drawX = (textAlign === "center" ? x + width / 2 : textAlign === "right" ? x + width : x) + offsetX;
    ctx.textAlign = textAlign;
    rows.slice(0,max).forEach((line,i)=>ctx.fillText(line,drawX,y+offsetY+size+i*size*1.15,width));
    ctx.textAlign = "left";
  };
  ctx.textAlign = "left";
  ctx.fillStyle = paper; ctx.fillRect(0,0,w,h);
  if (id === "bold-type") {
    ctx.fillStyle=color; ctx.fillRect(0,0,w,h); ctx.fillStyle="#fff";
    ctx.font="700 26px system-ui"; ctx.fillText(brief.goal.toUpperCase(),pad,pad);
    wrap(title.toUpperCase(),pad,pad+65,w-pad*2,(wide?96:142)*titleScale,wide?3:4,n=>`900 ${n}px system-ui`);
    ctx.globalAlpha=.84; wrap(message,pad,h*.63,w-pad*2,(wide?34:42)*bodyScale,4,n=>`500 ${n}px system-ui`); ctx.globalAlpha=1;
  } else if (id === "quote-card") {
    ctx.fillStyle="#F1E9DE"; ctx.fillRect(0,0,w,h); ctx.fillStyle=color;
    ctx.font=`700 ${wide?150:250}px Georgia`; ctx.fillText("“",pad,pad+(wide?115:190));
    ctx.fillStyle=ink; wrap(message,pad,pad+(wide?125:210),w-pad*2,(wide?48:68)*bodyScale,wide?4:6,n=>`italic ${n}px Georgia`);
    ctx.fillStyle=color; ctx.fillRect(pad,h-pad-100,76,7); ctx.fillStyle=ink;
    ctx.font="700 32px system-ui"; ctx.fillText(title,pad,h-pad-35,w-pad*2);
  } else if (id === "minimal-grid") {
    ctx.fillStyle="#fff"; ctx.fillRect(0,0,w,h); ctx.strokeStyle="#E7E4DF"; ctx.lineWidth=2;
    for(let x=pad;x<w;x+=90){ctx.beginPath();ctx.moveTo(x,pad);ctx.lineTo(x,h-pad);ctx.stroke();}
    for(let y=pad;y<h;y+=90){ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(w-pad,y);ctx.stroke();}
    ctx.fillStyle=color;ctx.fillRect(pad,pad,14,14);ctx.fillStyle=ink;ctx.font="700 24px system-ui";
    ctx.fillText(brief.goal.toUpperCase(),pad+34,pad+14); wrap(title,pad,h*.29,w-pad*2,(wide?82:112)*titleScale,3,n=>`700 ${n}px Georgia`);
    ctx.fillStyle=color;ctx.fillRect(pad,h*.57,100,6);ctx.fillStyle=ink;
    wrap(message,pad,h*.61,w-pad*2,34*bodyScale,4,n=>`400 ${n}px system-ui`);
  } else if (id === "split-panel") {
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);const split=wide?w*.52:w*.48;
    ctx.fillStyle=color;ctx.fillRect(split,0,w-split,h);ctx.fillStyle=ink;ctx.font="700 24px system-ui";
    ctx.fillText(brief.goal.toUpperCase(),pad,pad+10);wrap(title,pad,h*.26,split-pad*1.5,(wide?72:100)*titleScale,4,n=>`700 ${n}px Georgia`);
    ctx.fillStyle="#fff";wrap(message,split+52,h*.3,w-split-104,(wide?34:42)*bodyScale,wide?4:6,n=>`500 ${n}px system-ui`);
  } else if (id === "event-poster") {
    ctx.fillStyle=ink;ctx.fillRect(0,0,w,h);ctx.fillStyle=color;ctx.beginPath();ctx.arc(w-80,80,wide?170:250,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#fff";ctx.font="700 25px system-ui";ctx.fillText(brief.goal.toUpperCase(),pad,pad);
    wrap(title,pad,h*.24,w-pad*2,(wide?88:132)*titleScale,4,n=>`800 ${n}px Georgia`);
    ctx.fillStyle="#E8E7EA";wrap(message,pad,h*.58,w-pad*2,36*bodyScale,4,n=>`400 ${n}px system-ui`);
  } else {
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);ctx.fillStyle=color;ctx.fillRect(0,0,18,h);
    ctx.font="700 25px system-ui";ctx.fillText(brief.goal.toUpperCase(),pad,pad+10);
    wrap(title,pad,pad+(wide?65:125),w-pad*2,(wide?84:128)*titleScale,3,n=>`700 ${n}px Georgia`);
    ctx.fillStyle=color;ctx.fillRect(pad,h*.53,96,8);ctx.fillStyle=ink;
    wrap(message,pad,h*.58,w-pad*2,(wide?32:40)*bodyScale,4,n=>`400 ${n}px system-ui`);
  }
  const footerInk = id==="bold-type"||id==="event-poster" ? "#fff" : ink;
  ctx.fillStyle=footerInk; const foot=h-pad;
  if(qr){ctx.fillStyle="#fff";ctx.fillRect(w-pad-264,foot-264,264,264);ctx.drawImage(qr,w-pad-252,foot-252,240,240);}
  if(brief.starts && id!=="quote-card" && id!=="event-poster"){ctx.font="400 27px system-ui";ctx.fillText(new Date(brief.starts+"T00:00:00").toLocaleDateString(undefined,{day:"numeric",month:"long",year:"numeric"}),pad,foot-46,600);}
  ctx.font="700 28px system-ui";ctx.fillText(by,pad,foot,600);
}

interface Props {
  format: Format;
  brief: Brief;
  by: string;
  text?: string;
  link?: string;
  download?: boolean;
  onSelectElement?: (layer: "title" | "message") => void;
}

export function Artwork({ format, brief, by, text = "", link, download, onSelectElement }: Props) {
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
      <canvas
        ref={ref}
        width={sizes[format][0]}
        height={sizes[format][1]}
        aria-label={`${brief.name} artwork`}
        role={onSelectElement ? "button" : undefined}
        tabIndex={onSelectElement ? 0 : undefined}
        onClick={(event) => {
          if (!onSelectElement) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - rect.left) / rect.width;
          const y = (event.clientY - rect.top) / rect.height;
          const template = brief.template_id ?? "editorial-stack";
          const layer = template === "split-panel"
            ? x < 0.48 ? "title" : "message"
            : template === "quote-card"
              ? y < 0.42 ? "message" : "title"
              : y < 0.56 ? "title" : "message";
          onSelectElement(layer);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelectElement?.("title");
          }
        }}
        className={`block h-auto w-full ${onSelectElement ? "cursor-crosshair" : ""}`}
      />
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
