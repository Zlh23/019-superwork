import type { CSSProperties } from "react";

type SourceTreeFile = { path: string; name: string; index: number; lineCount: number };
export type SourceTreeNode = { name: string; path: string; totalLines: number; directories: SourceTreeNode[]; files: SourceTreeFile[] };

export function buildSourceTree(files: string[], lineCounts?: Map<string, number>): SourceTreeNode {
  type MutableNode = Omit<SourceTreeNode, "directories"> & { directories: Map<string, MutableNode> };
  const root: MutableNode = { name: "", path: "", totalLines: 0, directories: new Map(), files: [] };
  [...new Set(files)].forEach((file, index) => {
    const parts = file.split("/").filter(Boolean);
    const name = parts.pop() || file;
    const lineCount = lineCounts?.get(file) ?? 0;
    let node = root;
    node.totalLines += lineCount;
    for (const part of parts) {
      const childPath = node.path ? `${node.path}/${part}` : part;
      let child = node.directories.get(part);
      if (!child) { child = { name: part, path: childPath, totalLines: 0, directories: new Map(), files: [] }; node.directories.set(part, child); }
      child.totalLines += lineCount;
      node = child;
    }
    node.files.push({ path: file, name, index, lineCount });
  });
  const finalize = (node: MutableNode): SourceTreeNode => ({
    ...node,
    directories: [...node.directories.values()].map(finalize).sort((a,b)=>b.totalLines-a.totalLines||a.name.localeCompare(b.name)),
    files: [...node.files].sort((a,b)=>b.lineCount-a.lineCount||a.name.localeCompare(b.name)),
  });
  return finalize(root);
}

type SourceDiffFile = { path: string; status: "added" | "removed" | "modified"; patch: string };

export function computeLineStats(patch: string): { added: number; deleted: number } {
  let added = 0;
  let deleted = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++ ")) added++;
    else if (line.startsWith("-") && !line.startsWith("--- ")) deleted++;
  }
  return { added, deleted };
}

function sumDirectoryDiff(node: SourceTreeNode, diffByPath: Map<string, SourceDiffFile>) {
  const total = { added: 0, deleted: 0 };
  for (const file of node.files) {
    const diff = diffByPath.get(file.path);
    if (!diff) continue;
    const stats = computeLineStats(diff.patch);
    total.added += stats.added;
    total.deleted += stats.deleted;
  }
  for (const directory of node.directories) {
    const stats = sumDirectoryDiff(directory, diffByPath);
    total.added += stats.added;
    total.deleted += stats.deleted;
  }
  return total;
}

export function SourceTree({
  node,
  maxLines,
  diffByPath,
  diffLineCounts,
  selectedPath,
  onFileSelect,
}: {
  node: SourceTreeNode;
  maxLines?: number;
  diffByPath?: Map<string, SourceDiffFile>;
  diffLineCounts?: Map<string, number>;
  selectedPath?: string | null;
  onFileSelect?: (path: string) => void;
}) {
  let displayNode = node;
  const displayNames = node.name ? [node.name] : [];
  while (displayNames.length > 0 && displayNode.files.length === 0 && displayNode.directories.length === 1) {
    displayNode = displayNode.directories[0];
    displayNames.push(displayNode.name);
  }

  const renderFile = (file: SourceTreeFile) => {
    const diffFile = diffByPath?.get(file.path);
    const hasChange = diffFile !== undefined;
    const changeClass = hasChange ? ` is-${diffFile.status}` : "";
    const changeIcon = hasChange ? (diffFile.status === "added" ? "+" : diffFile.status === "removed" ? "−" : "~") : "";

    if (onFileSelect) {
      const fileLineCount = diffLineCounts?.get(file.path) ?? file.lineCount;
      let badgeContent = null;
      if (hasChange && diffFile) {
        const stats = computeLineStats(diffFile.patch);
        badgeContent = <span className="source-tree-line-stats">
          {stats.added > 0 && <span className="source-tree-line-stats-added">+{stats.added}</span>}
          {stats.deleted > 0 && <span className="source-tree-line-stats-removed">−{stats.deleted}</span>}
        </span>;
      }
      return <button
        type="button"
        key={file.path}
        className={`domain-design-source-item source-tree-diff-item${changeClass}${selectedPath === file.path ? " is-selected" : ""}`}
        title={file.path}
        onClick={() => onFileSelect(file.path)}
        style={maxLines !== undefined ? { ["--source-share" as string]: `${maxLines > 0 ? ((fileLineCount) / maxLines) * 100 : 0}%` } as CSSProperties : undefined}
      >
        <span className="domain-design-source-heading">
          <span className="source-change-indicator">{changeIcon}</span>
          <span className="domain-design-source-name">{file.name}</span>
          {badgeContent}
          <span className="source-line-count">{fileLineCount} 行</span>
        </span>
      </button>;
    }

    return <code
      key={file.path}
      className="domain-design-source-item"
      title={file.path}
      data-source-file={file.name}
      data-source-path={file.path}
      style={maxLines !== undefined ? { ["--source-share" as string]: `${maxLines > 0 ? ((file.lineCount) / maxLines) * 100 : 0}%` } as CSSProperties : undefined}
    >
      <span className="domain-design-source-heading">
        <span className="source-index-badge" aria-label={`源码编号 ${file.index + 1}`}>{file.index + 1}</span>
        <span className="domain-design-source-name">{file.name}</span>
        <span className="source-line-count">{file.lineCount} 行</span>
      </span>
    </code>;
  };

  const children = <div className="source-tree-children">
    {displayNode.directories.map(directory => <SourceTree key={directory.path} node={directory} maxLines={maxLines} diffByPath={diffByPath} diffLineCounts={diffLineCounts} selectedPath={selectedPath} onFileSelect={onFileSelect} />)}
    {displayNode.files.map(renderFile)}
  </div>;

  if (!node.name && node.files.length === 0 && node.directories.length === 0) {
    return <p className="source-tree-empty">暂无已认领源码</p>;
  }
  if (!node.name) return children;
  const showLines = maxLines !== undefined;
  const directoryDiff = diffByPath ? sumDirectoryDiff(displayNode, diffByPath) : null;
  return <details className="source-tree-directory" open>
    <summary>
      <span className="source-tree-directory__name">{displayNames.join("/")}</span>
      {directoryDiff && (directoryDiff.added > 0 || directoryDiff.deleted > 0) && <span className="source-tree-directory__changes" aria-label={`目录新增 ${directoryDiff.added} 行，删除 ${directoryDiff.deleted} 行`}>
        {directoryDiff.added > 0 && <span className="source-tree-line-stats-added">+{directoryDiff.added}</span>}
        {directoryDiff.deleted > 0 && <span className="source-tree-line-stats-removed">−{directoryDiff.deleted}</span>}
      </span>}
      {showLines && <span className="source-tree-directory__lines">{displayNode.totalLines} 行</span>}
    </summary>
    {children}
  </details>;
}
