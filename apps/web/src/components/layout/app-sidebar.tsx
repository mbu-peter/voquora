"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  FileText,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Settings2,
  Sparkles,
  LogOut,
  Users,
} from "lucide-react";

import { useAuth } from "@/components/auth/auth-provider";
import { getWorkspace, Workspace } from "@/lib/auth";

const mainNavigation = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Feedback", icon: MessageSquare },
  { label: "Collection forms", icon: FileText },
  { label: "Customers & projects", icon: FolderOpen },
];

const intelligenceNavigation = [
  { label: "Intelligence", icon: ChartNoAxesCombined },
  { label: "Ask Voquora", icon: Sparkles },
  { label: "Management actions", icon: ListChecks },
  { label: "Content studio", icon: BookOpen },
];

export function AppSidebar() {
  const { user, logout } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);

  useEffect(() => {
    getWorkspace()
      .then(setWorkspace)
      .catch(() => setWorkspace(null));
  }, []);

  return (
    <aside className="flex h-screen w-[250px] shrink-0 flex-col border-r border-[#e9e8e2] bg-white">
      <div className="flex h-[76px] items-center gap-3 border-b border-[#e9e8e2] px-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#243b35] text-white">
          <Activity size={20} strokeWidth={2.2} />
        </div>
        <div>
          <div className="text-[19px] font-semibold tracking-[-0.8px] text-[#202321]">
            voquora
          </div>
          <div className="text-[10px] tracking-[1.8px] text-[#92958f]">
            FEEDBACK INTELLIGENCE
          </div>
        </div>
      </div>

      <div className="border-b border-[#e9e8e2] p-4">
        <button className="flex w-full items-center gap-3 rounded-xl border border-[#e9e8e2] p-3 text-left transition hover:bg-[#faf9f6]">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#edf1ed] text-sm font-semibold text-[#345047]">
            {workspace?.name.charAt(0).toUpperCase() ?? "W"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-[#303630]">
              {workspace?.name ?? "My workspace"}
            </div>
            <div className="text-xs text-[#92958f]">Free workspace</div>
          </div>
          <ChevronDown size={16} className="text-[#92958f]" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <div className="mb-2 px-3 text-[10px] font-semibold tracking-[1.5px] text-[#a0a29c]">
          WORKSPACE
        </div>

        <div className="space-y-1">
          {mainNavigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                disabled={!item.active}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition ${
                  item.active
                    ? "bg-[#edf1ed] font-semibold text-[#29483d]"
                    : "cursor-not-allowed text-[#858981]"
                }`}
              >
                <Icon size={17} strokeWidth={1.8} />
                {item.label}
                {!item.active && (
                  <span className="ml-auto text-[9px] text-[#b1b3ad]">
                    SOON
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mb-2 mt-8 px-3 text-[10px] font-semibold tracking-[1.5px] text-[#a0a29c]">
          INTELLIGENCE
        </div>

        <div className="space-y-1">
          {intelligenceNavigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                disabled
                className="flex w-full cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] text-[#858981]"
              >
                <Icon size={17} strokeWidth={1.8} />
                {item.label}
                <span className="ml-auto text-[9px] text-[#b1b3ad]">SOON</span>
              </button>
            );
          })}
        </div>
      </nav>
      <div className="mt-auto border-t border-[#e9e8e2] p-4">
        <div className="mb-3">
          <p className="text-sm font-medium text-[#202321]">
            {user?.full_name ?? "Voquora User"}
          </p>
          <p className="truncate text-xs text-[#777b76]">{user?.email}</p>
        </div>

        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[#777b76] transition hover:bg-[#f4f3ef] hover:text-[#243b35]"
        >
          <LogOut size={17} />
          Sign out
        </button>
      </div>

      <div className="space-y-1 border-t border-[#e9e8e2] p-3">
        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] text-[#777b76] hover:bg-[#faf9f6]">
          <Users size={17} />
          Team members
        </button>
        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] text-[#777b76] hover:bg-[#faf9f6]">
          <Settings2 size={17} />
          Settings
        </button>
        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] text-[#777b76] hover:bg-[#faf9f6]">
          <CircleHelp size={17} />
          Help & support
          <ArrowUpRight size={13} className="ml-auto" />
        </button>
      </div>

      <div className="border-t border-[#e9e8e2] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e9e6dd] text-xs font-semibold text-[#514b3f]">
            U
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-[#303630]">
              Workspace owner
            </div>
            <div className="text-xs text-[#92958f]">Administrator</div>
          </div>
          <ChevronDown size={15} className="text-[#92958f]" />
        </div>
      </div>
    </aside>
  );
}
