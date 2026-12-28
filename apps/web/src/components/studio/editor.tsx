"use client";

import { PointerEvent as RPointerEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Circle, Copy, Download, Eye, EyeOff, ImagePlus, Layers, LayoutTemplate, Lock, Maximize2, MessageSquareQuote, Minus, Palette, PenLine, Plus, Redo2, Share2, Shapes, SlidersHorizontal, Square, Trash2, Undo2, Unlock } from "lucide-react";

import { downloadDesign, ExportOptions } from "@/components/studio/quote-art";
import { drawLayers, fonts, Kind, Layer, layer, loadImages, SHAPES } from "@/lib/editor";
import { applyPairing, applyPalette, categories, pairings, palettes, recommend, templates } from "@/lib/templates";
import { Design, Format, formats } from "@/lib/studio";

const names: Record<Kind, string> = { bg: "Background", quote: "Quote", author: "Name", brand: "Brand", stars: "Stars", text: "Text", rect: "Rectangle", ellipse: "Ellipse", image: "Image", pattern: "Pattern", shape: "Shape", chart: "Chart" };
const btn = "inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-[var(--foreground)] hover:bg-[var(--subtle)] disabled:opacity-30";
const field = "w-full rounded-md border border-[var(--border)] bg-white px-2 py-1.5 text-xs text-[var(--foreground)]";
const SNAP = 0.008;
const tabIcons: Record<string, typeof Layers> = { Quotes: MessageSquareQuote, Words: PenLine, Share: Share2, Templates: LayoutTemplate, Styles: Palette, Elements: Shapes, Layers };

