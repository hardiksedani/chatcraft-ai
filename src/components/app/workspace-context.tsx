"use client";

import { createContext, useContext } from "react";
import type { Workspace } from "@/hooks/use-workspace";

export const WorkspaceContext = createContext<Workspace | null>(null);

/** The selected workspace. Only rendered inside the app layout once one is loaded. */
export function useCurrentWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useCurrentWorkspace must be used inside the app layout");
  return workspace;
}
