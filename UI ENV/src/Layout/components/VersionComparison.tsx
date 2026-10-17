"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { HistoricalProjectSnapshotDTO, ProjectSnapshotDTO } from "@/shared/bridge/appBridge";
import { computeProjectSnapshotDiffs, groupDiffRows, type DiffKind, type DiffRow } from "../versionComparison";

type Props = {
  projectId: string;
  currentProject: ProjectSnapshotDTO | null;
  onClose: () => void;
};

function marker(kind: DiffKind, side: "current" | "previous"): string {
  if (kind === "modified") return "~";
  if (kind === "added" && side === "current") return "+";
  if (kind === "removed" && side === "previous") return "−";
  return "";
}

function statusClass(kind: DiffKind, side: "current" | "previous"): string {
  if (kind === "added" && side === "current") return "diff-added";
  if (kind === "removed" && side === "previous") return "diff-removed";
  if (kind === "modified") return "diff-modified";
  return "diff-unchanged";
}

function DiffCell({ row, side }: { row: DiffRow; side: "current" | "previous" }) {
  const value = row[side];
  const glyph = marker(row.kind, side);
  const isEmpty = value === undefined && glyph === "";
  return <div
    className={`version-diff-cell ${statusClass(row.kind, side)}${isEmpty ? " is-empty" : ""}`}
    style={{ paddingLeft: `${row.depth * 14 + 10}px` }}
    aria-label={isEmpty ? undefined : `${row.label}${glyph ? ` ${glyph}` : ""}`}
  >
    {!isEmpty ? <>
      <span className="diff-marker" aria-hidden="true">{glyph}</span>
      <div className="version-diff-content">
        <strong className="diff-name">{row.label}</strong>
        {value !== undefined ? <div className="version-diff-markdown"><ReactMarkdown>{value}</ReactMarkdown></div> : null}
      </div>
    </> : null}
  </div>;
}

export function VersionComparison({ projectId, currentProject, onClose }: Props) {
  const [selectedTag, setSelectedTag] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [loadingTags, setLoadingTags] = useState(true);
  const [tagsError, setTagsError] = useState("");
  const [historyProject, setHistoryProject] = useState<HistoricalProjectSnapshotDTO | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const generation = useRef(0);

  useEffect(() => {
    const request = ++generation.current;
    const controller = new AbortController();
    if (projectId) {
      void fetch(`/api/project/tags?${new URLSearchParams({ name: projectId })}`, { signal: controller.signal })
        .then(async response => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "读取标签失败");
          if (request === generation.current) setTags(Array.isArray(data.tags) ? data.tags : []);
        })
        .catch(error => {
          if (request === generation.current && !controller.signal.aborted) {
            setTagsError(error instanceof Error ? error.message : "读取标签失败");
          }
        })
        .finally(() => {
          if (request === generation.current) setLoadingTags(false);
        });
    }
    return () => {
      controller.abort();
      generation.current += 1;
    };
  }, [projectId]);

  const loadHistory = useCallback(async (tag: string) => {
    if (!projectId || !tag) return;
    const request = ++generation.current;
    const controller = new AbortController();
    setLoadingHistory(true);
    setHistoryError("");
    setHistoryProject(null);
    try {
      const query = new URLSearchParams({ name: projectId, tag });
      const response = await fetch(`/api/project/compare?${query}`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "读取历史版本失败");
      if (request === generation.current) setHistoryProject(data as HistoricalProjectSnapshotDTO);
    } catch (error) {
      if (request === generation.current && !controller.signal.aborted) {
        setHistoryError(error instanceof Error ? error.message : "读取历史版本失败");
      }
    } finally {
      if (request === generation.current) setLoadingHistory(false);
    }
  }, [projectId]);

  const onTagChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
    const tag = event.target.value;
    generation.current += 1;
    setSelectedTag(tag);
    setHistoryProject(null);
    setHistoryError("");
    if (tag) void loadHistory(tag);
    else setLoadingHistory(false);
  }, [loadHistory]);

  const rows = useMemo(() => currentProject && historyProject
    ? computeProjectSnapshotDiffs(currentProject, historyProject)
    : [], [currentProject, historyProject]);
  const sections = useMemo(() => groupDiffRows(rows), [rows]);

  if (!currentProject) return null;

  return <div className="version-comparison-overlay" role="dialog" aria-modal="true" aria-label="版本对比">
    <div className="version-comparison-panel">
      <header className="version-comparison-header">
        <h2>版本对比</h2>
        <div className="version-comparison-controls">
          <label className="version-comparison-tag-select">
            <span>历史 Tag</span>
            <select value={selectedTag} onChange={onTagChange} disabled={loadingTags || tags.length === 0}>
              <option value="">{loadingTags ? "加载中…" : tags.length ? "选择版本…" : "没有可比较的 Tag"}</option>
              {tags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
            </select>
          </label>
          <button type="button" className="version-comparison-close" onClick={onClose}>退出比较</button>
        </div>
      </header>
      <div className="version-comparison-body">
        {tagsError ? <p className="version-comparison-error" role="alert">{tagsError}</p> : null}
        {historyError ? <p className="version-comparison-error" role="alert">{historyError}</p> : null}
        {loadingHistory ? <p className="version-comparison-loading" role="status">正在读取历史快照…</p> : null}
        {!selectedTag && !tagsError ? <p className="version-comparison-empty">选择一个历史版本进行对比。关闭此窗口可继续当前版本阅读。</p> : null}
        {historyProject ? <>
          <div className="version-comparison-columns version-comparison-column-headings">
            <div className="version-comparison-version-heading"><strong>当前版本</strong><span>{currentProject.projectVersionLabel || currentProject.name}</span></div>
            <div className="version-comparison-version-heading"><strong>历史版本</strong><span>{historyProject.tag} · {historyProject.projectVersionLabel || historyProject.name}</span></div>
          </div>
          {sections.map(section => <section className="version-comparison-section" key={section.title}>
            <h3>{section.title}</h3>
            <div className="version-comparison-columns">
              {section.rows.map(row => <div className="version-diff-row" key={row.key}>
                <DiffCell row={row} side="current" />
                <DiffCell row={row} side="previous" />
              </div>)}
            </div>
          </section>)}
        </> : null}
      </div>
    </div>
  </div>;
}