function Thumb({ layers, design, brand, name, format, onPick }: { layers: Layer[]; design: Design; brand: string; name: string; format: Format; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [w, h] = formats[format].size;
  useEffect(() => {
    loadImages(layers).then(() => ref.current && drawLayers(ref.current, layers, design, brand));
  }, [layers, design, brand]);
  return (
    <button onClick={onPick} className="group text-left">
      <canvas ref={ref} width={200} height={Math.round((200 * h) / w)} className="mx-auto block h-auto max-h-44 w-auto max-w-full rounded-md border border-[var(--border)] group-hover:border-[var(--foreground)]" />
      <span className="text-[11px]">{name}</span>
    </button>
  );
}

export function Editor({ design, brand, title, onChange, onFormat, tabs, actions, ready }: {
  design: Design; brand: string; title: string;
  onChange: (layers: Layer[]) => void; onFormat: (f: Format) => void; tabs: Record<string, ReactNode>; actions: ReactNode; ready: boolean;
}) {
  const [layers, setLayers] = useState<Layer[]>(() => design.layers?.length ? design.layers : templates[0].build(palettes[0]));
  const [past, setPast] = useState<Layer[][]>([]);
  const [future, setFuture] = useState<Layer[][]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(true);
  const [showGuides, setShowGuides] = useState(false);
  const [exp, setExp] = useState<ExportOptions>({ scale: 1, type: "png" });
  const [clip, setClip] = useState<Partial<Layer> | null>(null);
  const [pal, setPal] = useState(palettes[0]);
  const [tab, setTab] = useState(Object.keys(tabs)[0]);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [pane, setPane] = useState<"add" | "canvas" | "edit">("canvas"); // small screens show one at a time
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [W, H] = formats[design.format].size;
  const current = layers.find((l) => l.id === selected);

  useEffect(() => { onChange(layers); }, [layers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    loadImages(layers).then(() => canvas.current && drawLayers(canvas.current, layers, design, brand));
  }, [layers, design, brand]);

  const snapshot = () => { setPast((p) => [...p.slice(-60), layers]); setFuture([]); };
  const commit = (next: Layer[]) => { snapshot(); setLayers(next); };
  const update = (patch: Partial<Layer>) => commit(layers.map((l) => (l.id === selected ? { ...l, ...patch } : l)));
  const add = (l: Layer) => { commit([...layers, l]); setSelected(l.id); };
  const undo = () => { if (!past.length) return; setFuture([layers, ...future]); setLayers(past[past.length - 1]); setPast(past.slice(0, -1)); };
  const redo = () => { if (!future.length) return; setPast([...past, layers]); setLayers(future[0]); setFuture(future.slice(1)); };
  const duplicate = () => current && current.kind !== "bg" && add({ ...current, id: layer("text").id, x: current.x + 0.02, y: current.y + 0.02 });
  const remove = () => { if (current && current.kind !== "bg" && current.kind !== "quote") { commit(layers.filter((l) => l.id !== selected)); setSelected(null); } };
  const move = (by: number) => {
    const i = layers.findIndex((l) => l.id === selected), j = i + by;
    if (i < 1 || j < 1 || j >= layers.length) return;
    const next = [...layers];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.target as HTMLElement).matches("input, textarea, select")) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && k === "y") { e.preventDefault(); redo(); }
      else if (mod && k === "d") { e.preventDefault(); duplicate(); }
      else if (k === "delete" || k === "backspace") remove();
      else if (k === "escape") { setSelected(null); }
      else if (k.startsWith("arrow") && current && !current.locked) {
        e.preventDefault();
        const s = e.shiftKey ? 10 : 1;
        update({ x: current.x + ((k === "arrowright" ? s : k === "arrowleft" ? -s : 0) / W), y: current.y + ((k === "arrowdown" ? s : k === "arrowup" ? -s : 0) / H) });
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function drag(e: RPointerEvent, l: Layer, resize = false) {
    e.stopPropagation();
    setSelected(l.id);
    if (l.locked) return;
    const box = stage.current!.getBoundingClientRect();
    let started = false;
    const onMove = (ev: PointerEvent) => {
      if (!started) { snapshot(); started = true; }
      let dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      let patch: Partial<Layer>;
      if (resize) {
        const a = (-l.rotate * Math.PI) / 180;
        [dx, dy] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
        patch = { w: Math.max(0.03, l.w + dx / box.width), h: Math.max(0.01, l.h + dy / box.height) };
      } else {
        let x = l.x + dx / box.width, y = l.y + dy / box.height;
        const g: { x?: number; y?: number } = {};
        if (Math.abs(x + l.w / 2 - 0.5) < (snap ? SNAP : 0)) { x = 0.5 - l.w / 2; g.x = 0.5; }
        else if (Math.abs(x - 0.09) < (snap ? SNAP : 0)) { x = 0.09; g.x = 0.09; }
        if (Math.abs(y + l.h / 2 - 0.5) < (snap ? SNAP : 0)) { y = 0.5 - l.h / 2; g.y = 0.5; }
        setGuides(g);
        patch = { x, y };
      }
      setLayers((all) => all.map((a) => (a.id === l.id ? { ...a, ...patch } : a)));
    };
    const up = () => { setGuides({}); window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", up);
  }

  function upload(file?: File, bg = false) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, (bg ? 1400 : 500) / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = img.width * s; c.height = img.height * s;
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      if (bg) commit([layers[0], layer("image", { src: c.toDataURL("image/jpeg", 0.82), fit: "cover", x: 0, y: 0, w: 1, h: 1 }), ...layers.slice(1)]);
      else add(layer("image", { src: c.toDataURL("image/png"), x: 0.72, y: 0.05, w: 0.2, h: 0.12 }));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  const slider = (name: string, key: "size" | "rotate" | "opacity" | "radius" | "spacing" | "lh" | "strokeW" | "sBlur" | "sY" | "bright" | "contrast" | "sat" | "blur", min: number, max: number, step = 1) => (
    <label className="block">{name} <span className="float-right">{current![key] ?? ({ lh: 1.25, sBlur: 48, sY: 18, angle: 45, bright: 1, contrast: 1, sat: 1 } as Record<string, number>)[key] ?? 0}</span>
      <input type="range" min={min} max={max} step={step} value={current![key] ?? ({ lh: 1.25, sBlur: 48, sY: 18, angle: 45, bright: 1, contrast: 1, sat: 1 } as Record<string, number>)[key] ?? 0} onChange={(e) => update({ [key]: Number(e.target.value) })} className="w-full" />
    </label>
  );
  const built = useMemo(() => templates.map((t) => ({ t, layers: t.build(pal) })), [pal]);
  const grid = (items: typeof built) => (
    <div className="grid grid-cols-2 gap-2">
      {items.map(({ t, layers: ls }) => <Thumb key={t.id} name={t.name} format={t.format ?? design.format} layers={ls} design={design} brand={brand} onPick={() => { commit(ls); setSelected(null); if (t.format && t.format !== design.format) onFormat(t.format); }} />)}
    </div>
  );
  const heading = "font-medium text-[var(--foreground)]";
  const pill = `${btn} border border-[var(--border)]`;
  const put = (l: Layer) => add({ ...l, color: l.role ? pal[l.role as keyof typeof pal] as string : l.color });
  const panel = (
    <div className="space-y-3">
      {tab === "Templates" && <>
        <p className={heading}>Recommended for this quote</p>
        {grid(recommend(design).map((id) => built.find((b) => b.t.id === id)!))}
        {categories.map((c) => <div key={c}><p className={`${heading} mb-2`}>{c}</p>{grid(built.filter((b) => b.t.category === c))}</div>)}
      </>}
      {tab === "Styles" && <>
        <p className={heading}>Colour themes</p>
        {palettes.map((p) => (
          <button key={p.name} aria-pressed={pal === p} className={`${pill} flex w-full items-center gap-2 aria-pressed:border-[var(--foreground)]`} onClick={() => { setPal(p); commit(applyPalette(layers, p)); }}>
            {[p.paper, p.deep, p.accent, p.pop].map((c) => <span key={c} style={{ background: c }} className="h-5 w-5 rounded-full border border-black/10" />)}<span className="ml-1">{p.name}</span>
          </button>
        ))}
        <p className={heading}>Font pairings</p>
        {pairings.map((f) => <button key={f.name} className={`${pill} block w-full text-left`} style={{ fontFamily: fonts[f.head] }} onClick={() => commit(applyPairing(layers, f.head, f.body))}>{f.name}<span className="ml-2 text-[var(--muted)]" style={{ fontFamily: fonts[f.body] }}>{f.head} + {f.body}</span></button>)}
      </>}
      {tab === "Elements" && <>
        <p className={heading}>Text</p>
        <div className="grid grid-cols-2 gap-1">
          <button className={pill} onClick={() => put(layer("text", { text: "Heading", role: "ink", font: "Serif", bold: true, size: 72, x: 0.09, y: 0.1, w: 0.82, h: 0.1 }))}>Heading</button>
          <button className={pill} onClick={() => put(layer("text", { text: "Caption", role: "ink", size: 32, x: 0.09, y: 0.9, w: 0.82, h: 0.05 }))}>Caption</button>
          <button className={pill} onClick={() => { const y = 0.05; commit([...layers, layer("rect", { role: "accent", color: pal.accent, x: 0.09, y, w: 0.34, h: 0.06, radius: 60 }), layer("text", { text: "Customer review", role: "paper", color: pal.paper, x: 0.09, y: y + 0.012, w: 0.34, h: 0.035, size: 28, bold: true, align: "center" })]); }}>Badge</button>
        </div>
        <p className={heading}>Shapes</p>
        <div className="grid grid-cols-2 gap-1">
          <button className={pill} onClick={() => put(layer("rect", { role: "accent", h: 0.2, radius: 24 }))}><Square size={14} /> Box</button>
          <button className={pill} onClick={() => put(layer("ellipse", { role: "accent", w: 0.3, h: 0.3 }))}><Circle size={14} /> Circle</button>
          <button className={pill} onClick={() => put(layer("rect", { role: "accent", x: 0.09, y: 0.5, w: 0.2, h: 0.006 }))}>Line</button>
          <label className={`${pill} cursor-pointer`}><ImagePlus size={14} /> Logo<input type="file" accept="image/*" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} /></label>
        </div>
        <p className={heading}>Shapes and icons</p>
        <div className="grid grid-cols-5 gap-1">
          {Object.entries(SHAPES).map(([k, d]) => <button key={k} title={k} aria-label={k} className={`${pill} !p-1.5`} onClick={() => put(layer("shape", { shape: k, role: "accent", w: 0.2, h: 0.2 * (W / H) }))}><svg viewBox="0 0 100 100" className="h-6 w-6"><path d={d} fill="currentColor" /></svg></button>)}
        </div>
        <p className={heading}>Charts and data</p>
        <div className="grid grid-cols-3 gap-1">
          <button className={pill} onClick={() => put(layer("chart", { chart: "bar", role: "accent", color2: pal.ink, text: "Nairobi: 72\nMombasa: 54\nKisumu: 41", x: 0.09, y: 0.3, w: 0.82, h: 0.25 }))}>Bars</button>
          <button className={pill} onClick={() => put(layer("chart", { chart: "donut", role: "accent", color2: pal.ink, text: "Online: 55\nStore: 30\nOther: 15", x: 0.3, y: 0.3, w: 0.4, h: 0.4 * (W / H) }))}>Donut</button>
          <button className={pill} onClick={() => put(layer("chart", { chart: "progress", role: "accent", color2: pal.ink, text: "Goal reached: 78", x: 0.09, y: 0.3, w: 0.82, h: 0.12 }))}>Progress</button>
        </div>
        <p className={heading}>Photos</p>
        <label className={`${pill} block cursor-pointer text-center`}>Background photo<input type="file" accept="image/*" className="sr-only" onChange={(e) => upload(e.target.files?.[0], true)} /></label>
        <p className={heading}>Background texture</p>
        <div className="grid grid-cols-3 gap-1">
          {(["dots", "grid", "lines"] as const).map((k) => <button key={k} className={`${pill} capitalize`} onClick={() => commit([layers[0], layer("pattern", { pattern: k, role: "ink", color: pal.ink, opacity: 0.1, x: 0, y: 0, w: 1, h: 1, locked: true }), ...layers.slice(1)])}>{k}</button>)}
        </div>
      </>}
      {tab === "Layers" && <ul>
            {[...layers].reverse().map((l) => (
              <li key={l.id} className={`flex items-center rounded-md ${l.id === selected ? "bg-[var(--subtle)]" : ""}`}>
                <button className="flex-1 truncate px-2 py-1.5 text-left" onClick={() => setSelected(l.id)}>{l.kind === "text" ? l.text : names[l.kind]}</button>
                <button className={btn} aria-label="Show or hide" disabled={l.kind === "quote"} onClick={() => commit(layers.map((a) => a.id === l.id ? { ...a, hidden: !a.hidden } : a))}>{l.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                <button className={btn} aria-label="Lock or unlock" onClick={() => commit(layers.map((a) => a.id === l.id ? { ...a, locked: !a.locked } : a))}>{l.locked ? <Lock size={13} /> : <Unlock size={13} />}</button>
              </li>
            ))}
          </ul>}
    </div>
  );
  const bgL = layers.find((l) => l.kind === "bg");
  const setBg = (patch: Partial<Layer>) => commit(layers.map((l) => (l.kind === "bg" ? { ...l, ...patch } : l)));
  const arrange = (to: "front" | "back") => {
    const i = layers.findIndex((l) => l.id === selected);
    if (i < 1) return;
    const rest = layers.filter((l) => l.id !== selected);
    commit(to === "front" ? [...rest, layers[i]] : [rest[0], layers[i], ...rest.slice(1)]);
  };
  const STYLE = ["color", "color2", "font", "bold", "italic", "upper", "spacing", "lh", "size", "opacity", "shadow", "sColor", "sBlur", "sY", "stroke", "strokeW", "radius", "blend", "angle", "align", "valign"] as const;
  const copyStyle = () => current && setClip(Object.fromEntries(STYLE.filter((k) => current[k] !== undefined).map((k) => [k, current[k]])));
  const num = (label: string, value: number, on: (v: number) => void, step = 1) => (
    <label className="flex items-center justify-between gap-2">{label}
      <input type="number" step={step} value={Math.round(value * 100) / 100} onChange={(e) => on(Number(e.target.value))} className={`${field} !w-20`} />
    </label>
  );
  const colour = (label: string, value: string, on: (c: string) => void) => <label className="flex items-center justify-between">{label}<input type="color" value={value} onChange={(e) => on(e.target.value)} /></label>;
  const flag = (label: string, on: boolean, set: () => void) => <button key={label} aria-pressed={on} onClick={set} className={`${btn} border border-[var(--border)] aria-pressed:bg-[var(--subtle)] aria-pressed:text-[var(--foreground)]`}>{label}</button>;
  const sec = "space-y-2 border-t border-[var(--border)] pt-3";
  const sh = "font-medium text-[var(--foreground)]";
  const isText = current && ["quote", "author", "brand", "text"].includes(current.kind);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--subtle)] text-[var(--foreground)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2">
        <div className="mr-auto flex flex-wrap items-center gap-2">{actions}</div>
        <button className={btn} onClick={undo} disabled={!past.length} aria-label="Undo"><Undo2 size={15} /></button>
        <button className={btn} onClick={redo} disabled={!future.length} aria-label="Redo"><Redo2 size={15} /></button>
        <select aria-label="Canvas size" className={`${field} !w-auto`} value={design.format} onChange={(e) => onFormat(e.target.value as Format)}>
          {(Object.keys(formats) as Format[]).map((f) => <option key={f} value={f}>{formats[f].label}</option>)}
        </select>
        <select aria-label="Export scale" className={`${field} !w-auto`} value={exp.scale} onChange={(e) => setExp({ ...exp, scale: Number(e.target.value) })}><option value={1}>1x</option><option value={2}>2x</option></select>
        <select aria-label="Export format" className={`${field} !w-auto`} value={exp.type} onChange={(e) => setExp({ ...exp, type: e.target.value as ExportOptions["type"] })}><option value="png">PNG</option><option value="jpeg">JPG</option></select>
        <button disabled={!ready} className={`${btn} !bg-[var(--foreground)] px-4 !text-white hover:!bg-[#000000]`} onClick={() => downloadDesign({ ...design, layers }, brand, title, exp)}><Download size={14} /> Export {exp.type === "png" ? "PNG" : "JPG"}</button>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Studio panels" className={`w-[72px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-white p-1.5 lg:flex ${pane === "add" ? "flex" : "hidden"}`}>
          {[...Object.keys(tabs), "Templates", "Styles", "Elements", "Layers"].map((t) => {
            const Icon = tabIcons[t] ?? Shapes;
            return <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className="flex flex-col items-center gap-1 rounded-md py-2.5 text-[11px] text-muted hover:bg-subtle aria-pressed:bg-blue-50 aria-pressed:font-semibold aria-pressed:text-blue-700"><Icon size={18} />{t}</button>;
          })}
        </nav>
        <aside aria-label={tab} className={`min-w-0 flex-1 space-y-3 overflow-y-auto border-r border-line bg-white p-3 text-xs lg:block lg:w-72 lg:flex-none ${pane === "add" ? "block" : "hidden"}`}>
          <h2 className="text-sm font-semibold text-foreground">{tab}</h2>
          {tabs[tab] ?? panel}
        </aside>

        <main className={`relative min-h-0 min-w-0 flex-1 flex-col bg-[#eceef2] lg:flex ${pane === "canvas" ? "flex" : "hidden"}`}>
          <div className="flex min-h-0 flex-1 overflow-auto p-4 md:p-8" onPointerDown={() => setSelected(null)}>
          <div ref={stage} className="relative m-auto shrink-0 touch-none shadow-xl" style={{ width: `calc(min(100%, ${(70 * W) / H}vh) * ${zoom})`, aspectRatio: `${W} / ${H}` }}>
            <canvas ref={canvas} width={W} height={H} className="h-full w-full" />
            {layers.filter((l) => l.kind !== "bg" && !l.hidden).map((l) => (
              <div key={l.id} onPointerDown={(e) => drag(e, l)} className={`absolute cursor-move border ${l.id === selected ? "border-[var(--foreground)]" : "border-transparent hover:border-[var(--foreground)]/40"}`}
                style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, width: `${l.w * 100}%`, height: `${l.h * 100}%`, transform: `rotate(${l.rotate}deg)` }}>
                {l.id === selected && !l.locked && <span onPointerDown={(e) => drag(e, l, true)} className="absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-[var(--foreground)]" />}
              </div>
            ))}
            {showGuides && <div className="pointer-events-none absolute inset-0"><div className="absolute inset-[9%] border border-dashed border-pink-400/70" /><div className="absolute inset-y-0 left-1/2 w-px bg-pink-400/40" /><div className="absolute inset-x-0 top-1/2 h-px bg-pink-400/40" /></div>}
            {guides.x !== undefined && <div className="pointer-events-none absolute inset-y-0 w-px bg-pink-500" style={{ left: `${guides.x * 100}%` }} />}
            {guides.y !== undefined && <div className="pointer-events-none absolute inset-x-0 h-px bg-pink-500" style={{ top: `${guides.y * 100}%` }} />}
          </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 border-t border-line bg-white px-2 py-1.5">
            {current && current.kind !== "bg" && <>
              <span className="mr-1 text-xs font-semibold">{names[current.kind]}</span>
              <button type="button" className={btn} disabled={current.kind === "quote"} onClick={duplicate}><Copy size={14} />Duplicate</button>
              <button type="button" className={btn} onClick={() => update({ locked: !current.locked })}>{current.locked ? <Unlock size={14} /> : <Lock size={14} />}{current.locked ? "Unlock" : "Lock"}</button>
              <button type="button" className={`${btn} !text-red-700`} disabled={current.kind === "quote"} onClick={remove}><Trash2 size={14} />Delete</button>
              <span className="mx-2 h-4 w-px bg-line" />
            </>}
            <button type="button" className={btn} aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}><Minus size={14} /></button>
            <span className="w-11 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
            <button type="button" className={btn} aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(Math.min(2, zoom + 0.25))}><Plus size={14} /></button>
            <button type="button" className={btn} onClick={() => setZoom(1)}><Maximize2 size={13} />Fit</button>
          </div>
        </main>

        <aside aria-label="Properties" className={`min-w-0 flex-1 space-y-3 overflow-y-auto border-l border-line bg-white p-3 text-xs lg:block lg:w-64 lg:flex-none ${pane === "edit" ? "block" : "hidden"}`}>
          {(!current || current.kind === "bg") && bgL && <>
            <p className={sh}>Canvas</p>
            {colour("Background", bgL.color, (c) => setBg({ color: c, role: undefined }))}
            <div className="flex items-center justify-between">
              <span>Gradient</span>
              <span><input type="color" aria-label="Gradient colour" value={bgL.color2 ?? bgL.color} onChange={(e) => setBg({ color2: e.target.value, role2: undefined })} /> <button className={btn} onClick={() => setBg({ color2: undefined })}>Off</button></span>
            </div>
            {bgL.color2 && num("Angle", bgL.angle ?? 45, (v) => setBg({ angle: v }))}
            <div className={sec}>
              <p className={sh}>View</p>
              <div className="flex gap-1">{flag("Guides", showGuides, () => setShowGuides(!showGuides))}{flag("Snapping", snap, () => setSnap(!snap))}</div>
              <p className="text-[var(--muted)]">Arrows nudge, Shift+arrows move 10px, Ctrl+D duplicates, Ctrl+Z undoes. Export size and format are at the top.</p>
            </div>
          </>}
          {current && current.kind !== "bg" && <>
            <p className="text-sm font-medium text-[var(--foreground)]">{names[current.kind]}</p>
            {(current.kind === "text" || current.kind === "chart") && <textarea aria-label="Text" className={field} rows={3} value={current.text} onChange={(e) => update({ text: e.target.value })} />}
            {current.kind === "quote" && <p className="text-[var(--muted)]">Edit the words in the Words tab, where they are checked against the customer’s response.</p>}

            {current.kind === "chart" && <div className={sec}>
              <select aria-label="Chart type" className={field} value={current.chart} onChange={(e) => update({ chart: e.target.value as Layer["chart"] })}><option value="bar">Bar chart</option><option value="donut">Donut</option><option value="progress">Progress bar</option></select>
              <p className="text-[var(--muted)]">One row per line, like “Label: 40”. The progress bar uses the first row (0 to 100).</p>
              {colour("Text colour", current.color2 ?? "#202923", (c) => update({ color2: c }))}
            </div>}
            {current.kind === "shape" && <select aria-label="Shape" className={field} value={current.shape} onChange={(e) => update({ shape: e.target.value })}>{Object.keys(SHAPES).map((k) => <option key={k}>{k}</option>)}</select>}
            {current.kind === "image" && <div className={sec}>
              <p className={sh}>Photo</p>
              <select aria-label="Fit" className={field} value={current.fit ?? "contain"} onChange={(e) => update({ fit: e.target.value as Layer["fit"] })}><option value="contain">Fit inside</option><option value="cover">Fill and crop</option></select>
              {slider("Brightness", "bright", 0.4, 1.6, 0.05)}{slider("Contrast", "contrast", 0.4, 1.6, 0.05)}{slider("Saturation", "sat", 0, 2, 0.05)}{slider("Blur", "blur", 0, 30)}{slider("Corner radius", "radius", 0, 300)}
              {flag("Black and white", !!current.gray, () => update({ gray: !current.gray }))}
            </div>}
            <div className={sec}>
              <p className={sh}>Position</p>
              <div className="grid grid-cols-2 gap-2">
                {num("X", current.x * W, (v) => update({ x: v / W }))}{num("Y", current.y * H, (v) => update({ y: v / H }))}
                {num("W", current.w * W, (v) => update({ w: Math.max(10, v) / W }))}{num("H", current.h * H, (v) => update({ h: Math.max(4, v) / H }))}
              </div>
              {num("Rotate", current.rotate, (v) => update({ rotate: v }))}
              <div className="grid grid-cols-3 gap-1">
                <button className={pill} onClick={() => update({ x: 0 })}>Left</button><button className={pill} onClick={() => update({ x: (1 - current.w) / 2 })}>Centre</button><button className={pill} onClick={() => update({ x: 1 - current.w })}>Right</button>
                <button className={pill} onClick={() => update({ y: 0 })}>Top</button><button className={pill} onClick={() => update({ y: (1 - current.h) / 2 })}>Middle</button><button className={pill} onClick={() => update({ y: 1 - current.h })}>Bottom</button>
              </div>
              <button className={`${pill} w-full`} onClick={() => update({ x: 0, y: 0, w: 1, h: 1 })}>Fill canvas</button>
            </div>

            {isText && <div className={sec}>
              <p className={sh}>Text</p>
              <select aria-label="Font" className={field} value={current.font} onChange={(e) => update({ font: e.target.value as Layer["font"] })}>{Object.keys(fonts).map((f) => <option key={f}>{f}</option>)}</select>
              {slider("Max size", "size", 12, 200)}{slider("Letter spacing", "spacing", -5, 30)}{slider("Line height", "lh", 0.9, 2, 0.05)}
              <div className="flex flex-wrap gap-1">
                {flag("B", !!current.bold, () => update({ bold: !current.bold }))}{flag("I", !!current.italic, () => update({ italic: !current.italic }))}{flag("AA", !!current.upper, () => update({ upper: !current.upper }))}
                {(["left", "center", "right"] as const).map((a) => flag(a, current.align === a, () => update({ align: a })))}
                {(["top", "middle", "bottom"] as const).map((v) => flag(v, (current.valign ?? "top") === v, () => update({ valign: v })))}
              </div>
            </div>}

            <div className={sec}>
              <p className={sh}>Fill</p>
              {current.kind !== "image" && colour("Colour", current.color, (c) => update({ color: c, role: undefined }))}
              {(current.kind === "rect" || current.kind === "ellipse") && <>
                <div className="flex items-center justify-between"><span>Gradient</span><span><input type="color" aria-label="Gradient colour" value={current.color2 ?? current.color} onChange={(e) => update({ color2: e.target.value, role2: undefined })} /> <button className={btn} onClick={() => update({ color2: undefined })}>Off</button></span></div>
                {current.color2 && num("Angle", current.angle ?? 45, (v) => update({ angle: v }))}
              </>}
              {current.kind === "rect" && slider("Corner radius", "radius", 0, 300)}
              {slider("Opacity", "opacity", 0.05, 1, 0.05)}
              <select aria-label="Blend mode" className={field} value={current.blend ?? "source-over"} onChange={(e) => update({ blend: e.target.value })}>
                {[["source-over", "Normal"], ["multiply", "Multiply"], ["screen", "Screen"], ["overlay", "Overlay"], ["soft-light", "Soft light"], ["difference", "Difference"]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            </div>

            {current.kind !== "image" && <div className={sec}>
              <p className={sh}>Outline</p>
              <div className="flex items-center justify-between"><input type="color" aria-label="Outline colour" value={current.stroke ?? "#000000"} onChange={(e) => update({ stroke: e.target.value })} /> <button className={btn} onClick={() => update({ stroke: undefined, strokeW: 0 })}>None</button></div>
              {current.stroke && slider("Width", "strokeW", 1, 30)}
            </div>}

            <div className={sec}>
              <p className={sh}>Shadow</p>
              {flag(current.shadow ? "On" : "Off", !!current.shadow, () => update({ shadow: !current.shadow }))}
              {current.shadow && <>{colour("Colour", current.sColor?.startsWith("#") ? current.sColor : "#000000", (c) => update({ sColor: c }))}{slider("Blur", "sBlur", 0, 120)}{slider("Offset", "sY", -60, 60)}</>}
            </div>

            <div className={sec}>
              <p className={sh}>Arrange</p>
              <div className="grid grid-cols-2 gap-1">
                <button className={pill} onClick={() => arrange("front")}>To front</button><button className={pill} onClick={() => arrange("back")}>To back</button>
                <button className={pill} onClick={() => move(1)}>Forward</button><button className={pill} onClick={() => move(-1)}>Backward</button>
                <button className={pill} onClick={copyStyle}>Copy style</button><button className={pill} disabled={!clip} onClick={() => clip && update(clip)}>Paste style</button>
                <button className={pill} disabled={current.kind === "quote"} onClick={duplicate}>Duplicate</button><button className={`${pill} text-red-700`} disabled={current.kind === "quote"} onClick={remove}>Delete</button>
              </div>
            </div>
          </>}
        </aside>
      </div>
      <nav aria-label="Editor view" className="grid grid-cols-3 border-t border-line bg-white lg:hidden">
        {([["add", "Add", Shapes], ["canvas", "Canvas", LayoutTemplate], ["edit", "Edit", SlidersHorizontal]] as const).map(([key, name, Icon]) => (
          <button key={key} type="button" aria-pressed={pane === key} onClick={() => setPane(key)} className="flex flex-col items-center gap-0.5 py-2 text-xs text-muted aria-pressed:font-semibold aria-pressed:text-foreground"><Icon size={17} />{name}</button>
        ))}
      </nav>
    </div>
  );
}
