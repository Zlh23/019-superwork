"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { WorkspaceSplit } from "../../shared/workspaceSplit";
import { ProjectAgentPanel } from "./ProjectAgentPanel";
import { ScrollFadeViewport } from "./ScrollFadeViewport";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { buildTestTree, testStatusCounts, testTreeNodeCounts, type TestStatusCounts, type TestTreeNode } from "../../ProjectTestView/testPresentation";
import type { CurrentVersionTask, CurrentVersionDocumentReference, LaunchPlan, ProjectMilestone, RoadmapDocument } from "../../../../Backend/src/ProjectData/roadmapContract";
import type { CurrentTestStatus, TestCaseResult, TestRunScope, TestRunSummary } from "../../../../Backend/src/ProjectValidation/testRunContract";

const TestWindow = lazy(() => import("../../ProjectTestView/components/TestWindow").then(module => ({ default: module.TestWindow })));

type RoadmapResponse = { document: RoadmapDocument; error?: string };
type GitHubVersion = { tag: string; commit: string; url: string; summary: string; overview?: string };
type VersionListResponse = { repository: string; versions: GitHubVersion[]; hasEarlierVersions?: boolean; error?: string };
type VersionPlanResponse = { tag: string; commit: string; url: string; launchPlan: LaunchPlan | null; milestones: ProjectMilestone[]; hasSnapshot: boolean; hasLaunchPlan: boolean; error?: string };
const EMPTY_TEST_RUNS: TestRunSummary[] = [];
function RoadmapRecord({ roadmap, versionMilestoneIds, versionLabel }: { roadmap: RoadmapDocument["roadmap"]; versionMilestoneIds: string[]; versionLabel: string }) {
  const groups: Array<{ status: ProjectMilestone["status"]; title: string }> = [
    { status: "in_progress", title: "进行中" },
    { status: "planned", title: "计划中" },
    { status: "completed", title: "已完成" },
  ];
  const [activeStatus, setActiveStatus] = useState<ProjectMilestone["status"]>("in_progress");
  const activeGroup = groups.find(group => group.status === activeStatus)!;
  const activeMilestones = roadmap.milestones.filter(milestone => milestone.status === activeStatus);
  return <div className="project-plan-record">
    <section className="project-plan-roadmap-tasks" aria-label="项目里程">
      <div className="project-plan-content-tabs" role="group" aria-label="项目里程状态">
        {groups.map(group => <button key={group.status} type="button" className={`project-plan-content-tabs__tab${activeStatus === group.status ? " is-active" : ""}`} data-status={group.status} aria-pressed={activeStatus === group.status} onClick={() => setActiveStatus(group.status)}>
          <span>{group.title}</span><small>{roadmap.milestones.filter(milestone => milestone.status === group.status).length}</small>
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

function VersionSelector({ selected, currentPlan, versions, versionsLoading, versionsError, hasEarlierVersions, earlierVersionsLoading, earlierVersionsError, onLoadEarlier, onSelect }: {
  selected: string;
  currentPlan?: LaunchPlan;
  versions: GitHubVersion[];
  versionsLoading: boolean;
  versionsError: string;
  hasEarlierVersions: boolean;
  earlierVersionsLoading: boolean;
  earlierVersionsError: string;
  onLoadEarlier: () => void;
  onSelect: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const [hoveredSummary, setHoveredSummary] = useState<{ text: string; top: number; left: number; width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedTag = selected.startsWith("tag:") ? selected.slice(4) : "";
  const options = [
    { value: "current", version: currentPlan?.tag || "未命名", summary: currentPlan?.summary || "", overview: currentPlan?.overview || "", isNew: true },
    ...versions.map(version => ({ value: `tag:${version.tag}`, version: version.tag, summary: version.summary, overview: version.overview || "", isNew: false })),
  ];
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === selected));
  const triggerLabel = selected === "current" ? currentPlan?.tag || "未命名" : selectedTag;

  useEffect(() => {
    if (!isOpen) return;
    const updateMenuPosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(420, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setMenuPosition({ top: rect.bottom + 4, left, width });
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) { setIsOpen(false); setHoveredSummary(null); }
    };
    updateMenuPosition();
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen, selectedIndex]);

  useEffect(() => {
    if (isOpen && menuPosition) optionRefs.current[selectedIndex]?.focus();
  }, [isOpen, menuPosition, selectedIndex]);

  const openMenu = () => setIsOpen(true);
  const toggleMenu = () => {
    if (isOpen) { setIsOpen(false); setHoveredSummary(null); }
    else setIsOpen(true);
  };
  const choose = (value: string) => {
    onSelect(value);
    setIsOpen(false);
    setHoveredSummary(null);
    triggerRef.current?.focus();
  };
  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu();
    }
  };
  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      setHoveredSummary(null);
      triggerRef.current?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const currentIndex = optionRefs.current.findIndex(option => option === document.activeElement);
      const nextIndex = event.key === "Home" ? 0
        : event.key === "End" ? options.length - 1
          : (currentIndex + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      optionRefs.current[nextIndex]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      const currentIndex = optionRefs.current.findIndex(option => option === document.activeElement);
      const option = options[currentIndex];
      if (option) {
        event.preventDefault();
        choose(option.value);
      }
    }
  };
  const showVersionSummary = (event: MouseEvent<HTMLButtonElement> | FocusEvent<HTMLButtonElement>, text: string) => {
    if (!text.trim()) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 24);
    const left = rect.right + width + 12 <= window.innerWidth ? rect.right + 8 : Math.max(12, rect.left - width - 8);
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - 180));
    setHoveredSummary({ text, top, left, width });
  };

  return <div className="project-plan-version-select" ref={rootRef} onBlur={event => {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && !event.currentTarget.contains(nextTarget) && !menuRef.current?.contains(nextTarget)) { setIsOpen(false); setHoveredSummary(null); }
  }}>
    <button type="button" className="project-plan-version-select__trigger" ref={triggerRef} aria-label={`选择版本，当前为 ${triggerLabel}`} aria-haspopup="listbox" aria-expanded={isOpen} onClick={toggleMenu} onKeyDown={handleTriggerKeyDown}>
      <span>{triggerLabel}</span><span aria-hidden="true">⌄</span>
    </button>
    {isOpen && menuPosition ? createPortal(<div ref={menuRef} className="project-plan-version-select__menu" style={menuPosition} role="dialog" aria-label="选择版本" onKeyDown={handleMenuKeyDown}>
      <div role="listbox" aria-label="版本">
        {options.map((option, index) => <button key={option.value} type="button" role="option" aria-selected={selected === option.value} tabIndex={-1} className="project-plan-version-select__option" ref={node => { optionRefs.current[index] = node; }} onClick={() => choose(option.value)} onPointerEnter={event => showVersionSummary(event, [option.summary, option.overview].filter(Boolean).join("\n\n"))} onPointerLeave={() => setHoveredSummary(null)} onFocus={event => showVersionSummary(event, [option.summary, option.overview].filter(Boolean).join("\n\n"))} onBlur={() => setHoveredSummary(null)}>
          <span className="project-plan-version-select__option-heading"><strong>{option.version}</strong>{option.isNew ? <small>New</small> : null}</span>
          <span className="project-plan-version-select__option-summary">{option.summary}</span>
        </button>)}
      </div>
      {versionsLoading ? <p className="project-plan-version-select__message">正在读取上一版本…</p>
        : versionsError ? <p className="project-plan-version-select__message" role="status">上一版本读取失败</p>
          : versions.length === 0 ? <p className="project-plan-version-select__message">尚无已推送的 GitHub Tag</p> : null}
      {hasEarlierVersions && !versionsLoading ? <button type="button" className="project-plan-version-select__more" onClick={onLoadEarlier} disabled={earlierVersionsLoading}>
        {earlierVersionsLoading ? "正在读取更早版本…" : "显示更早版本"}
      </button> : null}
      {earlierVersionsError ? <p className="project-plan-version-select__message" role="status">更早版本读取失败</p> : null}
    </div>, document.body) : null}
    {hoveredSummary ? createPortal(<div className="project-plan-version-summary-tooltip" role="tooltip" style={{ top: hoveredSummary.top, left: hoveredSummary.left, width: hoveredSummary.width }}>{hoveredSummary.text}</div>, document.body) : null}
  </div>;
}

