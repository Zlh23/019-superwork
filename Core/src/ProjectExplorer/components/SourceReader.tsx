"use client";

import { useEffect, useState } from "react";
import { SourceTokens, useSourceHighlight } from "@/ProjectExplorer/components/CodeHighlight";

export function SourceReader({ refreshKey = 0, currentSourceFiles = [], selectedFilePath = "", sourceProject = "", readCurrentSource = false, targetSourceLine, onDiagnosticError }: { refreshKey?: number; currentSourceFiles?: string[]; selectedFilePath?: string; sourceProject?: string; readCurrentSource?: boolean; targetSourceLine?: number | null; onDiagnosticError?: (error: string) => void }) {
  const [sourceBody, setSourceBody] = useState<{ key: string; content: string; error: string }>({ key: "", content: "", error: "" });
  const shouldReadSource = readCurrentSource && !!sourceProject && !!selectedFilePath && currentSourceFiles.includes(selectedFilePath);
  const sourceReadKey = shouldReadSource ? `${sourceProject}\0${selectedFilePath}\0${refreshKey}` : "";
  const sourceBodyIsCurrent = sourceBody.key === sourceReadKey;
  const sourceHighlight = useSourceHighlight(sourceBody.content, selectedFilePath || "", sourceBodyIsCurrent && !sourceBody.error);

  useEffect(() => {
    if (!targetSourceLine || !sourceBodyIsCurrent || !sourceHighlight.length) return;
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`.source-reader-line[data-source-line="${targetSourceLine}"]`)?.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [targetSourceLine, sourceBodyIsCurrent, sourceHighlight.length, selectedFilePath]);

  useEffect(() => {
    if (!sourceReadKey || !selectedFilePath) return;
    const controller = new AbortController();
    onDiagnosticError?.("");
    const params = new URLSearchParams({ name: sourceProject, path: selectedFilePath });
    void fetch(`/api/project/source?${params}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "源码正文读取失败");
        if (!controller.signal.aborted) {
          setSourceBody({ key: sourceReadKey, content: typeof data.content === "string" ? data.content : "", error: "" });
          onDiagnosticError?.("");
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "源码正文读取失败";
          setSourceBody({ key: sourceReadKey, content: "", error: message });
          onDiagnosticError?.(message);
        }
      });
    return () => controller.abort();
  }, [sourceReadKey, selectedFilePath, sourceProject, onDiagnosticError]);

  if (!selectedFilePath) return <p className="source-reader-message">从上方源码列表选择文件以查看源码。</p>;
  return <div className="source-reader">
    <header className="source-reader__header"><h3>{selectedFilePath}</h3></header>
    {!currentSourceFiles.includes(selectedFilePath) ? <p className="source-reader-message">该文件不在当前工作区中。</p>
      : !readCurrentSource ? <p className="source-reader-message">当前环境尚未提供源码正文。</p>
        : !sourceBodyIsCurrent ? <p className="source-reader-message">正在读取源码正文…</p>
          : sourceBody.error ? <p className="source-reader-message is-error" role="alert">{sourceBody.error}</p>
            : <pre className="source-reader-body"><code>{(() => {
              const lastHighlightedLine = sourceHighlight[sourceHighlight.length - 1];
              const omitTrailingEmptyLine = sourceBody.content.endsWith("\n") && lastHighlightedLine?.map(token => token.text).join("") === " ";
              const visibleLines = omitTrailingEmptyLine ? sourceHighlight.slice(0, -1) : sourceHighlight;
              return visibleLines.map((tokens, index) => {
                const lineNumber = index + 1;
                return <span className={`source-reader-line${lineNumber === targetSourceLine ? " is-interface-target" : ""}`} data-source-line={lineNumber} key={lineNumber}>
                  <span className="source-reader-line__number">{lineNumber}</span>
                  <span className="source-reader-line__content"><SourceTokens tokens={tokens} /></span>
                </span>;
              });
            })()}</code></pre>}
  </div>;
}
