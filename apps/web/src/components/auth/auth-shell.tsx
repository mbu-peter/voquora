import Link from "next/link";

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
    <main className="min-h-screen bg-[#faf9f6] px-5 py-12">
      <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center">
        <Link
          href="/"
          className="mb-10 text-center text-3xl font-semibold tracking-tight text-[#243b35]"
        >
          voquora<span className="text-[#a3b5a8]">.</span>
        </Link>

        <section className="rounded-2xl border border-[#e9e8e2] bg-white p-8 shadow-sm sm:p-10">
          <div className="mb-8 text-center">
            <h1 className="font-serif text-3xl text-[#202321]">{title}</h1>
            <p className="mt-3 text-sm leading-6 text-[#777b76]">
              {description}
            </p>
          </div>

          {children}
        </section>

        <div className="mt-6 text-center text-sm text-[#777b76]">{footer}</div>

        <p className="mt-10 text-center text-xs text-[#999b96]">
          Collect. Understand. Improve. Prove.
        </p>
      </div>
    </main>
  );
}
