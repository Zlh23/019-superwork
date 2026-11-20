"use client";

import { useState } from "react";
import { ScrollFadeViewport } from "./ScrollFadeViewport";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import type { CurrentVersionTask, CurrentVersionDocumentReference, LaunchPlan, ProjectMilestone } from "../../../../Backend/src/ProjectData/roadmapContract";
import type { TestRunScope } from "../../../../Backend/src/ProjectValidation/testRunContract";
import { testTreeNodeCounts, type TestTreeNode } from "../../ProjectTestView/testPresentation";

export function testScopeKey(scope: TestRunScope): string {
  return scope.kind === "project" ? "project" : `${scope.kind}:${scope.id}`;
}

function testTargetName(scope: TestRunScope, projectName: string, environments: Array<Pick<SuperworkEnvironment, "id" | "name">>, domains: SuperworkDomain[]): string {
  if (scope.kind === "project") return projectName;
  if (scope.kind === "environment") return environments.find(environment => environment.id === scope.id)?.name ?? scope.id;
  if (scope.kind === "domain") return domains.find(domain => domain.id === scope.id)?.name ?? scope.id;
  return domains.flatMap(domain => domain.interfaces).find(contract => contract.id === scope.id)?.title ?? scope.id;
}

function testTreeNode(root: TestTreeNode, target: TestRunScope): TestTreeNode | undefined {
  const id = target.kind === "project" ? root.id : target.id;
  const visit = (node: TestTreeNode): TestTreeNode | undefined => {
    if (node.kind === target.kind && node.id === id) return node;
    for (const child of node.children) {
      const found = visit(child);
      if (found) return found;
    }
    return undefined;
  };
  return visit(root);
}

function relatedDocumentLabel(reference: CurrentVersionDocumentReference, environments: Array<Pick<SuperworkEnvironment, "id" | "name">>, domains: SuperworkDomain[]): string {
  if (reference.kind === "environment") return environments.find(environment => environment.id === reference.id)?.name ?? reference.id;
  const domain = domains.find(item => item.id === (reference.kind === "domain" ? reference.id : reference.domainId));
  if (reference.kind === "domain") return domain ? `${domain.name} 简介` : reference.id;
  const entity = reference.kind === "data" ? domain?.data.find(item => item.id === reference.id)
    : reference.kind === "feature" ? domain?.features.find(item => item.id === reference.id)
      : domain?.interfaces.find(item => item.id === reference.id);
  return `${domain ? `${domain.name} · ` : ""}${entity?.title ?? reference.id}`;
}

function relatedDocumentType(reference: CurrentVersionDocumentReference): string {
  if (reference.kind === "environment") return "Environment";
  if (reference.kind === "domain") return "Domain 简介";
  return reference.kind === "data" ? "Data" : reference.kind === "feature" ? "Feature" : "Interface";
}

