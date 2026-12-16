"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const CASES = {
  shop: {
    label: "E-commerce",
    title: "Online stores",
    body: "Turn chats into orders and bring back customers who left without paying.",
    points: ["Abandoned cart reminders with a payment link", "Order confirmation and shipping updates", "Catalogue browsing and checkout in chat"],
    q: "Is the blue kurta available in M?",
    a: "Yes! 3 left in M. Want me to reserve one and send a payment link?",
    buttons: ["Reserve it", "Show more colours"],
  },
  edu: {
    label: "Education",
    title: "Coaching and education",
    body: "Answer course questions at any hour and keep students on track.",
    points: ["Course info and fee answers from your brochure", "Class reminders and homework nudges", "Lead capture form for new batches"],
    q: "When does the next JEE batch start?",
    a: "The weekend batch starts on 6 Jan. Shall I book a free demo class?",
    buttons: ["Book demo", "See fees"],
  },
  clinic: {
    label: "Clinics and salons",
    title: "Clinics and salons",
    body: "Fill your calendar without phone calls, and cut no-shows.",
    points: ["Self-serve booking with open slots", "Reminders the day before, with reschedule", "Post-visit feedback and rebooking"],
    q: "Can I book a haircut on Saturday?",
    a: "Saturday has 11 am, 2 pm and 5 pm free. Which works?",
    buttons: ["11 am", "2 pm", "5 pm"],
  },
  estate: {
    label: "Real estate",
    title: "Real estate",
    body: "Qualify buyers fast and route hot leads to the right agent.",
    points: ["Budget and location questions before handoff", "Brochures and site-visit booking", "Leads synced to your CRM"],
    q: "Looking for a 2BHK in Thane under 90L",
    a: "I have 4 matches. Want the brochures, or a site visit this weekend?",
    buttons: ["Send brochures", "Book a visit"],
  },
  food: {
    label: "Restaurants",
    title: "Restaurants and cafés",
    body: "Take orders and table bookings while the kitchen stays busy.",
    points: ["Menu with prices and today’s specials", "Table reservations with confirmations", "Festival offers to past customers"],
    q: "Table for 4 tonight at 8?",
    a: "Booked! Table for 4 at 8 pm tonight. See you soon.",
    buttons: ["Add a note", "Change time"],
  },
} as const;

type CaseId = keyof typeof CASES;

export function UseCases() {
  const [tab, setTab] = useState<CaseId>("shop");
  const uc = CASES[tab];

  return (
    <>
      <div role="tablist" aria-label="Industry" className="mb-9 flex flex-wrap justify-center gap-2.5">
        {(Object.keys(CASES) as CaseId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`uc-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="uc-panel"
            onClick={() => setTab(id)}
            className={cn(
              "rounded-full border-[1.5px] px-5 py-3 text-[15px] font-semibold transition-colors",
              tab === id ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:bg-violet-wash",
            )}
          >
            {CASES[id].label}
          </button>
        ))}
      </div>
      <div
        id="uc-panel"
        role="tabpanel"
        aria-labelledby={`uc-tab-${tab}`}
        className="flex flex-wrap items-center gap-10 rounded-[30px] border border-line bg-[#FBFAFF] p-6 sm:p-10"
      >
        <div className="min-w-0 flex-[1_1_420px]">
          <h3 className="mb-3 font-display text-3xl font-bold text-ink">{uc.title}</h3>
          <p className="mb-6 text-[17px] leading-relaxed text-body">{uc.body}</p>
          <ul className="flex flex-col gap-3">
            {uc.points.map((pt) => (
              <li key={pt} className="flex items-start gap-3 text-base font-medium text-ink">
                <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-mint">
                  <Check className="h-3.5 w-3.5 text-mint-ink" strokeWidth={3} aria-hidden />
                </span>
                {pt}
              </li>
            ))}
          </ul>
        </div>
        <div
          aria-hidden
          className="flex flex-[0_1_380px] flex-col gap-2.5 rounded-3xl bg-[#EFEAE2] p-[18px] text-sm leading-[1.45] shadow-[0_20px_44px_rgba(46,22,140,0.12)]"
        >
          <div className="max-w-[85%] self-start rounded-[14px_14px_14px_4px] bg-white px-3 py-2.5">{uc.q}</div>
          <div className="max-w-[85%] self-end rounded-[14px_14px_4px_14px] bg-[#D6F8C8] px-3 py-2.5">{uc.a}</div>
          <div className="flex flex-wrap justify-end gap-1.5 self-end">
            {uc.buttons.map((b) => (
              <span key={b} className="rounded-[10px] bg-white px-3 py-2 text-[13px] font-semibold text-[#0E6B4A]">
                {b}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
