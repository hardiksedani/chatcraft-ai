import { NextResponse } from "next/server";
import { OutboundError } from "./engine";

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as T) : null;
  } catch {
    return null;
  }
}

export function workspaceIdFrom(request: Request): string | null {
  return new URL(request.url).searchParams.get("workspaceId");
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof OutboundError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("[chatcraft]", err);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export function str(value: unknown, max = 4096): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

export function strList(value: unknown, maxItems = 50): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map((v) => String(v).trim()).filter(Boolean).slice(0, maxItems);
}
