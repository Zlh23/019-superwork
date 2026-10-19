"use client";

import { useState } from "react";
import { VersionHistoryDialog } from "@/Documents/components/VersionHistoryDialog";
import type { VersionHistoryDTO } from "@/shared/bridge/appBridge";

export function VersionHistoryControl({ history, projectName }: { history: VersionHistoryDTO; projectName: string }) {
  const [open, setOpen] = useState(false);
  if (!history.entries.length) return null;
  return <>
    <button type="button" className="workbench-version-history-button" onClick={() => setOpen(true)}>版本历史</button>
    {open ? <VersionHistoryDialog history={history} projectName={projectName} onClose={() => setOpen(false)} /> : null}
  </>;
}
