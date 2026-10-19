import type { CSSProperties, ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { compareTextLines } from "@/Layout/versionComparison";

export type GitDiffDisplayLine = {
  kind: "context" | "added" | "removed" | "hunk";
  number?: number | string;
  text: string;
};

export function GitDiffLines({ lines, className = "" }: { lines: GitDiffDisplayLine[]; className?: string }) {
  return <div className={`version-text-diff__lines ${className}`.trim()} role="list">
    {lines.map((line, index) => (
      <div className={`version-text-diff__line is-${line.kind}`} role="listitem" key={`${index}:${line.kind}`}>
        <span className="version-text-diff__number" aria-hidden="true">{line.kind === "hunk" ? "" : line.number ?? ""}</span>
        <span className="version-text-diff__marker" aria-hidden="true">{line.kind === "added" ? "+" : line.kind === "removed" ? "−" : ""}</span>
        <span className="version-text-diff__text">{line.text || " "}</span>
      </div>
    ))}
  </div>;
}

type MarkdownLinePresentation =
  | { kind: "blank" }
  | { kind: "paragraph"; text: string; quoteDepth: number }
  | { kind: "heading"; text: string; level: number; quoteDepth: number }
  | { kind: "list"; text: string; marker: string; depth: number; task?: "checked" | "unchecked"; quoteDepth: number }
  | { kind: "quote"; text: string; quoteDepth: number }
  | { kind: "rule"; quoteDepth: number }
  | { kind: "code"; text: string; fence: boolean }
  | { kind: "table"; cells: string[]; header: boolean }
  | { kind: "table-divider" };

type MarkdownDiffRow = GitDiffDisplayLine & {
  source: "current" | "previous";
  sourceLine?: number;
};

const inlineMarkdownComponents: Components = {
  p: ({ children }) => <>{children}</>,
};

function splitMarkdownLines(markdown: string | null): string[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function splitTableCells(line: string): string[] {
  const source = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cell = "";
  let escaped = false;
  for (const character of source) {
    if (character === "|" && !escaped) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
    escaped = character === "\\" && !escaped;
    if (character !== "\\") escaped = false;
  }
  cells.push(cell.trim());
  return cells;
}

function isTableDivider(line: string): boolean {
  const cells = splitTableCells(line);
  return cells.length > 1 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

function presentMarkdownLines(markdown: string | null): MarkdownLinePresentation[] {
  const lines = splitMarkdownLines(markdown);
  const tableDividers = lines.map(isTableDivider);
  const tableRows = lines.map(line => line.includes("|"));
  const inTable = lines.map((_, index) => {
    if (tableDividers[index]) return false;
    let start = index;
    while (start >= 0 && (tableRows[start] || tableDividers[start])) start--;
    let end = index;
    while (end < lines.length && (tableRows[end] || tableDividers[end])) end++;
    return tableDividers.slice(start + 1, end).length > 0;
  });
  const result: MarkdownLinePresentation[] = [];
  let fence: { marker: string; length: number } | null = null;

  for (let index = 0; index < lines.length; index++) {
    const original = lines[index];
    const fenceMarker = original.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence || fenceMarker) {
      if (fenceMarker && !fence) fence = { marker: fenceMarker[1][0], length: fenceMarker[1].length };
      const closingFence = fence && new RegExp(`^\\s{0,3}${fence.marker === "`" ? "`" : "~"}{${fence.length},}\\s*$`).test(original);
      result.push({ kind: "code", text: fenceMarker ? "" : original, fence: !!fenceMarker || !!closingFence });
      if (closingFence) fence = null;
      continue;
    }
    if (!original.trim()) {
      result.push({ kind: "blank" });
      continue;
    }
    if (tableDividers[index]) {
      result.push({ kind: "table-divider" });
      continue;
    }
    if (inTable[index]) {
      result.push({ kind: "table", cells: splitTableCells(original), header: !!tableDividers[index + 1] });
      continue;
    }

    let text = original;
    let quoteDepth = 0;
    while (/^\s{0,3}>\s?/.test(text)) {
      text = text.replace(/^\s{0,3}>\s?/, "");
      quoteDepth++;
    }
    const heading = text.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+\s*)?$/);
    if (heading) {
      result.push({ kind: "heading", text: heading[2], level: heading[1].length, quoteDepth });
      continue;
    }
    const list = text.match(/^(\s*)((?:[-+*])|(?:\d+[.)]))[ \t]+(.*)$/);
    if (list) {
      const task = list[3].match(/^\[([ xX])\][ \t]+(.*)$/);
      result.push({
        kind: "list",
        text: task ? task[2] : list[3],
        marker: list[2],
        depth: Math.floor(list[1].replace(/\t/g, "  ").length / 2),
        task: task ? task[1].toLowerCase() === "x" ? "checked" : "unchecked" : undefined,
        quoteDepth,
      });
      continue;
    }
    if (/^\s{0,3}(?:(?:-{3,})|(?:\*{3,})|(?:_{3,}))\s*$/.test(text)) {
      result.push({ kind: "rule", quoteDepth });
      continue;
    }
    result.push(quoteDepth ? { kind: "quote", text, quoteDepth } : { kind: "paragraph", text, quoteDepth: 0 });
  }
  return result;
}

