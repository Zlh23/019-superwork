"use client";

import { useMemo, useState } from "react";
import { groupMilestoneTasks } from "../workspace/milestoneTasks";
import { ScrollFadeViewport } from "./ScrollFadeViewport";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import type { CurrentVersionTask, CurrentVersionDocumentReference, ProjectMilestone } from "../../../../Backend/src/ProjectData/roadmapContract";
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

export function CurrentVersionTaskDetail({ task, milestones, testTree, hasTestRun, testCommit, projectName, environments, domains, onOpenTests, onOpenDocument }: {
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
    <section className="project-plan-launch-task__evidence" aria-label="任务记录与验收证据">
      <h4>任务记录与验收证据</h4>
      {task.acceptanceEvidence.length ? <ul>{task.acceptanceEvidence.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul> : <p>尚无任务记录或验收证据。</p>}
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
    <header className="project-plan-task-detail__header"><h2>{task.title}</h2><span data-status={task.status}>{TASK_LABELS[task.status]}</span></header>
    <div className="project-plan-task-detail-tabs" role="tablist" aria-label={`${task.title} 任务详情`}>
      {([ ["context", "任务上下文"], ["related", "关联"] ] as const).map(([tab, label]) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}>{label}</button>)}
    </div>
    <div className="project-plan-task-detail-content" role="tabpanel" aria-label={activeTab === "context" ? "任务上下文" : "任务关联"}>
      {activeTab === "context" ? <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--summary">{taskDetails}</ScrollFadeViewport>
        : <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--related">{related}</ScrollFadeViewport>}
    </div>
  </section>;
}

const MILESTONE_FILTERS = [
  { id: "current", title: "当前" },
  { id: "planned", title: "计划" },
  { id: "paused", title: "暂停" },
  { id: "completed", title: "完成" },
] as const;
const MILESTONE_LABELS = { current: "当前", planned: "计划", paused: "暂停", completed: "完成" };
const TASK_LABELS = { planned: "计划中", in_progress: "进行中", completed: "已完成" };

export function MilestoneTaskView({ tasks, milestones, selectedTaskId, onSelectTask, onSetMilestoneStatus, onCompleteMilestone }: {
  tasks: CurrentVersionTask[];
  milestones: ProjectMilestone[];
  selectedTaskId?: string;
  onSelectTask: (task: CurrentVersionTask) => void;
  onSetMilestoneStatus?: (milestone: ProjectMilestone, status: ProjectMilestone["status"]) => void;
  onCompleteMilestone?: (milestone: ProjectMilestone) => void;
}) {
  const [filter, setFilter] = useState<ProjectMilestone["status"]>("current");
  const groups = useMemo(() => groupMilestoneTasks(milestones, tasks), [milestones, tasks]);
  const counts = { current: 0, planned: 0, paused: 0, completed: 0 };
  for (const { milestone } of groups) counts[milestone.status] += 1;
  const activeFilter = filter ?? MILESTONE_FILTERS.find(item => counts[item.id])?.id;
  const visible = groups.filter(group => group.milestone.status === activeFilter);
  return <div className="project-plan-milestone-list" aria-label="里程碑及所属任务">
    <div className="project-plan-content-tabs project-plan-milestone-status" role="group" aria-label="按里程碑状态筛选">
      {MILESTONE_FILTERS.map(item => <button type="button" key={item.id} aria-pressed={activeFilter === item.id}
        className={`project-plan-content-tabs__tab${activeFilter === item.id ? " is-active" : ""}`}
        onClick={() => setFilter(item.id)}>
        <span>{item.title}</span><small>{counts[item.id]}</small>
      </button>)}
    </div>
    <div className="project-plan-milestone-cards" key={activeFilter}>
      {visible.map(({ milestone, tasks: linkedTasks }) => <details key={milestone.id} className="project-plan-milestone">
        <summary className="project-plan-milestone__toggle">
          <span>{milestone.title}</span><small>{MILESTONE_LABELS[milestone.status]} · {linkedTasks.length} 个任务</small>
        </summary>
        <div className="project-plan-milestone__body">
          <section aria-label="里程碑说明" className="project-plan-milestone__description">
            <p>{milestone.details || "尚未记录里程碑说明。"}</p>
            {(onSetMilestoneStatus || onCompleteMilestone) && <div className="project-plan-milestone__actions">
              {milestone.status !== "completed" && onCompleteMilestone && <button type="button" onClick={() => onCompleteMilestone?.(milestone)}>测试并完成 · 上传保存点</button>}
              {milestone.status === "completed" && onSetMilestoneStatus
                ? <><button type="button" onClick={() => onSetMilestoneStatus(milestone, "planned")}>返工计划</button><button type="button" onClick={() => onSetMilestoneStatus(milestone, "current")}>返工并设为当前</button></>
                : milestone.status === "current"
                ? <button type="button" onClick={() => onSetMilestoneStatus?.(milestone, "paused")}>暂停</button>
                : <button type="button" onClick={() => onSetMilestoneStatus?.(milestone, "current")}>{milestone.status === "paused" ? "恢复为当前" : "设为当前"}</button>}
            </div>}
          </section>
          <section aria-label="所属任务" className="project-plan-milestone__tasks">
            {linkedTasks.map(task => <button key={task.id} type="button" aria-pressed={selectedTaskId === task.id}
              className={`project-plan-task-browser__item${selectedTaskId === task.id ? " is-selected" : ""}`}
              onClick={() => onSelectTask(task)}>
              <span>{task.title}</span><small>{TASK_LABELS[task.status]}</small>
            </button>)}
            {!linkedTasks.length && <p className="project-plan-tab-empty">此版本暂无任务。</p>}
          </section>
        </div>
      </details>)}
      {!visible.length && <p className="project-plan-tab-empty">此状态暂无里程碑。</p>}
    </div>
  </div>;
}
