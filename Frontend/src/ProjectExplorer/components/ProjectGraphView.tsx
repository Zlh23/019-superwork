"use client";

import { lazy, Suspense } from "react";
import type { DeploymentConfig, ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { MarkdownView } from "./MarkdownView";
import { DocumentChangeMarker } from "./DesignDescription";
import { compareEntity, compareEntityLists, documentValueChanged } from "../documentComparison";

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
  environmentDeploymentConfigs?: DeploymentConfig[];
  previousEnvironmentDeploymentConfigs?: DeploymentConfig[];
  previousEnvironmentIntroduction?: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

export function ProjectGraphView({ projectKey, graph, projectPurpose, previousProjectPurpose, comparisonActive = false, environmentId, environmentIntroduction, environmentDeploymentConfigs = [], previousEnvironmentDeploymentConfigs = [], previousEnvironmentIntroduction, onSelectEnvironment, onSelectDomain, onSelectInterface }: ProjectGraphViewProps) {
  const hasProjectPurpose = !environmentId && Boolean(projectPurpose?.trim() || (comparisonActive && previousProjectPurpose?.trim()));
  const purposeChange = comparisonActive && projectPurpose !== previousProjectPurpose
    ? compareEntity(projectPurpose?.trim() ? { id: "purpose", value: projectPurpose } : undefined, previousProjectPurpose?.trim() ? { id: "purpose", value: previousProjectPurpose } : undefined)
    : undefined;
  const environmentIntroductionChange = comparisonActive && documentValueChanged(environmentIntroduction ?? "", previousEnvironmentIntroduction ?? "")
    ? compareEntity(environmentIntroduction?.trim() ? { id: "introduction", value: environmentIntroduction } : undefined, previousEnvironmentIntroduction?.trim() ? { id: "introduction", value: previousEnvironmentIntroduction } : undefined)
    : undefined;
  const deploymentConfigs: Array<{ entity: DeploymentConfig; change?: "added" | "removed" | "modified" }> = comparisonActive
    ? compareEntityLists(environmentDeploymentConfigs, previousEnvironmentDeploymentConfigs)
    : environmentDeploymentConfigs.map(entity => ({ entity }));

  return <div className={`project-graph__viewport${environmentId ? " project-graph__viewport--environment" : " project-graph__viewport--project"}`}>
    {hasProjectPurpose || environmentId ? <div className="project-graph__context-row">
      {hasProjectPurpose ? <section className="project-graph__purpose-card" aria-label="项目定位">
        <h3><DocumentChangeMarker change={purposeChange}/>项目定位</h3>
        {purposeChange === "removed" ? <p className="project-plan-tab-empty">当前版本已移除项目定位。</p> : <MarkdownView markdown={projectPurpose!} className="project-graph__purpose-content"/>}
        {(purposeChange === "modified" || purposeChange === "removed") && previousProjectPurpose ? <details className="document-previous-content"><summary>上一版本定位</summary><MarkdownView markdown={previousProjectPurpose} /></details> : null}
      </section> : null}
      {environmentId ? <section className="project-graph__purpose-card project-graph__environment-context" aria-label="Environment 简介与部署配置">
        <h3><DocumentChangeMarker change={environmentIntroductionChange}/>{graph.environments.find(item => item.id === environmentId)?.name}</h3>
        {environmentIntroduction?.trim() ? <MarkdownView markdown={environmentIntroduction} className="project-graph__purpose-content"/> : null}
        <section className="project-graph__environment-deployments" aria-label="部署配置">
          <h4>部署配置</h4>
          {deploymentConfigs.length ? deploymentConfigs.map(({ entity: config, change }) => <article className={`project-graph__environment-deployment${change === "removed" ? " is-removed" : ""}`} key={config.id}>
            <h5><DocumentChangeMarker change={change}/>{config.name}</h5>
            <p><strong>平台：</strong>{config.platform} · {config.architecture}</p>
            <p><strong>运行时要求：</strong>{config.runtimeRequirements.length ? config.runtimeRequirements.join("、") : "无"}</p>
            {config.setupMarkdown.trim() ? <div><strong>准备：</strong><MarkdownView markdown={config.setupMarkdown}/></div> : null}
            {config.launchMarkdown.trim() ? <div><strong>启动：</strong><MarkdownView markdown={config.launchMarkdown}/></div> : null}
          </article>) : <p className="project-graph__environment-deployment-empty">暂无部署配置</p>}
        </section>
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
