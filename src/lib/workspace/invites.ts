import crypto from "node:crypto";

export const INVITE_ROLES = ["admin", "agent"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

/** A new invite token. Only its hash is stored; the token goes in the link. */
export function newInviteToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(24).toString("base64url");
  return { token, hash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}
