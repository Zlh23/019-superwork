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

export function SourceTree({
  node,
  maxLines,
  accentColor,
  selectedPath,
  onFileSelect,
  proxyDomainId,
}: {
  node: SourceTreeNode;
  maxLines?: number;
  accentColor?: string;
  selectedPath?: string | null;
  onFileSelect?: (path: string) => void;
  proxyDomainId?: string;
}) {
  let displayNode = node;
  const displayNames = node.name ? [node.name] : [];
  while (displayNames.length > 0 && displayNode.files.length === 0 && displayNode.directories.length === 1) {
    displayNode = displayNode.directories[0];
    displayNames.push(displayNode.name);
  }

  const renderFile = (file: SourceTreeFile) => {
    const sourceStyle = {
      ...(maxLines !== undefined ? { ["--source-share" as string]: `${maxLines > 0 ? (file.lineCount / maxLines) * 100 : 0}%` } : {}),
      ...(accentColor ? { ["--domain-accent" as string]: accentColor } : {}),
    } as CSSProperties;
    if (onFileSelect) {
      return <button
        type="button"
        key={file.path}
        className={`domain-design-source-item${selectedPath === file.path ? " is-selected" : ""}`}
        title={file.path}
        data-hover-proxy-key={file.path}
        data-hover-proxy-domain={proxyDomainId}
        onClick={() => onFileSelect(file.path)}
        style={sourceStyle}
      >
        <span className="domain-design-source-heading">
          <span className="domain-design-source-name">{file.name}</span>
          <span className="source-line-count">{file.lineCount} 行</span>
        </span>
      </button>;
    }

    return <code
      key={file.path}
      className="domain-design-source-item"
      title={file.path}
      data-source-file={file.name}
      data-source-path={file.path}
      style={sourceStyle}
    >
      <span className="domain-design-source-heading">
        <span className="source-index-badge" aria-label={`源码编号 ${file.index + 1}`}>{file.index + 1}</span>
        <span className="domain-design-source-name">{file.name}</span>
        <span className="source-line-count">{file.lineCount} 行</span>
      </span>
    </code>;
  };

  const children = <div className="source-tree-children">
    {displayNode.directories.map(directory => <SourceTree key={directory.path} node={directory} maxLines={maxLines} accentColor={accentColor} selectedPath={selectedPath} onFileSelect={onFileSelect} proxyDomainId={proxyDomainId} />)}
    {displayNode.files.map(renderFile)}
  </div>;

  if (!node.name && node.files.length === 0 && node.directories.length === 0) {
    return <p className="source-tree-empty">暂无源码文件</p>;
  }
  if (!node.name) return children;
  const showLines = maxLines !== undefined;
  return <details className="source-tree-directory" open>
    <summary>
      <span className="source-tree-directory__name">{displayNames.join("/")}</span>
      {showLines && <span className="source-tree-directory__lines">{displayNode.totalLines} 行</span>}
    </summary>
    {children}
  </details>;
}