function InlineMarkdown({ children }: { children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={inlineMarkdownComponents}>{children || " "}</ReactMarkdown>;
}

function MarkdownLineContent({ line }: { line: MarkdownLinePresentation }) {
  switch (line.kind) {
    case "blank": return <span aria-hidden="true"> </span>;
    case "heading": return <div className={`markdown-diff-line markdown-diff-line--heading-${line.level}`} style={{ "--quote-depth": line.quoteDepth } as CSSProperties}><InlineMarkdown>{line.text}</InlineMarkdown></div>;
    case "list": return <div className="markdown-diff-line markdown-diff-line--list" style={{ "--list-depth": line.depth, "--quote-depth": line.quoteDepth } as CSSProperties}><span className="markdown-diff-line__list-marker">{line.task ? <span className={`markdown-diff-line__checkbox${line.task === "checked" ? " is-checked" : ""}`} aria-hidden="true">{line.task === "checked" ? "✓" : ""}</span> : line.marker}</span><span><InlineMarkdown>{line.text}</InlineMarkdown></span></div>;
    case "quote": return <div className="markdown-diff-line markdown-diff-line--quote" style={{ "--quote-depth": line.quoteDepth } as CSSProperties}><InlineMarkdown>{line.text}</InlineMarkdown></div>;
    case "rule": return <hr className="markdown-diff-line__rule" />;
    case "code": return <code className={`markdown-diff-line__code${line.fence ? " is-fence" : ""}`}>{line.text || " "}</code>;
    case "table-divider": return <span className="markdown-diff-line__table-divider" aria-hidden="true" />;
    case "table": return <div className={`markdown-diff-line__table-row${line.header ? " is-header" : ""}`} style={{ "--table-columns": line.cells.length } as CSSProperties}>{line.cells.map((cell, index) => <span className="markdown-diff-line__table-cell" key={index}><InlineMarkdown>{cell}</InlineMarkdown></span>)}</div>;
    case "paragraph": return <div className="markdown-diff-line"><InlineMarkdown>{line.text}</InlineMarkdown></div>;
  }
}

function MarkdownDiffLines({ lines, currentText, previousText }: { lines: MarkdownDiffRow[]; currentText: string | null; previousText: string | null }) {
  const currentLines = presentMarkdownLines(currentText);
  const previousLines = presentMarkdownLines(previousText);
  return <div className="version-text-diff__lines markdown-diff-lines" role="list">
    {lines.map((line, index) => {
      const sourceLine = line.sourceLine ? (line.source === "current" ? currentLines[line.sourceLine - 1] : previousLines[line.sourceLine - 1]) : undefined;
      const presentation = sourceLine || (line.text.trim() ? { kind: "paragraph" as const, text: line.text, quoteDepth: 0 } : { kind: "blank" as const });
      return <div className={`version-text-diff__line is-${line.kind}${presentation.kind === "blank" ? " is-blank" : ""}`} role="listitem" key={`${index}:${line.kind}`}>
        <span className="version-text-diff__number" aria-hidden="true">{line.number ?? ""}</span>
        <span className="version-text-diff__marker" aria-hidden="true">{line.kind === "added" ? "+" : line.kind === "removed" ? "−" : ""}</span>
        <span className="version-text-diff__text"><MarkdownLineContent line={presentation} /></span>
      </div>;
    })}
  </div>;
}

export function VersionedTextDetail({ currentLabel, previousLabel, currentText, previousText, currentPresent, previousPresent, entityName = "内容", contentLabel, currentSupplement, showHeader = true }: {
  currentLabel: string;
  previousLabel: string;
  currentText: string | null;
  previousText: string | null;
  currentPresent: boolean;
  previousPresent: boolean;
  entityName?: string;
  contentLabel?: string;
  currentSupplement?: ReactNode;
  showHeader?: boolean;
}) {
  const { lines, counts } = compareTextLines(currentText, previousText);
  const count = (kind: "added" | "removed" | "modified", symbol: string) => counts[kind] ? <span className={`version-text-diff__count is-${kind}`}>{symbol}{counts[kind]}</span> : null;
  const stats = <span className="version-text-diff__counts" aria-label={`新增 ${counts.added} 项，删除 ${counts.removed} 项，修改 ${counts.modified} 项`}>
    {count("added", "+")}{count("removed", "−")}{count("modified", "~")}
  </span>;
  const renderDiff = () => {
    if (!lines.length) {
      if (currentPresent && previousPresent) return <p className="version-comparison-empty">（空内容）</p>;
      if (!currentPresent && previousPresent) return <p className="version-comparison-empty is-removed">该{entityName}已删除，历史内容为空</p>;
      if (currentPresent && !previousPresent) return <p className="version-comparison-empty is-added">该{entityName}为新增项，当前内容为空</p>;
      return <p className="version-comparison-empty">（空内容）</p>;
    }
    const displayLines = lines.flatMap<MarkdownDiffRow>(line => {
      if (line.kind === "modified") return [
        { kind: "removed" as const, number: line.previousLine, text: line.previousText ?? " ", source: "previous" as const, sourceLine: line.previousLine },
        { kind: "added" as const, number: line.currentLine, text: line.currentText ?? " ", source: "current" as const, sourceLine: line.currentLine },
      ];
      if (line.kind === "removed") return [{ kind: "removed" as const, number: line.previousLine, text: line.previousText ?? " ", source: "previous" as const, sourceLine: line.previousLine }];
      if (line.kind === "added") return [{ kind: "added" as const, number: line.currentLine, text: line.currentText ?? " ", source: "current" as const, sourceLine: line.currentLine }];
      return [{ kind: "context" as const, number: line.currentLine, text: line.currentText ?? " ", source: "current" as const, sourceLine: line.currentLine }];
    });
    return <MarkdownDiffLines lines={displayLines} currentText={currentText} previousText={previousText} />;
  };

  return <div className="versioned-detail versioned-detail--text-diff">
    <section className="versioned-detail__side" aria-label={`当前版本 ${currentLabel} 与历史版本 ${previousLabel} 的差异`}>
      {showHeader ? <header><span>{currentLabel} 当前 · 对比 {previousLabel}</span>{stats}</header> : null}
      <div className="versioned-detail__content">
        {contentLabel ? <h4 className="version-text-diff__field-label">{contentLabel}</h4> : null}
        {currentSupplement}
        {renderDiff()}
      </div>
    </section>
  </div>;
}
