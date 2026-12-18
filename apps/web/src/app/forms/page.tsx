"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink, Pencil, Share2, Sparkles } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { ShareFormDialog } from "@/components/forms/share-dialog";
import { Studio } from "@/components/forms/studio";
import { TemplateGallery } from "@/components/forms/template-gallery";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Template } from "@/lib/form-templates";
import { Form, listForms, setFormStatus } from "@/lib/forms";
import { listProjects, Project } from "@/lib/projects";
import { listConnections, type SocialConnection } from "@/lib/reputation";

const badge = { draft: "bg-amber-100 text-amber-900", published: "bg-emerald-100 text-emerald-900", closed: "bg-stone-200 text-stone-700" };
const action = "inline-flex items-center gap-1.5 rounded-full border border-[#d9dbd3] px-3 py-1.5 text-xs font-medium hover:bg-[#f4f5f1]";

function Forms() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [gallery, setGallery] = useState(() => typeof window !== "undefined" && window.location.search.includes("project="));
  const [studio, setStudio] = useState<{ form?: Form; template?: Template } | null>(null);
  const [shareId, setShareId] = useState<number | null>(null);
  const [filter, setFilter] = useState("All");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    listForms().then(setForms).catch((e) => setNotice(e.message));
    listProjects().then(setProjects).catch((e) => setNotice(e.message));
    listConnections().then((result) => setConnections(result.items)).catch(() => setConnections([]));
  }, []);

  function saved(form: Form) {
    setForms((all) => [form, ...(all ?? []).filter((f) => f.id !== form.id)].sort((a, b) => b.id - a.id));
    setStudio(null);
    setNotice("Draft saved. Publish it when you are ready.");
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

  const shown = forms?.filter((f) => filter === "All" || f.status === filter.toLowerCase());
  const sharing = forms?.find((f) => f.id === shareId) ?? null;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-5 py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl text-[#202923]">Surveys & forms</h1>
          <p className="mt-1 text-sm text-[#676d67]">Ask better questions. Hear clearer answers.</p>
        </div>
        <button onClick={() => setGallery(true)} className="group inline-flex items-center gap-2 rounded-full bg-[#101815] px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:scale-105">
          <Sparkles size={17} className="text-[#f0a02a] transition-transform group-hover:rotate-12" /> Open the studio
        </button>
      </div>

      <div className="flex gap-1 border-b border-[#e5e6df]">
        {["All", "Published", "Draft", "Closed"].map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className="border-b-2 border-transparent px-4 py-2 text-sm text-[#676d67] aria-pressed:border-[#29483d] aria-pressed:font-semibold aria-pressed:text-[#202923]">{f}</button>
        ))}
      </div>

      {notice && <p role="status" className="rounded-xl bg-[#edf1ed] px-4 py-2 text-sm break-all">{notice}</p>}
      {shown?.length === 0 && <p className="py-16 text-center text-sm text-[#8a8f89]">Nothing here yet. Open the studio to create one.</p>}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {shown?.map((form) => (
          <article key={form.id} className="group overflow-hidden rounded-3xl border border-[#e5e6df] bg-white transition hover:-translate-y-1 hover:shadow-xl">
            <div className="relative h-32 p-5 text-white" style={{ background: form.branding?.color ?? "#29483d" }}>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${badge[form.status]}`}>{form.status}</span>
              <p className="absolute right-5 bottom-4 text-right"><b className="block text-3xl">{form.responses ?? 0}</b><span className="text-[11px] opacity-80">replies</span></p>
              <ol className="absolute inset-0 space-y-1 overflow-hidden bg-[#101815]/95 p-4 text-xs opacity-0 transition group-hover:opacity-100">
                {form.questions.slice(0, 5).map((q, i) => <li key={i} className="truncate">{q.label}</li>)}
                {form.questions.length > 5 && <li className="opacity-60">and {form.questions.length - 5} more</li>}
              </ol>
            </div>
            <div className="p-5">
              <p className="text-[11px] font-semibold text-[#8a8f89] uppercase">{form.kind}</p>
              <h2 className="truncate font-serif text-xl">{form.title}</h2>
              <p className="truncate text-xs text-[#8a8f89]">{projects.find((p) => p.id === form.project_id)?.name}</p>
              {form.status === "published" && (form.shares?.some((share) => share.status === "published")) && (
                <p className="mt-1 truncate text-[11px] text-[#676d67]">
                  Shared on {form.shares.filter((share) => share.status === "published").map((share) => share.connection_name).join(", ")}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {form.status === "published" || form.status === "closed" ? (
                  <>
                    {form.status === "published" && (
                      <button onClick={() => setShareId(form.id)} className={`${action} !border-[#29483d] !bg-[#29483d] text-white`}><Share2 size={13} /> Share</button>
                    )}
                    <button onClick={() => copy(form)} className={action}><Copy size={13} /> Copy link</button>
                    <a href={`/f/${form.public_token}`} target="_blank" rel="noreferrer" className={action}><ExternalLink size={13} /> Open</a>
                    {form.status === "published" ? (
                      <button onClick={() => update(form, "closed")} className={action}>Close</button>
                    ) : (
                      <button onClick={() => update(form, "published")} className={action}>Reopen</button>
                    )}
                  </>
                ) : (
                  <>
                    <button onClick={() => setStudio({ form })} className={action}><Pencil size={13} /> Edit</button>
                    <button onClick={() => update(form, "published")} className={`${action} !border-[#29483d] !bg-[#29483d] text-white`}>Publish</button>
                  </>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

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
      <main className="flex min-h-screen bg-[#faf9f6]">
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
