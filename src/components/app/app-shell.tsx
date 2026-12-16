"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, FileText, Inbox, LogOut, Menu, Settings, UserCog, Users, X, Zap } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-workspace";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { WorkspaceContext } from "./workspace-context";

const nav = [
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/automations", label: "Automations", icon: Zap },
  { href: "/templates", label: "Templates", icon: FileText },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/team", label: "Team", icon: UserCog },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { workspace, workspaces, select, loading, error } = useWorkspace();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!loading && !error && workspaces.length === 0) router.replace("/onboarding");
  }, [loading, error, workspaces.length, router]);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-4 py-5">
        <Logo />
      </div>
      {workspaces.length > 1 && workspace && (
        <div className="px-3 pb-3">
          <select
            className="w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            value={workspace.id}
            onChange={(e) => select(e.target.value)}
            aria-label="Workspace"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
      )}
      {workspaces.length === 1 && workspace && (
        <p className="truncate px-4 pb-3 text-sm text-muted-foreground">{workspace.name}</p>
      )}
      <nav className="flex-1 space-y-1 px-3">
        {nav.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t p-3">
        <Button variant="ghost" className="w-full justify-start" onClick={() => void signOut()}>
          <LogOut /> Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r bg-card lg:block">{sidebar}</aside>
      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b bg-card px-4 py-3 lg:hidden">
        <Logo />
        <Button variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X /> : <Menu />}
        </Button>
      </div>
      {open && <aside className="fixed inset-0 top-14 z-20 bg-card lg:hidden">{sidebar}</aside>}
      <main className="lg:pl-60">
        <div className="mx-auto max-w-7xl p-4 pt-20 lg:p-8">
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
