import Link from "next/link";
import { Bot, Inbox, KeyRound, ShieldCheck, Users, Zap } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

const features = [
  { icon: Inbox, title: "Shared inbox", text: "Every WhatsApp chat in one place, with delivery and read ticks." },
  { icon: Zap, title: "Auto-replies", text: "Answer common questions by keyword, any time of day." },
  { icon: Bot, title: "Chatbots", text: "Multi-step flows with buttons and questions that collect answers." },
  { icon: Users, title: "Contacts", text: "Tags, status and opt-out handling for every customer." },
  { icon: KeyRound, title: "API and n8n", text: "Send from your own tools with an API key. Every message lands in the inbox." },
  { icon: ShieldCheck, title: "Your own number", text: "Official WhatsApp Cloud API. Your account stays yours, and tokens are encrypted." },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex gap-2">
          <Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button>
          <Button asChild><Link href="/signup">Get started</Link></Button>
        </div>
      </header>

      <section className="mx-auto max-w-3xl px-6 py-20 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          WhatsApp that answers, follows up and sells while you work
        </h1>
        <p className="mt-6 text-lg text-muted-foreground">
          ChatCraft AI gives your team one inbox for WhatsApp, plus chatbots and auto-replies that handle the
          repetitive questions, on the official Cloud API with your own number.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg"><Link href="/signup">Create your workspace</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/login">Sign in</Link></Button>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-6 pb-24 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-xl border bg-card p-6">
            <Icon className="mb-3 h-6 w-6 text-primary" />
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </div>
        ))}
      </section>

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} ChatCraft AI
      </footer>
    </div>
  );
}
