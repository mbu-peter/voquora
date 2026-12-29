"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Maximize2, Monitor, PanelRightClose, Smartphone, X } from "lucide-react";

import PublicFeedbackForm from "@/app/f/[token]/public-form";
import { PublicForm } from "@/lib/forms";

const tab =
  "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white/60 transition hover:text-white aria-pressed:bg-white aria-pressed:text-[#17201b]";

export function Stage({ form, full, onFull, onHide }: { form: PublicForm; full: boolean; onFull: (full: boolean) => void; onHide?: () => void }) {
  const [phone, setPhone] = useState(true);
  const [done, setDone] = useState(false);
  const color = form.branding?.color ?? "#29483d";

  return (
    <div className={`flex h-full flex-col bg-[#141a17] p-4 ${full ? "" : "rounded-3xl"}`}>
      <div className="mb-4 flex flex-wrap items-center gap-1">
        <button type="button" aria-pressed={phone} onClick={() => setPhone(true)} className={tab}><Smartphone size={13} /> Phone</button>
        <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)} className={tab}><Monitor size={13} /> Desktop</button>
        <button type="button" aria-pressed={done} onClick={() => setDone(!done)} className={tab}>Thank-you screen</button>
        {onHide && <button type="button" onClick={onHide} className={`${tab} ml-auto`}><PanelRightClose size={14} /> Hide</button>}
        <button type="button" aria-label={full ? "Close preview" : "Full screen preview"} onClick={() => onFull(!full)} className={`${tab} ${onHide ? "" : "ml-auto"}`}>
          {full ? <X size={16} /> : <Maximize2 size={14} />}
        </button>
      </div>

      <div
        className={`mx-auto flex min-h-0 w-full flex-1 flex-col overflow-hidden shadow-2xl transition-all duration-500 ${phone ? "max-w-[360px] rounded-[44px] border-[10px] border-black" : "max-w-[900px] rounded-xl border border-white/10"}`}
      >
        {phone ? (
          <div className="flex justify-center bg-white py-2"><span className="h-5 w-24 rounded-full bg-black" /></div>
        ) : (
          <div className="flex items-center gap-1.5 bg-[#e9eae5] px-3 py-2">
            {["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} style={{ background: c }} className="h-2.5 w-2.5 rounded-full" />)}
            <span className="mx-auto flex items-center gap-1 rounded-md bg-white px-10 py-1 text-[11px] text-[#676d67]"><Lock size={10} /> Your feedback link</span>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-4" style={{ background: `color-mix(in srgb, ${color} 7%, #faf9f6)` }}>
          <div className="mx-auto max-w-xl">
            <PublicFeedbackForm preview={form} showDone={done} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function FormPreview({ form, full, onFull, docked, onHide }: { form: PublicForm; full: boolean; onFull: (full: boolean) => void; docked: boolean; onHide: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (full) ref.current?.showModal();
    else ref.current?.close();
  }, [full]);

  return (
    <>
      <aside aria-label="Live preview" className={`hidden h-[calc(100vh-2rem)] min-w-0 xl:sticky xl:top-4 ${docked ? "xl:block" : ""}`}>
        {!full && docked && <Stage form={form} full={false} onFull={onFull} onHide={onHide} />}
      </aside>
      <dialog ref={ref} onClose={() => onFull(false)} className="m-0 h-dvh max-h-none w-screen max-w-none p-0">
        {full && <Stage form={form} full onFull={onFull} />}
      </dialog>
    </>
  );
}
