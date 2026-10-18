"use client";

import { useEffect, useState } from "react";
import { buildSourceTree, SourceTree } from "@/Documents/components/SourceTree";
import { focusToken } from "@/Context/focusToken";

export type SourceDiffFile = { path: string; status: "added" | "removed" | "modified"; patch: string; addedLines: number; removedLines: number; lineCount?: number; binary?: boolean };
export type SourceDiffState = { files: SourceDiffFile[]; aspectStatus: "added" | "removed" | "modified" | "unchanged"; addedLines: number; removedLines: number; error: string; loading: boolean };

export function parseDiffLines(patch: string) {
  let inHunk = false;
  let oldLine = 0, newLine = 0;
  return patch.split("\n").filter((line, index, all) => line !== "" || index < all.length - 1).map((line) => {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) { inHunk = true; oldLine = Number(hunk[1]); newLine = Number(hunk[2]); return { kind: "hunk" as const, source: line }; }
    if (line.startsWith("diff --git ") || line.startsWith("--- ") || line.startsWith("+++ ")) return { kind: "metadata" as const, source: line };
    if (inHunk && line.startsWith("+")) return { kind: "added" as const, oldLine: "", newLine: String(newLine++), source: line.slice(1) };
    if (inHunk && line.startsWith("-")) return { kind: "removed" as const, oldLine: String(oldLine++), newLine: "", source: line.slice(1) };
    if (inHunk && line.startsWith(" ")) return { kind: "context" as const, oldLine: String(oldLine++), newLine: String(newLine++), source: line.slice(1) };
    return { kind: "context" as const, source: line };
  });
}

export function SourceDiff({ project, tag, aspect, currentSourceFiles = [], currentFileStats = [], previousSourceFiles = [], state: externalState, emptyMessage = "暂无已认领源码", selectedFileId = "", onFileSelect }: { project: string; tag: string; aspect: string; currentSourceFiles?: string[]; currentFileStats?: { path: string; lineCount: number }[]; previousSourceFiles?: string[]; state?: SourceDiffState; emptyMessage?: string; selectedFileId?: string; onFileSelect?: (path: string | null) => void }) {
  const [internalState, setInternalState] = useState<SourceDiffState>({ files: [], aspectStatus: "unchanged", addedLines: 0, removedLines: 0, error: "", loading: true });
  const state = externalState ?? internalState;

  useEffect(() => {
    if (externalState) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ name: project, tag, aspect });
    void fetch(`/api/project/source-diff?${params}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "源码差异读取失败");
        if (!controller.signal.aborted) {
          setInternalState({
            files: Array.isArray(data.files) ? data.files : [],
            aspectStatus: typeof data.aspectStatus === "string" ? data.aspectStatus : "unchanged",
            addedLines: typeof data.addedLines === "number" ? data.addedLines : 0,
            removedLines: typeof data.removedLines === "number" ? data.removedLines : 0,
            error: "",
            loading: false,
          });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) setInternalState({ files: [], aspectStatus: "unchanged", addedLines: 0, removedLines: 0, error: error instanceof Error ? error.message : "源码差异读取失败", loading: false });
      });
    return () => controller.abort();
  }, [project, tag, aspect, externalState]);

  if (state.loading) return <p className="source-diff-message">正在读取源码差异…</p>;
  if (state.error) return <p className="source-diff-message is-error" role="alert">{state.error}</p>;

  const currentLineCounts = new Map(currentFileStats.map(item => [item.path, item.lineCount]));
  const allPaths = [...new Set([...currentSourceFiles, ...previousSourceFiles, ...state.files.map(f => f.path)])];
  const selectedFilePath = allPaths.find(path => focusToken("s", path) === selectedFileId) || null;
  const sourceTree = buildSourceTree(allPaths, currentLineCounts);
  const maxLines = Math.max(0, ...currentFileStats.map(item => item.lineCount));

  // Build map of diffs by path for per-file display
  const diffByPath = new Map(state.files.map(f => [f.path, f]));
  const diffLineCounts = new Map(allPaths.map(p => [p, currentLineCounts.get(p) ?? 0]));

  if (selectedFilePath) {
    const fileDiff = state.files.find(f => f.path === selectedFilePath);
    if (fileDiff) {
      return <div className="source-diff source-diff--patch">
        <header className="source-diff__header">
          <h3>{fileDiff.path}</h3>
          <span className={`source-diff__aspect-status is-${fileDiff.status}`}>
            <span className="source-diff__aspect-icon">{fileDiff.status === "added" ? "+" : fileDiff.status === "removed" ? "−" : "～"}</span>
            {fileDiff.status === "added" ? "新增" : fileDiff.status === "removed" ? "删除" : "变更"}
          </span>
          <button type="button" className="source-diff__toggle" onClick={() => onFileSelect?.(null)}>返回树</button>
        </header>
        {fileDiff.binary ? <p className="source-diff-message">二进制文件发生变化，无法显示文本差异。</p> : <pre className="source-diff-patch"><code>{parseDiffLines(fileDiff.patch).filter(line => line.kind !== "metadata").map((line, index) => (
          <span className={`source-diff-line is-${line.kind}`} key={index}>
            <span className="source-diff-line__old">{line.oldLine ?? ""}</span>
            <span className="source-diff-line__new">{line.newLine ?? ""}</span>
            <span className="source-diff-line__marker">{line.kind === "added" ? "+" : line.kind === "removed" ? "−" : line.kind === "context" ? " " : ""}</span>
            <span>{line.source}</span>
          </span>
        ))}</code></pre>}
      </div>;
    } else {
      // File has no changes
      return <div className="source-diff source-diff--summary">
        <header className="source-diff__header">
          <h3>{selectedFilePath}</h3>
          <span className="source-diff__aspect-status is-unchanged">
            <span className="source-diff__aspect-icon">＝</span>
            该文件无源码变化
          </span>
          <button type="button" className="source-diff__toggle" onClick={() => onFileSelect?.(null)}>返回树</button>
        </header>
      </div>;
    }
  }

  return <div className="source-diff source-diff--summary">
    {allPaths.length > 0 ? (
      <div className="source-diff__tree">
        <SourceTree
          node={sourceTree}
          maxLines={maxLines}
          diffByPath={diffByPath}
          diffLineCounts={diffLineCounts}
          onFileSelect={path => onFileSelect?.(path)}
        />
      </div>
    ) : (
      <p className="source-diff-message">{emptyMessage}</p>
    )}
  </div>;
}
