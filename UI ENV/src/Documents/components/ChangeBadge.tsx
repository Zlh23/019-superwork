import type { ReactElement } from "react";

export function describeFeatureChanges(added: number, removed: number, modified = 0): string {
  const parts: string[] = [];
  if (added > 0) {
    parts.push(`新增 ${added} 个 Feature`);
  }
  if (removed > 0) {
    parts.push(`移除 ${removed} 个 Feature`);
  }
  if (modified > 0) {
    parts.push(`修改 ${modified} 个 Feature`);
  }
  return parts.join("、");
}

export function ChangeBadge({ added = 0, removed = 0, modified = 0, className = "distribution-navigation__changes" }: { added?: number; removed?: number; modified?: number; className?: string }): ReactElement | null {
  if (added === 0 && removed === 0 && modified === 0) {
    return null;
  }
  return (
    <span className={className} aria-hidden="true">
      {added > 0 ? <span className="diff-added">+{added}</span> : null}
      {removed > 0 ? <span className="diff-removed">−{removed}</span> : null}
      {modified > 0 ? <span className="diff-modified">~{modified}</span> : null}
    </span>
  );
}
