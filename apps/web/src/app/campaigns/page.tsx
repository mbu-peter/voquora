"use client";

import { useEffect, useState } from "react";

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
    <div className="space-y-3 px-4 py-4">
      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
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
