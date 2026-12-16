"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { safeRedirect } from "@/lib/safe-redirect";

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  // After signup, an invite link brings people back to the invite; otherwise to onboarding.
  const next = safeRedirect(params.get("redirect"), "/onboarding");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName }, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
      if (data.session) {
        // Email confirmation is off in Supabase: continue straight away.
        router.push(next);
        router.refresh();
        return;
      }
      setCheckEmail(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Signup failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="cc-dots cc-auth flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        {checkEmail ? (
          <CardHeader className="items-center text-center">
            <MailCheck className="mb-2 h-10 w-10 text-primary" />
            <CardTitle className="text-2xl">Check your inbox</CardTitle>
            <CardDescription>We sent a confirmation link to {email}. Open it to finish setting up your workspace.</CardDescription>
          </CardHeader>
        ) : (
          <>
            <CardHeader className="items-center text-center">
              <Logo className="mb-2 text-lg" />
              <CardTitle className="text-2xl">Create your account</CardTitle>
              <CardDescription>Start automating WhatsApp for your business</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSignup} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Your name</Label>
                  <Input id="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Work email</Label>
                  <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating account..." : "Create account"}
                </Button>
              </form>
              <p className="mt-4 text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link href={next === "/onboarding" ? "/login" : `/login?redirect=${encodeURIComponent(next)}`} className="text-primary hover:underline">Sign in</Link>
              </p>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
