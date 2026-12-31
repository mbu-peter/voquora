"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Copy, ExternalLink, Pencil, Plus, Search, Send, Share2 } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { ShareFormDialog } from "@/components/forms/share-dialog";
import { GuidedTour } from "@/components/onboarding/guided-tour";
import { minutes } from "@/components/forms/form-builder";
import { Studio } from "@/components/forms/studio";
import { TemplateGallery } from "@/components/forms/template-gallery";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Template } from "@/lib/form-templates";
import { Form, listForms, setFormStatus } from "@/lib/forms";
import { listProjects, Project } from "@/lib/projects";
import { listConnections, type SocialConnection } from "@/lib/reputation";

const statusStyle = { draft: "bg-amber-100 text-amber-900", published: "bg-emerald-100 text-emerald-800", closed: "bg-subtle text-muted" };
const statusName = { draft: "Draft", published: "Live", closed: "Closed" };
const action = "inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 py-1.5 text-xs font-medium hover:border-foreground";

function Forms() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [gallery, setGallery] = useState(() => typeof window !== "undefined" && window.location.search.includes("project="));
  const [studio, setStudio] = useState<{ form?: Form; template?: Template } | null>(null);
  const [shareId, setShareId] = useState<number | null>(null);
  const [filter, setFilter] = useState<Form["status"] | "all">("all");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    listForms().then(setForms).catch((e) => setNotice(e.message));
    listProjects().then(setProjects).catch((e) => setNotice(e.message));
    listConnections().then((result) => setConnections(result.items)).catch(() => setConnections([]));
  }, []);

  function saved(form: Form) {
    setForms((all) => [form, ...(all ?? []).filter((f) => f.id !== form.id)].sort((a, b) => b.id - a.id));
    setStudio(null);
    setNotice(form.status === "published" ? "Published. Share it to start collecting answers." : "Draft saved. Publish it when you’re ready.");
  }

  function updated(form: Form) {
    setForms((all) => (all ?? []).map((f) => (f.id === form.id ? { ...f, ...form, responses: f.responses } : f)));
  }

  async function update(form: Form, status: "published" | "closed") {
    try {
      const next = await setFormStatus(form.id, status);
      setForms((all) => (all ?? []).map((f) => (f.id === next.id ? { ...f, ...next, responses: f.responses } : f)));
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function copy(form: Form) {
    const link = `${window.location.origin}/f/${form.public_token}`;
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied.");
    } catch {
      setNotice(link);
    }
  }

  const shown = forms?.filter((f) => (filter === "all" || f.status === filter) && f.title.toLowerCase().includes(query.trim().toLowerCase()));
  const sharing = forms?.find((f) => f.id === shareId) ?? null;
  const replies = (forms ?? []).reduce((n, f) => n + (f.responses ?? 0), 0);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 data-tour="forms-title" className="text-lg font-semibold">Surveys &amp; forms</h1>
          <p className="text-xs text-muted">{forms === null ? "Loading..." : `${replies.toLocaleString()} answers collected`}</p>
        </div>
        <GuidedTour id="forms" label="Walk me through it" steps={[
          { target: "forms-create", title: "Start with a template", body: "Choose a template, then keep only the questions you need. A short survey is easier for customers to finish." },
          { target: "forms-list", title: "Publish when you’re ready", body: "Saved surveys appear here. Drafts are private; publish a form before sharing its public link." },
          { target: "forms-next", title: "Share it, then follow the replies", body: "Copy the link, send it by email, or post it to a connected account. Replies show up in Responses, and Insights helps you find patterns." },
        ]} />
        <label className="flex items-center gap-2 rounded-md border border-line px-2.5 focus-within:border-foreground"><Search size={14} className="text-muted" /><input type="search" aria-label="Search forms" placeholder="Search forms" value={query} onChange={(e) => setQuery(e.target.value)} className="w-44 py-1.5 text-sm outline-none" /></label>
        <button data-tour="forms-create" type="button" onClick={() => setGallery(true)} className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3.5 py-2 text-xs font-medium text-white"><Plus size={14} />New form</button>
      </div>

      <section data-tour="forms-next" aria-label="What to do after creating a form" className="mt-4 grid gap-3 rounded-xl border border-[#dfe6e1] bg-[#f7f9f7] p-4 sm:grid-cols-3">
        <div><p className="text-[10px] font-semibold tracking-wider text-muted uppercase">1 · Create</p><p className="mt-1 text-xs font-medium">Start with a template and edit the questions.</p></div>
        <div><p className="text-[10px] font-semibold tracking-wider text-muted uppercase">2 · Share</p><p className="mt-1 text-xs font-medium">Publish, then copy a link or share through a connected account.</p></div>
        <div><p className="text-[10px] font-semibold tracking-wider text-muted uppercase">3 · Learn</p><p className="mt-1 text-xs font-medium">Read replies in <Link href="/responses" className="underline">Responses</Link> and see patterns in <Link href="/insights" className="underline">Insights</Link>.</p></div>
      </section>

      <div className="mt-4 flex gap-5 border-b border-line text-sm">
        {(["all", "published", "draft", "closed"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className="-mb-px border-b-2 border-transparent py-2.5 text-muted aria-pressed:border-foreground aria-pressed:font-semibold aria-pressed:text-foreground">
            {key === "all" ? "All" : statusName[key]} <span className="text-xs">{(forms ?? []).filter((f) => key === "all" || f.status === key).length}</span>
          </button>
        ))}
      </div>

      {notice && <p role="status" className="mt-3 rounded-md bg-blue-50 px-4 py-2 text-sm break-all text-blue-900">{notice}</p>}
      {shown?.length === 0 && (
        <div data-tour="forms-list" className="py-16 text-center">
          <ClipboardList size={28} className="mx-auto text-muted" />
          <p className="mt-3 font-semibold">{forms?.length ? "No forms match" : "Ask your customers something"}</p>
          {!forms?.length && <button type="button" onClick={() => setGallery(true)} className="mt-3 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-white">Start from a template</button>}
        </div>
      )}

      <ul data-tour={shown?.length ? "forms-list" : undefined} className="divide-y divide-line">
        {shown?.map((form) => {
          const questions = form.questions.filter((q) => q.type !== "section");
          const shared = form.shares?.filter((share) => share.status === "published") ?? [];
          return (
            <li key={form.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
              <span className="h-12 w-1.5 shrink-0 rounded-full" style={{ background: form.branding?.color ?? "#29483d" }} />
              <div className="group/peek relative min-w-[200px] flex-1">
                <p className="flex items-center gap-2"><span className="truncate font-semibold">{form.title}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyle[form.status]}`}>{statusName[form.status]}</span></p>
                <p tabIndex={0} className="mt-0.5 cursor-default truncate text-xs text-muted">{[form.kind, projects.find((p) => p.id === form.project_id)?.name, `${questions.length} questions`, `about ${minutes(form.questions)} min`, shared.length ? `shared on ${shared.map((x) => x.connection_name).join(", ")}` : null].filter(Boolean).join(" · ")}</p>
                <ol role="tooltip" className="invisible absolute top-full left-0 z-20 mt-1 hidden w-80 list-decimal rounded-lg border border-line bg-white py-3 pr-3 pl-8 text-xs leading-6 opacity-0 shadow-xl group-focus-within/peek:visible group-focus-within/peek:opacity-100 group-hover/peek:visible group-hover/peek:opacity-100 md:block">
                  {questions.slice(0, 6).map((q, i) => <li key={i} className="truncate">{q.label}</li>)}
                  {questions.length > 6 && <li className="list-none text-muted">and {questions.length - 6} more</li>}
                </ol>
              </div>
              <Link href="/responses" className="w-20 text-right hover:text-link"><b className="block text-xl tabular-nums">{(form.responses ?? 0).toLocaleString()}</b><span className="text-xs text-muted">answers</span></Link>
              <div className="flex w-full flex-wrap justify-end gap-1.5 md:w-[330px]">
                {form.status === "draft" ? (
                  <>
                    <button type="button" onClick={() => setStudio({ form })} className={action}><Pencil size={13} />Edit</button>
                    <button type="button" onClick={() => update(form, "published")} className={`${action} !border-foreground !bg-foreground text-white`}><Send size={13} />Publish</button>
                  </>
                ) : (
                  <>
                    {form.status === "published" && <button type="button" onClick={() => setShareId(form.id)} className={`${action} !border-foreground !bg-foreground text-white`}><Share2 size={13} />Share</button>}
                    <button type="button" onClick={() => copy(form)} className={action}><Copy size={13} />Link</button>
                    <a href={`/f/${form.public_token}`} target="_blank" rel="noreferrer" className={action}><ExternalLink size={13} />Open</a>
                    <button type="button" onClick={() => update(form, form.status === "published" ? "closed" : "published")} className={action}>{form.status === "published" ? "Close" : "Reopen"}</button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {gallery && (
        <TemplateGallery
          onClose={() => setGallery(false)}
          onPick={(template) => {
            setGallery(false);
            setStudio({ template });
          }}
        />
      )}
      {studio && <Studio form={studio.form} template={studio.template} projects={projects} onSaved={saved} onCancel={() => setStudio(null)} />}
      {sharing && (
        <ShareFormDialog
          form={sharing}
          connections={connections}
          onClose={() => setShareId(null)}
          onUpdated={updated}
        />
      )}
    </div>
  );
}

export default function FormsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Surveys & forms" />
          <Forms />
        </div>
      </main>
    </ProtectedRoute>
  );
}
