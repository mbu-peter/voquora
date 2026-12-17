"use client";

import { useEffect, useRef, useState } from "react";
import { Inbox, Search, X } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Form, listForms } from "@/lib/forms";
import { deleteResponse, downloadResponses, FeedbackResponse, listResponses, ResponsePage } from "@/lib/responses";

const PAGE = 20;
const input =
  "rounded-lg border border-[#d9dbd3] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/15";
const button =
  "rounded-lg border border-[#d9dbd3] bg-white px-4 py-2 text-xs font-medium text-[#4f5751] hover:bg-[#faf9f6] disabled:opacity-40";

const date = (value: string) =>
  new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const text = (value: string | string[]) => (Array.isArray(value) ? value.join(", ") : value);

function Consent({ publish }: { publish: boolean }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${publish ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>
      {publish ? "Can be quoted" : "Internal only"}
    </span>
  );
}

function Detail({ item, onClose, onDelete }: { item: FeedbackResponse; onClose: () => void; onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState("");
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="mt-0 mr-0 mb-0 ml-auto h-dvh max-h-none w-full max-w-lg bg-white p-0 shadow-2xl backdrop:bg-black/30"
    >
      <div className="min-h-full p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-serif text-2xl break-words text-[#202923]">{item.name || "Anonymous"}</h2>
            {item.email && <p className="text-sm break-all text-[#676d67]">{item.email}</p>}
            <p className="mt-1 text-xs text-[#8a8f89]">{item.form_title} · {date(item.submitted_at)}</p>
          </div>
          <button onClick={() => ref.current?.close()} aria-label="Close" className="rounded-md p-2 hover:bg-[#f1f3ef]">
            <X size={18} />
          </button>
        </div>
        <div className="mt-3">
          <Consent publish={item.consent_publish} />
        </div>

        <dl className="mt-6 space-y-5 border-t border-[#e5e6df] pt-6">
          {item.answers.map((a, i) => (
            <div key={i}>
              {a.section && a.section !== item.answers[i - 1]?.section && (
                <p className="mb-3 font-serif text-lg text-[#29483d]">{a.section}</p>
              )}
              <dt className="text-xs font-medium text-[#8a8f89]">{a.question}</dt>
              <dd className="mt-1 text-sm leading-6 break-words whitespace-pre-wrap text-[#2b332d]">
                {a.type === "rating" ? `${a.answer} out of ${a.scale ?? 5}` : text(a.answer)}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-8 border-t border-[#e5e6df] pt-4">
          {failure && <p role="alert" className="mb-2 text-sm text-red-700">{failure}</p>}
          <button
            onClick={() => (confirming ? onDelete().catch((e) => setFailure(e.message)) : setConfirming(true))}
            className={`rounded-lg px-3 py-2 text-xs font-medium ${confirming ? "bg-red-700 text-white" : "text-red-700 hover:bg-red-50"}`}
          >
            {confirming ? "Confirm permanent delete" : "Delete response"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Responses() {
  const [forms, setForms] = useState<Form[]>([]);
  const [filters, setFilters] = useState(() => ({ q: typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("q") ?? ""), form_id: "", consent: "all" }));
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<ResponsePage | null>(null);
  const [selected, setSelected] = useState<FeedbackResponse | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    listForms().then(setForms).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      const params: Record<string, string> = { q: filters.q, consent: filters.consent, offset: String(offset), limit: String(PAGE) };
      if (filters.form_id) params.form_id = filters.form_id;
      listResponses(params)
        .then((next) => {
          if (current) {
            setData(next);
            setError("");
          }
        })
        .catch((e) => current && setError(e.message));
    }, 250);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [filters, offset, version]);

  function filter(patch: Partial<typeof filters>) {
    setFilters({ ...filters, ...patch });
    setOffset(0);
  }

  const filtered = filters.q || filters.form_id || filters.consent !== "all";

  return (
    <div className="mx-auto max-w-[1000px] space-y-5 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">All responses</h1>
        <p className="mt-1 text-sm text-[#676d67]">
          {data ? `${data.total} ${data.total === 1 ? "response" : "responses"} · ${data.publishable} can be quoted` : "Loading..."}
        </p>
      </div>
        <button disabled={!data?.total} onClick={() => downloadResponses(filters).catch((e) => setError(e.message))} className={button}>
          Export CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute top-3 left-3 text-[#8a8f89]" />
          <input type="search" aria-label="Search responses" placeholder="Search answers, names or emails" maxLength={100} value={filters.q} onChange={(e) => filter({ q: e.target.value })} className={`${input} w-full pl-9`} />
        </label>
        <select aria-label="Form" value={filters.form_id} onChange={(e) => filter({ form_id: e.target.value })} className={`${input} max-w-full`}>
          <option value="">All forms</option>
          {forms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
        </select>
        <select aria-label="Consent" value={filters.consent} onChange={(e) => filter({ consent: e.target.value })} className={input}>
          <option value="all">Any consent</option>
          <option value="publish">Can be quoted</option>
          <option value="internal">Internal only</option>
        </select>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {data?.total === 0 && (
        <div className="rounded-xl border border-dashed border-[#d9dbd3] bg-white p-12 text-center">
          <Inbox size={24} className="mx-auto text-[#62766b]" />
          <h2 className="mt-3 text-sm font-semibold">{filtered ? "No matching responses" : "No responses yet"}</h2>
          <p className="mt-1 text-xs text-[#8a8f89]">{filtered ? "Try a different search or filter." : "Publish a form and share its link."}</p>
        </div>
      )}

      <div className="space-y-3">
        {data?.items.map((item) => {
          const comment = item.answers.find((a) => a.type === "long_text" || a.type === "text") ?? item.answers[0];
          const rating = item.answers.find((a) => a.type === "rating");

          return (
            <button key={item.id} onClick={() => setSelected(item)} className="block w-full rounded-xl border border-[#e5e6df] bg-white p-5 text-left transition hover:border-[#29483d]/40 hover:shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-sm font-semibold text-[#2b332d]">{item.name || "Anonymous"}</span>
                <Consent publish={item.consent_publish} />
              </div>
              <p className="mt-2 line-clamp-2 text-sm leading-6 break-words text-[#4f5751]">{comment && text(comment.answer)}</p>
              <p className="mt-2 text-xs text-[#8a8f89]">
                {item.form_title} · {date(item.submitted_at)}
                {rating && ` · Rated ${rating.answer}/${rating.scale ?? 5}`}
              </p>
            </button>
          );
        })}
      </div>

      {data && data.total > PAGE && (
        <div className="flex items-center justify-between text-xs text-[#676d67]">
          <span>{offset + 1}–{Math.min(offset + PAGE, data.total)} of {data.total}</span>
          <div className="flex gap-2">
            <button disabled={offset === 0} onClick={() => setOffset(offset - PAGE)} className={button}>Previous</button>
            <button disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)} className={button}>Next</button>
          </div>
        </div>
      )}

      {selected && <Detail
          item={selected}
          onClose={() => setSelected(null)}
          onDelete={async () => {
            await deleteResponse(selected.id);
            setSelected(null);
            setOffset(0);
            setVersion((v) => v + 1);
          }}
        />}
    </div>
  );
}

export default function ResponsesPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="All responses" />
          <Responses />
        </div>
      </main>
    </ProtectedRoute>
  );
}
