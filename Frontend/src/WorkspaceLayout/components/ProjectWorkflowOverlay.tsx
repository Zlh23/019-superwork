"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ResizableSplit } from "@021/frontend-engine-ui";
import type { ProjectWorkflowGuide } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { MarkdownView } from "../../ProjectExplorer/components/MarkdownView";

type Props = {
  projectName: string;
  purposeMarkdown: string;
  workflows: ProjectWorkflowGuide[];
  style: CSSProperties;
  onClose: () => void;
};

export function ProjectWorkflowOverlay({ projectName, purposeMarkdown, workflows, style, onClose }: Props) {
  const [selectedId, setSelectedId] = useState(workflows[0]?.id ?? "");
  const selectedWorkflow = workflows.find(workflow => workflow.id === selectedId) ?? workflows[0];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return <section className="project-workflow-overlay" style={style} role="dialog" aria-label={`${projectName} 项目说明`}>
    <ResizableSplit
      className="project-workflow-overlay__main-split"
      direction="horizontal"
      defaultSize={0.42}
      minFirst={180}
      minSecond={240}
      dividerSize={10}
      label="调整项目说明与工作流说明宽度"
      first={<ResizableSplit
        className="project-workflow-overlay__left-split"
        direction="vertical"
        defaultSize={0.43}
        minFirst={120}
        minSecond={120}
        dividerSize={10}
        label="调整项目定位与工作流列表高度"
        first={<section className="project-workflow-overlay__purpose" aria-labelledby="project-workflow-overlay-purpose-title">
          <h2 id="project-workflow-overlay-purpose-title">项目定位</h2>
          <MarkdownView markdown={purposeMarkdown} className="project-graph__purpose-content" />
        </section>}
        second={<nav className="project-workflow-overlay__list" aria-label="项目工作流说明">
          <h2>工作流说明</h2>
          {workflows.length ? <div className="project-workflow-overlay__items">
            {workflows.map(workflow => <button key={workflow.id} type="button" className="project-workflow-overlay__item" aria-current={selectedWorkflow?.id === workflow.id ? "true" : undefined} onClick={() => setSelectedId(workflow.id)}>{workflow.title}</button>)}
          </div> : <p className="project-workflow-overlay__empty">此项目尚未添加工作流说明。</p>}
        </nav>}
      />}
      second={<section className="project-workflow-overlay__description" aria-labelledby="project-workflow-overlay-description-title">
        <h2 id="project-workflow-overlay-description-title">{selectedWorkflow?.title ?? "工作流说明"}</h2>
        {selectedWorkflow ? <MarkdownView markdown={selectedWorkflow.descriptionMarkdown} className="project-workflow-overlay__markdown" /> : <p className="project-workflow-overlay__empty">选择一项工作流说明查看详细步骤。</p>}
      </section>}
    />
  </section>;
}
