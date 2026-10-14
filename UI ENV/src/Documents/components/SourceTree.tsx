import type { CSSProperties } from "react";
import type { SourceClaimDTO, SourceChangeDTO } from "@/shared/bridge/appBridge";

type SourceTreeFile = { path: string; name: string; index: number; lineCount: number | null; status: "existing" | "pending"; kind: "file" | "pattern"; changes: SourceChangeDTO[] };
export type SourceTreeNode = { name: string; path: string; totalLines: number; directories: SourceTreeNode[]; files: SourceTreeFile[] };
export const SOURCE_ACTION_LABELS = {keep:"保留",create:"新增",modify:"修改",deprecate:"不再采用 / 拟弃用",delete:"待删除",move:"待移动"};
export const SOURCE_STATUS_LABELS = {pending:"pending", "in-progress":"进行中",completed:"已完成",blocked:"受阻",cancelled:"已取消"};

export function buildSourceTree(files: string[], lineCounts: Map<string, number>, claims: SourceClaimDTO[] = [], changes: SourceChangeDTO[] = []): SourceTreeNode {
  type MutableNode = Omit<SourceTreeNode, "directories"> & { directories: Map<string, MutableNode> };
  const root: MutableNode = { name: "", path: "", totalLines: 0, directories: new Map(), files: [] };
  const byPath = new Map(claims.map(claim => [claim.path, claim]));
  [...new Set(files)].forEach((file, index) => {
    const parts = file.split("/").filter(Boolean);
    const name = parts.pop() || file;
    const claim = byPath.get(file);
    const status = claim?.status || (lineCounts.has(file) ? "existing" : "pending");
    const lineCount = status === "pending" ? null : (lineCounts.get(file) ?? claim?.lineCount ?? 0);
    let node = root;
    node.totalLines += lineCount ?? 0;
    for (const part of parts) {
      const childPath = node.path ? `${node.path}/${part}` : part;
      let child = node.directories.get(part);
      if (!child) { child = { name: part, path: childPath, totalLines: 0, directories: new Map(), files: [] }; node.directories.set(part, child); }
      child.totalLines += lineCount ?? 0;
      node = child;
    }
    node.files.push({ path: file, name, index, lineCount, status, kind: claim?.kind || (file.includes("*") ? "pattern" : "file"), changes:changes.filter(change=>change.path===file) });
  });
  const finalize = (node: MutableNode): SourceTreeNode => ({
    ...node,
    directories: [...node.directories.values()].map(finalize).sort((a,b)=>b.totalLines-a.totalLines||a.name.localeCompare(b.name)),
    files: [...node.files].sort((a,b)=>(b.lineCount??-1)-(a.lineCount??-1)||a.name.localeCompare(b.name)),
  });
  return finalize(root);
}

export function SourceChangeList({changes, errors = []}: {changes:SourceChangeDTO[];errors?:string[]}) {
  if (!changes.length && !errors.length) return null;
  return <section className="source-change-list" aria-label="源码变更计划">
    <span className="domain-design-pane-label">源码变更计划</span>
    {changes.map(change=><article key={change.id} className="source-change-item" data-source-change-id={change.id} data-source-action={change.action} data-source-change-status={change.status}>
      <div className="source-change-heading"><strong>{SOURCE_ACTION_LABELS[change.action]}</strong><span>{SOURCE_STATUS_LABELS[change.status]}</span></div>
      <code title={change.path}>{change.path}{change.action==="move" ? <> → <span title={change.target}>{change.target}</span></> : null}</code>
      {change.targetDesign ? <span className="source-change-reason">目标设计：{change.targetDesign}</span> : null}
      <span className="source-change-reason">{change.reason}</span>
      {change.dependsOn?.length ? <span className="source-change-reason">前置：{change.dependsOn.join("、")}</span> : null}
    </article>)}
    {errors.map((message,index)=><p key={index} className="source-change-error" role="alert">{message}</p>)}
  </section>;
}

export function SourceTree({node,maxLines}: {node:SourceTreeNode;maxLines:number}) {
  let displayNode=node;
  const displayNames=node.name?[node.name]:[];
  while(displayNames.length>0&&displayNode.files.length===0&&displayNode.directories.length===1){displayNode=displayNode.directories[0];displayNames.push(displayNode.name);}
  const children=<div className="source-tree-children">
    {displayNode.directories.map(directory=><SourceTree key={directory.path} node={directory} maxLines={maxLines}/>)}
    {displayNode.files.map(file=><code key={file.path} className={`domain-design-source-item${file.status==="pending"?" source-file-pending":""}`} title={file.path} data-source-file={file.name} data-source-path={file.path} data-source-status={file.status}
      style={{["--source-share" as string]:`${maxLines>0?((file.lineCount??0)/maxLines)*100:0}%`} as CSSProperties}>
      <span className="domain-design-source-heading">
        <span className="source-index-badge" aria-label={`源码编号 ${file.index+1}`}>{file.index+1}</span>
        <span className="domain-design-source-name">{file.name}</span>
        <span className={file.status==="pending"?"source-file-status":"source-line-count"}>{file.status==="pending"?`pending${file.kind==="pattern"?" · 待展开":""}`:`${file.lineCount} 行`}</span>
      </span>
      {file.changes.map(change=><span key={change.id} className="source-file-status">{SOURCE_ACTION_LABELS[change.action]} · {SOURCE_STATUS_LABELS[change.status]}</span>)}
    </code>)}
  </div>;
  if(!node.name)return children;
  return <details className="source-tree-directory" open><summary><span className="source-tree-directory__name">{displayNames.join("/")}</span><span className="source-tree-directory__lines">{displayNode.totalLines} 行</span></summary>{children}</details>;
}
