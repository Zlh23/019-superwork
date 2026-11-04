import type { ChangeCounts } from "@/ProjectExplorer/documentComparison";

export function ChangeBadge({ changes, label }: { changes?: ChangeCounts; label?: string }) {
  if (!changes || changes.added + changes.removed + changes.modified === 0) return null;
  const description = [
    changes.added ? `新增 ${changes.added}` : "",
    changes.removed ? `移除 ${changes.removed}` : "",
    changes.modified ? `修改 ${changes.modified}` : "",
  ].filter(Boolean).join("，");
  return <span className="distribution-navigation__changes document-change-summary" aria-label={label ? `${label}：${description}` : description} title={description}>
    {changes.added ? <span className="diff-added">+{changes.added}</span> : null}
    {changes.removed ? <span className="diff-removed">−{changes.removed}</span> : null}
    {changes.modified ? <span className="diff-modified">~{changes.modified}</span> : null}
  </span>;
}
