"use client";

type Props = {
  projects: string[];
  selected: string;
  loading: boolean;
  listError?: string;
  onSelect: (name: string) => void;
};

/** 嵌在「项目概览」标题栏内的项目下拉。 */
export function ProjectDockBar({
  projects,
  selected,
  loading,
  listError = "",
  onSelect,
}: Props) {
  return (
    <div className="project-dock-inline" aria-label="选择项目">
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
      {loading ? <span className="project-dock-status">加载中…</span> : null}
      {listError ? <span className="project-dock-error">{listError}</span> : null}
    </div>
  );
}
