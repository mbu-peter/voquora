import Link from "next/link";
import { Bell, Search, Command } from "lucide-react";

export function AppHeader({ title = "Overview" }: { title?: string }) {
  return (
    <header className="flex h-[76px] items-center justify-between border-b border-[#e9e8e2] bg-white px-8">
      <div className="flex items-center gap-2 text-sm text-[#92958f]">
        <Link href="/">Workspace</Link>
        <span>/</span>
        <span className="font-medium text-[#303630]">{title}</span>
      </div>

      <div className="flex items-center gap-4">
        <div className="hidden h-10 w-[230px] items-center gap-2 rounded-lg border border-[#e9e8e2] bg-[#faf9f6] px-3 md:flex">
          <Search size={15} className="text-[#92958f]" />
          <span className="flex-1 text-xs text-[#92958f]">
            Search workspace...
          </span>
          <Command size={12} className="text-[#a4a69f]" />
          <span className="text-[10px] text-[#a4a69f]">K</span>
        </div>

        <button
          aria-label="Notifications"
          className="relative flex h-9 w-9 items-center justify-center rounded-lg text-[#777b76] hover:bg-[#faf9f6]"
        >
          <Bell size={18} strokeWidth={1.7} />
        </button>

        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e9e6dd] text-xs font-semibold text-[#514b3f]">
          U
        </div>
      </div>
    </header>
  );
}
