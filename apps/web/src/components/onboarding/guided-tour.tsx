"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CircleHelp, X } from "lucide-react";

export interface TourStep {
  target: string;
  title: string;
  body: string;
}

export function GuidedTour({ id, label = "Show me around", steps, onStart }: { id: string; label?: string; steps: TourStep[]; onStart?: () => void }) {
  const [step, setStep] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const measure = useCallback(() => {
    if (step === null) return;
    const element = document.querySelector<HTMLElement>(`[data-tour="${steps[step]?.target}"]`);
    if (!element) {
      setRect(null);
      return;
    }
    setRect(element.getBoundingClientRect());
  }, [step, steps]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tour") !== id) return;
    const start = Number(params.get("step") ?? 0);
    setStep(Number.isInteger(start) && start >= 0 && start < steps.length ? start : 0);
    params.delete("tour");
    params.delete("step");
    const query = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }, [id, steps.length]);

  useEffect(() => {
    if (step === null) return;
    const element = document.querySelector<HTMLElement>(`[data-tour="${steps[step]?.target}"]`);
    element?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, step, steps]);

  useEffect(() => {
    if (step === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setStep(null);
      if (event.key === "ArrowRight") setStep((value) => value === null ? null : Math.min(value + 1, steps.length - 1));
      if (event.key === "ArrowLeft") setStep((value) => value === null ? null : Math.max(0, value - 1));
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, steps.length]);

  const close = () => setStep(null);
  const cardWidth = 340;
  const cardHeight = 205;
  const left = rect ? Math.max(16, Math.min(rect.left, window.innerWidth - cardWidth - 16)) : Math.max(16, (typeof window === "undefined" ? 360 : window.innerWidth - cardWidth) / 2);
  const below = rect ? rect.bottom + cardHeight + 20 < window.innerHeight : true;
  const top = rect ? (below ? rect.bottom + 14 : Math.max(16, rect.top - cardHeight - 14)) : 120;

  return (
    <>
      <button type="button" onClick={() => { onStart?.(); setStep(0); }} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium text-foreground hover:border-foreground"><CircleHelp size={14} />{label}</button>
      {step !== null && steps[step] && (
        <div className="fixed inset-0 z-[100]" role="presentation">
          {!rect && <div className="absolute inset-0 bg-[#101713]/55" aria-hidden="true" />}
          {rect && <div aria-hidden="true" className="pointer-events-none fixed rounded-xl ring-2 ring-white transition-all duration-200" style={{ left: rect.left - 5, top: rect.top - 5, width: rect.width + 10, height: rect.height + 10, boxShadow: "0 0 0 9999px rgba(13, 19, 16, .56)" }} />}
          <section role="dialog" aria-modal="true" aria-label="Guided walkthrough" className="fixed z-[101] w-[min(340px,calc(100vw-32px))] rounded-xl border border-line bg-white p-5 text-foreground shadow-2xl" style={{ left, top }}>
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#edf3ef] text-[#29483d] text-xs font-semibold">{step + 1}</span>
              <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold tracking-wider text-muted uppercase">Walkthrough · {step + 1} of {steps.length}</p><h2 className="mt-1 text-sm font-semibold">{steps[step].title}</h2><p className="mt-2 text-xs leading-5 text-muted">{steps[step].body}</p></div>
              <button type="button" aria-label="Close walkthrough" onClick={close} className="rounded p-1 text-muted hover:bg-subtle hover:text-foreground"><X size={15} /></button>
            </div>
            <div className="mt-5 flex items-center gap-1.5">
              {steps.map((item, index) => <span key={`${item.target}-${index}`} className={`h-1.5 flex-1 rounded-full ${index <= step ? "bg-[#29483d]" : "bg-line"}`} />)}
              <div className="ml-auto flex gap-2 pl-2">
                {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs font-medium"><ArrowLeft size={13} />Back</button>}
                <button type="button" onClick={() => step + 1 < steps.length ? setStep(step + 1) : close()} className="inline-flex items-center gap-1 rounded-lg bg-foreground px-3.5 py-2 text-xs font-semibold text-white">{step + 1 < steps.length ? <>Next<ArrowRight size={13} /></> : "Done"}</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
