"use client";

import { lazy, Suspense } from "react";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { MarkdownView } from "./MarkdownView";
import { DocumentChangeMarker } from "./DesignDescription";
import { compareEntity, documentValueChanged } from "../documentComparison";

const EnvironmentGraphSpaceCanvas = lazy(() => import("./EnvironmentGraphSpaceCanvas").then(module => ({ default: module.EnvironmentGraphSpaceCanvas })));
const ProjectGraphSpaceCanvas = lazy(() => import("./ProjectGraphSpaceCanvas").then(module => ({ default: module.ProjectGraphSpaceCanvas })));

type ProjectGraphViewProps = {
  projectKey: string;
  graph: ProjectGraph;
  projectPurpose?: string;
  previousProjectPurpose?: string;
  comparisonActive?: boolean;
  environmentId?: string;
  environmentIntroduction?: string;
  environmentDependencies?: string[];
  previousEnvironmentIntroduction?: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

export function ProjectGraphView({ projectKey, graph, projectPurpose, previousProjectPurpose, comparisonActive = false, environmentId, environmentIntroduction, environmentDependencies = [], previousEnvironmentIntroduction, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const hasProjectPurpose = !environmentId && Boolean(projectPurpose?.trim() || (comparisonActive && previousProjectPurpose?.trim()));
  const purposeChange = comparisonActive && projectPurpose !== previousProjectPurpose
    ? compareEntity(projectPurpose?.trim() ? { id: "purpose", value: projectPurpose } : undefined, previousProjectPurpose?.trim() ? { id: "purpose", value: previousProjectPurpose } : undefined)
    : undefined;
  const environmentIntroductionChange = comparisonActive && documentValueChanged(environmentIntroduction ?? "", previousEnvironmentIntroduction ?? "")
    ? compareEntity(environmentIntroduction?.trim() ? { id: "introduction", value: environmentIntroduction } : undefined, previousEnvironmentIntroduction?.trim() ? { id: "introduction", value: previousEnvironmentIntroduction } : undefined)
    : undefined;

  return <div className={`project-graph__viewport${environmentId ? " project-graph__viewport--environment" : " project-graph__viewport--project"}`}>
    {hasProjectPurpose || environmentId ? <div className="project-graph__context-row">
      {hasProjectPurpose ? <section className="project-graph__purpose-card" aria-label="项目定位">
        <h3><DocumentChangeMarker change={purposeChange}/>项目定位</h3>
        {purposeChange === "removed" ? <p className="project-plan-tab-empty">当前版本已移除项目定位。</p> : <MarkdownView markdown={projectPurpose!} className="project-graph__purpose-content"/>}
        {(purposeChange === "modified" || purposeChange === "removed") && previousProjectPurpose ? <details className="document-previous-content"><summary>上一版本定位</summary><MarkdownView markdown={previousProjectPurpose} /></details> : null}
      </section> : null}
      {environmentId ? <section className="project-graph__purpose-card project-graph__environment-context" aria-label="Environment 简介与依赖">
        <h3><DocumentChangeMarker change={environmentIntroductionChange}/>{graph.environments.find(item => item.id === environmentId)?.name}</h3>
        {environmentIntroduction?.trim() ? <MarkdownView markdown={environmentIntroduction} className="project-graph__purpose-content"/> : null}
        <p className="project-graph__environment-dependency-list"><strong>依赖：</strong>{environmentDependencies.length ? environmentDependencies.join("、") : "无"}</p>
        {(environmentIntroductionChange === "modified" || environmentIntroductionChange === "removed") && previousEnvironmentIntroduction ? <details className="document-previous-content"><summary>上一版本简介</summary><MarkdownView markdown={previousEnvironmentIntroduction}/></details> : null}
      </section> : null}
    </div> : null}
    {environmentId ? <div className="project-graph__canvas project-graph__canvas--environment-engine">
      <Suspense fallback={null}><EnvironmentGraphSpaceCanvas
          projectKey={projectKey}
          graph={graph}
          environmentId={environmentId}
          onSelectEnvironment={onSelectEnvironment}
          onSelectDomain={onSelectDomain}
          onSelectInterface={onSelectInterface}
      /></Suspense>
    </div> : <div className="project-graph__canvas project-graph__canvas--project-engine">
      <Suspense fallback={null}><ProjectGraphSpaceCanvas projectKey={projectKey} graph={graph} onSelectEnvironment={onSelectEnvironment}/></Suspense>
    </div>}
  </div>;
}
