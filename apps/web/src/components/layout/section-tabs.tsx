"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Pages that belong together sit under one sidebar entry and switch with these tabs.
export const SECTIONS = [
  [{ href: "/insights", label: "Briefing" }, { href: "/ask", label: "Ask Voquora" }],
  [{ href: "/reputation", label: "Inbox" }, { href: "/signals", label: "Priority" }],
  [{ href: "/actions", label: "To do" }, { href: "/rules", label: "Automation rules" }],
];

export const sectionOf = (path: string) => SECTIONS.find((tabs) => tabs.some((tab) => tab.href === path));

export function SectionTabs() {
  const pathname = usePathname();
  const tabs = sectionOf(pathname);
  if (!tabs) return null;
  return (
    <nav aria-label="Section" className="flex h-11 gap-5 overflow-x-auto border-b border-line bg-white px-5 text-sm">
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={pathname === tab.href ? "page" : undefined} className="flex shrink-0 items-center border-b-2 border-transparent text-muted aria-[current=page]:border-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground">
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