function testScopeKey(scope: TestRunScope): string {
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

function CurrentVersionTaskDetail({ task, milestones, testTree, hasTestRun, testCommit, projectKey, projectName, environments, domains, onOpenTests, onOpenDocument, currentPlan }: {
  task: CurrentVersionTask;
  milestones: ProjectMilestone[];
  testTree: TestTreeNode;
  hasTestRun: boolean;
  testCommit?: string;
  projectKey: string;
  projectName: string;
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>;
  domains: SuperworkDomain[];
  onOpenTests: (target?: TestRunScope) => void;
  onOpenDocument: (reference: CurrentVersionDocumentReference) => void;
  currentPlan: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"summary" | "agent" | "related">("summary");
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
      {([["summary", "简介"], ["agent", "Agent"], ["related", "关联"]] as const).map(([tab, label]) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}>{label}</button>)}
    </div>
    <div className="project-plan-task-detail-content" role="tabpanel" aria-label={activeTab === "summary" ? "任务简介" : activeTab === "agent" ? "任务 Agent" : "任务关联"}>
      {activeTab === "summary" ? <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--summary">{taskDetails}</ScrollFadeViewport>
        : activeTab === "agent" ? currentPlan ? <ProjectAgentPanel key={`${projectKey}:${task.id}`} projectKey={projectKey} projectName={projectName} taskId={task.id} taskTitle={task.title}/> : <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--summary"><p className="project-agent-notice">历史版本的任务不连接当前项目 Agent。</p></ScrollFadeViewport>
          : <ScrollFadeViewport className="project-plan-task-detail-scroll-region" viewportClassName="project-plan-task-detail-panel project-plan-task-detail-panel--related">{related}</ScrollFadeViewport>}
    </div>
  </section>;
}

function LaunchPlanView({ plan, milestones, testTree, hasTestRun, testCommit, projectKey, projectName, environments, domains, onOpenTests, onOpenDocument, currentPlan }: {
  plan: LaunchPlan;
  milestones: ProjectMilestone[];
  testTree: TestTreeNode;
  hasTestRun: boolean;
  testCommit?: string;
  projectKey: string;
  projectName: string;
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>;
  domains: SuperworkDomain[];
  onOpenTests: (target?: TestRunScope) => void;
  onOpenDocument: (reference: CurrentVersionDocumentReference) => void;
  currentPlan: boolean;
}) {
  const groups: Array<{ status: "unfinished" | "completed"; title: string }> = [
    { title: "未完成", status: "unfinished" },
    { title: "已完成", status: "completed" },
  ];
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
        <div className="project-plan-content-tabs project-plan-task-browser__status" role="tablist" aria-label="任务状态">
          {groups.map(group => <button key={group.status} type="button" role="tab" aria-selected={activeStatus === group.status} className={`project-plan-content-tabs__tab${activeStatus === group.status ? " is-active" : ""}`} data-status={group.status} onClick={() => selectStatus(group.status)}>
            <span>{group.title}</span><small>{plan.tasks.filter(task => group.status === "unfinished" ? task.status !== "completed" : task.status === "completed").length}</small>
          </button>)}
        </div>
        <ScrollFadeViewport className="project-plan-task-list-region" viewportClassName="project-plan-task-browser__list" aria-label={`${groups.find(group => group.status === activeStatus)?.title}任务`}>
          {activeTasks.length ? activeTasks.map(task => <button key={task.id} type="button" className={`project-plan-task-browser__item${selectedTask?.id === task.id ? " is-selected" : ""}`} aria-pressed={selectedTask?.id === task.id} onClick={() => setSelectedTaskId(task.id)}>
            <span>{task.title}</span>
          </button>) : <p className="project-plan-tab-empty">{groups.find(group => group.status === activeStatus)?.title}暂无任务。</p>}
        </ScrollFadeViewport>
      </aside>
      <div className="project-plan-launch__task-content" aria-live="polite">
        {selectedTask ? <CurrentVersionTaskDetail key={selectedTask.id} task={selectedTask} milestones={milestones} testTree={testTree} hasTestRun={hasTestRun} testCommit={testCommit} projectKey={projectKey} projectName={projectName} environments={environments} domains={domains} onOpenTests={onOpenTests} onOpenDocument={onOpenDocument} currentPlan={currentPlan}/> : <p className="project-plan-tab-empty">选择左侧任务以查看详情。</p>}
      </div>
    </div>
  </div>;
}

export function RoadmapPanel({ projectKey, projectId, projectName, environments, domains, roadmapRevision, testRunsRevision, onOpenDocument, comparisonEnabled = false, comparisonLoading = false, comparisonTag = "", comparisonError = "", onToggleComparison, onSelectedVersionChange, onOpenAgentSettings, taskToolbar }: { projectKey: string; projectId: string; projectName: string; environments: Array<Pick<SuperworkEnvironment, "id" | "name">>; domains: SuperworkDomain[]; roadmapRevision: number; testRunsRevision: number; onOpenDocument: (reference: CurrentVersionDocumentReference) => void; comparisonEnabled?: boolean; comparisonLoading?: boolean; comparisonTag?: string; comparisonError?: string; onToggleComparison?: () => void; onSelectedVersionChange?: (value: string) => void; onOpenAgentSettings?: () => void; taskToolbar: ReactNode | ((onOpenAgent: () => void) => ReactNode) }) {
  const [roadmap, setRoadmap] = useState<RoadmapResponse | null>(null);
  const [versions, setVersions] = useState<GitHubVersion[]>([]);
  const [versionsError, setVersionsError] = useState("");
  const [hasEarlierVersions, setHasEarlierVersions] = useState(false);
  const [earlierVersionsLoading, setEarlierVersionsLoading] = useState(false);
  const [earlierVersionsLoaded, setEarlierVersionsLoaded] = useState(false);
  const [earlierVersionsError, setEarlierVersionsError] = useState("");
  const [versionPlan, setVersionPlan] = useState<VersionPlanResponse | null>(null);
  const [selected, setSelected] = useState("current");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [roadmapRetryRevision, setRoadmapRetryRevision] = useState(0);
  const [testRetryRevision, setTestRetryRevision] = useState(0);
  const [roadmapRetryAttempt, setRoadmapRetryAttempt] = useState(0);
  const [testRetryAttempt, setTestRetryAttempt] = useState(0);
  const [isTestOpen, setIsTestOpen] = useState(false);
  const [selectedTestTarget, setSelectedTestTarget] = useState<TestRunScope | null>(null);
  const [testCounts, setTestCounts] = useState<TestStatusCounts | null>(null);
  const [testRunsState, setTestRunsState] = useState<{ projectKey: string; runs: TestRunSummary[] }>({ projectKey: "", runs: EMPTY_TEST_RUNS });
  const [currentTestEvidence, setCurrentTestEvidence] = useState<{ projectKey: string; observedAt: string; commit?: string; cases: TestCaseResult[] } | null>(null);
  const [tagTestEvidence, setTagTestEvidence] = useState<{ projectKey: string; tag: string; runId: string; commit: string; cases: TestCaseResult[] } | null>(null);
  const selectedTag = selected.startsWith("tag:") ? selected.slice(4) : "";
  const selectedVersion = versions.find(version => version.tag === selectedTag);
  const activeVersionPlan = versionPlan?.tag === selectedTag ? versionPlan : null;
  const testRuns = testRunsState.projectKey === projectKey ? testRunsState.runs : EMPTY_TEST_RUNS;
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as RoadmapResponse;
        if (!response.ok) throw new Error(body.error || "读取项目任务失败");
        setRoadmap(body);
        setError("");
        setRoadmapRetryAttempt(0);
      })
      .catch(caught => { if (!controller.signal.aborted) { setError(caught instanceof Error ? caught.message : "读取项目任务失败"); setRoadmapRetryAttempt(attempt => attempt + 1); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectKey, roadmapRevision, roadmapRetryRevision]);

  useEffect(() => {
    if (!error) return;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(roadmapRetryAttempt, 5));
    const timer = window.setTimeout(() => setRoadmapRetryRevision(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [error, roadmapRetryAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const loadTestCounts = async () => {
      try {
        const [runsResponse, statusResponse] = await Promise.all([
          fetch(`/api/test-runs?${new URLSearchParams({ projectKey, limit: "100" })}`, { cache: "no-store", signal: controller.signal }),
          fetch(`/api/test-runs/current?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal }),
        ]);
        const body = await runsResponse.json() as { runs?: TestRunSummary[]; error?: string };
        const status = await statusResponse.json() as CurrentTestStatus & { error?: string };
        if (!runsResponse.ok) throw new Error(body.error || "读取测试历史失败");
        if (!statusResponse.ok) throw new Error(status.error || "读取当前测试状态失败");
        if (current) setTestRetryAttempt(0);
        if (current) setTestRunsState({ projectKey, runs: body.runs ?? [] });
        if (current) {
          setTestCounts(testStatusCounts(projectId, environments, domains, status.cases));
          setCurrentTestEvidence({ projectKey, observedAt: status.observedAt, cases: status.cases });
        }
      } catch {
        if (current && !controller.signal.aborted) { setTestCounts(null); setTestRunsState({ projectKey, runs: EMPTY_TEST_RUNS }); setTestRetryAttempt(attempt => attempt + 1); }
      }
    };
    void loadTestCounts();
    return () => { current = false; controller.abort(); };
  }, [domains, environments, projectId, projectKey, testRetryRevision, testRunsRevision]);

  useEffect(() => {
    const commit = activeVersionPlan?.commit;
    if (!selectedTag || !commit) return;
    const matchingRun = testRuns.find(run => run.commit === commit);
    const matchingCommit = matchingRun?.commit;
    if (!matchingRun || !matchingCommit || (tagTestEvidence?.projectKey === projectKey && tagTestEvidence.tag === selectedTag && tagTestEvidence.runId === matchingRun.runId)) return;
    const controller = new AbortController();
    void fetch(`/api/test-runs/${encodeURIComponent(matchingRun.runId)}?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as { cases?: TestCaseResult[]; error?: string };
        if (!response.ok) throw new Error(body.error || `读取 ${selectedTag} 的测试证据失败`);
        if (!controller.signal.aborted) setTagTestEvidence({ projectKey, tag: selectedTag, runId: matchingRun.runId, commit: matchingCommit, cases: body.cases || [] });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [activeVersionPlan?.commit, projectKey, selectedTag, tagTestEvidence, testRuns]);

  useEffect(() => {
    if (!testRetryAttempt) return;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(testRetryAttempt, 5));
    const timer = window.setTimeout(() => setTestRetryRevision(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [testRetryAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, previous: "1" })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as VersionListResponse;
        if (!response.ok) throw new Error(body.error || "读取上一版本失败");
        setVersions(body.versions ?? []);
        setHasEarlierVersions(Boolean(body.hasEarlierVersions));
        setVersionsError("");
      })
      .catch(caught => { if (!controller.signal.aborted) setVersionsError(caught instanceof Error ? caught.message : "读取上一版本失败"); })
      .finally(() => { if (!controller.signal.aborted) setVersionsLoading(false); });
    return () => controller.abort();
  }, [projectKey]);

  const loadEarlierVersions = async () => {
    const beforeTag = versions[0]?.tag;
    if (!beforeTag || earlierVersionsLoading || earlierVersionsLoaded) return;
    setEarlierVersionsLoading(true);
    setEarlierVersionsError("");
    try {
      const response = await fetch(`/api/roadmap?${new URLSearchParams({ projectKey, earlier: "1", beforeTag })}`, { cache: "no-store" });
      const body = await response.json() as VersionListResponse;
      if (!response.ok) throw new Error(body.error || "读取更早版本失败");
      setVersions(current => [...current, ...body.versions.filter(version => !current.some(item => item.tag === version.tag))]);
      setEarlierVersionsLoaded(true);
      setHasEarlierVersions(false);
    } catch (caught) {
      setEarlierVersionsError(caught instanceof Error ? caught.message : "读取更早版本失败");
    } finally {
      setEarlierVersionsLoading(false);
    }
  };

  useEffect(() => {
    if (!selected.startsWith("tag:")) return;
    const tag = selected.slice(4);
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, tag })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as VersionPlanResponse;
        if (!response.ok) throw new Error(body.error || `读取 ${tag} 的 Plan 失败`);
        setVersionPlan(body);
        setVersions(current => current.map(version => version.tag === tag ? { ...version, summary: body.launchPlan?.summary ?? "", overview: body.launchPlan?.overview ?? "" } : version));
      })
      .catch(caught => { if (!controller.signal.aborted) setVersionPlan({ tag, commit: "", url: "", launchPlan: null, milestones: [], hasSnapshot: false, hasLaunchPlan: false, error: caught instanceof Error ? caught.message : "读取 Plan 失败" }); });
    return () => controller.abort();
  }, [projectKey, selected]);

  const roadmapContent = roadmap?.document.roadmap;
  const currentPlan = roadmap?.document.launchPlans.current;
  const launchPlanToShow = selected === "current" ? currentPlan : (selectedTag ? activeVersionPlan?.launchPlan : null);
  const hasCurrentPlanContent = Boolean(currentPlan && (currentPlan.overview || currentPlan.milestoneIds.length || currentPlan.tasks.length));
  const selectedTestEvidence = selectedTag
    ? tagTestEvidence?.projectKey === projectKey && tagTestEvidence.tag === selectedTag ? tagTestEvidence : null
    : currentTestEvidence?.projectKey === projectKey ? currentTestEvidence : null;
  const relevantTestEvidence = Boolean(selectedTestEvidence && (!selectedTag || selectedTestEvidence.commit === activeVersionPlan?.commit));
  const evidenceCommit = relevantTestEvidence ? selectedTestEvidence?.commit : undefined;
  const testTree = useMemo(() => buildTestTree(projectId, projectName, environments, domains, relevantTestEvidence ? selectedTestEvidence?.cases ?? [] : []), [domains, environments, projectId, projectName, relevantTestEvidence, selectedTestEvidence]);
  return <>
    <WorkspaceSplit id="roadmapPlanSections" className="project-plan-layout" style={{ "--domain-accent": "#7598b8" } as CSSProperties}>
      <section className="project-plan-column project-plan-global" aria-label="项目里程">
            <header className="project-plan-column__header project-plan-roadmap-header">
              <div className="workbench-task-toolbar" role="toolbar" aria-label="项目工具栏">{typeof taskToolbar === "function" ? taskToolbar(() => onOpenAgentSettings?.()) : taskToolbar}</div>
              <div className="project-plan-roadmap-tasks__heading"><h3>项目里程</h3><span>{roadmapContent ? `${roadmapContent.milestones.length} 项` : loading ? "…" : "0 项"}</span></div>
            </header>
            <ScrollFadeViewport className="project-plan-content-region" viewportClassName="project-plan-pane__body" aria-live="polite">
              {loading ? <p className="workbench-empty">正在读取项目里程…</p>
                : error ? <p className="project-plan-pane__error" role="alert">{error}</p>
                  : roadmapContent ? <RoadmapRecord roadmap={roadmapContent} versionMilestoneIds={launchPlanToShow?.milestoneIds ?? []} versionLabel={selected === "current" ? currentPlan?.tag ?? "" : selectedTag}/>
                    : <p className="workbench-empty">目前没有项目里程。Agent 可通过 MCP 添加里程并维护状态。</p>}
            </ScrollFadeViewport>
            {versionsLoading ? <footer className="project-plan-github-status" role="status">正在向 GitHub 拉取上一版本…</footer> : null}
      </section>
      <section className="project-plan-column project-plan-version" aria-label="当前 Plan">
            <header className="project-plan-column__header project-plan-launch-header">
              <div className="project-plan-column__actions">
                <VersionSelector selected={selected} currentPlan={currentPlan} versions={versions} versionsLoading={versionsLoading} versionsError={versionsError} hasEarlierVersions={hasEarlierVersions} earlierVersionsLoading={earlierVersionsLoading} earlierVersionsError={earlierVersionsError} onLoadEarlier={() => void loadEarlierVersions()} onSelect={value => { setSelected(value); onSelectedVersionChange?.(value); }}/>
                <button type="button" className="project-plan-test-button" onClick={() => { setSelectedTestTarget(null); setIsTestOpen(true); }} aria-haspopup="dialog" aria-expanded={isTestOpen} aria-label={testCounts ? `项目测试：通过 ${testCounts.passed}，失败 ${testCounts.failed}，未测 ${testCounts.untested}` : "项目测试结果读取中"}>
                  <span>项目测试</span>
                  {testCounts ? <small className="project-plan-test-counts" aria-hidden="true"><span>{testCounts.passed}</span><i>/</i><span>{testCounts.failed}</span><i>/</i><span>{testCounts.untested}</span></small> : <small>…</small>}
                </button>
                <button type="button" className={`project-plan-comparison-button${comparisonEnabled ? " is-active" : ""}`} onClick={onToggleComparison} aria-pressed={comparisonEnabled} disabled={comparisonLoading} title={comparisonError || (selectedTag ? "将所选历史版本与当前工作区比较" : comparisonEnabled ? `正在与 ${comparisonTag} 比较` : comparisonTag ? `与 ${comparisonTag} 比较` : "与上一已发布版本比较项目文档")}>
                  {comparisonLoading ? "加载中…" : "比较模式"}
                </button>
                {selectedTag && selectedVersion ? <a href={selectedVersion.url} target="_blank" rel="noreferrer">在 GitHub 查看</a> : null}
              </div>
            </header>
            <ScrollFadeViewport className="project-plan-content-region" viewportClassName="project-plan-pane__body" aria-live="polite">
                {selected.startsWith("tag:") && !activeVersionPlan ? <p className="workbench-empty">正在读取 {selectedTag} 的 Plan 快照…</p>
                  : selected.startsWith("tag:") && activeVersionPlan?.error ? <p className="project-plan-pane__error" role="alert">{activeVersionPlan.error}</p>
                    : selected.startsWith("tag:") && !activeVersionPlan?.hasSnapshot ? <p className="workbench-empty">这个 Tag 的提交中没有项目里程快照。后续 Tag 会按其提交保存的里程和 Plan。</p>
                      : selected.startsWith("tag:") && !activeVersionPlan?.hasLaunchPlan ? <p className="workbench-empty">这个 Tag 的记录中没有可展示的 Plan。</p>
                        : selected === "current" && !hasCurrentPlanContent ? <p className="workbench-empty">当前没有 Plan 内容。Agent 可通过 MCP 添加版本任务、完成标准和关联测试目标。</p>
                            : launchPlanToShow ? <LaunchPlanView key={selected} plan={launchPlanToShow} milestones={selected === "current" ? roadmapContent?.milestones ?? [] : activeVersionPlan?.milestones ?? []} testTree={testTree} hasTestRun={relevantTestEvidence} testCommit={evidenceCommit} projectKey={projectKey} projectName={projectName} environments={environments} domains={domains} onOpenTests={target => { setSelectedTestTarget(target ?? null); setIsTestOpen(true); }} onOpenDocument={onOpenDocument} currentPlan={selected === "current"}/>
                            : <p className="workbench-empty">当前没有 Plan 内容。Agent 可通过 MCP 添加版本任务、完成标准和关联测试目标。</p>}
            </ScrollFadeViewport>
      </section>
    </WorkspaceSplit>
    {isTestOpen ? <Suspense fallback={null}><TestWindow key={selectedTestTarget ? testScopeKey(selectedTestTarget) : "all"} projectKey={projectKey} projectId={projectId} projectName={projectName} environments={environments} domains={domains} testRunsRevision={testRunsRevision} initialTarget={selectedTestTarget ?? undefined} onClose={() => setIsTestOpen(false)} /></Suspense> : null}
  </>;
}
