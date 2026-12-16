import { MessageCircleMore } from "lucide-react";

interface Chip {
  name: string;
  k: string;
  color: string;
}

const INNER: Chip[] = [
  { name: "OpenAI", k: "AI", color: "#120D2E" },
  { name: "Claude", k: "C", color: "#C2410C" },
  { name: "Gemini", k: "G", color: "#2563EB" },
  { name: "Zapier", k: "Z", color: "#EA580C" },
  { name: "n8n", k: "n", color: "#DB2777" },
  { name: "Webhooks", k: "{}", color: "#6A3DF5" },
];

const OUTER: Chip[] = [
  { name: "Shopify", k: "S", color: "#16A34A" },
  { name: "WooCommerce", k: "W", color: "#7C3AED" },
  { name: "Razorpay", k: "R", color: "#2563EB" },
  { name: "Stripe", k: "S", color: "#4F46E5" },
  { name: "Shiprocket", k: "Sr", color: "#7E22CE" },
  { name: "Sheets", k: "G", color: "#15803D" },
  { name: "Calendar", k: "31", color: "#1D4ED8" },
  { name: "HubSpot", k: "H", color: "#EA580C" },
  { name: "Salesforce", k: "Sf", color: "#0284C7" },
  { name: "Calendly", k: "C", color: "#0369A1" },
  { name: "Slack", k: "#", color: "#9D174D" },
  { name: "WordPress", k: "W", color: "#334155" },
];

function Ring({ chips, radius, offset, reverse }: { chips: Chip[]; radius: number; offset: number; reverse?: boolean }) {
  const chipW = reverse ? 124 : 108;
  const chipH = reverse ? 42 : 40;
  return (
    <div
      className={`absolute rounded-full [transform-style:preserve-3d] ${reverse ? "cc-ring-rev border-[1.5px] border-[rgba(185,164,255,0.35)]" : "cc-ring border-[1.5px] border-dashed border-[rgba(155,242,201,0.45)]"}`}
      style={{ left: -radius, top: -radius, width: radius * 2, height: radius * 2 }}
    >
      {chips.map((c, i) => {
        const a = Math.round((360 / chips.length) * i + offset);
        return (
          <div
            key={c.name}
            className="absolute [transform-style:preserve-3d]"
            style={{ left: radius, top: radius, transform: `rotateZ(${a}deg) translateX(${radius}px) rotateZ(${-a}deg)` }}
          >
            <div
              className={`${reverse ? "cc-ring-rev-face" : "cc-ring-face"} absolute flex items-center gap-2 rounded-xl bg-white px-2.5 text-[12.5px] font-bold text-ink shadow-[0_10px_24px_rgba(0,0,0,0.35)]`}
              style={{ left: -chipW / 2, top: -chipH / 2, width: chipW, height: chipH }}
            >
              <span
                className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[7px] text-[11px] text-white"
                style={{ background: c.color }}
              >
                {c.k}
              </span>
              {c.name}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Two rings of connector chips orbiting the ChatCraft core in 3D. */
export function IntegrationsOrbit() {
  return (
    <div aria-hidden className="relative h-[560px] w-full max-w-[600px] flex-[0_1_600px] [perspective:1300px] max-sm:h-[420px] max-sm:scale-75">
      <div className="absolute left-1/2 top-1/2 h-0 w-0 [transform-style:preserve-3d]">
        <div className="cc-sphere cc-sphere-violet absolute -left-[70px] -top-[70px] flex h-[140px] w-[140px] items-center justify-center shadow-[0_0_80px_rgba(123,82,255,0.6)]">
          <MessageCircleMore className="h-14 w-14 text-white" strokeWidth={1.8} />
        </div>
        <Ring chips={INNER} radius={135} offset={0} />
        <Ring chips={OUTER} radius={240} offset={15} reverse />
      </div>
    </div>
  );
}
