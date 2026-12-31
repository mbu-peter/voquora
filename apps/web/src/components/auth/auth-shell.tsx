import Link from "next/link";

import { LegalLinks } from "@/components/legal/legal-links";

interface AuthShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}

export default function AuthShell({
  title,
  description,
  children,
  footer,
}: AuthShellProps) {
  return (
    <main className="min-h-screen bg-[var(--subtle)] px-5 py-12">
      <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center">
        <Link
          href="/"
          className="mb-10 text-center text-lg font-semibold tracking-tight text-[var(--foreground)]"
        >
          voquora<span className="text-[var(--muted)]">.</span>
        </Link>

        <section className="rounded-lg border border-[var(--border)] bg-white p-8 shadow-sm sm:p-10">
          <div className="mb-8 text-center">
            <h1 className="font-semibold tracking-tight text-lg text-[var(--foreground)]">{title}</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
              {description}
            </p>
          </div>

          {children}
        </section>

        <div className="mt-6 text-center text-sm text-[var(--muted)]">{footer}</div>

        <p className="mt-10 text-center text-xs text-[var(--muted)]">
          Collect. Understand. Improve. Prove.
        </p>
        <LegalLinks className="mt-4" />
      </div>
    </main>
  );
}
