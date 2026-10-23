"use client";

import { useEffect, useRef, useState } from "react";
import type { HistoricalProjectSnapshotDTO } from "@/shared/bridge/appBridge";

export type DemoComparisonDTO = {
  tag: string;
  files: Array<{ path: string; status: "added" | "removed" | "modified"; patch: string; addedLines: number; removedLines: number; binary: boolean }>;
  addedLines: number;
  removedLines: number;
};

function displayTag(tag: string, source: "project" | "demo"): string {
  if (source !== "demo") return tag;
  return tag.replace(/^(\d{2}-\d{2}-\d{2})-(\d{2})-(\d{2})$/, "$1_$2:$3");
}

type Props = {
  projectId: string;
  currentVersionLabel: string;
  source?: "project" | "demo";
  showCurrentVersion?: boolean;
  showClose?: boolean;
  initialTag?: string;
  onSelectedTagChange?: (tag: string) => void;
  onHistoryLoadingChange?: (loading: boolean) => void;
  onClose: () => void;
  onHistoryProjectChange: (project: HistoricalProjectSnapshotDTO | null) => void;
  onDemoComparisonChange?: (comparison: DemoComparisonDTO | null) => void;
};

/** Tag selection lives in the existing Environment toolbar; data is rendered by the normal workbench panes. */
export function VersionComparison({ projectId, currentVersionLabel, source = "project", showCurrentVersion = true, showClose = true, initialTag = "", onSelectedTagChange, onHistoryLoadingChange, onClose, onHistoryProjectChange, onDemoComparisonChange }: Props) {
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const [tags, setTags] = useState<string[]>([]);
  const [loadingTags, setLoadingTags] = useState(true);
  const [tagsError, setTagsError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const tagGeneration = useRef(0);
  const historyGeneration = useRef(0);

  useEffect(() => {
    const request = ++tagGeneration.current;
    const controller = new AbortController();
    const tagsPath = source === "demo" ? "/api/demo/tags" : "/api/project/tags";
    void fetch(`${tagsPath}?${new URLSearchParams({ name: projectId })}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取标签失败");
        if (request === tagGeneration.current) setTags(Array.isArray(data.tags) ? data.tags : []);
      })
      .catch(error => {
        if (request === tagGeneration.current && !controller.signal.aborted) setTagsError(error instanceof Error ? error.message : "读取标签失败");
      })
      .finally(() => {
        if (request === tagGeneration.current) setLoadingTags(false);
      });
    return () => {
      controller.abort();
      tagGeneration.current += 1;
      historyGeneration.current += 1;
    };
  }, [projectId, source, onHistoryProjectChange]);

  useEffect(() => {
    if (!selectedTag) {
      onHistoryProjectChange(null);
      onDemoComparisonChange?.(null);
      onHistoryLoadingChange?.(false);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear stale async error state when the selected tag is removed externally.
      setHistoryError("");
      return;
    }
    const request = ++historyGeneration.current;
    const controller = new AbortController();
    onHistoryLoadingChange?.(true);
    const comparePath = source === "demo" ? "/api/demo/compare" : "/api/project/compare";
    void fetch(`${comparePath}?${new URLSearchParams({ name: projectId, tag: selectedTag })}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取历史版本失败");
        if (request !== historyGeneration.current) return;
        if (source === "demo") {
          onDemoComparisonChange?.(data as DemoComparisonDTO);
          onHistoryProjectChange(null);
        } else {
          onHistoryProjectChange(data as HistoricalProjectSnapshotDTO);
          onDemoComparisonChange?.(null);
        }
      })
      .catch(error => {
        if (request === historyGeneration.current && !controller.signal.aborted) setHistoryError(error instanceof Error ? error.message : "读取历史版本失败");
      })
      .finally(() => {
        if (request === historyGeneration.current) {
          onHistoryLoadingChange?.(false);
        }
      });
    return () => controller.abort();
  }, [projectId, selectedTag, source, onHistoryProjectChange, onDemoComparisonChange, onHistoryLoadingChange]);

  const onTagChange=(event:React.ChangeEvent<HTMLSelectElement>)=>{
    const tag=event.target.value;
    historyGeneration.current+=1;
    setSelectedTag(tag);
    onSelectedTagChange?.(tag);
    setHistoryError("");
    onHistoryLoadingChange?.(Boolean(tag));
    onHistoryProjectChange(null);
    onDemoComparisonChange?.(null);
  };

  return <div className="version-comparison-stack" aria-label="历史版本对比">
    {showCurrentVersion && source === "project" ? <span className="version-comparison-current">{currentVersionLabel}</span> : null}
    <div className="version-comparison-controls">
      <label className="version-comparison-tag-select" aria-label="选择历史版本进行对比">
        <span>对比</span>
        <select value={selectedTag} onChange={onTagChange} disabled={loadingTags || tags.length === 0}>
          <option value="">{loadingTags ? "加载中…" : tags.length ? "选择历史版本…" : "没有可比较的 Tag"}</option>
          {tags.map(tag => <option key={tag} value={tag}>{displayTag(tag, source)}</option>)}
        </select>
      </label>
      {tagsError || historyError ? <span role="alert" className="version-comparison-error">{tagsError || historyError}</span> : null}
      {showClose ? <button type="button" className="version-comparison-close" onClick={onClose} aria-label="退出对比" title="退出对比">×</button> : null}
    </div>
  </div>;
}
