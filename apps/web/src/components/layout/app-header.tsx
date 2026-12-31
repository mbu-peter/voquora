"use client";

import Link from "next/link";
import { useRef } from "react";
import { Menu } from "lucide-react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { NotificationBell } from "@/components/layout/notification-bell";
import { SectionTabs } from "@/components/layout/section-tabs";

export function AppHeader({ title = "Overview" }: { title?: string }) {
  const menu = useRef<HTMLDialogElement>(null);

  return (
    <>
    <header className="flex h-[76px] items-center justify-start border-b border-[#e9eaef] bg-white px-8">
      <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="mr-3 rounded-lg p-2 hover:bg-[#f4f4f7] lg:hidden">
        <Menu size={20} />
      </button>
      <dialog ref={menu} onClick={(e) => (e.target === menu.current || (e.target as Element).closest("a")) && menu.current?.close()} className="m-0 h-dvh max-h-none w-[250px] p-0 backdrop:bg-black/40">
        <AppSidebar />
      </dialog>
      <div className="flex items-center gap-2 text-sm text-[#646875]">
        <Link href="/">Workspace</Link>
        <span>/</span>
        <span className="font-medium text-[#17181c]">{title}</span>
      </div>
      <div className="ml-auto"><NotificationBell /></div>
    </header>
    <SectionTabs />
    </>
  );
}