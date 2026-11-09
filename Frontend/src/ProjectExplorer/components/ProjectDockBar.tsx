"use client";

import { SelectMenu } from "@021/frontend-engine-ui";
import type { LocalProjectOption } from "../../../../Backend/src/ProjectData/localWorkspaceContract";

type Props = {
  projects: LocalProjectOption[];
  selected: string;
  loading: boolean;
  listError?: string;
  onSelect: (name: string) => void;
};

/** 嵌在「项目概览」标题栏内的项目下拉。 */
export function ProjectDockBar({ projects, selected, loading, listError = "", onSelect }: Props) {
  return (
    <div className="project-dock-inline" role="group" aria-label="选择项目" aria-busy={loading}>
      <SelectMenu
        options={projects.map(project => ({ value: project.id, label: project.name }))}
        value={selected}
        placeholder="选择项目"
        ariaLabel="项目"
        className="project-dock-picker"
        triggerClassName="project-dock-select"
        menuClassName="project-dock-options"
        optionClassName="project-dock-option"
        menuWidth={260}
        menuMaxHeight={320}
        viewportPadding={12}
        menuGap={4}
        onValueChange={value => { if (value !== selected) onSelect(value); }}
        renderOption={option => <span>{option.label}</span>}
      />
      {loading ? <span className="project-dock-status" role="status">加载中…</span> : null}
      {listError ? <span className="project-dock-error" role="alert">{listError} · 正在自动重试</span> : null}
    </div>
  );
}
