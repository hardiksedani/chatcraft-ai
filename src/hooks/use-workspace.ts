"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export interface Workspace {
  id: string;
  name: string;
  role: "owner" | "admin" | "agent";
}

const STORAGE_KEY = "chatcraft.workspace";

async function loadWorkspaces(): Promise<{ workspaces: Workspace[]; error: string | null }> {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { workspaces: [], error: null };
    const { data, error } = await supabase
      .from("workspace_members")
      .select("role, workspace:workspaces(id,name)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (error) throw error;
    const rows = (data ?? []) as unknown as Array<{ role: Workspace["role"]; workspace: { id: string; name: string } | null }>;
    return {
      workspaces: rows.filter((r) => r.workspace).map((r) => ({ id: r.workspace!.id, name: r.workspace!.name, role: r.role })),
      error: null,
    };
  } catch (err) {
    return { workspaces: [], error: err instanceof Error ? err.message : "Could not load workspaces" };
  }
}

/** The signed-in user's workspaces and the one currently selected. */
export function useWorkspace() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const result = await loadWorkspaces();
      if (!active) return;
      const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      setWorkspaces(result.workspaces);
      setSelectedId(result.workspaces.find((w) => w.id === saved)?.id ?? result.workspaces[0]?.id ?? null);
      setError(result.error);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const select = useCallback((id: string) => {
    window.localStorage.setItem(STORAGE_KEY, id);
    setSelectedId(id);
  }, []);

  const workspace = workspaces.find((w) => w.id === selectedId) ?? null;
  return { workspace, workspaces, select, loading, error };
}
