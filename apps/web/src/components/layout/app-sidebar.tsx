"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { sectionOf } from "@/components/layout/section-tabs";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronsUpDown,
  CircleHelp,
  FolderOpen,
  Globe2,
  LayoutDashboard,
  LogOut,
  Magnet,
  Megaphone,
  MessageSquare,
  Settings2,
  UserRoundPlus,
  type LucideIcon,
  SendHorizontal,
  Share2,
} from "lucide-react";

import { useAuth } from "@/components/auth/auth-provider";
import { getWorkspace, Workspace } from "@/lib/auth";

interface NavItem {
  label: string;
  icon: LucideIcon;
  href?: string;
  children?: { label: string; href?: string }[];
}

// An item without an href is shown as "Soon".
const navigation: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard, href: "/" },
  {
    label: "Feedback",
    icon: MessageSquare,
    children: [{ label: "All responses", href: "/responses" }, { label: "Surveys & forms", href: "/forms" }],
  },
  {
    label: "Customers & projects",
    icon: FolderOpen,
    children: [
      { label: "Projects", href: "/projects" },
      { label: "Customers" },
    ],
  },
  {
    label: "Intelligence",
    icon: ChartNoAxesCombined,
    children: [
      { label: "Insights", href: "/insights" },
      { label: "Reputation & social", href: "/reputation" },
      { label: "Actions", href: "/actions" },
    ],
  },
  { label: "Website setup", icon: Globe2, href: "/websites" },
  { label: "Website performance", icon: BarChart3, href: "/analytics" },
  { label: "Leads", icon: UserRoundPlus, href: "/leads" },
  { label: "Lead capture", icon: Magnet, href: "/widgets" },
  { label: "Campaigns", icon: Megaphone, href: "/campaigns" },
  { label: "Channels", icon: Share2, href: "/channels" },
  { label: "Publish", icon: SendHorizontal, href: "/publish" },
  { label: "Content studio", icon: BookOpen, href: "/studio" },
  {
    label: "Settings",
    icon: Settings2,
    children: [{ label: "Workspace", href: "/settings" }, { label: "Billing", href: "/billing" }, { label: "Team members" }],
  },
];

const row =
  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] transition";
const idle = "text-[#3f424c] hover:bg-[#f4f4f7]";
const current = "bg-[#edeef2] font-semibold text-[#17181c]";

function Soon() {
  return <span className="ml-auto text-[10px] text-[#a0a29c]">Soon</span>;
}

export function AppSidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  // A sidebar entry stays highlighted on any tab of its section.
  const onPage = (href?: string) => href === pathname || Boolean(sectionOf(pathname)?.some((tab) => tab.href === href));
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(
    () =>
      navigation.find((item) =>
        item.children?.some((child) => onPage(child.href)),
      )?.label ?? null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getWorkspace()
      .then(setWorkspace)
      .catch(() => setWorkspace(null));
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    function close(event: MouseEvent | KeyboardEvent) {
      const dismissed =
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !menuRef.current?.contains(event.target as Node);
      if (dismissed) setMenuOpen(false);
    }

    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  const initials = (user?.full_name ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  return (
    <aside className="sticky top-0 flex h-screen w-[250px] shrink-0 flex-col border-r border-[#e9eaef] bg-[#fbfbfd]">
      <div className="flex h-[76px] shrink-0 items-center gap-3 border-b border-[#e9eaef] px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#17181c] text-white">
          <Activity size={20} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[19px] font-semibold tracking-[-0.8px] text-[#17181c]">
            voquora
          </div>
          <div
            title={workspace?.name}
            className="truncate text-xs text-[#646875]"
          >
            {workspace?.name ?? "My workspace"}
          </div>
        </div>
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navigation.map((item) => {
          const Icon = item.icon;
          const icon = <Icon size={17} strokeWidth={1.8} />;

          if (item.children) {
            const open = openGroup === item.label;
            const active = item.children.some(
              (child) => onPage(child.href),
            );

            return (
              <div key={item.label}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenGroup(open ? null : item.label)}
                  className={`${row} ${idle} ${active ? "font-semibold text-[#17181c]" : ""}`}
                >
                  {icon}
                  {item.label}
                  <ChevronDown
                    size={15}
                    className={`ml-auto text-[#646875] transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
                  />
                </button>

                {open && (
                  <div className="mt-1 ml-5 space-y-1 border-l border-[#e9eaef] pl-3">
                    {item.children.map((child) =>
                      child.href ? (
                        <Link
                          key={child.label}
                          href={child.href}
                          className={`${row} ${onPage(child.href) ? current : idle}`}
                        >
                          {child.label}
                        </Link>
                      ) : (
                        <div
                          key={child.label}
                          className={`${row} text-[#646875]`}
                        >
                          {child.label}
                          <Soon />
                        </div>
                      ),
                    )}
                  </div>
                )}
              </div>
            );
          }

          return item.href ? (
            <Link
              key={item.label}
              href={item.href}
              className={`${row} ${pathname === item.href ? current : idle}`}
            >
              {icon}
              {item.label}
            </Link>
          ) : (
            <div key={item.label} className={`${row} text-[#646875]`}>
              {icon}
              {item.label}
              <Soon />
            </div>
          );
        })}
      </nav>

      <div ref={menuRef} className="relative border-t border-[#e9eaef] p-3">
        {menuOpen && (
          <div className="absolute right-3 bottom-full left-3 mb-2 rounded-xl border border-[#e9eaef] bg-[#fbfbfd] p-1 shadow-lg">
            <p className="truncate px-3 py-2 text-xs text-[#646875]">
              {user?.email}
            </p>
            <div className={`${row} text-[#646875]`}>
              <CircleHelp size={16} />
              Help & support
              <Soon />
            </div>
            <button type="button" onClick={logout} className={`${row} ${idle}`}>
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        )}

        <button
          type="button"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-[#f4f4f7]"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#edeef2] text-xs font-semibold text-[#17181c]">
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-[#17181c]">
              {user?.full_name}
            </span>
            <span className="block truncate text-xs text-[#646875] capitalize">
              {workspace?.role}
            </span>
          </span>
          <ChevronsUpDown size={15} className="text-[#646875]" />
        </button>
      </div>
    </aside>
  );
}
