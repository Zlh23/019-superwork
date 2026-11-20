"use client";

import { useState } from "react";
import type { ProjectMilestone, RoadmapDocument } from "../../../../Backend/src/ProjectData/roadmapContract";

const MILESTONE_STATUSES: Array<{ status: ProjectMilestone["status"]; title: string }> = [
  { status: "in_progress", title: "进行中" },
  { status: "planned", title: "计划中" },
  { status: "completed", title: "已完成" },
];

export function ProjectMilestoneList({ roadmap, versionMilestoneIds, versionLabel }: {
  roadmap: RoadmapDocument["roadmap"];
  versionMilestoneIds: string[];
  versionLabel: string;
}) {
  const [activeStatus, setActiveStatus] = useState<ProjectMilestone["status"]>("in_progress");
  const activeGroup = MILESTONE_STATUSES.find(group => group.status === activeStatus)!;
  const counts = new Map(MILESTONE_STATUSES.map(group => [group.status, 0]));
  for (const milestone of roadmap.milestones) counts.set(milestone.status, (counts.get(milestone.status) ?? 0) + 1);
  const activeMilestones = roadmap.milestones.filter(milestone => milestone.status === activeStatus);

  return <div className="project-plan-record">
    <section className="project-plan-roadmap-tasks" aria-label="项目里程">
      <div className="project-plan-content-tabs" role="group" aria-label="项目里程状态">
        {MILESTONE_STATUSES.map(group => <button key={group.status} type="button" className={`project-plan-content-tabs__tab${activeStatus === group.status ? " is-active" : ""}`} data-status={group.status} aria-pressed={activeStatus === group.status} onClick={() => setActiveStatus(group.status)}>
          <span>{group.title}</span><small>{counts.get(group.status) ?? 0}</small>
        </button>)}
      </div>
      <div className="project-plan-roadmap-tasks__items" aria-live="polite">
        {activeMilestones.length ? activeMilestones.map(milestone => <details key={milestone.id} className={`project-plan-roadmap-task is-${milestone.status}`}>
          <summary>
            <span>{milestone.title}</span>
            {versionLabel && versionMilestoneIds.includes(milestone.id) ? <small className="project-plan-roadmap-task__version" title={`由 ${versionLabel} 推进`}>{versionLabel}</small> : null}
          </summary>
          {milestone.details ? <p>{milestone.details}</p> : null}
        </details>) : <p className="project-plan-tab-empty">{activeGroup.title}暂无项目里程。</p>}
      </div>
    </section>
  </div>;
}
