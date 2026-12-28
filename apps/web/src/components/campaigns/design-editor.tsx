"use client";

import { AlignCenter, AlignLeft, AlignRight, Type, TextCursorInput } from "lucide-react";
import type { Brief } from "@/lib/campaigns";

type Layer = "title" | "message";

const control = "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2.5 text-[12px] text-[var(--foreground)] outline-none transition focus:border-[var(--muted)] focus:ring-4 focus:ring-[var(--muted)]/10";
const button = "flex h-9 w-9 items-center justify-center rounded-lg border transition";

export function DesignEditor({
  brief,
  onChange,
  activeLayer,
  onLayerChange,
}: {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
  activeLayer: Layer;
  onLayerChange: (layer: Layer) => void;
}) {
  const title = activeLayer === "title";
  const currentText = title ? (brief.headline || brief.name) : brief.message;
  const scale = title ? (brief.title_scale ?? 1) : (brief.body_scale ?? 1);
  const alignment = brief.text_align ?? "left";

  function updateScale(value: number) {
    onChange(title ? { title_scale: value } : { body_scale: value });
  }

  return (
    <section className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--subtle)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--subtle)] text-[var(--muted)]"><Type size={15} /></span>
          <div>
            <h3 className="text-[12px] font-bold text-[var(--foreground)]">Design editor</h3>
            <p className="text-[10px] text-[var(--muted)]">Edit the selected artwork element</p>
          </div>
        </div>
      </div>
      <div className="space-y-4 p-4">
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]">Select element</p>
          <div className="grid grid-cols-2 gap-2">
            {(["title", "message"] as Layer[]).map((item) => (
              <button key={item} type="button" onClick={() => onLayerChange(item)} className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-[11px] font-semibold capitalize transition ${activeLayer === item ? "border-[var(--muted)] bg-[var(--subtle)] text-[var(--muted)]" : "border-[var(--border)] bg-white text-[var(--muted)] hover:border-[var(--border)]"}`}>
                {item === "title" ? <Type size={14} /> : <TextCursorInput size={14} />}
                {item === "title" ? "Headline" : "Message"}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[10px] font-semibold text-[var(--foreground)]">{title ? "Creative headline" : "Message text"}</span>
          <textarea rows={3} value={currentText} onChange={(event) => onChange(title ? { headline: event.target.value } : { message: event.target.value })} className={control + " resize-y"} placeholder={title ? "Your creative headline" : "Write your campaign message"} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1.5 block text-[10px] font-semibold text-[var(--foreground)]">Typeface</span>
            <select value={brief.font_family ?? "system-ui"} onChange={(event) => onChange({ font_family: event.target.value as Brief["font_family"] })} className={control}>
              <option value="system-ui">Modern sans</option>
              <option value="Georgia">Classic serif</option>
              <option value="Arial">Clean Arial</option>
            </select>
          </label>
          <div>
            <span className="mb-1.5 block text-[10px] font-semibold text-[var(--foreground)]">Text alignment</span>
            <div className="flex gap-1">
              {(["left", "center", "right"] as const).map((value) => {
                const Icon = value === "left" ? AlignLeft : value === "center" ? AlignCenter : AlignRight;
                return <button key={value} type="button" aria-label={`Align ${value}`} aria-pressed={alignment === value} onClick={() => onChange({ text_align: value })} className={`${button} ${alignment === value ? "border-[var(--muted)] bg-[var(--subtle)] text-[var(--muted)]" : "border-[var(--border)] bg-white text-[var(--muted)]"}`}><Icon size={15} /></button>;
              })}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(["x", "y"] as const).map((axis) => {
            const key = title
              ? axis === "x" ? "title_offset_x" : "title_offset_y"
              : axis === "x" ? "body_offset_x" : "body_offset_y";
            const value = brief[key] ?? 0;
            return (
              <label key={axis} className="block">
                <span className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[var(--foreground)]">
                  <span>{axis === "x" ? "Horizontal position" : "Vertical position"}</span>
                  <span className="tabular-nums text-[var(--muted)]">{value}px</span>
                </span>
                <input type="range" min="-120" max="120" step="4" value={value} onChange={(event) => onChange({ [key]: Number(event.target.value) })} className="w-full accent-[var(--muted)]" />
              </label>
            );
          })}
        </div>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-white px-3 py-2.5">
          <span className="text-[10px] font-semibold text-[var(--foreground)]">Accent colour</span>
          <input type="color" value={brief.color || "#5145CD"} onChange={(event) => onChange({ color: event.target.value })} className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent p-0" />
        </label>
        <label className="block">
          <span className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[var(--foreground)]">
            <span>{title ? "Headline size" : "Message size"}</span>
            <span className="tabular-nums text-[var(--muted)]">{Math.round(scale * 100)}%</span>
          </span>
          <input type="range" min="0.7" max="1.35" step="0.05" value={scale} onChange={(event) => updateScale(Number(event.target.value))} className="w-full accent-[var(--muted)]" />
          <span className="mt-1 flex justify-between text-[9px] text-[var(--muted)]"><span>Smaller</span><span>Larger</span></span>
        </label>
      </div>
    </section>
  );
}
