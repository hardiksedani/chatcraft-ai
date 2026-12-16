import Link from "next/link";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  ClipboardCheck,
  Code,
  Inbox,
  Mic,
  Play,
  Plus,
  QrCode,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { HeroScene } from "@/components/marketing/hero-scene";
import { IntegrationsOrbit } from "@/components/marketing/integrations-orbit";
import { UseCases } from "@/components/marketing/use-cases";

const WORKS_WITH = ["Shopify", "WooCommerce", "Razorpay", "Stripe", "Google Sheets", "HubSpot", "Zapier", "n8n", "Calendly"];

const FUNNEL = [
  { label: "Sent", pct: 100 },
  { label: "Delivered", pct: 94 },
  { label: "Read", pct: 68 },
  { label: "Replied", pct: 23 },
];

const FEATURES: { title: string; body: string; icon: LucideIcon; tone: string }[] = [
  { title: "Shared team inbox", body: "Every chat in one place, live. Assign, close and reply as a team without stepping on each other.", icon: Inbox, tone: "bg-violet-soft text-violet-dark" },
  { title: "Built-in CRM", body: "Contacts with tags, notes, stages and segments. See every lead’s full history next to the chat.", icon: Users, tone: "bg-sky-soft text-sky-text" },
  { title: "Appointment booking", body: "Customers pick a slot in chat. Reminders go out the day before, with one-tap reschedule.", icon: CalendarDays, tone: "bg-sun-soft text-sun-text" },
  { title: "WhatsApp forms", body: "Collect leads, feedback and orders with native forms that fill in right inside WhatsApp.", icon: ClipboardCheck, tone: "bg-mint-soft text-mint-dark" },
  { title: "Analytics that matter", body: "Delivery and read rates, reply times, campaign results and revenue from chats, on one screen.", icon: BarChart3, tone: "bg-coral-soft text-coral-text" },
  { title: "Links, QR and website widget", body: "Start chats from your site, Instagram bio, packaging or a click-to-WhatsApp ad.", icon: QrCode, tone: "bg-violet-soft text-violet-dark" },
  { title: "Voice notes, understood", body: "Customers send a voice note; the AI reads it and replies in text. Works in Hindi and English.", icon: Mic, tone: "bg-sky-soft text-sky-text" },
  { title: "API, webhooks and n8n", body: "Send and receive from your own systems. Every message lands in the inbox next to the chat.", icon: Code, tone: "bg-sun-soft text-sun-text" },
  { title: "Agencies and white label", body: "Run many client workspaces under your own brand and domain, with separate billing.", icon: Building2, tone: "bg-mint-soft text-mint-dark" },
];

const PRODUCTS = [
  { name: "Truffle cake", price: "₹1,250", bg: "#6B2E1A" },
  { name: "Red velvet", price: "₹1,100", bg: "#B3263E" },
  { name: "Cupcakes x6", price: "₹480", bg: "#F2B8C6" },
];

const CONNECTOR_GROUPS = [
  "Store: Shopify, WooCommerce",
  "Payments: Razorpay, Stripe",
  "CRM: HubSpot, Salesforce",
  "Shipping: Shiprocket",
  "Calendar: Google, Calendly",
  "AI: OpenAI, Claude, Gemini",
  "Data: Google Sheets",
  "Automation: Zapier, n8n",
];

const STEPS = [
  { n: "1", title: "Connect your number", body: "Link your WhatsApp Business number through Meta in a few clicks. Your number and data stay yours.", tone: "bg-violet-soft text-violet-dark" },
  { n: "2", title: "Pick a flow or train your AI", body: "Start from an industry template, or upload your FAQs and menu so the AI agent answers like you.", tone: "bg-mint-soft text-mint-dark" },
  { n: "3", title: "Go live and grow", body: "Invite your team, launch a campaign and watch replies, bookings and payments come in.", tone: "bg-coral-soft text-coral-text" },
];

/**
 * Plan prices. Set each `price` (for example "₹1,499") when pricing is final;
 * while it is null the card says "Launch price soon".
 */
