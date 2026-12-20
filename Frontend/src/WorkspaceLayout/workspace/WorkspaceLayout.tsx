"use client";

import type { ReactNode } from "react";
import { WorkspaceSplitProvider, type SplitDefinition } from "../../shared/workspaceSplit";
import { readPersistedLayout, writePersistedLayout } from "../layoutSettings";
import { WORKBENCH_LAYOUT_TREE } from "../../shared/workbenchLayoutTree";

export { WorkspaceSplit } from "../../shared/workspaceSplit";
export type { WorkspaceSplitProps } from "../../shared/workspaceSplit";

export function WorkspaceLayoutProvider({ children }: { children: ReactNode }) {
  return <WorkspaceSplitProvider
    definitions={WORKBENCH_LAYOUT_TREE as SplitDefinition}
    readPersistedLayout={readPersistedLayout}
    writePersistedLayout={writePersistedLayout}
  >{children}</WorkspaceSplitProvider>;
}
