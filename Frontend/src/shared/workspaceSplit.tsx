"use client";

import type { ReactNode } from "react";
import {
  WorkspaceLayoutProvider as SharedWorkspaceLayoutProvider,
  WorkspaceLayoutTree,
  WorkspaceResizeDivider,
  WorkspaceSplit,
  type WorkspaceSplitDefinition,
  type WorkspaceSplitProps,
} from "@021/frontend-engine-ui/workspace-layout";

export type SplitDefinition = WorkspaceSplitDefinition;
export type PersistedLayoutState = { splits: Record<string, number[]> };
export type { WorkspaceSplitProps };
export { WorkspaceSplit, WorkspaceLayoutTree };

export function WorkspaceSplitProvider({ children, definitions, readPersistedLayout, writePersistedLayout }: {
  children: ReactNode;
  definitions: SplitDefinition;
  readPersistedLayout: () => PersistedLayoutState | null;
  writePersistedLayout: (state: PersistedLayoutState) => void;
}) {
  return <SharedWorkspaceLayoutProvider
    definitions={definitions}
    readPersistedLayout={readPersistedLayout}
    writePersistedLayout={writePersistedLayout}
    Divider={WorkspaceResizeDivider}
  >{children}</SharedWorkspaceLayoutProvider>;
}