const PLANS: {
  name: string;
  price: string | null;
  for: string;
  items: string[];
  cta: string;
  href: string;
  featured?: boolean;
}[] = [
  {
    name: "Starter",
    price: null,
    for: "For small shops getting organised on WhatsApp.",
    items: ["1 number, 2 team seats", "Shared inbox and contacts", "Keyword auto-replies", "Templates and broadcasts", "Basic analytics"],
    cta: "Start free",
    href: "/signup",
  },
  {
    name: "Growth",
    price: null,
    for: "For teams selling and supporting every day.",
    items: ["5 team seats", "AI agent and flow builder", "Campaigns, drips and segments", "Payments and bookings", "All connectors and API"],
    cta: "Start free trial",
    href: "/signup",
    featured: true,
  },
  {
    name: "Scale",
    price: null,
    for: "For brands and agencies with many numbers.",
    items: ["Unlimited seats", "Multiple numbers and workspaces", "White label and custom domain", "Priority support", "Dedicated onboarding"],
    cta: "Talk to us",
    href: "/signup",
  },
];

const FAQS = [
  { q: "Do I need the WhatsApp Business API?", a: "ChatCraft AI connects to the official WhatsApp Cloud API from Meta. We guide you through linking your number; there is no separate API provider to pay." },
  { q: "Can I keep using my current number?", a: "Yes, as long as it is moved off the WhatsApp app. Your number and your Meta business account stay in your name." },
  { q: "How does the AI agent learn my business?", a: "Upload your FAQs, menu, price list or policies. The agent answers from them, and hands the chat to your team when it is not sure." },
  { q: "What does Meta charge?", a: "Meta charges per conversation for template messages. Those charges are billed by Meta at cost, separate from your plan." },
  { q: "Can my team share one number?", a: "Yes. Everyone works from one shared inbox with roles, assignment and Mine and Unassigned queues." },
];

function Eyebrow({ children, className = "text-violet" }: { children: React.ReactNode; className?: string }) {
  return <p className={`text-sm font-bold uppercase tracking-[0.12em] ${className}`}>{children}</p>;
}

