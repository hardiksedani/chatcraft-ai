"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bot,
  CalendarDays,
  ClipboardList,
  ChevronsUpDown,
  FileText,
  Home,
  Inbox,
  LogOut,
  Menu,
  Plug,
  Send,
  Settings,
  ShoppingBag,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-workspace";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import { WorkspaceContext } from "./workspace-context";

interface NavItem {
  href?: string;
  label: string;
  icon: LucideIcon;
  section?: string;
  /** Planned for a later phase: shown, but not a link yet. */
  soon?: boolean;
}

const NAV: NavItem[] = [
  { href: "/overview", label: "Overview", icon: Home },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/campaigns", label: "Campaigns", icon: Send, section: "Grow" },
  { href: "/automations", label: "Automations", icon: Bot },
  { href: "/forms", label: "Forms", icon: ClipboardList },
  { href: "/templates", label: "Templates", icon: FileText },
  { href: "/orders", label: "Orders", icon: ShoppingBag, section: "Sell" },
  { href: "/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/analytics", label: "Analytics", icon: BarChart3, section: "Workspace" },
  { label: "Integrations", icon: Plug, soon: true },
  { href: "/team", label: "Team", icon: UserCog },
  { href: "/settings", label: "Settings", icon: Settings },
];

const ROLE_LABEL = { owner: "Owner", admin: "Admin", agent: "Agent" } as const;

interface AccountInfo {
  account: { connected: boolean; phoneNumber: string | null };
  settings: { auto_reply_enabled: boolean; chatbots_enabled: boolean };
}

function initials(text: string) {
  const parts = text.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2)).toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { workspace, workspaces, select, loading, error } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string | null>(null);
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loading && !error && workspaces.length === 0) router.replace("/onboarding");
  }, [loading, error, workspaces.length, router]);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        setEmail(data.user?.email ?? null);
        const name = data.user?.user_metadata?.full_name;
        setFullName(typeof name === "string" && name.trim() ? name.trim() : null);
      })
      .catch(() => undefined);
  }, []);

  const workspaceId = workspace?.id;
  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    waFetch<AccountInfo>(`/api/whatsapp/account?workspaceId=${workspaceId}`)
      .then((d) => !cancelled && setInfo(d))
      .catch(() => !cancelled && setInfo(null));
    return () => {
      cancelled = true;
    };
  }, [workspaceId, pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const automationsOn = info ? info.settings.auto_reply_enabled || info.settings.chatbots_enabled : null;

  const sidebar = (
    <div className="flex h-full flex-col gap-1 overflow-y-auto px-4 py-5">
      <Link href="/overview" className="hidden px-2 pb-4 lg:block" onClick={() => setOpen(false)}>
        <Logo />
      </Link>

      {workspace && (
        <div className="relative mb-3 flex items-center gap-2.5 rounded-2xl border border-line bg-[#FBFAFF] px-3 py-2.5">
          <span className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-[9px] bg-sun text-xs font-extrabold text-sun-ink">
            {initials(workspace.name)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold text-ink">{workspace.name}</span>
            <span className="text-xs text-subtle">{ROLE_LABEL[workspace.role]}</span>
          </span>
          {workspaces.length > 1 && (
            <>
              <ChevronsUpDown className="h-4 w-4 flex-none text-subtle" aria-hidden />
              <select
                className="absolute inset-0 cursor-pointer opacity-0"
                value={workspace.id}
                onChange={(e) => select(e.target.value)}
                aria-label="Switch workspace"
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      )}

      <nav aria-label="App" className="flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon, section, soon }) => {
          const active = !!href && (pathname === href || pathname.startsWith(`${href}/`));
          return (
            <div key={label}>
              {section && (
                <div className="px-3 pb-1 pt-3 text-[11.5px] font-bold uppercase tracking-[0.08em] text-faint">{section}</div>
              )}
              {soon || !href ? (
                <span
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-[14.5px] font-medium text-faint"
                  title="Coming in a later update"
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                  <span className="flex-1">{label}</span>
                  <span className="rounded-full bg-violet-wash px-2 py-0.5 text-[11px] font-bold text-violet-dark">Soon</span>
                </span>
              ) : (
                <Link
                  href={href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-[14.5px] transition-colors",
                    active
                      ? "bg-violet font-semibold text-white shadow-[0_8px_18px_rgba(106,61,245,0.28)]"
                      : "font-medium text-body hover:bg-violet-wash",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                  <span className="flex-1">{label}</span>
                </Link>
              )}
            </div>
          );
        })}
      </nav>

      <div className="mt-auto rounded-[18px] bg-ink p-4 text-white">
        <div className="text-sm font-bold">
          {automationsOn == null ? "Automations" : automationsOn ? "Automations are on" : "Automations are off"}
        </div>
        <p className="mt-1 text-[12.5px] leading-normal text-[#C9C3E6]">
          {automationsOn
            ? "Auto-replies and chatbots answer customers while your team is busy."
            : "Turn on auto-replies or a chatbot to answer customers any time."}
        </p>
        <Link href="/automations" onClick={() => setOpen(false)} className="mt-2.5 inline-block text-[13px] font-bold text-[#9BF2C9] hover:underline">
          Manage automations →
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] border-r border-line bg-white lg:block">{sidebar}</aside>

      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b border-line bg-white px-4 py-3 lg:hidden">
        <Link href="/overview">
          <Logo />
        </Link>
        <Button variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
          {open ? <X /> : <Menu />}
        </Button>
      </div>
      {open && <aside className="fixed inset-0 top-[61px] z-20 bg-white lg:hidden">{sidebar}</aside>}

      <main className="lg:pl-[248px]">
        <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-20 lg:px-8 lg:pt-6">
          <div className="mb-6 flex flex-wrap items-center justify-end gap-3">
            {info &&
              (info.account.connected ? (
                <span className="flex items-center gap-2 rounded-xl bg-mint-soft px-3 py-2 text-[13.5px] font-semibold text-mint-dark">
                  <span className="h-2 w-2 rounded-full bg-mint" />
                  {info.account.phoneNumber ? `${info.account.phoneNumber} connected` : "WhatsApp connected"}
                </span>
              ) : (
                <Link
                  href="/settings"
                  className="flex items-center gap-2 rounded-xl bg-coral-soft px-3 py-2 text-[13.5px] font-semibold text-coral-text hover:underline"
                >
                  <span className="h-2 w-2 rounded-full bg-coral" />
                  Connect WhatsApp
                </Link>
              ))}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Account menu"
                className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-violet text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {fullName || email ? initials(fullName ?? email!) : "…"}
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-line bg-white p-2 shadow-[0_18px_40px_rgba(46,22,140,0.16)]">
                  {(fullName || email) && (
                    <div className="px-3 py-2">
                      {fullName && <p className="truncate text-sm font-semibold text-ink">{fullName}</p>}
                      {email && <p className="truncate text-sm text-subtle">{email}</p>}
                    </div>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void signOut()}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-violet-wash"
                  >
                    <LogOut className="h-4 w-4" aria-hidden /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>

          {error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : workspace ? (
            <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>
          ) : (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
        </div>
      </main>
    </div>
  );
}
