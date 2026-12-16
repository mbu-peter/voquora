import Link from "next/link";

export function AppHeader({ title = "Overview" }: { title?: string }) {
  return (
    <header className="flex h-[76px] items-center justify-between border-b border-[#e9e8e2] bg-white px-8">
      <div className="flex items-center gap-2 text-sm text-[#92958f]">
        <Link href="/">Workspace</Link>
        <span>/</span>
        <span className="font-medium text-[#303630]">{title}</span>
      </div>

    </header>
  );
}
