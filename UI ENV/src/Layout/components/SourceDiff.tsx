"use client";

import { useEffect, useMemo, useState } from "react";
import { buildSourceTree, SourceTree, computeLineStats } from "@/Documents/components/SourceTree";

type SourceDiffFile = { path: string; status: "added" | "removed" | "modified" | "renamed"; patch: string; renamedFrom?: string };
type SourceDiffState = { files: SourceDiffFile[]; error: string; loading: boolean; aspectStatus: "added" | "removed" | "modified" | "unchanged" };

const statusLabel = { added: "A", removed: "D", modified: "M" } as const;
const aspectStatusLabel = { added: "新增", removed: "删除", modified: "变更", unchanged: "无变化" } as const;

function parseDiffLines(patch: string) {
  let inHunk = false;
  let oldLine = 0, newLine = 0;
  return patch.split("\n").map((line, index) => {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    const isHunk = Boolean(hunk);
    const isFileHeader = !inHunk && (line.startsWith("--- ") || line.startsWith("+++ "));
    const kind = isHunk ? "hunk" : isFileHeader ? "file-header" : line.startsWith("+") ? "added" : line.startsWith("-") ? "removed" : "context";
    let previousNumber = "", currentNumber = "";
    if (hunk) { inHunk = true; oldLine = Number(hunk[1]); newLine = Number(hunk[2]); }
    else if (inHunk && kind === "added") currentNumber = String(newLine++);
    else if (inHunk && kind === "removed") previousNumber = String(oldLine++);
    else if (inHunk && kind === "context") { previousNumber = String(oldLine++); currentNumber = String(newLine++); }
    const source = kind === "added" || kind === "removed" || (kind === "context" && inHunk && line.startsWith(" ")) ? line.slice(1) : line;
    return { kind, previousNumber, currentNumber, marker: kind === "added" ? "+" : kind === "removed" ? "−" : " ", source };
  });
}

export function SourceDiff({
  project, tag, aspect,
  currentSourceFiles, previousSourceFiles,
  currentStats, previousStats,
}: {
  project: string; tag: string; aspect: string;
  currentSourceFiles: string[]; previousSourceFiles: string[];
  currentStats: { path: string; lineCount: number }[];
  previousStats: { path: string; lineCount: number }[];
}) {
  const [state, setState] = useState<SourceDiffState>({ files: [], error: "", loading: true, aspectStatus: "unchanged" });
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ name: project, tag, aspect });
    void fetch(`/api/project/source-diff?${params}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "源码差异读取失败");
        if (!controller.signal.aborted) {
          const aspectStatus = typeof data.aspectStatus === "string" ? data.aspectStatus : "unchanged";
          setState({ files: Array.isArray(data.files) ? data.files : [], error: "", loading: false, aspectStatus });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) setState({ files: [], error: error instanceof Error ? error.message : "源码差异读取失败", loading: false, aspectStatus: "unchanged" });
      });
    return () => controller.abort();
  }, [project, tag, aspect]);

  const diffByPath = useMemo(() => {
    const map = new Map<string, SourceDiffFile>();
    for (const file of state.files) map.set(file.path, file);
    return map;
  }, [state.files]);

  const mergedFiles = useMemo(() => {
    const set = new Set<string>();
    for (const file of currentSourceFiles) set.add(file);
    for (const file of previousSourceFiles) set.add(file);
    return [...set].sort();
  }, [currentSourceFiles, previousSourceFiles]);

  const lineCounts = useMemo(() => {
    const map = new Map<string, number>();
    const previousMap = new Map<string, number>();
    for (const item of previousStats) previousMap.set(item.path, item.lineCount);
    for (const file of mergedFiles) {
      if (currentSourceFiles.includes(file)) {
        const current = currentStats.find(item => item.path === file);
        map.set(file, current?.lineCount ?? 0);
      } else {
        map.set(file, previousMap.get(file) ?? 0);
      }
    }
    return map;
  }, [mergedFiles, currentSourceFiles, currentStats, previousStats]);

  const maxLines = useMemo(() => {
    let max = 0;
    for (const count of lineCounts.values()) {
      if (count > max) max = count;
    }
    return max;
  }, [lineCounts]);

  const tree = useMemo(() => buildSourceTree(mergedFiles, lineCounts), [mergedFiles, lineCounts]);

  const handleFileSelect = (path: string) => setSelectedFile(path);
  const handleBackToTree = () => setSelectedFile(null);

  const changedCount = state.files.length;

  const aspectStatusClass = { added: "is-added", removed: "is-removed", modified: "is-modified", unchanged: "is-unchanged" }[state.aspectStatus];
  const aspectStatusIcon = { added: "＋", removed: "−", modified: "～", unchanged: "＝" }[state.aspectStatus];

  const diffLineCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const file of state.files) map.set(file.path, lineCounts.get(file.path) ?? 0);
    return map;
  }, [state.files, lineCounts]);
  const lineStats = useMemo(() => {
    let added = 0, deleted = 0;
    for (const f of state.files) {
      const stats = computeLineStats(f.patch);
      added += stats.added;
      deleted += stats.deleted;
    }
    return { added, deleted };
  }, [state.files]);

  if (state.loading) return <p className="source-diff-message">正在读取源码差异…</p>;
  if (state.error) return <p className="source-diff-message is-error" role="alert">{state.error}</p>;

  if (selectedFile) {
    const diffFile = diffByPath.get(selectedFile);
    return <div className="source-diff" aria-label={`${aspect} 源码差异`}>
      <header className="source-diff-file__header source-diff-file__header--selected">
        <button type="button" className="source-diff-back" onClick={handleBackToTree}>← 返回源码树</button>
        <span className={`source-diff-file__status is-${diffFile?.status}`}>{statusLabel[diffFile!.status]}</span>
        <code>{selectedFile}</code>
      </header>
      {diffFile ? <pre className="source-diff-patch"><code>{parseDiffLines(diffFile.patch).map((line, index) => (
        <span className={`source-diff-line is-${line.kind}`} key={index}>
          <span className="source-diff-line__numbers"><span>{line.previousNumber}</span><span>{line.currentNumber}</span></span>
          <span className="source-diff-line__marker">{line.marker}</span>
          <span>{line.source}</span>
        </span>
      ))}</code></pre> : <p className="source-diff-message">无 diff 内容</p>}
    </div>;
  }

  return <div className="source-diff source-diff--tree" aria-label={`${aspect} 源码差异`}>
    <div className="source-diff__summary">
      <span className={`source-diff__aspect-status ${aspectStatusClass}`}>
        <span className="source-diff__aspect-icon">{aspectStatusIcon}</span>
        {aspectStatusLabel[state.aspectStatus]}
      </span>
      {changedCount > 0 ? <span>{changedCount} 个文件有变化（+{lineStats.added}/−{lineStats.deleted} 行）</span> : <span>无源码改动</span>}
    </div>
    <div className="source-diff__tree">
      <SourceTree
        node={tree}
        maxLines={maxLines}
        diffByPath={diffByPath}
        diffLineCounts={diffLineCounts}
        onFileSelect={handleFileSelect}
      />
    </div>
  </div>;
}