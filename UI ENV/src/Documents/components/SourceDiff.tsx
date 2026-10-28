"use client";

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { buildSourceTree, SourceTree } from "@/Documents/components/SourceTree";
import { SourceTokens, useSourceHighlight } from "@/Documents/components/CodeHighlight";
import { focusToken } from "@/Context/focusToken";
import type { SourceOwner, SourceClaim } from "@/shared/bridge/appBridge";

export type SourceDiffFile = { path: string; status: "added" | "removed" | "modified"; patch: string; addedLines: number; removedLines: number; lineCount?: number; binary?: boolean };
export type SourceDiffState = { files: SourceDiffFile[]; aspectStatus: "added" | "removed" | "modified" | "unchanged"; addedLines: number; removedLines: number; error: string; loading: boolean };
const EMPTY_SOURCE_DIFF_STATE: SourceDiffState = { files: [], aspectStatus: "unchanged", addedLines: 0, removedLines: 0, error: "", loading: false };

type SourceLineGroup = { start: number; end: number; owner: string | null };
type SourceFunctionRange = { start: number; end: number };
type SourceFileStat = { path: string; lineCount: number; fileLineCount?: number; ranges?: Array<[number, number]>; sha256?: string; currentSha256?: string; hashMatches?: boolean; changedRanges?: Array<[number, number]>; segmentHashesKnown?: boolean; segmentHashMatches?: boolean[] };

const functionFileExtensions = new Set(["ts", "tsx", "js", "jsx", "mts", "cts", "mjs", "cjs", "go", "rs", "c", "h", "cc", "cpp", "cxx", "hpp", "java", "kt", "kts", "cs", "php", "swift", "scala", "sh", "bash"]);

