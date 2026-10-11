import type { CSSProperties } from "react";

type SourceTreeFile = { path: string; name: string; index: number; lineCount: number };
type SourceTreeNode = { name: string; path: string; totalLines: number; directories: SourceTreeNode[]; files: SourceTreeFile[] };

export function buildSourceTree(files: string[], lineCounts: Map<string, number>): SourceTreeNode {
  type MutableNode = Omit<SourceTreeNode, "directories"> & { directories: Map<string, MutableNode> };
  const root: MutableNode = { name: "", path: "", totalLines: 0, directories: new Map(), files: [] };
  files.forEach((file, index) => {
    const parts = file.split("/").filter(Boolean);
    const name = parts.pop() || file;
    const lineCount = lineCounts.get(file) || 0;
    let node = root;
    node.totalLines += lineCount;
    for (const part of parts) {
      const childPath = node.path ? `${node.path}/${part}` : part;
      let child = node.directories.get(part);
      if (!child) {
        child = { name: part, path: childPath, totalLines: 0, directories: new Map(), files: [] };
        node.directories.set(part, child);
      }
      child.totalLines += lineCount;
      node = child;
    }
    node.files.push({ path: file, name, index, lineCount });
  });
  const finalize = (node: MutableNode): SourceTreeNode => ({
    ...node,
    directories: [...node.directories.values()].map(finalize).sort((a, b) => b.totalLines - a.totalLines || a.name.localeCompare(b.name)),
    files: [...node.files].sort((a, b) => b.lineCount - a.lineCount || a.name.localeCompare(b.name)),
  });
  return finalize(root);
}

export function SourceTree({ node, maxLines }: { node: SourceTreeNode; maxLines: number }) {
  let displayNode = node;
  const displayNames = node.name ? [node.name] : [];
  while (displayNames.length > 0 && displayNode.files.length === 0 && displayNode.directories.length === 1) {
    displayNode = displayNode.directories[0];
    displayNames.push(displayNode.name);
  }
  const children = <div className="source-tree-children">
    {displayNode.directories.map((directory) => <SourceTree key={directory.path} node={directory} maxLines={maxLines} />)}
    {displayNode.files.map((file) => <code key={file.path} className="domain-design-source-item" title={file.path} data-source-file={file.name}
      style={{ ["--source-share" as string]: `${maxLines > 0 ? (file.lineCount / maxLines) * 100 : 0}%` } as CSSProperties}>
      <span className="domain-design-source-heading">
        <span className="source-index-badge" aria-label={`源码编号 ${file.index + 1}`}>{file.index + 1}</span>
        <span className="domain-design-source-name">{file.name}</span>
        <span className="source-line-count">{file.lineCount} 行</span>
      </span>
    </code>)}
  </div>;
  if (!node.name) return children;
  return <details className="source-tree-directory" open><summary>
    <span className="source-tree-directory__name">{displayNames.join("/")}</span>
    <span className="source-tree-directory__lines">{displayNode.totalLines} 行</span>
  </summary>{children}</details>;
}
