"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";

interface InviteInfo {
  workspaceName: string;
  email: string;
  role: string;
}

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedInAs, setSignedInAs] = useState<string | null | undefined>(undefined);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [res, auth] = await Promise.all([
        fetch(`/api/invites/accept?token=${encodeURIComponent(token)}`),
        createClient().auth.getUser(),
      ]);
      const data = await res.json().catch(() => ({}));
      if (!active) return;
      if (res.ok) setInfo(data as InviteInfo);
      else setError((data as { error?: string }).error ?? "This invite link is not valid.");
      setSignedInAs(auth.data.user?.email ?? null);
    })();
    return () => {
      active = false;
    };
  }, [token]);

  async function join() {
    setJoining(true);
    try {
      const res = await fetch("/api/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? "Could not join");
      window.localStorage.setItem("chatcraft.workspace", (data as { workspaceId: string }).workspaceId);
      toast.success(`You joined ${info?.workspaceName}`);
      router.push("/overview");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not join");
      setJoining(false);
    }
  }

  async function switchAccount() {
    await createClient().auth.signOut();
    router.push(`/login?redirect=${encodeURIComponent(`/invite/${token}`)}`);
  }

  const back = encodeURIComponent(`/invite/${token}`);

  return (
    <div className="cc-dots cc-auth flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <Logo className="mb-2 text-lg" />
          {error ? (
            <>
              <CardTitle className="text-2xl">Invite not available</CardTitle>
              <CardDescription>{error}</CardDescription>
            </>
          ) : info ? (
            <>
              <CardTitle className="text-2xl">Join {info.workspaceName}</CardTitle>
              <CardDescription>
                You were invited as {info.role === "admin" ? "an admin" : "an agent"} using {info.email}.
              </CardDescription>
            </>
          ) : (
            <CardDescription>Checking your invite…</CardDescription>
          )}
        </CardHeader>
        {info && signedInAs !== undefined && (
          <CardContent className="space-y-3">
            {signedInAs === null ? (
              <>
                <Button asChild className="w-full">
                  <Link href={`/signup?redirect=${back}&email=${encodeURIComponent(info.email)}`}>Create an account</Link>
                </Button>
                <Button asChild variant="outline" className="w-full">
                  <Link href={`/login?redirect=${back}`}>I already have an account</Link>
                </Button>
              </>
            ) : signedInAs.toLowerCase() === info.email ? (
              <Button className="w-full" onClick={() => void join()} disabled={joining}>
                {joining ? "Joining…" : `Join ${info.workspaceName}`}
              </Button>
            ) : (
              <>
                <p className="text-center text-sm text-muted-foreground">
                  You are signed in as {signedInAs}. This invite is for {info.email}.
                </p>
                <Button variant="outline" className="w-full" onClick={() => void switchAccount()}>
                  Sign in with {info.email}
                </Button>
              </>
            )}
          </CardContent>
        )}
      </Card>
    </div>
  );
}
