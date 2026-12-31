"use client";

import { FormEvent, useEffect, useState } from "react";
import { Building2, CheckCircle2 } from "lucide-react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { getWorkspace, request, Workspace } from "@/lib/auth";
import {
  BusinessProfile,
  BusinessProfileInput,
  getBusinessProfile,
  updateBusinessProfile,
} from "@/lib/workspace";

const input =
  "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/15";
const label = "mb-1.5 block text-xs font-medium text-[var(--foreground)]";
const card = "rounded-lg border border-[var(--border)] bg-white p-6";

function Settings() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState<"workspace" | "profile" | "">("");

  useEffect(() => {
    Promise.all([getWorkspace(), getBusinessProfile()])
      .then(([nextWorkspace, nextProfile]) => {
        setWorkspace(nextWorkspace);
        setName(nextWorkspace.name);
        setProfile(nextProfile);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const canEditWorkspace = workspace?.role === "owner" || workspace?.role === "admin";
  const canEditProfile = canEditWorkspace || workspace?.role === "manager";

  async function saveWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving("workspace");
    setError("");
    setNotice("");
    try {
      const updated = await request<Workspace>("/workspace", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      setWorkspace(updated);
      setNotice("Workspace name saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving("");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload: BusinessProfileInput = {
      description: String(form.get("description") ?? ""),
      industry: String(form.get("industry") ?? ""),
      audience: String(form.get("audience") ?? ""),
      offerings: String(form.get("offerings") ?? ""),
      website: String(form.get("website") ?? ""),
      tone: String(form.get("tone") ?? ""),
      keywords: String(form.get("keywords") ?? ""),
      avoid: String(form.get("avoid") ?? ""),
    };
    setSaving("profile");
    setError("");
    setNotice("");
    try {
      const updated = await updateBusinessProfile(payload);
      setProfile(updated);
      setNotice(
        updated.complete
          ? "Business profile saved. Campaigns and recommendations will use it."
          : "Saved. Add a description and target audience to complete your profile.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving("");
    }
  }

  return (
    <div className="mx-auto max-w-[900px] space-y-5 px-5 py-9">
      <div>
        <h1 className="font-semibold tracking-tight text-[34px] tracking-[-1px] text-[var(--foreground)]">Workspace settings</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Tell Voquora about your business so campaign copy, audience defaults and recommendations fit what you do.
        </p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-[var(--subtle)] px-4 py-3 text-sm text-[#9d4638]">{error}</p>}
      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-[var(--subtle)] px-4 py-3 text-sm text-[var(--foreground)]">
          <CheckCircle2 size={16} /> {notice}
        </p>
      )}

      <form onSubmit={saveWorkspace} className={card}>
        <h2 className="text-base font-semibold text-[var(--foreground)]">Workspace</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {workspace ? `Signed in as ${workspace.role}.` : "Loading..."}
        </p>
        <div className="mt-4 max-w-md">
          <label htmlFor="workspace-name" className={label}>Workspace name</label>
          <input
            id="workspace-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={2}
            maxLength={150}
            required
            disabled={!canEditWorkspace}
            className={input}
          />
        </div>
        {canEditWorkspace && (
          <button
            disabled={saving === "workspace"}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--foreground)] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[var(--foreground)] disabled:opacity-50"
          >
            {saving === "workspace" ? "Saving..." : "Save workspace"}
          </button>
        )}
      </form>

      <form onSubmit={saveProfile} className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--foreground)]">
              <Building2 size={17} /> Business profile
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-[var(--muted)]">
              Used to suggest your campaign audience, tailor AI copy, and help AI insights give relevant business-improvement advice.
            </p>
          </div>
          {profile && (
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${profile.complete ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
              {profile.complete ? "Complete" : "Incomplete"}
            </span>
          )}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="industry" className={label}>Industry</label>
            <input
              id="industry"
              name="industry"
              defaultValue={profile?.industry ?? ""}
              maxLength={100}
              disabled={!canEditProfile}
              placeholder="e.g. Hospitality, Retail, Consulting"
              className={input}
            />
          </div>
          <div>
            <label htmlFor="website" className={label}>Business website</label>
            <input
              id="website"
              name="website"
              defaultValue={profile?.website ?? ""}
              maxLength={255}
              disabled={!canEditProfile}
              placeholder="https://yourbusiness.com"
              className={input}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="description" className={label}>What does your business do?</label>
            <textarea
              id="description"
              name="description"
              defaultValue={profile?.description ?? ""}
              rows={3}
              maxLength={2000}
              disabled={!canEditProfile}
              placeholder="Describe your products, services, location and what makes you different."
              className={input}
            />
          </div>
          <div>
            <label htmlFor="audience" className={label}>Who do you serve? (target audience)</label>
            <textarea
              id="audience"
              name="audience"
              defaultValue={profile?.audience ?? ""}
              rows={3}
              maxLength={500}
              disabled={!canEditProfile}
              placeholder="e.g. Small business owners in Nairobi who need affordable accounting."
              className={input}
            />
          </div>
          <div>
            <label htmlFor="offerings" className={label}>Products &amp; services</label>
            <textarea
              id="offerings"
              name="offerings"
              defaultValue={profile?.offerings ?? ""}
              rows={3}
              maxLength={1000}
              disabled={!canEditProfile}
              placeholder="List your main products, services or offers."
              className={input}
            />
          </div>
        </div>

        <div className="mt-5 border-t border-[var(--subtle)] pt-5">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">Brand voice</h3>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[var(--muted)]">
            Used when Voquora writes AI campaign copy for your connected channels. Keep it short and specific.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tone" className={label}>Tone</label>
              <input
                id="tone"
                name="tone"
                defaultValue={profile?.tone ?? ""}
                maxLength={160}
                disabled={!canEditProfile}
                placeholder="e.g. Warm, direct and practical"
                className={input}
              />
            </div>
            <div>
              <label htmlFor="keywords" className={label}>Words and phrases to use</label>
              <input
                id="keywords"
                name="keywords"
                defaultValue={profile?.keywords ?? ""}
                maxLength={500}
                disabled={!canEditProfile}
                placeholder="e.g. freshly roasted, neighbourhood, slow mornings"
                className={input}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="avoid" className={label}>Words, claims or phrases to avoid</label>
              <textarea
                id="avoid"
                name="avoid"
                defaultValue={profile?.avoid ?? ""}
                rows={2}
                maxLength={500}
                disabled={!canEditProfile}
                placeholder="e.g. no hype, guaranteed results or discount language"
                className={input}
              />
            </div>
          </div>
        </div>

        {canEditProfile ? (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              disabled={saving === "profile"}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--foreground)] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[var(--foreground)] disabled:opacity-50"
            >
              {saving === "profile" ? "Saving..." : "Save business profile"}
            </button>
            <span className="text-xs text-[var(--muted)]">New campaigns use your audience and brand voice automatically.</span>
          </div>
        ) : (
          <p className="mt-5 text-xs text-[var(--muted)]">Only owners, admins and managers can edit the business profile.</p>
        )}
      </form>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Settings" />
          <Settings />
        </div>
      </main>
    </ProtectedRoute>
  );
}