function sourceFunctionRanges(content: string, filePath: string): SourceFunctionRange[] {
  const extension = filePath.split("/").pop()?.split(".").pop()?.toLowerCase() || "";
  const lines = content.split("\n");
  if (extension === "py") {
    const ranges: SourceFunctionRange[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      const match = lines[index].match(/^(\s*)(?:async\s+)?def\s+[A-Za-z_]\w*\s*\(/);
      if (!match) continue;
      const indent = match[1].replace(/\t/g, "    ").length;
      let end = index + 1;
      while (end < lines.length) {
        const next = lines[end];
        if (next.trim() && !next.trimStart().startsWith("#") && next.match(/^(\s*)/)![1].replace(/\t/g, "    ").length <= indent) break;
        end += 1;
      }
      ranges.push({ start: index, end });
    }
    return ranges;
  }
  if (!functionFileExtensions.has(extension)) return [];

  type Token = { value: string; start: number; end: number };
  const tokens: Token[] = [];
  for (let index = 0; index < content.length;) {
    const char = content[index];
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === "/" && content[index + 1] === "/") {
      index += 2;
      while (index < content.length && content[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && content[index + 1] === "*") {
      index += 2;
      while (index < content.length && !(content[index] === "*" && content[index + 1] === "/")) index += 1;
      index = Math.min(content.length, index + 2);
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      const quote = char;
      index += 1;
      while (index < content.length) {
        if (content[index] === "\\") { index += 2; continue; }
        if (content[index] === quote) { index += 1; break; }
        index += 1;
      }
      continue;
    }
    const start = index;
    if (/[A-Za-z_$]/.test(char)) {
      index += 1;
      while (index < content.length && /[A-Za-z0-9_$]/.test(content[index])) index += 1;
    } else if (content.startsWith("=>", index)) index += 2;
    else index += 1;
    tokens.push({ value: content.slice(start, index), start, end: index });
  }

  const matching = new Map<number, number>();
  const delimiterStacks: Record<string, number[]> = { "(": [], "[": [], "{": [] };
  const closer: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  tokens.forEach((token, index) => {
    if (Object.prototype.hasOwnProperty.call(delimiterStacks, token.value)) delimiterStacks[token.value].push(index);
    else if (Object.prototype.hasOwnProperty.call(closer, token.value)) {
      const open = delimiterStacks[closer[token.value]].pop();
      if (open !== undefined) { matching.set(open, index); matching.set(index, open); }
    }
  });
  const lineStarts = [0];
  for (let index = 0; index < content.length; index += 1) if (content[index] === "\n") lineStarts.push(index + 1);
  const lineAt = (offset: number) => {
    let low = 0, high = lineStarts.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (lineStarts[middle] <= offset) low = middle;
      else high = middle;
    }
    return low;
  };
  const excludedCallNames = new Set(["if", "for", "while", "switch", "catch", "with", "synchronized", "lock", "using"]);
  const ranges: SourceFunctionRange[] = [];
  tokens.forEach((token, index) => {
    if (token.value !== "{") return;
    const endToken = matching.get(index);
    if (endToken === undefined) return;
    let paramsOpen = -1;
    let functionBody = tokens[index - 1]?.value === "=>";
    if (!functionBody && tokens[index - 1]?.value === ")") {
      paramsOpen = matching.get(index - 1) ?? -1;
      const callee = paramsOpen > 0 ? tokens[paramsOpen - 1]?.value : "";
      if (paramsOpen >= 0 && !excludedCallNames.has(callee)) functionBody = true;
    }
    if (!functionBody && tokens[index - 1]?.value !== "}") {
      // Permit a TypeScript return annotation between the parameter list and body.
      for (let close = index - 2; close >= 0; close -= 1) {
        const value = tokens[close].value;
        if (value === ";" || value === "{" || value === "}" || value === "=>") break;
        if (value !== ")") continue;
        const open = matching.get(close);
        if (open === undefined) continue;
        const callee = tokens[open - 1]?.value || "";
        const annotation = tokens.slice(close + 1, index).map(item => item.value);
        if (!excludedCallNames.has(callee) && annotation[0] === ":" && annotation.every(item => /^[\w$.[\]|&?<>,:]+$/.test(item) || item === "...")) {
          paramsOpen = open;
          functionBody = true;
        }
        break;
      }
    }
    if (!functionBody) return;

    let startToken = index - 1;
    if (tokens[index - 1]?.value === "=>") {
      const arrow = index - 1;
      const beforeArrow = tokens[arrow - 1]?.value;
      if (beforeArrow === ")") startToken = matching.get(arrow - 1) ?? arrow - 1;
      else startToken = arrow - 1;
      let boundary = startToken;
      while (boundary > 0 && ![";", "{", "}"].includes(tokens[boundary - 1].value)) boundary -= 1;
      startToken = Math.min(startToken, boundary);
    } else if (paramsOpen >= 0) {
      startToken = paramsOpen - 1;
      while (startToken > 0 && ["async", "function", "*", "public", "private", "protected", "static", "readonly", "get", "set", "override", "abstract"].includes(tokens[startToken - 1].value)) startToken -= 1;
    }
    const startLine = lineAt(tokens[Math.max(0, startToken)]?.start ?? token.start);
    const endLine = lineAt(tokens[endToken].end - 1) + 1;
    ranges.push({ start: startLine, end: endLine });
  });

  return ranges.sort((left, right) => left.start - right.start || right.end - left.end).filter((range, index, all) =>
    !all.some((candidate, candidateIndex) => candidateIndex !== index && candidate.start <= range.start && candidate.end >= range.end),
  );
}

function groupSourceLines(lineCount: number, ownerAtLine: (line: number) => string | null): SourceLineGroup[] {
  const groups: SourceLineGroup[] = [];
  for (let index = 0; index < lineCount;) {
    const owner = ownerAtLine(index + 1);
    let end = index + 1;
    while (end < lineCount && ownerAtLine(end + 1) === owner) end += 1;
    groups.push({ start: index, end, owner });
    index = end;
  }
  return groups;
}

function splitSourceGroupsAtRanges(groups: SourceLineGroup[], ranges: SourceFunctionRange[]): SourceLineGroup[] {
  return groups.flatMap(group => {
    const boundaries = new Set([group.start, group.end]);
    for (const range of ranges) {
      if (range.start > group.start && range.start < group.end) boundaries.add(range.start);
      if (range.end > group.start && range.end < group.end) boundaries.add(range.end);
    }
    const sorted = [...boundaries].sort((left, right) => left - right);
    return sorted.slice(0, -1).map((start, index) => ({ start, end: sorted[index + 1], owner: group.owner }));
  });
}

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

export function useSourceDiffState({ project, tag, aspect, enabled, refreshKey = 0 }: { project: string; tag: string; aspect: string; enabled: boolean; refreshKey?: number }) {
  const requestKey = enabled && project && tag && aspect ? `${project}\0${tag}\0${aspect}\0${refreshKey}` : "";
  const [savedState, setSavedState] = useState<{ key: string; state: SourceDiffState }>({ key: "", state: { files: [], aspectStatus: "unchanged", addedLines: 0, removedLines: 0, error: "", loading: true } });

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ name: project, tag, aspect });
    void fetch(`/api/project/source-diff?${params}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "源码差异读取失败");
        if (!controller.signal.aborted) {
          setSavedState({ key: requestKey, state: {
            files: Array.isArray(data.files) ? data.files : [],
            aspectStatus: typeof data.aspectStatus === "string" ? data.aspectStatus : "unchanged",
            addedLines: typeof data.addedLines === "number" ? data.addedLines : 0,
            removedLines: typeof data.removedLines === "number" ? data.removedLines : 0,
            error: "",
            loading: false,
          } });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) setSavedState({ key: requestKey, state: { files: [], aspectStatus: "unchanged", addedLines: 0, removedLines: 0, error: error instanceof Error ? error.message : "源码差异读取失败", loading: false } });
      });
    return () => controller.abort();
  }, [project, tag, aspect, requestKey, refreshKey]);

  if (!requestKey) return EMPTY_SOURCE_DIFF_STATE;
  return savedState.key === requestKey ? savedState.state : { ...EMPTY_SOURCE_DIFF_STATE, loading: true };
}

type OwnerFile={path:string;line:number;aspect:string};
export function SourceDiff({ state, refreshKey = 0, currentSourceFiles = [], currentFileStats = [], previousSourceFiles = [], previousFileStats = [], sourceClaims = [], aspectDisplay = {}, interfaceTitles = {}, emptyMessage = "暂无已认领源码", selectedFileId = "", onFileSelect, view = "tree", sourceProject = "", aspectPath = "", readCurrentSource = false, targetSourceLine, selectedOwner, ownerFiles=[], activeOwnerFileIndex=-1, onOwnerFileChange }: { state: SourceDiffState; refreshKey?: number; currentSourceFiles?: string[]; currentFileStats?: SourceFileStat[]; previousSourceFiles?: string[]; previousFileStats?: SourceFileStat[]; sourceClaims?: Array<SourceClaim | { aspect: string; ranges: Array<[number, number]> }>; aspectDisplay?: Record<string, { domain: string; aspect: string; color: string; aspectColor?:string }>; interfaceTitles?:Record<string,string>; emptyMessage?: string; selectedFileId?: string; onFileSelect?: (path: string | null) => void; view?: "tree" | "selected"; sourceProject?: string; aspectPath?: string; readCurrentSource?: boolean; targetSourceLine?: number | null; selectedOwner?:SourceOwner|null; ownerFiles?:OwnerFile[]; activeOwnerFileIndex?:number; onOwnerFileChange?:(index:number)=>void }) {
  const [sourceBody, setSourceBody] = useState<{ key: string; content: string; error: string }>({ key: "", content: "", error: "" });
  const [expandedSourceRangesState, setExpandedSourceRangesState] = useState<{ key: string; ranges: Record<string, boolean> }>({ key: "", ranges: {} });
  const currentLineCounts = new Map(currentFileStats.map(item => [item.path, item.lineCount]));
  const allPaths = [...new Set([...currentSourceFiles, ...previousSourceFiles, ...state.files.map(f => f.path)])];
  const selectedFilePath = allPaths.find(path => focusToken("s", path) === selectedFileId) || null;
  const diffByPath = new Map(state.files.map(f => [f.path, f]));
  const selectedDiff = selectedFilePath ? diffByPath.get(selectedFilePath) : undefined;
  const selectedFileStats = currentFileStats.find(item => item.path === selectedFilePath);
  const selectedPreviousFileStats = previousFileStats.find(item => item.path === selectedFilePath);
  const isStaleSourceLine = (line: number) => selectedFileStats?.changedRanges
    ? selectedFileStats.changedRanges.some(([start, end]) => line >= start && line <= end) ||
      (selectedFileStats.changedRanges.length === 0 && selectedFileStats.segmentHashesKnown === false && selectedFileStats.hashMatches === false)
    : selectedFileStats?.hashMatches === false;
  // Overlay display only: show every claim's pseudocodeSegments on visible lines.
  // Owners use the same Feature identity across every Feature Group.
  // while claims store Interface Feature Group as kind:"feature" + groupTitle:"Interface".
  const sourcePseudocodeSegments = sourceClaims.flatMap(claim => "owner" in claim
    ? (claim.pseudocodeSegments || []).map(segment => ({ ...segment, ownerKey: JSON.stringify(claim.owner) }))
    : []);
  const isClaimedLine = (line: number) => selectedFileStats?.ranges?.some(([start, end]) => line >= start && line <= end) ?? false;
  const claimAtLine = (line:number) => sourceClaims.find(claim => claim.ranges.some(([start, end]) => line >= start && line <= end));
  const ownerAtLine = (line: number) => {const claim=claimAtLine(line);return claim?"owner" in claim?JSON.stringify(claim.owner):claim.aspect:(isClaimedLine(line)?aspectPath:null);};
  const aspectAtOwnerKey=(key:string|null)=>{if(!key)return null;const claim=sourceClaims.find(item=>"owner" in item?JSON.stringify(item.owner)===key:item.aspect===key);return claim?"owner" in claim?claim.owner.aspect:claim.aspect:null;};
  const ownerLabel=(key:string|null)=>{if(!key)return "未认领";const claim=sourceClaims.find(item=>"owner" in item?JSON.stringify(item.owner)===key:item.aspect===key);if(claim&&"owner" in claim)return interfaceTitles?.[claim.owner.featureId]||claim.owner.featureId;return aspectDisplay[key]?.aspect||key.split(".").at(-1)||key;};
  const ownerNavigation=selectedOwner&&activeOwnerFileIndex>=0&&ownerFiles.length>0?<div className="source-diff__owner-navigation"><button type="button" disabled={activeOwnerFileIndex<=0} aria-label="上一个关联源码文件" onClick={()=>onOwnerFileChange?.(activeOwnerFileIndex-1)}>‹</button><span>{activeOwnerFileIndex+1}/{ownerFiles.length}</span><button type="button" disabled={activeOwnerFileIndex>=ownerFiles.length-1} aria-label="下一个关联源码文件" onClick={()=>onOwnerFileChange?.(activeOwnerFileIndex+1)}>›</button></div>:null;
  const isSelectedOwnerLine=(line:number)=>!!selectedOwner&&sourceClaims.some(claim=>"owner" in claim&&JSON.stringify(claim.owner)===JSON.stringify(selectedOwner)&&claim.ranges.some(([start,end])=>line>=start&&line<=end));
  const wasClaimedLine = (line: number) => selectedPreviousFileStats?.ranges?.some(([start, end]) => line >= start && line <= end) ?? false;
  const parsedDiffLines = selectedDiff && !selectedDiff.binary ? parseDiffLines(selectedDiff.patch).filter(line => line.kind !== "metadata") : [];
  const diffSource = parsedDiffLines.map(line => line.kind === "hunk" ? "" : line.source).join("\n");
  const diffHighlight = useSourceHighlight(diffSource, selectedFilePath || "", !!selectedDiff && !selectedDiff.binary);
  const shouldReadSource = view === "selected" && readCurrentSource && !!sourceProject && !!aspectPath && !!selectedFilePath && currentSourceFiles.includes(selectedFilePath) && !selectedDiff;
  const sourceReadKey = shouldReadSource ? `${sourceProject}\0${aspectPath}\0${selectedFilePath}\0${refreshKey}` : "";
  const expandedSourceRanges = expandedSourceRangesState.key === sourceReadKey ? expandedSourceRangesState.ranges : {};
  const sourceBodyIsCurrent = sourceBody.key === sourceReadKey;
  const sourceHighlight = useSourceHighlight(sourceBody.content, selectedFilePath || "", sourceBodyIsCurrent && !sourceBody.error);
  const detectedFunctionRanges = useMemo(
    () => sourceBodyIsCurrent && sourceBody.key
      ? sourceFunctionRanges(sourceBody.content, sourceBody.key.split("\0").at(-1) || "")
      : [],
    [sourceBody.content, sourceBody.key, sourceBodyIsCurrent],
  );

  useEffect(() => {
    if (!targetSourceLine || !sourceBodyIsCurrent || !sourceHighlight.length) return;
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`.source-reader-line[data-source-line="${targetSourceLine}"]`)?.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [targetSourceLine, sourceBodyIsCurrent, sourceHighlight.length, selectedFilePath]);

  useEffect(() => {
    if (!targetSourceLine || !selectedDiff) return;
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`.source-diff-line[data-source-line="${targetSourceLine}"]`)?.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [targetSourceLine, selectedDiff, selectedFilePath]);

  useEffect(() => {
    if (!sourceReadKey || !selectedFilePath) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ name: sourceProject, aspect: aspectPath, path: selectedFilePath });
    void fetch(`/api/project/source?${params}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "源码正文读取失败");
        if (!controller.signal.aborted) setSourceBody({ key: sourceReadKey, content: typeof data.content === "string" ? data.content : "", error: "" });
      })
      .catch(error => {
        if (!controller.signal.aborted) setSourceBody({ key: sourceReadKey, content: "", error: error instanceof Error ? error.message : "源码正文读取失败" });
      });
    return () => controller.abort();
  }, [sourceReadKey, selectedFilePath, sourceProject, aspectPath]);

  if (state.loading) return <p className="source-diff-message">正在读取源码差异…</p>;
  if (state.error) return <p className="source-diff-message is-error" role="alert">{state.error}</p>;

  const previousLineCounts = new Map(previousFileStats.map(item => [item.path, item.lineCount]));
  const diffLineCounts = new Map(allPaths.map(path => [path, currentLineCounts.get(path) ?? previousLineCounts.get(path) ?? 0]));
  const sourceTree = buildSourceTree(allPaths, diffLineCounts);
  const maxLines = Math.max(0, ...currentFileStats.map(item => item.lineCount), ...previousFileStats.map(item => item.lineCount));

  if (view === "selected" && !selectedFilePath) {
    return <p className="source-diff-message">从上方源码列表选择文件以查看源码差异。</p>;
  }

  if (view === "selected" && selectedFilePath) {
    const fileDiff = selectedDiff;
    if (fileDiff) {
      return <div className="source-diff source-diff--patch">
        <header className="source-diff__header">
          <h3>{fileDiff.path}</h3>
          {ownerNavigation}
          <span className={`source-diff__aspect-status is-${fileDiff.status}`}>
            <span className="source-diff__aspect-icon">{fileDiff.status === "added" ? "+" : fileDiff.status === "removed" ? "−" : "～"}</span>
            {fileDiff.status === "added" ? "新增" : fileDiff.status === "removed" ? "删除" : "变更"}
          </span>
        </header>
        {fileDiff.binary ? <p className="source-diff-message">二进制文件发生变化，无法显示文本差异。</p> : <pre className="source-diff-patch"><code>{parsedDiffLines.map((line, index) => {
          const sourceLine = Number(line.kind === "removed" ? line.oldLine : line.newLine);
          const claim = sourceLine ? claimAtLine(sourceLine) : undefined;
          const claimed = line.kind === "removed" ? wasClaimedLine(sourceLine) : isClaimedLine(sourceLine);
          const ownerAspectPath = claim
            ? "owner" in claim ? claim.owner.aspect : claim.aspect
            : claimed ? aspectPath : null;
          const ownerColors = ownerAspectPath ? aspectDisplay[ownerAspectPath] : undefined;
          const domainColor = ownerColors?.color || "var(--color-domain-fallback)";
          const aspectColor = ownerColors?.aspectColor || "var(--color-domain-fallback)";
          const selected = line.kind !== "removed" && isSelectedOwnerLine(sourceLine);
          const selectedClaim = selected ? claimAtLine(sourceLine) : undefined;
          const className = `source-diff-line is-${line.kind}${sourceLine === targetSourceLine ? " is-interface-target" : ""}${selected ? " is-owner-selected" : ""}${selectedClaim?.ranges.some(([start]) => start === sourceLine) ? " is-owner-range-start" : ""}${selectedClaim?.ranges.some(([, end]) => end === sourceLine) ? " is-owner-range-end" : ""}`;
          return <span
            className={className}
            style={{ "--domain-accent": domainColor, "--aspect-accent": aspectColor, "--owner-accent": aspectColor } as CSSProperties}
            data-source-line={line.kind === "removed" ? line.oldLine : line.newLine || undefined}
            key={index}
          >
            <span className={`source-diff-line__ownership${claimed ? " is-claimed" : ""}${line.kind !== "removed" && isStaleSourceLine(sourceLine) ? " is-stale" : ""}`} aria-hidden="true">
              <span className="source-diff-line__ownership-domain" />
              <span className="source-diff-line__ownership-aspect" />
            </span>
            <span className="source-diff-line__old">{line.oldLine ?? ""}</span>
            <span className="source-diff-line__new">{line.newLine ?? ""}</span>
            <span className="source-diff-line__marker">{line.kind === "added" ? "+" : line.kind === "removed" ? "−" : line.kind === "context" ? " " : ""}</span>
            <span><SourceTokens tokens={diffHighlight[index] || [{ text: line.source || " " }]} /></span>
          </span>;
        })}</code></pre>}
      </div>;
    } else {
      const bodyIsCurrent = sourceBodyIsCurrent;
      return <div className="source-diff source-diff--summary">
        <header className="source-diff__header">
          <h3>{selectedFilePath}</h3>
          {ownerNavigation}
          {previousSourceFiles.includes(selectedFilePath) && <span className="source-diff__aspect-status is-unchanged"><span className="source-diff__aspect-icon">＝</span>该文件无源码变化</span>}
        </header>
        {!currentSourceFiles.includes(selectedFilePath) ? <p className="source-diff-message">该文件不在当前工作区中。</p>
          : !readCurrentSource ? <p className="source-diff-message">该文件没有差异；当前环境尚未提供源码正文。</p>
            : !bodyIsCurrent ? <p className="source-diff-message">正在读取源码正文…</p>
              : sourceBody.error ? <p className="source-diff-message is-error" role="alert">{sourceBody.error}</p>
                : <pre className="source-reader-body"><code>{(() => {
                  const lastHighlightedLine = sourceHighlight[sourceHighlight.length - 1];
                  const omitTrailingEmptyLine = sourceBody.content.endsWith("\n") && lastHighlightedLine?.map(token => token.text).join("") === " ";
                  const visibleLines = omitTrailingEmptyLine ? sourceHighlight.slice(0, -1) : sourceHighlight;
                  const ownerGroups = groupSourceLines(visibleLines.length, line =>
                    Array.isArray(selectedFileStats?.ranges) ? ownerAtLine(line) : aspectPath || ownerAtLine(line),
                  );
                  const selectedFunctionRanges = detectedFunctionRanges.filter(range => {
                    const containsSelectedOwner = !!selectedOwner && sourceClaims.some(claim => "owner" in claim
                      && JSON.stringify(claim.owner) === JSON.stringify(selectedOwner)
                      && claim.ranges.some(([start, end]) => range.start < end && range.end >= start));
                    const containsTargetLine = !!targetSourceLine && targetSourceLine > range.start && targetSourceLine <= range.end;
                    return containsSelectedOwner || containsTargetLine;
                  });
                  const lineGroups = splitSourceGroupsAtRanges(ownerGroups, selectedFunctionRanges);
                  return lineGroups.map(group => {
                    const firstLine = group.start + 1;
                    const lastLine = group.end;
                    const rangeKey = `${sourceReadKey}:${firstLine}-${lastLine}`;
                    const containsTargetLine = !!targetSourceLine && targetSourceLine >= firstLine && targetSourceLine <= lastLine;
                    const ownerAspectPath=aspectAtOwnerKey(group.owner);
                    const isSelectedOwner=!!selectedOwner&&group.owner===JSON.stringify(selectedOwner);
                    const isInsideSelectedFunction = selectedFunctionRanges.some(range => group.start >= range.start && group.end <= range.end);
                    const expanded = isInsideSelectedFunction || isSelectedOwner || containsTargetLine || !!expandedSourceRanges[rangeKey];
                    const owner = ownerAspectPath ? aspectDisplay[ownerAspectPath] : undefined;
                    const ownerAspect = owner?.aspect || group.owner?.split(".").at(-1) || "";
                    const currentDomain = aspectDisplay[aspectPath]?.domain;
                    const claimName=ownerLabel(group.owner);
                    const ownerName = group.owner
                      ? owner?.domain
                        ? `${owner.domain !== currentDomain ? `${owner.domain}.` : ""}${owner.aspect}${claimName !== ownerAspect ? ` · ${claimName}` : ""}`
                        : claimName
                      : "未认领";
                    const ownerColor = owner?.aspectColor || owner?.color || "var(--color-domain-fallback)";
                    const renderLine = (lineNumber: number, tokens: typeof visibleLines[number]) => {
                      const selected=isSelectedOwnerLine(lineNumber), selectedClaim=selected?claimAtLine(lineNumber):undefined;
                      const selectedRanges=selectedClaim?.ranges||[];
                      const starts=selectedRanges.some(([start])=>start===lineNumber),ends=selectedRanges.some(([,end])=>end===lineNumber);
                      const lineOwnerAspect=aspectAtOwnerKey(ownerAtLine(lineNumber));
                      const lineOwner= lineOwnerAspect ? aspectDisplay[lineOwnerAspect] : undefined;
                      const lineOwnerDomainColor=lineOwner?.color||"var(--color-domain-fallback)",lineOwnerAspectColor=lineOwner?.aspectColor||"var(--color-domain-fallback)";
                      const lineOwnerName=ownerLabel(ownerAtLine(lineNumber));
                      return <span className={`source-reader-line${ownerAtLine(lineNumber) ? " is-claimed" : ""}${selected?" is-owner-selected":""}${starts?" is-owner-range-start":""}${ends?" is-owner-range-end":""}${isStaleSourceLine(lineNumber) ? " is-stale" : ""}${lineNumber === targetSourceLine ? " is-interface-target" : ""}`} style={{"--domain-accent":lineOwnerDomainColor,"--aspect-accent":lineOwnerAspectColor,"--owner-accent":lineOwnerAspectColor} as CSSProperties} data-source-line={lineNumber} key={lineNumber}>
                        <span className="source-reader-line__ownership" title={lineOwnerName} aria-label={lineOwnerName} aria-hidden="true"><span className="source-reader-line__ownership-domain"/><span className="source-reader-line__ownership-aspect"/></span>
                        <span className="source-reader-line__number">{lineNumber}</span>
                        <span className="source-reader-line__content"><SourceTokens tokens={tokens} /></span>
                      </span>;
                    };
                    const renderOwnedLines = (start: number, end: number) => {
                      const nodes: ReactNode[] = [];
                      let index = start;
                      while (index < end) {
                        const lineNumber = index + 1;
                        const segment = sourcePseudocodeSegments.find(item => lineNumber >= item.range[0] && lineNumber <= item.range[1]);
                        if (!segment) {
                          nodes.push(renderLine(lineNumber, visibleLines[index]));
                          index += 1;
                          continue;
                        }
                        const segmentEnd = Math.min(end, segment.range[1]);
                        nodes.push(<span className="source-reader-pseudocode-segment" data-pseudocode-start={segment.range[0]} data-pseudocode-end={segment.range[1]} key={`pseudo:${segment.ownerKey}:${segment.range[0]}:${segment.range[1]}:${index}`}>
                          {visibleLines.slice(index, segmentEnd).map((tokens, offset) => renderLine(lineNumber + offset, tokens))}
                          <span className="source-reader-pseudocode-overlay" aria-label={`关联伪代码：${segment.pseudocode}`}>
                            <span className="source-reader-pseudocode-overlay__label">{segment.pseudocode}</span>
                          </span>
                        </span>);
                        index = segmentEnd;
                      }
                      return nodes;
                    };
                    if (isInsideSelectedFunction) {
                      return <span className="source-reader-function-owner-group" key={rangeKey}>
                        <span className="source-reader-function-owner" style={{ "--domain-accent": owner?.color || "var(--color-domain-fallback)", "--aspect-accent": owner?.aspectColor || "var(--color-domain-fallback)", "--owner-accent": ownerColor } as CSSProperties}>
                          <span className="source-reader-function-owner__details">
                            <span>{owner?.domain && owner.domain !== currentDomain ? <><span style={{ color: owner.color }}>{owner.domain}.</span><span style={{ color: owner.aspectColor }}>{ownerName.slice(owner.domain.length + 1)}</span></> : <span style={{ color: owner?.aspectColor || ownerColor }}>{ownerName}</span>}</span>
                            <span>第 {firstLine}–{lastLine} 行</span>
                          </span>
                          <span className="source-reader-function-owner__count">{lastLine - firstLine + 1} 行</span>
                        </span>
                        {renderOwnedLines(group.start, group.end)}
                      </span>;
                    }
                    if (!isSelectedOwner) {
                      return <span className="source-reader-fold" key={rangeKey}>
                      <button
                        className="source-reader-fold__button"
                        style={{ "--domain-accent": owner?.color || "var(--color-domain-fallback)", "--aspect-accent": owner?.aspectColor || "var(--color-domain-fallback)" } as CSSProperties}
                        type="button"
                        aria-expanded={expanded}
                        aria-label={`${expanded ? "折叠" : "展开"}第 ${firstLine} 到 ${lastLine} 行，属于 ${ownerName}`}
                        onClick={() => setExpandedSourceRangesState(current => {
                          const ranges = current.key === sourceReadKey ? current.ranges : {};
                          return { key: sourceReadKey, ranges: { ...ranges, [rangeKey]: !ranges[rangeKey] } };
                        })}
                      >
                        <span className="source-reader-fold__ownership" aria-hidden="true"><span className="source-reader-fold__ownership-domain"/><span className="source-reader-fold__ownership-aspect"/></span>
                        <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
                        <span className="source-reader-fold__range">第 {firstLine}–{lastLine} 行</span>
                        <span className="source-reader-fold__details">
                          <span className="source-reader-fold__hint">{owner?.domain && owner.domain !== currentDomain ? <><span style={{ color: owner.color }}>{owner.domain}.</span><span style={{ color: owner.aspectColor }}>{ownerName.slice(owner.domain.length + 1)}</span></> : <span style={{ color: owner?.aspectColor || ownerColor }}>{ownerName}</span>}</span>
                          <span className="source-reader-fold__count">{lastLine - firstLine + 1} 行</span>
                        </span>
                      </button>
                      {expanded && <span className="source-reader-fold__lines">{renderOwnedLines(group.start, group.end)}</span>}
                    </span>;
                    }
                    return <span className="source-reader-claimed-group" key={rangeKey}>{renderOwnedLines(group.start, group.end)}</span>;
                  });
                })()}</code></pre>}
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
          selectedPath={selectedFilePath}
          onFileSelect={path => onFileSelect?.(path)}
        />
      </div>
    ) : (
      <p className="source-diff-message">{emptyMessage}</p>
    )}
  </div>;
}
