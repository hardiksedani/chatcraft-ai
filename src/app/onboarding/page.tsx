"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

export default function OnboardingPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { data, error } = await createClient().rpc("create_workspace", { p_name: name });
      if (error) throw error;
      window.localStorage.setItem("chatcraft.workspace", (data as { id: string }).id);
      router.push("/settings");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the workspace");
      setSaving(false);
    }
  }

  return (
    <div className="cc-dots cc-auth flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <Logo className="mb-2 text-lg" />
          <CardTitle className="text-2xl">Name your workspace</CardTitle>
          <CardDescription>Usually your business name. You can invite your team to it later.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ws">Business name</Label>
              <Input id="ws" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>Create workspace</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
