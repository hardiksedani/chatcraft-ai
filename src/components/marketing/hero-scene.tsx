"use client";

import { useState } from "react";
import { CalendarDays, Check } from "lucide-react";

/** The hero's 3D scene: glossy shapes, a phone with a sample chat and floating cards. It tilts with the pointer. */
export function HeroScene() {
  const [tilt, setTilt] = useState({ rx: 6, ry: -16 });

  return (
    <div
      aria-hidden
      className="relative h-[600px] w-full max-w-[560px] flex-[0_1_560px] [perspective:1400px] max-lg:mx-auto max-sm:h-[520px] max-sm:scale-[0.82] max-sm:origin-top"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        setTilt({ ry: Math.round((-16 + x * 20) * 10) / 10, rx: Math.round((6 - y * 10) * 10) / 10 });
      }}
      onPointerLeave={() => setTilt({ rx: 6, ry: -16 })}
    >
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out [transform-style:preserve-3d]"
        style={{ transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)` }}
      >
        <div
          className="cc-sphere cc-sphere-violet absolute left-[150px] top-[70px] h-[330px] w-[330px] shadow-[0_60px_90px_rgba(75,33,214,0.35)]"
          style={{ transform: "translateZ(-120px)" }}
        />
        <div
          className="cc-sphere cc-sphere-mint absolute left-[60px] top-[430px] h-[92px] w-[92px] shadow-[0_24px_40px_rgba(11,122,76,0.3)]"
          style={{ transform: "translateZ(60px)" }}
        />
        <div
          className="cc-sphere cc-sphere-coral absolute left-[430px] top-[30px] h-[58px] w-[58px] shadow-[0_18px_30px_rgba(194,56,28,0.28)]"
          style={{ transform: "translateZ(140px)" }}
        />
        <div
          className="absolute left-[90px] top-[120px] h-[420px] w-[420px] rounded-full border-[10px] border-sun opacity-90"
          style={{ transform: "translateZ(-170px) rotateX(74deg) rotateY(-12deg)" }}
        />

        {/* phone */}
        <div className="absolute left-[160px] top-[20px] h-[530px] w-[262px]" style={{ transform: "translateZ(30px)" }}>
          <div className="absolute inset-0 flex flex-col overflow-hidden rounded-[42px] border-[9px] border-ink bg-[#EFEAE2] shadow-[0_50px_80px_rgba(18,13,46,0.35)]">
            <div className="flex items-center gap-2.5 bg-[#0E6B4A] px-3.5 pb-2.5 pt-5 text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sun text-xs font-extrabold text-sun-ink">BB</span>
              <span className="flex flex-col">
                <span className="text-[13.5px] font-bold">Bloom Bakery</span>
                <span className="text-[11px] text-[#BFF5DD]">Auto-reply · online</span>
              </span>
            </div>
            <div className="flex flex-1 flex-col gap-2 px-2.5 py-3 text-[12.5px] leading-[1.45] text-[#1B1A1F]">
              <div className="max-w-[80%] self-start rounded-[12px_12px_12px_3px] bg-white px-[11px] py-2 shadow-sm">
                Hi! Can I order a 1 kg chocolate truffle for tomorrow?
              </div>
              <div className="max-w-[84%] self-end rounded-[12px_12px_3px_12px] bg-[#D6F8C8] px-[11px] py-2 shadow-sm">
                Of course! That&apos;s ₹1,250. Pick a slot:
              </div>
              <div className="flex gap-1.5 self-end">
                {["11 am", "4 pm", "6 pm"].map((t) => (
                  <span key={t} className="rounded-[10px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0E6B4A] shadow-sm">
                    {t}
                  </span>
                ))}
              </div>
              <div className="w-[84%] self-end overflow-hidden rounded-xl bg-white shadow-sm">
                <div className="flex h-16 items-center justify-center bg-[#5B2A1A] text-xs font-bold text-[#FFD9B8]">
                  Chocolate truffle · 1 kg
                </div>
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <span className="font-bold">₹1,250</span>
                  <span className="ml-auto rounded-lg bg-[#0E6B4A] px-2.5 py-1 text-[11.5px] font-semibold text-white">Pay now</span>
                </div>
              </div>
            </div>
            <div className="m-2 rounded-full bg-white px-3 py-2 text-xs text-faint">Message</div>
          </div>
        </div>

        {/* floating cards */}
        <div className="absolute -left-6 top-[90px]" style={{ transform: "translateZ(160px)" }}>
          <div className="cc-float-1 flex w-[200px] items-center gap-3 rounded-[18px] bg-white px-4 py-3.5 shadow-[0_24px_50px_rgba(46,22,140,0.18)]">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-mint">
              <Check className="h-5 w-5 text-mint-ink" strokeWidth={2.6} />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-[13px] font-bold text-ink">Payment received</span>
              <span className="text-xs text-subtle">₹1,250 · order #1042</span>
            </span>
          </div>
        </div>
        <div className="absolute -right-[70px] top-[150px] max-sm:-right-2" style={{ transform: "translateZ(120px)" }}>
          <div className="cc-float-2 w-[210px] rounded-[18px] bg-white p-4 shadow-[0_24px_50px_rgba(46,22,140,0.18)]">
            <div className="flex items-center gap-2 text-xs font-semibold text-subtle">
              <span className="h-2 w-2 rounded-full bg-coral" />
              Diwali campaign
            </div>
            <div className="mt-1.5 font-display text-[30px] font-extrabold text-ink">68% read</div>
            <div className="mt-2.5 flex h-2 gap-[3px]">
              <span className="rounded bg-violet" style={{ flex: 68 }} />
              <span className="rounded bg-[#C9BCFF]" style={{ flex: 24 }} />
              <span className="rounded bg-violet-soft" style={{ flex: 8 }} />
            </div>
          </div>
        </div>
        <div className="absolute -right-2.5 top-[430px]" style={{ transform: "translateZ(180px)" }}>
          <div className="cc-float-3 flex w-[206px] items-center gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-white shadow-[0_24px_50px_rgba(18,13,46,0.35)]">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-sun">
              <CalendarDays className="h-5 w-5 text-sun-ink" strokeWidth={2.3} />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-[13px] font-bold">Pickup booked</span>
              <span className="text-xs text-[#C9C3E6]">Tomorrow, 6 pm</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
