"use client";

import { lazy, Suspense, useId, useState } from "react";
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
  const deploymentTabsId = useId();
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string | null>(null);
  const selectedDeployment = deploymentConfigs.find(({ entity }) => entity.id === selectedDeploymentId) ?? deploymentConfigs[0];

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
          {deploymentConfigs.length ? <>
            <div className="project-graph__deployment-tabs" role="tablist" aria-label="部署目标" aria-orientation="horizontal">
              {deploymentConfigs.map(({ entity: config, change }) => <button
                className={`project-graph__deployment-tab${change === "removed" ? " is-removed" : ""}`}
                id={`${deploymentTabsId}-tab-${config.id}`}
                key={config.id}
                type="button"
                role="tab"
                aria-selected={selectedDeployment?.entity.id === config.id}
                aria-controls={`${deploymentTabsId}-panel`}
                tabIndex={selectedDeployment?.entity.id === config.id ? 0 : -1}
                onClick={() => setSelectedDeploymentId(config.id)}
                onKeyDown={event => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const tabs = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]") ?? []);
                  const currentIndex = tabs.indexOf(event.currentTarget);
                  const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (currentIndex + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
                  tabs[nextIndex]?.focus();
                  tabs[nextIndex]?.click();
                }}
              ><DocumentChangeMarker change={change}/>{config.platform} {config.architecture.toLocaleUpperCase()}</button>)}
            </div>
            {selectedDeployment ? <article
              className={`project-graph__environment-deployment${selectedDeployment.change === "removed" ? " is-removed" : ""}`}
              id={`${deploymentTabsId}-panel`}
              role="tabpanel"
              aria-labelledby={`${deploymentTabsId}-tab-${selectedDeployment.entity.id}`}
              tabIndex={0}
              key={selectedDeployment.entity.id}
            >
            {selectedDeployment.change === "removed" ? <p className="project-graph__environment-deployment-removed">该部署配置已在当前版本移除。</p> : null}
            <p><strong>运行时要求：</strong>{selectedDeployment.entity.runtimeRequirements.length ? selectedDeployment.entity.runtimeRequirements.join("、") : "无"}</p>
            {selectedDeployment.entity.setupMarkdown.trim() ? <div><strong>准备：</strong><MarkdownView markdown={selectedDeployment.entity.setupMarkdown}/></div> : null}
            {selectedDeployment.entity.launchMarkdown.trim() ? <div><strong>启动：</strong><MarkdownView markdown={selectedDeployment.entity.launchMarkdown}/></div> : null}
          </article> : null}
          </> : <p className="project-graph__environment-deployment-empty">暂无部署配置</p>}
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
