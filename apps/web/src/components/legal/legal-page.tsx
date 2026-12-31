import Link from "next/link";

import { LegalLinks, legalPages } from "./legal-links";

export const legalName = process.env.NEXT_PUBLIC_LEGAL_NAME || "Voquora";
const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export interface Section {
  heading: string;
  text?: string;
  points?: string[];
}

const anchor = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export default function LegalPage({ path, title, summary, sections }: { path: string; title: string; summary: string; sections: Section[] }) {
  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#17181c]">
      <header className="border-b border-[#e9eaef] bg-white print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link href="/" className="text-xl font-semibold tracking-tight">voquora</Link>
          <Link href="/login" className="rounded-full bg-[#17181c] px-4 py-2 text-sm font-medium text-white">Sign in</Link>
        </div>
        <nav aria-label="Legal documents" className="mx-auto flex max-w-5xl gap-6 px-5 text-sm">
          {legalPages.map(([label, href]) => (
            <Link key={href} href={href} aria-current={href === path ? "page" : undefined} className={`border-b-2 pb-3 ${href === path ? "border-[#17181c] font-semibold" : "border-transparent text-[#646875]"}`}>{label}</Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-12">
        <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-[#646875]">Last updated 31 December 2026</p>
        <p className="mt-6 max-w-2xl rounded-2xl border border-[#e9eaef] bg-white p-5 text-sm leading-7"><b>In short: </b>{summary}</p>

        <div className="mt-10 grid gap-12 md:grid-cols-[200px_1fr]">
          <nav aria-label="On this page" className="hidden self-start text-sm md:sticky md:top-6 md:block print:hidden">
            <ol className="space-y-2 text-[#646875]">
              {sections.map((section, index) => <li key={section.heading}><a href={`#${anchor(section.heading)}`} className="hover:text-[#17181c]">{index + 1}. {section.heading}</a></li>)}
            </ol>
          </nav>
          <article className="max-w-2xl space-y-10 text-[15px] leading-7">
            {sections.map((section, index) => (
              <section key={section.heading} id={anchor(section.heading)} className="scroll-mt-6">
                <h2 className="mb-3 text-lg font-semibold">{index + 1}. {section.heading}</h2>
                {section.text && <p className="text-[#3d4049]">{section.text}</p>}
                {section.points && <ul className="mt-3 list-disc space-y-1 pl-5 text-[#3d4049]">{section.points.map((point) => <li key={point}>{point}</li>)}</ul>}
              </section>
            ))}
            {contact && (
              <aside className="rounded-2xl border border-[#e9eaef] bg-white p-5">
                <h2 className="font-semibold">Questions?</h2>
                <p>Email {legalName} at <a className="underline" href={`mailto:${contact}`}>{contact}</a>.</p>
              </aside>
            )}
          </article>
        </div>
      </main>

      <footer className="border-t border-[#e9eaef] py-8 text-center text-xs text-[#646875]">
        <LegalLinks className="mb-3" />© {legalName}
      </footer>
    </div>
  );
}