export default function HomePage() {
  return (
    <div className="overflow-hidden bg-white text-ink">
      {/* nav */}
      <header className="mx-auto flex max-w-[1240px] items-center gap-3 px-5 py-5 sm:gap-6 sm:px-8">
        <Link href="/" aria-label="ChatCraft AI home">
          <Logo className="text-lg sm:text-[21px]" />
        </Link>
        <nav aria-label="Main" className="ml-auto hidden gap-7 text-[15px] font-medium text-body md:flex">
          <a href="#features" className="hover:text-violet">Features</a>
          <a href="#integrations" className="hover:text-violet">Integrations</a>
          <a href="#usecases" className="hover:text-violet">Use cases</a>
          <a href="#pricing" className="hover:text-violet">Pricing</a>
          <a href="#faq" className="hover:text-violet">FAQ</a>
        </nav>
        <div className="ml-auto flex flex-none items-center gap-1 sm:gap-2.5 md:ml-0">
          <Link href="/login" className="px-2 py-2.5 text-sm font-semibold text-ink hover:text-violet sm:px-3.5 sm:text-[15px]">
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-xl bg-violet px-3.5 py-2.5 text-sm font-semibold text-white sm:px-5 sm:py-3 sm:text-[15px] shadow-[0_8px_20px_rgba(106,61,245,0.28)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(106,61,245,0.35)]"
          >
            Start free
          </Link>
        </div>
      </header>

      {/* hero */}
      <section id="top" className="cc-dots relative">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-10 px-6 pb-20 pt-14 sm:px-8 lg:pb-[88px] lg:pt-16">
          <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-6">
            <span className="flex items-center gap-2.5 self-start rounded-full border border-[#E4DEFF] bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] font-semibold text-body shadow-[0_4px_12px_rgba(46,22,140,0.06)]">
              <span className="rounded-full bg-mint px-2.5 py-0.5 text-xs text-mint-ink">New</span>
              AI agents that reply like your best salesperson
            </span>
            <h1 className="font-display text-[44px] font-extrabold leading-[1.04] tracking-[-0.035em] sm:text-[56px] lg:text-[66px]">
              Sell, support and grow on{" "}
              <span className="relative whitespace-nowrap text-violet">
                WhatsApp
                <svg aria-hidden className="absolute -bottom-2 left-0 h-3.5 w-full" viewBox="0 0 300 14" preserveAspectRatio="none">
                  <path d="M2 10 C80 2 220 2 298 9" fill="none" stroke="#19C37D" strokeWidth="5" strokeLinecap="round" />
                </svg>
              </span>
              , on autopilot.
            </h1>
            <p className="max-w-[540px] text-lg leading-relaxed text-body sm:text-[19px]">
              One platform for your team inbox, AI chatbots, broadcast campaigns, payments and bookings. Built on the official
              WhatsApp Cloud API, with your own number.
            </p>
            <div className="flex flex-wrap gap-3.5">
              <Link
                href="/signup"
                className="rounded-[14px] bg-violet px-7 py-4 text-[17px] font-bold text-white shadow-[0_10px_24px_rgba(106,61,245,0.32)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(106,61,245,0.38)]"
              >
                Start free
              </Link>
              <a
                href="#how"
                className="flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-line-strong bg-white px-6 py-4 text-[17px] font-semibold text-ink hover:bg-violet-wash"
              >
                <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-mint">
                  <Play className="h-3 w-3 fill-mint-ink text-mint-ink" aria-hidden />
                </span>
                See how it works
              </a>
            </div>
            <div className="flex flex-wrap gap-5 text-sm font-medium text-body">
              {["Official Meta Cloud API", "Your number, your data", "No card to start"].map((t) => (
                <span key={t} className="flex items-center gap-2">
                  <Check className="h-[18px] w-[18px] text-mint" strokeWidth={2.6} aria-hidden />
                  {t}
                </span>
              ))}
            </div>
          </div>
          <HeroScene />
        </div>
      </section>

      {/* works with */}
      <section className="border-y border-line bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-9 gap-y-4 px-6 py-6 text-[15px] font-bold text-faint sm:px-8">
          <span className="text-[13px] font-semibold uppercase tracking-[0.1em] text-body">Works with</span>
          {WORKS_WITH.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      </section>

      {/* features */}
      <section id="features" className="mx-auto max-w-[1240px] px-6 pb-20 pt-24 sm:px-8">
        <div className="mx-auto mb-14 max-w-[760px] text-center">
          <Eyebrow>One platform, every tool</Eyebrow>
          <h2 className="mb-3.5 mt-3 font-display text-4xl font-bold leading-[1.1] tracking-[-0.03em] sm:text-5xl">
            Everything you need to run WhatsApp like a business
          </h2>
          <p className="text-lg leading-relaxed text-body">
            Stop juggling five apps. Inbox, automation, marketing, sales and payments live in one place.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-[22px] md:grid-cols-2 lg:grid-cols-6">
          <article className="cc-lift rounded-[26px] bg-violet-wash p-[30px] shadow-[0_1px_0_#E4DEFF] lg:col-span-3">
            <span className="inline-block rounded-full bg-violet px-3 py-1 text-xs font-bold text-white">AI</span>
            <h3 className="mb-2 mt-4 font-display text-[26px] font-bold">AI chatbot and flow builder</h3>
            <p className="mb-5 text-base leading-relaxed text-body">
              Drag and drop a flow, or let the AI agent answer from your FAQs, menu and policies. It hands over to a person when it should.
            </p>
            <div aria-hidden className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-[14px] bg-white px-3.5 py-3 text-[13px] font-semibold shadow-[0_6px_16px_rgba(46,22,140,0.08)]">Customer says “price”</span>
              <span className="h-0.5 w-7 bg-[#B9A4FF]" />
              <span className="rounded-[14px] bg-violet px-3.5 py-3 text-[13px] font-semibold text-white shadow-[0_6px_16px_rgba(106,61,245,0.3)]">AI answers with menu</span>
              <span className="h-0.5 w-7 bg-[#B9A4FF]" />
              <span className="rounded-[14px] bg-white px-3.5 py-3 text-[13px] font-semibold shadow-[0_6px_16px_rgba(46,22,140,0.08)]">Hand to Priya</span>
            </div>
          </article>
          <article className="cc-lift rounded-[26px] bg-coral-soft p-[30px] shadow-[0_1px_0_#FFE0D6] lg:col-span-3">
            <span className="inline-block rounded-full bg-coral px-3 py-1 text-xs font-bold text-coral-ink">Marketing</span>
            <h3 className="mb-2 mt-4 font-display text-[26px] font-bold">Broadcast campaigns and drips</h3>
            <p className="mb-5 text-base leading-relaxed text-body">
              Send offers to the right segment, schedule follow-ups, and win back abandoned carts. See sent, read and replied for every send.
            </p>
            <div aria-hidden className="flex flex-col gap-2">
              {FUNNEL.map((b) => (
                <div key={b.label} className="flex items-center gap-3 text-[13px] font-semibold">
                  <span className="w-[76px] text-body">{b.label}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded-md bg-[#FFE0D6]">
                    <span className="block h-full rounded-md bg-coral" style={{ width: `${b.pct}%` }} />
                  </span>
                </div>
              ))}
            </div>
          </article>
          {FEATURES.map(({ title, body, icon: Icon, tone }) => (
            <article
              key={title}
              className="cc-lift flex flex-col gap-2.5 rounded-[22px] border border-line bg-white p-[26px] shadow-[0_6px_18px_rgba(46,22,140,0.05)] lg:col-span-2"
            >
              <span className={`flex h-12 w-12 items-center justify-center rounded-[14px] ${tone}`}>
                <Icon className="h-[23px] w-[23px]" strokeWidth={2.1} aria-hidden />
              </span>
              <h3 className="mt-2 font-display text-[19px] font-bold">{title}</h3>
              <p className="text-[15px] leading-relaxed text-body">{body}</p>
            </article>
          ))}
          <article className="cc-lift flex flex-wrap items-center gap-8 rounded-[26px] bg-mint-soft p-[34px] shadow-[0_1px_0_#C9F2DC] md:col-span-2 lg:col-span-6">
            <div className="flex-[1_1_420px]">
              <span className="inline-block rounded-full bg-mint px-3 py-1 text-xs font-bold text-mint-ink">Commerce</span>
              <h3 className="mb-2 mt-4 font-display text-[28px] font-bold">Sell inside the chat</h3>
              <p className="text-base leading-relaxed text-[#2F4A3D]">
                Share your catalogue, take payment with a link, confirm the order and send tracking updates, all without leaving WhatsApp. Cash on delivery too.
              </p>
            </div>
            <div aria-hidden className="grid flex-[1_1_420px] grid-cols-3 gap-3.5">
              {PRODUCTS.map((p) => (
                <div key={p.name} className="overflow-hidden rounded-[18px] bg-white shadow-[0_10px_24px_rgba(11,122,76,0.12)]">
                  <div className="h-[86px]" style={{ background: p.bg }} />
                  <div className="p-3">
                    <div className="text-[13px] font-bold">{p.name}</div>
                    <div className="mt-0.5 text-[13px] text-[#2F4A3D]">{p.price}</div>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>

      {/* integrations */}
      <section id="integrations" className="bg-night text-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-10 px-6 py-24 sm:px-8">
          <div className="min-w-0 flex-[1_1_400px]">
            <Eyebrow className="text-[#9BF2C9]">Connectors</Eyebrow>
            <h2 className="mb-4 mt-3 font-display text-4xl font-bold leading-[1.1] tracking-[-0.03em] sm:text-[46px]">
              Plugs into the tools you already sell with
            </h2>
            <p className="mb-7 text-lg leading-relaxed text-[#C9C3E6]">
              Store, payments, CRM, calendar, sheets and AI models. Connect in a click, or build your own with the REST API, webhooks, Zapier or n8n.
            </p>
            <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 text-[15px] text-[#E7E3FA] sm:grid-cols-2">
              {CONNECTOR_GROUPS.map((g) => (
                <span key={g}>{g}</span>
              ))}
            </div>
          </div>
          <IntegrationsOrbit />
        </div>
      </section>

      {/* use cases */}
      <section id="usecases" className="mx-auto max-w-[1240px] px-6 py-24 sm:px-8">
        <div className="mx-auto mb-10 max-w-[720px] text-center">
          <Eyebrow className="text-coral-text">Use cases</Eyebrow>
          <h2 className="mt-3 font-display text-4xl font-bold leading-[1.1] tracking-[-0.03em] sm:text-[46px]">Ready-made flows for your industry</h2>
        </div>
        <UseCases />
      </section>

      {/* how it works */}
      <section id="how" className="border-y border-line bg-[#FBFAFF]">
        <div className="mx-auto max-w-[1240px] px-6 py-[90px] sm:px-8">
          <h2 className="mb-11 text-center font-display text-4xl font-bold tracking-[-0.03em] sm:text-[44px]">Live in three steps</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-3xl border border-line bg-white p-[30px]">
                <span className={`flex h-[46px] w-[46px] items-center justify-center rounded-[14px] font-display text-xl font-extrabold ${s.tone}`}>{s.n}</span>
                <h3 className="mb-2 mt-[18px] font-display text-[21px] font-bold">{s.title}</h3>
                <p className="text-[15.5px] leading-relaxed text-body">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* pricing */}
      <section id="pricing" className="mx-auto max-w-[1240px] px-6 py-24 sm:px-8">
        <div className="mx-auto mb-12 max-w-[720px] text-center">
          <Eyebrow>Pricing</Eyebrow>
          <h2 className="my-3 font-display text-4xl font-bold tracking-[-0.03em] sm:text-[46px]">Simple plans that grow with you</h2>
          <p className="text-[17px] text-body">Meta&apos;s own conversation charges are billed by Meta at cost.</p>
        </div>
        <div className="grid items-stretch gap-6 md:grid-cols-3">
          {PLANS.map((pl) => (
            <div
              key={pl.name}
              className={`flex flex-col gap-[18px] rounded-[28px] border-[1.5px] p-[34px] ${
                pl.featured
                  ? "border-ink bg-ink text-white shadow-[0_30px_60px_rgba(18,13,46,0.30)]"
                  : "border-line bg-white text-ink shadow-[0_8px_24px_rgba(46,22,140,0.06)]"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <h3 className="font-display text-[22px] font-bold">{pl.name}</h3>
                {pl.featured && <span className="rounded-full bg-mint px-2.5 py-1 text-xs font-bold text-mint-ink">Most popular</span>}
              </div>
              <div>
                {pl.price ? (
                  <>
                    <span className="font-display text-[40px] font-extrabold">{pl.price}</span>
                    <span className="text-[15px] opacity-80"> / month</span>
                  </>
                ) : (
                  <span className="font-display text-[28px] font-extrabold">Launch price soon</span>
                )}
              </div>
              <p className="text-[15px] leading-relaxed opacity-85">{pl.for}</p>
              <ul className="flex flex-col gap-2.5 text-[15px]">
                {pl.items.map((it) => (
                  <li key={it} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-[18px] w-[18px] flex-none text-mint" strokeWidth={2.8} aria-hidden />
                    {it}
                  </li>
                ))}
              </ul>
              <Link
                href={pl.href}
                className={`mt-auto rounded-[14px] p-[15px] text-center text-base font-bold ${
                  pl.featured ? "bg-mint text-mint-ink hover:brightness-95" : "bg-violet-soft text-violet-dark hover:bg-[#E2DBFD]"
                }`}
              >
                {pl.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* faq */}
      <section id="faq" className="mx-auto max-w-[860px] px-6 pb-24 sm:px-8">
        <h2 className="mb-8 text-center font-display text-4xl font-bold tracking-[-0.03em] sm:text-[44px]">Questions, answered</h2>
        <div className="flex flex-col gap-3">
          {FAQS.map((f) => (
            <details key={f.q} className="cc-faq rounded-[18px] border border-line bg-[#FBFAFF] px-6 py-5">
              <summary className="flex items-center gap-3 text-[17px] font-bold">
                {f.q}
                <span aria-hidden className="cc-faq-icon ml-auto flex h-7 w-7 flex-none items-center justify-center rounded-full bg-violet-soft text-violet transition-transform">
                  <Plus className="h-4 w-4" />
                </span>
              </summary>
              <p className="mt-3 text-base leading-relaxed text-body">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* cta */}
      <section className="px-6 pb-20 sm:px-8">
        <div className="relative mx-auto flex max-w-[1176px] flex-wrap items-center gap-8 overflow-hidden rounded-[36px] bg-violet px-8 py-16 text-white sm:px-12 sm:py-[70px]">
          <div aria-hidden className="cc-sphere cc-sphere-mint absolute -right-20 -top-[120px] h-[380px] w-[380px] opacity-90" />
          <div aria-hidden className="cc-sphere cc-sphere-sun absolute -bottom-[70px] right-[260px] h-[140px] w-[140px]" />
          <div className="relative flex-[1_1_520px]">
            <h2 className="mb-3 font-display text-4xl font-bold leading-[1.08] tracking-[-0.03em] sm:text-[46px]">
              Your next 100 customers are already on WhatsApp.
            </h2>
            <p className="text-lg text-[#E7E3FA]">Create a workspace, connect your number and go live today.</p>
          </div>
          <Link
            href="/signup"
            className="relative rounded-2xl bg-white px-[30px] py-[18px] text-[17px] font-extrabold text-violet-dark transition hover:-translate-y-0.5"
          >
            Start free
          </Link>
        </div>
      </section>

      <footer className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-5 border-t border-line px-6 py-8 text-sm text-subtle sm:px-8">
        <span className="font-display font-extrabold text-ink">ChatCraft AI</span>
        <span>© {new Date().getFullYear()}</span>
        <span className="ml-auto flex gap-5">
          <a href="#features" className="hover:text-violet">Features</a>
          <a href="#pricing" className="hover:text-violet">Pricing</a>
          <Link href="/login" className="hover:text-violet">Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