function CurrentVersionTaskDetail({ task, milestones, testTree, hasTestRun, testCommit, projectName, environments, domains, onOpenTests, onOpenDocument }: {
  task: CurrentVersionTask;
  milestones: ProjectMilestone[];
  testTree: TestTreeNode;
  hasTestRun: boolean;
  testCommit?: string;
  projectName: string;
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>;
  domains: SuperworkDomain[];
  onOpenTests: (target?: TestRunScope) => void;
  onOpenDocument: (reference: CurrentVersionDocumentReference) => void;
}) {
  const [activeTab, setActiveTab] = useState<"context" | "related">("context");
  const taskDetails = <>
    {task.details ? <p className="project-plan-launch-task__details">{task.details}</p> : <p className="project-plan-launch-task__details-empty">尚未记录任务说明。</p>}
    <section className="project-plan-launch-task__criteria" aria-label="完成标准与人工验收标准">
      <h4>完成标准与人工验收标准</h4>
      <ul>{task.acceptanceCriteria.map((criterion, index) => <li key={`${index}:${criterion}`}>{criterion}</li>)}</ul>
    </section>
    <section className="project-plan-launch-task__evidence" aria-label="人工验收记录">
      <h4>人工验收记录</h4>
      {task.acceptanceEvidence.length ? <ul>{task.acceptanceEvidence.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul> : <p>尚无人工验收记录。</p>}
    </section>
  </>;
  const related = <>
    <section className="project-plan-launch-task__milestones" aria-label="关联里程">
      <h4>关联里程</h4>
      {task.milestoneIds.length ? <ul>{task.milestoneIds.map(id => {
        const milestone = milestones.find(item => item.id === id);
        return <li key={id}><span>{milestone?.title ?? id}</span></li>;
      })}</ul> : <p>未关联项目里程</p>}
    </section>
    <section className="project-plan-launch-task__documents" aria-label="关联文档">
      <h4>关联文档</h4>
      {task.relatedDocuments.length ? <ul>{task.relatedDocuments.map((reference, index) => {
        const key = reference.kind === "environment" || reference.kind === "domain"
          ? `${reference.kind}:${reference.id}`
          : `${reference.kind}:${reference.domainId}:${reference.id}`;
        return <li key={`${key}:${index}`}>
          <button type="button" onClick={() => onOpenDocument(reference)}>
            <small>{relatedDocumentType(reference)}</small><span>{relatedDocumentLabel(reference, environments, domains)}</span>
          </button>
        </li>;
      })}</ul> : <p className="project-plan-launch-task__documents-empty">未关联项目文档</p>}
    </section>
    <section className="project-plan-launch-task__tests" aria-label="关联测试目标">
      <h4>关联测试目标</h4>
      {task.testTargets.length ? <ul>{task.testTargets.map(target => {
        const targetKey = testScopeKey(target);
        const node = testTreeNode(testTree, target);
        const counts = hasTestRun && node ? testTreeNodeCounts(node, testTree.cases) : { passed: 0, failed: 0, untested: 1 };
        const state = counts.failed ? "failed" : counts.untested ? "untested" : "passed";
        const label = state === "passed" ? "通过" : state === "failed" ? "失败" : "未测";
        return <li key={targetKey}>
          <button type="button" onClick={() => onOpenTests(target)} title={hasTestRun && testCommit ? `测试提交 ${testCommit}` : "尚无匹配此版本提交的测试运行"}>
            <span>{testTargetName(target, projectName, environments, domains)}</span>
            <small className={`is-${state}`}>{label}{hasTestRun ? ` · 通过 ${counts.passed} / 失败 ${counts.failed} / 未测 ${counts.untested}` : ""}{hasTestRun && testCommit ? ` · ${testCommit.slice(0, 8)}` : ""}</small>
          </button>
        </li>;
      })}</ul> : <p>未关联测试目标</p>}
    </section>
  </>;
  return <section className="project-plan-task-detail">
    <header className="project-plan-task-detail__header"><h2>{task.title}</h2><span data-status={task.status}>{task.status === "completed" ? "已完成" : "未完成"}</span></header>
    <div className="project-plan-task-detail-tabs" role="tablist" aria-label={`${task.title} 任务详情`}>
      {([ ["context", "任务上下文"], ["related", "关联"] ] as const).map(([tab, label]) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}>{label}</button>)}
    </div>
    <div className="project-plan-task-detail-content" role="tabpanel" aria-label={activeTab === "context" ? "任务上下文" : "任务关联"}>
      {activeTab === "context" ? <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--summary">{taskDetails}</ScrollFadeViewport>
        : <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--related">{related}</ScrollFadeViewport>}
    </div>
  </section>;
}

const TASK_STATUS_TABS: Array<{ status: "unfinished" | "completed"; title: string }> = [
  { title: "未完成", status: "unfinished" },
  { title: "已完成", status: "completed" },
];

export function LaunchPlanTaskView({ plan, milestones, testTree, hasTestRun, testCommit, projectName, environments, domains, onOpenTests, onOpenDocument }: {
  plan: LaunchPlan;
  milestones: ProjectMilestone[];
  testTree: TestTreeNode;
  hasTestRun: boolean;
  testCommit?: string;
  projectName: string;
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>;
  domains: SuperworkDomain[];
  onOpenTests: (target?: TestRunScope) => void;
  onOpenDocument: (reference: CurrentVersionDocumentReference) => void;
}) {
  const [activeStatus, setActiveStatus] = useState<"unfinished" | "completed">("unfinished");
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const activeTasks = plan.tasks.filter(task => activeStatus === "unfinished" ? task.status !== "completed" : task.status === "completed");
  const selectedTask = activeTasks.find(task => task.id === selectedTaskId) ?? activeTasks[0] ?? null;
  const selectStatus = (status: "unfinished" | "completed") => {
    setActiveStatus(status);
    const firstTask = plan.tasks.find(task => status === "unfinished" ? task.status !== "completed" : task.status === "completed");
    setSelectedTaskId(firstTask?.id ?? "");
  };
  return <div className="project-plan-launch">
    <div className="project-plan-launch__tab-content">
      <aside className="project-plan-task-browser" aria-label="当前 Plan 任务">
        <div className="project-plan-content-tabs project-plan-task-browser__status" role="group" aria-label="按任务状态筛选">
          {TASK_STATUS_TABS.map(group => <button key={group.status} type="button" aria-pressed={activeStatus === group.status} className={`project-plan-content-tabs__tab${activeStatus === group.status ? " is-active" : ""}`} data-status={group.status} onClick={() => selectStatus(group.status)}>
            <span>{group.title}</span><small>{plan.tasks.filter(task => group.status === "unfinished" ? task.status !== "completed" : task.status === "completed").length}</small>
          </button>)}
        </div>
        <ScrollFadeViewport className="project-plan-task-list-region" viewportClassName="project-plan-task-browser__list" aria-label={`${TASK_STATUS_TABS.find(group => group.status === activeStatus)?.title}任务`}>
          {activeTasks.length ? activeTasks.map(task => <button key={task.id} type="button" className={`project-plan-task-browser__item${selectedTask?.id === task.id ? " is-selected" : ""}`} aria-pressed={selectedTask?.id === task.id} onClick={() => setSelectedTaskId(task.id)}>
            <span>{task.title}</span>
          </button>) : <p className="project-plan-tab-empty">{TASK_STATUS_TABS.find(group => group.status === activeStatus)?.title}暂无任务。</p>}
        </ScrollFadeViewport>
      </aside>
      <div className="project-plan-launch__task-content" aria-live="polite">
        {selectedTask ? <CurrentVersionTaskDetail key={selectedTask.id} task={selectedTask} milestones={milestones} testTree={testTree} hasTestRun={hasTestRun} testCommit={testCommit} projectName={projectName} environments={environments} domains={domains} onOpenTests={onOpenTests} onOpenDocument={onOpenDocument}/> : <p className="project-plan-tab-empty">选择左侧任务以查看详情。</p>}
      </div>
    </div>
  </div>;
}
