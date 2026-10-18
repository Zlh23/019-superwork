import type { ReactNode } from "react";
import { compareTextLines } from "@/Layout/versionComparison";

export function VersionedTextDetail({ currentLabel, previousLabel, currentText, previousText, currentPresent, previousPresent, entityName = "内容", contentLabel, currentSupplement }: {
  currentLabel: string;
  previousLabel: string;
  currentText: string | null;
  previousText: string | null;
  currentPresent: boolean;
  previousPresent: boolean;
  entityName?: string;
  contentLabel?: string;
  currentSupplement?: ReactNode;
}) {
  const { lines, counts } = compareTextLines(currentText, previousText);
  const count = (kind: "added" | "removed" | "modified", symbol: string) => counts[kind] ? <span className={`version-text-diff__count is-${kind}`}>{symbol}{counts[kind]}</span> : null;
  const stats = <span className="version-text-diff__counts" aria-label={`新增 ${counts.added} 项，删除 ${counts.removed} 项，修改 ${counts.modified} 项`}>
    {count("added", "+")}{count("removed", "−")}{count("modified", "~")}
  </span>;
  const renderLine = (kind: "context" | "added" | "removed", number: number | undefined, text: string | undefined, key: string) => (
    <div className={`version-text-diff__line is-${kind}`} role="listitem" key={key}>
      <span className="version-text-diff__number" aria-hidden="true">{number ?? ""}</span>
      <span className="version-text-diff__marker" aria-hidden="true">{kind === "added" ? "+" : kind === "removed" ? "−" : ""}</span>
      <span className="version-text-diff__text">{text ?? " "}</span>
    </div>
  );
  const renderDiff = () => {
    if (!lines.length) {
      if (currentPresent && previousPresent) return <p className="version-comparison-empty">（空内容）</p>;
      if (!currentPresent && previousPresent) return <p className="version-comparison-empty is-removed">该{entityName}已删除，历史内容为空</p>;
      if (currentPresent && !previousPresent) return <p className="version-comparison-empty is-added">该{entityName}为新增项，当前内容为空</p>;
      return <p className="version-comparison-empty">（空内容）</p>;
    }
    return <div className="version-text-diff__lines" role="list">
      {lines.flatMap((line, index) => {
        if (line.kind === "modified") return [
          renderLine("removed", line.previousLine, line.previousText, `${index}:removed`),
          renderLine("added", line.currentLine, line.currentText, `${index}:added`),
        ];
        if (line.kind === "removed") return [renderLine("removed", line.previousLine, line.previousText, `${index}:removed`)];
        if (line.kind === "added") return [renderLine("added", line.currentLine, line.currentText, `${index}:added`)];
        return [renderLine("context", line.currentLine, line.currentText, `${index}:context`)];
      })}
    </div>;
  };

  return <div className="versioned-detail versioned-detail--text-diff">
    <section className="versioned-detail__side" aria-label={`当前版本 ${currentLabel} 与历史版本 ${previousLabel} 的差异`}>
      <header><span>{currentLabel} 当前 · 对比 {previousLabel}</span>{stats}</header>
      <div className="versioned-detail__content">
        {contentLabel ? <h4 className="version-text-diff__field-label">{contentLabel}</h4> : null}
        {currentSupplement}
        {renderDiff()}
      </div>
    </section>
  </div>;
}
