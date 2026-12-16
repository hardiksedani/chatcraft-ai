/** Initials and a stable soft colour for contact avatars. */

const AVATAR_TONES = [
  "bg-sun-soft text-sun-text",
  "bg-mint-soft text-mint-dark",
  "bg-[#FFE4EC] text-[#9D174D]",
  "bg-sky-soft text-sky-text",
  "bg-violet-soft text-violet-dark",
  "bg-coral-soft text-coral-text",
];

export function avatarTone(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

export function nameInitials(name: string | null | undefined, phone?: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (phone ?? "").slice(-2) || "?";
}
