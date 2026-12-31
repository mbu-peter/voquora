"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

import AuthShell from "@/components/auth/auth-shell";
import { request } from "@/lib/auth";

const input =
  "w-full rounded-lg border border-[var(--border)] bg-white px-4 py-3 text-sm outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/10";
const button = "w-full rounded-lg bg-[var(--foreground)] px-4 py-3 text-sm font-medium text-white disabled:opacity-60";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function run(action: () => Promise<void>) {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  const post = <T,>(path: string, body: object) => request<T>(path, { method: "POST", body: JSON.stringify(body) });

  const sendCode = () =>
    run(async () => {
      await post("/auth/forgot-password", { email });
      setNotice(step === "code" ? "Sent. You can ask for one a minute." : "");
      setCode("");
      setStep("code");
    });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === "email") {
      sendCode();
      return;
    }
    run(async () => {
      await post("/auth/reset-password", { email, code, password });
      setStep("done");
    });
  }

  const copy = {
    email: ["Forgot your password?", "No problem. We’ll email you a 6-digit code."],
    code: ["Check your email", `Enter the code we sent to ${email}, if it has an account.`],
    done: ["You’re all set", "Your password has been changed."],
  }[step];

  return (
    <AuthShell
      title={copy[0]}
      description={copy[1]}
      footer={<Link href="/login" className="font-medium text-[var(--foreground)] hover:underline">Back to sign in</Link>}
    >
      {step === "done" ? (
        <Link href="/login" className={`${button} block text-center`}>Sign in</Link>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {step === "email" ? (
            <label className="block text-sm font-medium">
              Email address
              <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={`${input} mt-2`} />
            </label>
          ) : (
            <>
              <label className="relative block">
                <span className="sr-only">6-digit code</span>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  pattern="[0-9]{6}"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="peer absolute inset-0 z-10 h-full w-full opacity-0"
                />
                <span aria-hidden="true" className="grid grid-cols-6 gap-2 rounded-lg peer-focus:ring-2 peer-focus:ring-[var(--foreground)]/20">
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} className={`grid h-14 place-items-center rounded-lg border text-2xl font-semibold ${i === code.length ? "border-[var(--foreground)]" : "border-[var(--border)]"}`}>
                      {code[i]}
                    </span>
                  ))}
                </span>
              </label>
              <label className="block text-sm font-medium">
                New password
                <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className={`${input} mt-2`} />
              </label>
            </>
          )}
          {notice && <p role="status" className="text-sm text-[var(--muted)]">{notice}</p>}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={loading} className={button}>
            {loading ? "Please wait..." : step === "email" ? "Send code" : "Change password"}
          </button>
          {step === "code" && (
            <button type="button" disabled={loading} onClick={sendCode} className="w-full text-sm text-[var(--muted)] underline">
              Send a new code
            </button>
          )}
        </form>
      )}
    </AuthShell>
  );
}
