"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, UserPlus } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatRelativeTime } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WorkspaceInvite, WorkspaceMember } from "@/lib/whatsapp/types";

const ROLE_HELP: Record<string, string> = {
  owner: "Everything, including billing later",
  admin: "Connect WhatsApp, manage the team, API keys and settings",
  agent: "Inbox, contacts and automations",
};

export default function TeamPage() {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const isAdmin = role !== "agent";
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invites, setInvites] = useState<WorkspaceInvite[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"agent" | "admin">("agent");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await waFetch<{ members: WorkspaceMember[]; invites: WorkspaceInvite[]; me: { userId: string } }>(
        `/api/workspace/members?workspaceId=${workspaceId}`,
      );
      setMembers(data.members);
      setInvites(data.invites);
      setMe(data.me.userId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load the team");
    }
  }, [workspaceId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const data = await waFetch<{ link: string }>("/api/workspace/invites", {
        method: "POST",
        body: JSON.stringify({ workspaceId, email, role: inviteRole }),
      });
      setLink(data.link);
      setEmail("");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the invite");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(member: WorkspaceMember, newRole: string) {
    try {
      await waFetch(`/api/workspace/members/${member.user_id}`, {
        method: "PATCH",
        body: JSON.stringify({ workspaceId, role: newRole }),
      });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the role");
    }
  }

  async function remove(member: WorkspaceMember) {
    const leaving = member.user_id === me;
    const who = member.display_name || member.email || "this person";
    if (!window.confirm(leaving ? "Leave this workspace?" : `Remove ${who}? Their chats go back to Unassigned.`)) return;
    try {
      await waFetch(`/api/workspace/members/${member.user_id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      if (leaving) {
        window.localStorage.removeItem("chatcraft.workspace");
        window.location.href = "/overview";
        return;
      }
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove");
    }
  }

  async function cancelInvite(inviteRow: WorkspaceInvite) {
    try {
      await waFetch(`/api/workspace/invites/${inviteRow.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel the invite");
    }
  }

  return (
    <>
      <PageHeader title="Team" description="Who can use this workspace's inbox" />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Members</CardTitle>
              <CardDescription>{members.length} {members.length === 1 ? "person" : "people"}</CardDescription>
            </CardHeader>
            <CardContent className="divide-y">
              {members.map((m) => (
                <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {m.display_name || m.email}
                      {m.user_id === me && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    </p>
                    <p className="text-sm text-muted-foreground">{m.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isAdmin && m.role !== "owner" ? (
                      <select
                        className="rounded-xl border border-input bg-card px-2 py-1 text-sm"
                        value={m.role}
                        onChange={(e) => void changeRole(m, e.target.value)}
                        aria-label="Role"
                      >
                        <option value="agent">Agent</option>
                        <option value="admin">Admin</option>
                      </select>
                    ) : (
                      <Badge variant={m.role === "owner" ? "default" : "secondary"} title={ROLE_HELP[m.role]}>
                        {m.role[0].toUpperCase() + m.role.slice(1)}
                      </Badge>
                    )}
                    {m.role !== "owner" && (isAdmin || m.user_id === me) && (
                      <Button variant="ghost" size="sm" onClick={() => void remove(m)}>
                        {m.user_id === me ? "Leave" : "Remove"}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {isAdmin && invites.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Pending invites</CardTitle>
              </CardHeader>
              <CardContent className="divide-y">
                {invites.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">{i.email}</p>
                      <p className="text-muted-foreground">
                        {i.role === "admin" ? "Admin" : "Agent"} · sent {formatRelativeTime(i.created_at)} · expires{" "}
                        {new Date(i.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => void cancelInvite(i)}>Cancel</Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {isAdmin && (
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5" /> Invite someone</CardTitle>
              <CardDescription>You get a link to send them. It works once, for that email, for 7 days.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={invite} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="invite-email">Email</Label>
                  <Input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="invite-role">Role</Label>
                  <select
                    id="invite-role"
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as "agent" | "admin")}
                  >
                    <option value="agent">Agent: {ROLE_HELP.agent}</option>
                    <option value="admin">Admin: {ROLE_HELP.admin}</option>
                  </select>
                </div>
                <Button type="submit" className="w-full" disabled={busy}>Create invite link</Button>
              </form>
              {link && (
                <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                  <p className="font-medium">Send this link to them. It is shown only once.</p>
                  <div className="flex gap-2">
                    <Input readOnly value={link} className="font-mono text-xs" />
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Copy link"
                      onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Copied"))}
                    >
                      <Copy />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
