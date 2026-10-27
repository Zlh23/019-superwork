"use client";

import { useEffect, useRef, useState } from "react";
import type { HistoricalProjectSnapshotDTO } from "@/shared/bridge/appBridge";

type Props = {
  projectId: string;
  refreshKey?: number;
  currentVersionLabel: string;
  showCurrentVersion?: boolean;
  showClose?: boolean;
  initialTag?: string;
  onSelectedTagChange?: (tag: string) => void;
  onHistoryLoadingChange?: (loading: boolean) => void;
  onClose: () => void;
  onHistoryProjectChange: (project: HistoricalProjectSnapshotDTO | null) => void;
};

/** Tag selection lives in the Environment toolbar; data is rendered by the normal workbench panes. */
export function VersionComparison({ projectId, refreshKey = 0, currentVersionLabel, showCurrentVersion = true, showClose = true, initialTag = "", onSelectedTagChange, onHistoryLoadingChange, onClose, onHistoryProjectChange }: Props) {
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
    void fetch(`/api/project/tags?${new URLSearchParams({ name: projectId })}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取标签失败");
        if (request === tagGeneration.current) setTags(Array.isArray(data.tags) ? data.tags : []);
      })
      .catch(error => {
        if (request === tagGeneration.current && !controller.signal.aborted) setTagsError(error instanceof Error ? error.message : "读取标签失败");
      })
      .finally(() => { if (request === tagGeneration.current) setLoadingTags(false); });
    return () => { controller.abort(); tagGeneration.current += 1; historyGeneration.current += 1; };
  }, [projectId, refreshKey]);

  useEffect(() => {
    if (!selectedTag) {
      onHistoryProjectChange(null);
      onHistoryLoadingChange?.(false);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear stale async error state when the selected tag is removed externally.
      setHistoryError("");
      return;
    }
    const request = ++historyGeneration.current;
    const controller = new AbortController();
    onHistoryLoadingChange?.(true);
    void fetch(`/api/project/compare?${new URLSearchParams({ name: projectId, tag: selectedTag })}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取历史版本失败");
        if (request === historyGeneration.current) onHistoryProjectChange(data as HistoricalProjectSnapshotDTO);
      })
      .catch(error => {
        if (request === historyGeneration.current && !controller.signal.aborted) setHistoryError(error instanceof Error ? error.message : "读取历史版本失败");
      })
      .finally(() => { if (request === historyGeneration.current) onHistoryLoadingChange?.(false); });
    return () => controller.abort();
  }, [projectId, selectedTag, refreshKey, onHistoryProjectChange, onHistoryLoadingChange]);

  const onTagChange=(event:React.ChangeEvent<HTMLSelectElement>)=>{
    const tag=event.target.value;
    historyGeneration.current+=1;
    setSelectedTag(tag);
    onSelectedTagChange?.(tag);
    setHistoryError("");
    onHistoryLoadingChange?.(Boolean(tag));
    onHistoryProjectChange(null);
  };

  return <div className="version-comparison-stack" aria-label="历史版本对比">
    {showCurrentVersion ? <span className="version-comparison-current">{currentVersionLabel}</span> : null}
    <div className="version-comparison-controls">
      <label className="version-comparison-tag-select" aria-label="选择历史版本进行对比">
        <span>对比</span>
        <select value={selectedTag} onChange={onTagChange} disabled={loadingTags || tags.length === 0}>
          <option value="">{loadingTags ? "加载中…" : tags.length ? "选择历史版本…" : "没有可比较的 Tag"}</option>
          {tags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
        </select>
      </label>
      {tagsError || historyError ? <span role="alert" className="version-comparison-error">{tagsError || historyError}</span> : null}
      {showClose ? <button type="button" className="version-comparison-close" onClick={onClose} aria-label="退出对比" title="退出对比">×</button> : null}
    </div>
  </div>;
}
