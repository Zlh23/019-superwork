"use client";

type Props = {
  projects: string[];
  selected: string;
  loading: boolean;
  listError?: string;
  onRetryBackend: () => void;
  onSelect: (name: string) => void;
};

/** 嵌在「项目概览」标题栏内的项目下拉。 */
export function ProjectDockBar({
  projects,
  selected,
  loading,
  listError = "",
  onRetryBackend,
  onSelect,
}: Props) {
  return (
    <div className="project-dock-inline" role="group" aria-label="选择项目" aria-busy={loading}>
      <select
        className="project-dock-select"
        value={selected}
        aria-label="项目"
        onChange={(event) => onSelect(event.target.value)}
      >
        <option value="">选择项目</option>
        {projects.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
      {loading ? <span className="project-dock-status" role="status">加载中…</span> : null}
      {listError ? <span className="project-dock-error" role="alert">{listError}</span> : null}
      {listError ? <button type="button" className="project-dock-retry" disabled={loading} onClick={onRetryBackend}>{loading ? "正在重试…" : "重新尝试连接后端"}</button> : null}
    </div>
  );
}
