"use client";
import { useEffect, useRef, useState } from "react";
import type { LocalProjectOption } from "@/ProjectData/localWorkspaceContract";

type Props = {
  projects: LocalProjectOption[];
  selected: string;
  loading: boolean;
  listError?: string;
  onRefreshProjects: () => void;
  onSelect: (name: string) => void;
};

/** 嵌在「项目概览」标题栏内的项目下拉。 */
export function ProjectDockBar({
  projects,
  selected,
  loading,
  listError = "",
  onRefreshProjects,
  onSelect,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedProject = projects.find((project) => project.id === selected);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="project-dock-inline" role="group" aria-label="选择项目" aria-busy={loading}>
      <div className="project-dock-picker">
        <button
          type="button"
          className="project-dock-select"
          aria-label="项目"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls="project-dock-options"
          onClick={() => setOpen((current) => !current)}
        >
          <span>{selectedProject?.name ?? "选择项目"}</span>
          <span className="project-dock-select__chevron" aria-hidden="true">▾</span>
        </button>
        {open ? <div id="project-dock-options" className="project-dock-options" role="listbox" aria-label="项目">
          {projects.map((project) => (
            <button
              type="button"
              key={project.id}
              className="project-dock-option"
              role="option"
              aria-selected={project.id === selected}
              onClick={() => {
                setOpen(false);
                if (project.id !== selected) onSelect(project.id);
              }}
            >{project.name}</button>
          ))}
        </div> : null}
      </div>
      {loading ? <span className="project-dock-status" role="status">加载中…</span> : null}
      {listError ? <span className="project-dock-error" role="alert">{listError}</span> : null}
      {listError ? <button type="button" className="project-dock-retry" disabled={loading} onClick={onRefreshProjects}>{loading ? "正在重读…" : "重新读取项目数据"}</button> : null}
    </div>
  );
}
