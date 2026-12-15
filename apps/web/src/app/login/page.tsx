"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import AuthShell from "@/components/auth/auth-shell";
import GoogleSignIn from "@/components/auth/google-sign-in";
import { useAuth } from "@/components/auth/auth-provider";
import { googleLogin, login } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function completeLogin() {
    await refreshUser();
    router.replace("/");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await login(email, password);
      await completeLogin();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin(credential: string) {
    setError("");
    setLoading(true);

    try {
      await googleLogin(credential);
      await completeLogin();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Google sign-in failed.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to continue to your Voquora workspace."
      footer={
        <>
          Don't have an account?{" "}
          <Link
            href="/register"
            className="font-medium text-[#29483d] hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <div className="space-y-6">
        <GoogleSignIn onCredential={handleGoogleLogin} onError={setError} />

        <div className="flex items-center gap-4">
          <div className="h-px flex-1 bg-[#e9e8e2]" />
          <span className="text-xs text-[#999b96]">OR CONTINUE WITH EMAIL</span>
          <div className="h-px flex-1 bg-[#e9e8e2]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-medium text-[#303631]"
            >
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-[#e4e5df] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/10"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="password"
                className="text-sm font-medium text-[#303631]"
              >
                Password
              </label>
              <span className="text-xs text-[#999b96]">Forgot password?</span>
            </div>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-[#e4e5df] bg-white px-4 py-3 text-sm outline-none transition focus:border-[#29483d] focus:ring-2 focus:ring-[#29483d]/10"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#243b35] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#304b40] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
