import type { TestStatusBadgeValue } from "../../shared/testStatusIndicator";
export type { TestStatusBadgeValue } from "../../shared/testStatusIndicator";

export function TestStatusBadge({ indicator, showCount = true, className = "" }: { indicator?: TestStatusBadgeValue; showCount?: boolean; className?: string }) {
  if (!indicator) return null;
  const label = indicator.state === "failed" ? `${indicator.count} 项测试失败` : `${indicator.count} 项测试未运行或已过期`;
  return <span className={`test-status-badge is-${indicator.state}${className ? ` ${className}` : ""}`} role="img" aria-label={label} title={label} data-count={showCount ? indicator.count : undefined}>
    {showCount ? indicator.count : null}
  </span>;
}
