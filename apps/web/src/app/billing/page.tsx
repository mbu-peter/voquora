"use client";

import { useEffect, useState } from "react";
import Script from "next/script";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { request } from "@/lib/auth";

type Billing = {
  plan: string;
  plans: { id: string; name: string; price: number; responses: number }[];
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
      <h1 className="text-2xl font-semibold">Billing</h1>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {billing && !billing.checkout && (
        <p className="mt-3 text-sm text-gray-600">Checkout isn’t connected yet.</p>
      )}
      <div className="mt-6 grid max-w-4xl gap-4 md:grid-cols-3">
        {billing?.plans.map((plan) => (
          <section key={plan.id} className="rounded-2xl border border-[#e5e6df] bg-white p-6">
            <h2 className="font-medium">{plan.name}</h2>
            <p className="mt-2 text-3xl font-bold">
              ${plan.price}
              <span className="text-sm font-normal text-gray-500"> / month</span>
            </p>
            <p className="mt-2 text-sm text-gray-600">{plan.responses.toLocaleString()} responses a month</p>
            {plan.id === billing.plan && (
              <p className="mt-5 text-sm font-semibold text-[#0f6b57]">Your current plan</p>
            )}
            {plan.price > 0 && billing.plan === "free" && (
              <button
                onClick={() => subscribe(plan.id)}
                disabled={!billing.checkout?.prices[plan.id] || !ready}
                className="mt-5 w-full rounded-lg bg-[#0f6b57] py-2.5 text-sm font-semibold text-white disabled:opacity-40"
              >
                Choose {plan.name}
              </button>
            )}
          </section>
        ))}
      </div>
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
