"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { lazy, Suspense } from "react";
import { WorkspaceSplit } from "@/shared/workspaceSplit";
import type { SuperworkDomain, SuperworkEnvironment } from "@/ProjectData/localWorkspaceContract";
import { buildTestTree, testStatusCounts, testTreeNodeCounts, type TestStatusCounts, type TestTreeNode } from "@/ProjectValidation/testPresentation";
import type { LaunchPlan, LaunchPlanTask, ProjectRoadmapTask, RoadmapDocument } from "@/ProjectData/roadmapContract";
import type { TestCaseResult, TestRunScope, TestRunSummary } from "@/ProjectValidation/testRunContract";

const TestWindow = lazy(() => import("@/ProjectValidation/components/TestWindow").then(module => ({ default: module.TestWindow })));

type RoadmapResponse = { document: RoadmapDocument; error?: string };
type GitHubVersion = { tag: string; commit: string; url: string; summary: string };
type VersionListResponse = { repository: string; versions: GitHubVersion[]; error?: string };
type VersionPlanResponse = { tag: string; commit: string; url: string; launchPlan: LaunchPlan | null; hasSnapshot: boolean; hasLaunchPlan: boolean; error?: string };
const EMPTY_TEST_RUNS: TestRunSummary[] = [];
function RoadmapRecord({ roadmap }: { roadmap: RoadmapDocument["roadmap"] }) {
  const groups: Array<{ status: ProjectRoadmapTask["status"]; title: string }> = [
    { status: "in_progress", title: "进行中" },
    { status: "planned", title: "计划中" },
    { status: "completed", title: "已完成" },
  ];
  const [activeStatus, setActiveStatus] = useState<ProjectRoadmapTask["status"]>("in_progress");
  const activeGroup = groups.find(group => group.status === activeStatus)!;
  const activeTasks = roadmap.tasks.filter(task => task.status === activeStatus);
  return <div className="project-plan-record">
    <section className="project-plan-roadmap-tasks" aria-label="项目任务">
      <header className="project-plan-roadmap-tasks__header"><h3>项目任务</h3><span>{roadmap.tasks.length} 项</span></header>
      <div className="project-plan-content-tabs" role="group" aria-label="项目任务状态">
        {groups.map(group => <button key={group.status} type="button" className={`project-plan-content-tabs__tab${activeStatus === group.status ? " is-active" : ""}`} data-status={group.status} aria-pressed={activeStatus === group.status} onClick={() => setActiveStatus(group.status)}>
          <span>{group.title}</span><small>{roadmap.tasks.filter(task => task.status === group.status).length}</small>
        </button>)}
      </div>
      <div className="project-plan-roadmap-tasks__items" aria-live="polite">
        {activeTasks.length ? activeTasks.map(task => <details key={task.id} className={`project-plan-roadmap-task is-${task.status}`}>
          <summary><span>{task.title}</span></summary>
          {task.details ? <p>{task.details}</p> : null}
        </details>) : <p className="project-plan-tab-empty">{activeGroup.title}暂无项目任务。</p>}
      </div>
    </section>
  </div>;
}

