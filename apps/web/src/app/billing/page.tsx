"use client";

import { useEffect, useState } from "react";
import Script from "next/script";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

type Billing = {
  plan: string;
  status: string | null;
  paid_until: string | null;
  trial_days: number;
  manage: boolean;
  cancels_at: string | null;
  plans: { id: string; name: string; price: number; features: string[] }[];
  checkout: {
    token: string;
    environment: string;
    prices: Record<string, string>;
    custom_data: Record<string, string>;
  } | null;
};

declare global {
  interface Window {
    Paddle?: {
      Environment: { set(name: string): void };
      Initialize(options: { token: string }): void;
      Checkout: { open(options: object): void };
    };
  }
}

let initialised = false;

function Plans() {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(""); // a plan id, or "cancel"
  const [busy, setBusy] = useState(false);

  async function update(path: string, body?: object) {
    setBusy(true);
    setError("");
    try {
      await request(path, { method: "POST", body: body && JSON.stringify(body) });
      setBilling(await request<Billing>("/billing"));
      setConfirm("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    request<Billing>("/billing").then(setBilling).catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    const checkout = billing?.checkout;
    if (!ready || !checkout || initialised || !window.Paddle) return;
    if (checkout.environment === "sandbox") window.Paddle.Environment.set("sandbox");
    window.Paddle.Initialize({ token: checkout.token });
    initialised = true;
  }, [ready, billing]);

  function subscribe(plan: string) {
    const checkout = billing?.checkout;
    if (!checkout) return;
    window.Paddle?.Checkout.open({
      items: [{ priceId: checkout.prices[plan], quantity: 1 }],
      customData: checkout.custom_data,
    });
  }

  return (
    <div className="p-6">
      <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" onReady={() => setReady(true)} />
      <h1 className="text-lg font-semibold">Billing</h1>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {billing && !billing.checkout && (
        <p className="mt-3 text-sm text-gray-600">Paid plans aren’t open yet. You can keep using Voquora in the meantime.</p>
      )}
      <div className="mt-6 grid max-w-4xl gap-4 md:grid-cols-3">
        {billing?.plans.map((plan) => (
          <section key={plan.id} className="rounded-lg border border-[var(--border)] bg-white p-6">
            <h2 className="font-medium">{plan.name}</h2>
            <p className="mt-2 text-lg font-bold">
              ${plan.price}
              <span className="text-sm font-normal text-gray-500"> / month</span>
            </p>
            <ul className="mt-4 space-y-2 text-sm text-gray-600">
              {plan.features.map((feature) => <li key={feature}>✓ {feature}</li>)}
            </ul>
            {plan.id === billing.plan && (
              <p className="mt-5 text-sm font-semibold text-[var(--foreground)]">Your current plan</p>
            )}
            {plan.price > 0 && billing.manage && !billing.cancels_at && plan.id !== billing.plan && (
              <button
                disabled={busy}
                onClick={() => (confirm === plan.id ? update("/billing/change", { plan: plan.id }) : setConfirm(plan.id))}
                className="mt-5 w-full rounded-lg border border-[var(--foreground)] py-2.5 text-sm font-semibold text-[var(--foreground)] disabled:opacity-40"
              >
                {confirm === plan.id ? "Confirm change" : `Switch to ${plan.name}`}
              </button>
            )}
            {confirm === plan.id && (
              <p className="mt-2 text-xs text-gray-600">
                {billing.status === "trialing"
                  ? "Nothing is charged until your trial ends."
                  : "Your saved card is charged or credited now for the rest of this month."}
              </p>
            )}
            {plan.price > 0 && billing.plan === "free" && (
              <button
                onClick={() => subscribe(plan.id)}
                disabled={!billing.checkout?.prices[plan.id] || !ready}
                className="mt-5 w-full rounded-lg bg-[var(--foreground)] py-2.5 text-sm font-semibold text-white disabled:opacity-40"
              >
                {billing.status ? `Choose ${plan.name}` : `Start ${billing.trial_days}-day free trial`}
              </button>
            )}
          </section>
        ))}
      </div>
      {billing?.status === "trialing" && billing.paid_until && !billing.cancels_at && (
        <p className="mt-6 text-sm">Your free trial ends on {new Date(billing.paid_until).toLocaleDateString()}.</p>
      )}
      {billing?.manage && (
        <div className="mt-8 text-sm">
          {billing.cancels_at ? (
            <>
              <p>Your plan ends on {new Date(billing.cancels_at).toLocaleDateString()}.</p>
              <button disabled={busy} onClick={() => update("/billing/resume")} className="mt-2 font-semibold text-[var(--foreground)] underline">
                Keep my subscription
              </button>
            </>
          ) : (
            <>
              <button
                disabled={busy}
                onClick={() => (confirm === "cancel" ? update("/billing/cancel") : setConfirm("cancel"))}
                className="text-red-700 underline"
              >
                {confirm === "cancel" ? "Yes, cancel my subscription" : "Cancel subscription"}
              </button>
              {confirm === "cancel" && <p className="mt-2 text-gray-600">You keep your plan until the period you paid for ends.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function BillingPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[var(--subtle)]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title="Billing" />
          <Plans />
        </div>
      </main>
    </ProtectedRoute>
  );
}
