"use client";

import { useEffect, useState } from "react";
import Script from "next/script";

import { useAuth } from "@/components/auth/auth-provider";
import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

interface Billing {
  plan: string;
  status: string | null;
  subscribed: boolean;
  trial_ends_at: string | null;
  providers: string[];
  current_period_end: string | null;
  can_manage: boolean;
  environment: string;
  client_token: string;
  prices: Record<string, string>;
  custom_data: Record<string, unknown>;
}

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Paddle?: any;
  }
}

function Plans() {
  const { user } = useAuth();
  const [billing, setBilling] = useState<Billing | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = () =>
    request<Billing>("/billing").then(setBilling).catch((e) => setError((e as Error).message));

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const paddle = window.Paddle;
    if (!ready || !paddle || !billing?.client_token) return;
    if (billing.environment !== "production") paddle.Environment.set("sandbox");
    const options = {
      token: billing.client_token,
      eventCallback: (event: { name?: string }) => {
        if (event.name !== "checkout.completed") return;
        setNotice("Payment received. Your plan updates in a few seconds.");
        setTimeout(load, 5000);
      },
    };
    if (paddle.Initialized) paddle.Update({ eventCallback: options.eventCallback });
    else paddle.Initialize(options);
  }, [ready, billing]);

  async function stripeCheckout(plan: string) {
    try {
      const { url } = await request<{ url: string }>(`/billing/stripe/checkout/${plan}`, { method: "POST" });
      window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function checkout(priceId: string) {
    window.Paddle?.Checkout.open({
      items: [{ priceId, quantity: 1 }],
      customData: billing?.custom_data,
      customer: user?.email ? { email: user.email } : undefined,
    });
  }

  async function manage() {
    try {
      const { url } = await request<{ url: string }>("/billing/portal", { method: "POST" });
      window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const button = "rounded-lg bg-[#29483d] px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

  return (
    <div className="mx-auto max-w-[900px] space-y-5 px-5 py-9">
      <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" onReady={() => setReady(true)} />
      <h1 className="font-serif text-[34px] text-[#202923]">Plan and billing</h1>
      {error && <p role="alert" className="text-sm text-[#9d4638]">{error}</p>}
      {notice && <p role="status" className="text-sm text-[#2a563e]">{notice}</p>}
      {billing && (
        <>
          <p className="text-sm text-[#676d67]">
            Current plan: <strong className="capitalize">{billing.plan}</strong>
            {billing.status && ` (${billing.status.replace("_", " ")})`}
            {billing.trial_ends_at && `. Free trial ends ${new Date(billing.trial_ends_at).toLocaleString()}`}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {["pro", "business"].map((plan) => (
              <div key={plan} className="rounded-2xl border border-[#e5e6df] bg-white p-6">
                <h2 className="mb-4 text-lg font-semibold capitalize">{plan}</h2>
                <div className="flex flex-wrap gap-2">
                  {billing.providers.includes("paddle") && (
                    <button
                      className={button}
                      disabled={!ready || !billing.can_manage || !billing.prices[plan] || billing.subscribed}
                      onClick={() => checkout(billing.prices[plan])}
                    >
                      {billing.providers.length > 1 ? "Card or PayPal (Paddle)" : "Subscribe"}
                    </button>
                  )}
                  {billing.providers.includes("stripe") && (
                    <button
                      className={button}
                      disabled={!billing.can_manage || billing.subscribed}
                      onClick={() => stripeCheckout(plan)}
                    >
                      {billing.providers.length > 1 ? "Pay with Stripe" : "Subscribe"}
                    </button>
                  )}
                  {!billing.providers.length && <p className="text-sm text-[#676d67]">Payments aren&apos;t set up yet.</p>}
                </div>
              </div>
            ))}
          </div>
          {billing.status && billing.can_manage && (
            <button className={button} onClick={manage}>Manage, change or cancel</button>
          )}
        </>
      )}
    </div>
  );
}

export default function BillingPage() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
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