function versionOverview(summary: string): string {
  const characters = Array.from(summary.trim());
  if (!characters.length) return "";
  return characters.length <= 12 ? characters.join("") : `${characters.slice(0, 11).join("")}…`;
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

function LaunchPlanTaskCard({ task, testTree, hasTestRun, testCommit, projectName, environments, domains, onOpenTests }: {
  task: LaunchPlanTask;
  testTree: TestTreeNode;
  hasTestRun: boolean;
  testCommit?: string;
  projectName: string;
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>;
  domains: SuperworkDomain[];
  onOpenTests: () => void;
}) {
  return <details className={`project-plan-launch-task is-${task.status}`}>
    <summary><span>{task.title}</span></summary>
    <div className="project-plan-launch-task__body">
      {task.details ? <p className="project-plan-launch-task__details">{task.details}</p> : null}
      <section className="project-plan-launch-task__criteria" aria-label="完成标准">
        <h4>完成标准</h4>
        <ul>{task.acceptanceCriteria.map((criterion, index) => <li key={`${index}:${criterion}`}>{criterion}</li>)}</ul>
      </section>
      {task.testTargets.length ? <section className="project-plan-launch-task__tests" aria-label="关联测试">
        <h4>关联测试</h4>
        <ul>{task.testTargets.map(target => {
          const targetKey = testScopeKey(target);
          const node = testTreeNode(testTree, target);
          const counts = hasTestRun && node ? testTreeNodeCounts(node, testTree.cases) : { passed: 0, failed: 0, untested: 1 };
          const state = counts.failed ? "failed" : counts.untested ? "untested" : "passed";
          const label = state === "passed" ? "通过" : state === "failed" ? "失败" : "未测";
          return <li key={targetKey}>
            <button type="button" onClick={onOpenTests} title={hasTestRun && testCommit ? `测试提交 ${testCommit}` : "尚无匹配此版本提交的测试运行"}>
              <span>{testTargetName(target, projectName, environments, domains)}</span>
              <small className={`is-${state}`}>{label}{hasTestRun ? ` · 通过 ${counts.passed} / 失败 ${counts.failed} / 未测 ${counts.untested} · ${testCommit?.slice(0, 8)}` : ""}</small>
            </button>
          </li>;
        })}</ul>
      </section> : null}
      {task.acceptanceEvidence.length ? <section className="project-plan-launch-task__evidence" aria-label="人工验收记录">
        <h4>人工验收</h4>
        <ul>{task.acceptanceEvidence.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul>
      </section> : null}
    </div>
  </details>;
}

function LaunchPlanView({ plan, testTree, hasTestRun, testCommit, projectName, environments, domains, onOpenTests }: {
  plan: LaunchPlan;
  testTree: TestTreeNode;
  hasTestRun: boolean;
  testCommit?: string;
  projectName: string;
  environments: Array<Pick<SuperworkEnvironment, "id" | "name">>;
  domains: SuperworkDomain[];
  onOpenTests: () => void;
}) {
  const groups: Array<{ status: "unfinished" | "completed"; title: string }> = [
    { title: "未完成", status: "unfinished" },
    { title: "已完成", status: "completed" },
  ];
  const [activeTab, setActiveTab] = useState<"overview" | "unfinished" | "completed">("overview");
  const activeTasks = activeTab === "overview" ? [] : plan.tasks.filter(task => activeTab === "unfinished" ? task.status !== "completed" : task.status === "completed");
  return <div className="project-plan-launch">
    <div className="project-plan-content-tabs" role="group" aria-label="当前 Plan 内容">
      <button type="button" className={`project-plan-content-tabs__tab${activeTab === "overview" ? " is-active" : ""}`} data-status="overview" aria-pressed={activeTab === "overview"} onClick={() => setActiveTab("overview")}>
        <span>版本简介</span>
      </button>
      {groups.map(group => <button key={group.status} type="button" className={`project-plan-content-tabs__tab${activeTab === group.status ? " is-active" : ""}`} data-status={group.status} aria-pressed={activeTab === group.status} onClick={() => setActiveTab(group.status)}>
        <span>{group.title}</span><small>{plan.tasks.filter(task => group.status === "unfinished" ? task.status !== "completed" : task.status === "completed").length}</small>
      </button>)}
    </div>
    <div className="project-plan-launch__tab-content" aria-live="polite">
      {activeTab === "overview" ? <article className="project-plan-launch__overview" aria-label="版本简介">
        {plan.summary ? <h3>{plan.summary}</h3> : null}
        {plan.overview ? <p>{plan.overview}</p> : null}
        {!plan.summary && !plan.overview ? <p className="project-plan-launch__empty">当前版本尚未记录简介。</p> : null}
      </article> : activeTasks.length ? <div className="project-plan-launch__tasks">
        {activeTasks.map(task => <LaunchPlanTaskCard key={task.id} task={task} testTree={testTree} hasTestRun={hasTestRun} testCommit={testCommit} projectName={projectName} environments={environments} domains={domains} onOpenTests={onOpenTests}/>)}
      </div> : <p className="project-plan-tab-empty">{groups.find(group => group.status === activeTab)?.title}暂无 Plan 任务。</p>}
    </div>
  </div>;
}

export function RoadmapPanel({ projectKey, projectId, projectName, environments, domains, roadmapRevision, testRunsRevision, onPurposeLoaded }: { projectKey: string; projectId: string; projectName: string; environments: Array<Pick<SuperworkEnvironment, "id" | "name">>; domains: SuperworkDomain[]; roadmapRevision: number; testRunsRevision: number; onPurposeLoaded: (projectKey: string, purpose: string) => void }) {
  const [roadmap, setRoadmap] = useState<RoadmapResponse | null>(null);
  const [versions, setVersions] = useState<GitHubVersion[]>([]);
  const [versionsError, setVersionsError] = useState("");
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
  const [testCounts, setTestCounts] = useState<TestStatusCounts | null>(null);
  const [testRunsState, setTestRunsState] = useState<{ projectKey: string; runs: TestRunSummary[] }>({ projectKey: "", runs: EMPTY_TEST_RUNS });
  const [currentTestEvidence, setCurrentTestEvidence] = useState<{ projectKey: string; runId: string; commit: string; cases: TestCaseResult[] } | null>(null);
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
        onPurposeLoaded(projectKey, body.document.roadmap.purpose);
        setError("");
        setRoadmapRetryAttempt(0);
      })
      .catch(caught => { if (!controller.signal.aborted) { onPurposeLoaded(projectKey, ""); setError(caught instanceof Error ? caught.message : "读取项目任务失败"); setRoadmapRetryAttempt(attempt => attempt + 1); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [onPurposeLoaded, projectKey, roadmapRevision, roadmapRetryRevision]);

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
        const response = await fetch(`/api/test-runs?${new URLSearchParams({ projectKey, limit: "100" })}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json() as { runs?: TestRunSummary[]; error?: string };
        if (!response.ok) throw new Error(body.error || "读取测试结果失败");
        if (current) setTestRetryAttempt(0);
        const latest = body.runs?.[0];
        if (current) setTestRunsState({ projectKey, runs: body.runs ?? [] });
        if (!latest) {
          if (current) setTestCounts(testStatusCounts(projectId, environments, domains, []));
          return;
        }
        const detailResponse = await fetch(`/api/test-runs/${encodeURIComponent(latest.runId)}?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal });
        const detail = await detailResponse.json() as { cases?: import("@/ProjectValidation/testRunContract").TestCaseResult[]; error?: string };
        if (!detailResponse.ok) throw new Error(detail.error || "读取测试结果失败");
        const cases = detail.cases || [];
        if (current) {
          setTestCounts(testStatusCounts(projectId, environments, domains, cases));
          setCurrentTestEvidence({ projectKey, runId: latest.runId, commit: latest.commit, cases });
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
    if (!matchingRun || (tagTestEvidence?.projectKey === projectKey && tagTestEvidence.tag === selectedTag && tagTestEvidence.runId === matchingRun.runId)) return;
    const controller = new AbortController();
    void fetch(`/api/test-runs/${encodeURIComponent(matchingRun.runId)}?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as { cases?: TestCaseResult[]; error?: string };
        if (!response.ok) throw new Error(body.error || `读取 ${selectedTag} 的测试证据失败`);
        if (!controller.signal.aborted) setTagTestEvidence({ projectKey, tag: selectedTag, runId: matchingRun.runId, commit: matchingRun.commit, cases: body.cases || [] });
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
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, versions: "1" })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as VersionListResponse;
        if (!response.ok) throw new Error(body.error || "读取 GitHub Tags 失败");
        setVersions(body.versions);
        setVersionsError("");
      })
      .catch(caught => { if (!controller.signal.aborted) setVersionsError(caught instanceof Error ? caught.message : "读取 GitHub Tags 失败"); })
      .finally(() => { if (!controller.signal.aborted) setVersionsLoading(false); });
    return () => controller.abort();
  }, [projectKey]);

  useEffect(() => {
    if (!selected.startsWith("tag:")) return;
    const tag = selected.slice(4);
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, tag })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as VersionPlanResponse;
        if (!response.ok) throw new Error(body.error || `读取 ${tag} 的 Plan 失败`);
        setVersionPlan(body);
      })
      .catch(caught => { if (!controller.signal.aborted) setVersionPlan({ tag, commit: "", url: "", launchPlan: null, hasSnapshot: false, hasLaunchPlan: false, error: caught instanceof Error ? caught.message : "读取 Plan 失败" }); });
    return () => controller.abort();
  }, [projectKey, selected]);

  const roadmapContent = roadmap?.document.roadmap;
  const currentPlan = roadmap?.document.launchPlans.current;
  const launchPlanToShow = selected === "current" ? currentPlan : (selectedTag ? activeVersionPlan?.launchPlan : null);
  const hasCurrentPlanContent = Boolean(currentPlan && (currentPlan.overview || currentPlan.tasks.length));
  const selectedTestEvidence = selectedTag
    ? tagTestEvidence?.projectKey === projectKey && tagTestEvidence.tag === selectedTag ? tagTestEvidence : null
    : currentTestEvidence?.projectKey === projectKey ? currentTestEvidence : null;
  const relevantTestEvidence = Boolean(selectedTestEvidence && (!selectedTag || selectedTestEvidence.commit === activeVersionPlan?.commit));
  const evidenceCommit = relevantTestEvidence ? selectedTestEvidence?.commit : undefined;
  const testTree = useMemo(() => buildTestTree(projectId, projectName, environments, domains, relevantTestEvidence ? selectedTestEvidence?.cases ?? [] : []), [domains, environments, projectId, projectName, relevantTestEvidence, selectedTestEvidence]);
  return <>
    <WorkspaceSplit id="roadmapPlanSections" className="project-plan-layout" style={{ "--domain-accent": "#7598b8" } as CSSProperties}>
      <section className="project-plan-column project-plan-global" aria-label="项目任务">
            <div className="project-plan-pane__body" aria-live="polite">
              {loading ? <p className="workbench-empty">正在读取项目任务…</p>
                : error ? <p className="project-plan-pane__error" role="alert">{error}</p>
                  : roadmapContent && roadmapContent.tasks.length ? <RoadmapRecord roadmap={roadmapContent}/>
                    : <p className="workbench-empty">目前没有项目任务。Agent 可通过 MCP 添加项目级任务并维护状态。</p>}
            </div>
      </section>
      <section className="project-plan-column project-plan-version" aria-label="当前 Plan">
            <header className="project-plan-column__header project-plan-launch-header">
              <div><h3>当前 Plan</h3></div>
              <div className="project-plan-column__actions">
                <label className="project-plan-version-select" title={versionsError || undefined}>
                  <span className="sr-only">选择 Plan 版本</span>
                  <select aria-label="选择 Plan 版本" value={selected} onChange={event => setSelected(event.target.value)}>
                    <option value="current">当前工作区</option>
                    {versionsLoading ? <option value="" disabled>正在读取 GitHub Tags…</option>
                      : versionsError ? <option value="" disabled>GitHub Tags 读取失败，请刷新页面重试</option>
                        : versions.length ? <optgroup label="GitHub Tags">{versions.map(version => <option key={version.tag} value={`tag:${version.tag}`} title={version.summary || undefined}>{version.tag}{versionOverview(version.summary) ? ` · ${versionOverview(version.summary)}` : ""}</option>)}</optgroup>
                          : <option value="" disabled>尚无已推送的 GitHub Tag</option>}
                  </select>
                </label>
                <button type="button" className="project-plan-test-button" onClick={() => setIsTestOpen(true)} aria-haspopup="dialog" aria-expanded={isTestOpen} aria-label={testCounts ? `测试：通过 ${testCounts.passed}，失败 ${testCounts.failed}，未测 ${testCounts.untested}` : "测试结果读取中"}>
                  <span>测试</span>
                  {testCounts ? <small className="project-plan-test-counts" aria-hidden="true"><span>{testCounts.passed}</span><i>/</i><span>{testCounts.failed}</span><i>/</i><span>{testCounts.untested}</span></small> : <small>…</small>}
                </button>
                {selectedTag && selectedVersion ? <a href={selectedVersion.url} target="_blank" rel="noreferrer">在 GitHub 查看</a> : null}
              </div>
            </header>
            <div className="project-plan-pane__body" aria-live="polite">
              {selected.startsWith("tag:") && !activeVersionPlan ? <p className="workbench-empty">正在读取 {selectedTag} 的 Plan 快照…</p>
                : selected.startsWith("tag:") && activeVersionPlan?.error ? <p className="project-plan-pane__error" role="alert">{activeVersionPlan.error}</p>
                  : selected.startsWith("tag:") && !activeVersionPlan?.hasSnapshot ? <p className="workbench-empty">这个 Tag 的提交中没有项目任务快照。后续 Tag 会按其提交保存的历史状态显示项目任务和 Plan。</p>
                    : selected.startsWith("tag:") && !activeVersionPlan?.hasLaunchPlan ? <p className="workbench-empty">这个 Tag 的项目任务记录中没有可展示的 Plan。</p>
                      : selected === "current" && !hasCurrentPlanContent ? <p className="workbench-empty">当前没有 Plan 内容。Agent 可通过 MCP 添加版本任务、完成标准和关联测试目标。</p>
                        : launchPlanToShow ? <LaunchPlanView key={selected} plan={launchPlanToShow} testTree={testTree} hasTestRun={relevantTestEvidence} testCommit={evidenceCommit} projectName={projectName} environments={environments} domains={domains} onOpenTests={() => setIsTestOpen(true)}/>
                          : <p className="workbench-empty">当前没有 Plan 内容。Agent 可通过 MCP 添加版本任务、完成标准和关联测试目标。</p>}
            </div>
      </section>
    </WorkspaceSplit>
    {isTestOpen ? <Suspense fallback={null}><TestWindow projectKey={projectKey} projectId={projectId} projectName={projectName} environments={environments} domains={domains} testRunsRevision={testRunsRevision} onClose={() => setIsTestOpen(false)} /></Suspense> : null}
  </>;
}
