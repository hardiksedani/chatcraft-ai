import { MessageCircleMore } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-ink", className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet text-white shadow-[0_6px_14px_rgba(106,61,245,0.35)]">
        <MessageCircleMore className="h-5 w-5" strokeWidth={2.2} aria-hidden />
      </span>
      ChatCraft AI
    </span>
  );
}
