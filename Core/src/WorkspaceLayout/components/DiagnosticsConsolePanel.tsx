"use client";

import { lazy, Suspense, useState } from "react";

const DocumentStructureWindow = lazy(() => import("@/WorkspaceLayout/components/DocumentStructureWindow").then(module => ({ default: module.DocumentStructureWindow })));

export function DiagnosticsConsolePanel({ errors, warnings }: { errors: string[]; warnings: string[] }) {
  const [open, setOpen] = useState(false);
  const count = errors.length + warnings.length;
  return <>
    <button type="button" className="workbench-problems-disclosure" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-label={`查看文档结构诊断，共 ${count} 条`}>
      <span>文档结构</span><span className="workbench-diagnostics-count">{count}</span>
    </button>
    {open ? <Suspense fallback={null}><DocumentStructureWindow errors={errors} warnings={warnings} onClose={() => setOpen(false)} /></Suspense> : null}
  </>;
}
