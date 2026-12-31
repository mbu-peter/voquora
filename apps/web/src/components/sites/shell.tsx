import { ReactNode } from "react";

import ProtectedRoute from "@/components/auth/protected-route";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";

export function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#f7f8fa]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <AppHeader title={title} />
          {children}
        </div>
      </main>
    </ProtectedRoute>
  );
}

export const button = "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-subtle disabled:opacity-40";
export const primary = "inline-flex items-center justify-center gap-1.5 rounded-md bg-foreground px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40";
export const field = "w-full rounded-md border border-line bg-white px-3 py-2 text-[13px] outline-none focus:border-foreground";
