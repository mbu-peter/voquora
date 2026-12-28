"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { CampaignDetail } from "@/components/campaigns/detail";
import { CampaignHub } from "@/components/campaigns/hub";
import { CreateCampaign } from "@/components/campaigns/create";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Campaign, listCampaigns } from "@/lib/campaigns";
import { getWorkspace } from "@/lib/auth";
import { Form, listForms } from "@/lib/forms";
import { listConnections, type SocialConnection } from "@/lib/reputation";

const button = "inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground";

function Campaigns() {
  const [list, setList] = useState<Campaign[] | null>(null);
  const [forms, setForms] = useState<Form[]>([]);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [view, setView] = useState<number | "new" | null>(null);
  const [error, setError] = useState("");
  const [by, setBy] = useState("Your business");

  useEffect(() => {
    getWorkspace().then((w) => setBy(w.name)).catch(() => {});
  }, []);

  useEffect(() => {
    listCampaigns().then(setList).catch((e) => setError(e.message));
    listForms().then(setForms).catch((e) => setError(e.message));
    listConnections().then((result) => setConnections(result.items)).catch((e) => setError(e.message));
  }, []);

  const open = list?.find((c) => c.id === view);
  const put = (c: Campaign) => setList((all) => [c, ...(all ?? []).filter((x) => x.id !== c.id)].sort((a, b) => b.id - a.id));

  if (open) {
    return <CampaignDetail key={open.id} campaign={open} by={by} onSaved={put} onBack={() => { setView(null); listCampaigns().then(setList); }} />;
  }

  if (view === null) {
    return (
      <>
        {error && <p role="alert" className="bg-rose-50 px-4 py-2 text-sm text-rose-800">{error}</p>}
        <CampaignHub campaigns={list} onOpen={setView} onNew={() => setView("new")} />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-5 py-9">
      <button onClick={() => { setView(null); listCampaigns().then(setList); }} className={button}><ArrowLeft size={14} /> All campaigns</button>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[34px] tracking-[-1px] text-[#202923]">New campaign</h1>
          <p className="mt-1 text-sm text-[#676d67]">Promote a product, event or occasion across your channels.</p>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {view === "new" && <CreateCampaign forms={forms} by={by} connections={connections} onDone={(c) => { if (c) put(c); setView(c?.id ?? null); }} />}

    </div>
  );
}

export default function CampaignsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-white">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Campaigns" />
          <Campaigns />
        </div>
      </main>
    </ProtectedRoute>
  );
}
