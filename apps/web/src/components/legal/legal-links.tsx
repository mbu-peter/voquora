import Link from "next/link";

export const legalPages = [
  ["Terms", "/terms"],
  ["Privacy", "/privacy"],
  ["Refunds", "/refunds"],
] as const;

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={`flex justify-center gap-4 text-xs text-[#646875] ${className}`}>
      {legalPages.map(([label, href]) => <Link key={href} href={href} className="hover:text-[#17181c] hover:underline">{label}</Link>)}
    </nav>
  );
}
