"use client";

import { useEffect, useMemo, useState } from "react";
import { lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { ScrollFadeViewport } from "./ScrollFadeViewport";
import { ProjectMilestoneList } from "./ProjectMilestoneList";
import { LaunchPlanTaskView, testScopeKey } from "./LaunchPlanTaskView";
import { VersionSelector, type GitHubVersion } from "./VersionSelector";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { buildTestTree, testStatusCounts, type TestStatusCounts } from "../../ProjectTestView/testPresentation";
import type { CurrentVersionDocumentReference, LaunchPlan, ProjectMilestone, RoadmapDocument } from "../../../../Backend/src/ProjectData/roadmapContract";
import type { CurrentTestStatus, TestCaseResult, TestRunScope, TestRunSummary } from "../../../../Backend/src/ProjectValidation/testRunContract";

const TestWindow = lazy(() => import("../../ProjectTestView/components/TestWindow").then(module => ({ default: module.TestWindow })));

type RoadmapResponse = { document: RoadmapDocument; error?: string };
type VersionListResponse = { repository: string; currentTag?: string; publishedCurrentTag?: string; versions: GitHubVersion[]; hasEarlierVersions?: boolean; error?: string };
type VersionPlanResponse = { tag: string; commit: string; url: string; launchPlan: LaunchPlan | null; milestones: ProjectMilestone[]; hasSnapshot: boolean; hasLaunchPlan: boolean; error?: string };
const EMPTY_TEST_RUNS: TestRunSummary[] = [];
export function RoadmapPanel({ projectKey, projectId, projectName, environments, domains, roadmapRevision, testRunsRevision, onOpenDocument, comparisonEnabled = false, comparisonLoading = false, comparisonTag = "", comparisonError = "", onToggleComparison, onSelectedVersionChange, toolbarActionsTarget, toolbarVersionTarget }: { projectKey: string; projectId: string; projectName: string; environments: Array<Pick<SuperworkEnvironment, "id" | "name">>; domains: SuperworkDomain[]; roadmapRevision: number; testRunsRevision: number; onOpenDocument: (reference: CurrentVersionDocumentReference) => void; comparisonEnabled?: boolean; comparisonLoading?: boolean; comparisonTag?: string; comparisonError?: string; onToggleComparison?: () => void; onSelectedVersionChange?: (value: string) => void; toolbarActionsTarget: HTMLDivElement | null; toolbarVersionTarget: HTMLDivElement | null }) {
  const [roadmap, setRoadmap] = useState<RoadmapResponse | null>(null);
  const [versions, setVersions] = useState<GitHubVersion[]>([]);
  const [versionsError, setVersionsError] = useState("");
  const [hasEarlierVersions, setHasEarlierVersions] = useState(false);
  const [earlierVersionsLoading, setEarlierVersionsLoading] = useState(false);
  const [earlierVersionsLoaded, setEarlierVersionsLoaded] = useState(false);
  const [earlierVersionsError, setEarlierVersionsError] = useState("");
  const [versionPlan, setVersionPlan] = useState<VersionPlanResponse | null>(null);
  const [resolvedCurrentTag, setResolvedCurrentTag] = useState<string | null>(null);
  const [publishedCurrentTag, setPublishedCurrentTag] = useState<string | null>(null);
  const [selected, setSelected] = useState("current");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [roadmapRetryRevision, setRoadmapRetryRevision] = useState(0);
  const [testRetryRevision, setTestRetryRevision] = useState(0);
  const [roadmapRetryAttempt, setRoadmapRetryAttempt] = useState(0);
  const [testRetryAttempt, setTestRetryAttempt] = useState(0);
  const [isTestOpen, setIsTestOpen] = useState(false);
  const [activeRoadmapTab, setActiveRoadmapTab] = useState<"milestones" | "tasks">("milestones");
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
    let active = true;
    let controller: AbortController | null = null;
    let roadmapRefreshController: AbortController | null = null;
    const loadCurrentRelease = (initial: boolean) => {
      controller?.abort();
      const requestController = new AbortController();
      controller = requestController;
      if (initial) setVersionsLoading(true);
      void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, previous: "1" })}`, { cache: "no-store", signal: requestController.signal })
        .then(async response => {
        const body = await response.json() as VersionListResponse;
        if (!response.ok) throw new Error(body.error || "读取上一版本失败");
        if (active) {
          setResolvedCurrentTag(body.currentTag ?? null);
          setPublishedCurrentTag(body.publishedCurrentTag ?? null);
          setVersions(body.versions ?? []);
          setHasEarlierVersions(Boolean(body.hasEarlierVersions));
          setVersionsError("");
          if (!initial) {
            roadmapRefreshController?.abort();
            const roadmapController = new AbortController();
            roadmapRefreshController = roadmapController;
            void fetch(`/api/roadmap?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: roadmapController.signal })
              .then(async response => {
                const roadmapBody = await response.json() as RoadmapResponse;
                if (!response.ok) throw new Error(roadmapBody.error || "读取项目任务失败");
                if (active && !roadmapController.signal.aborted) setRoadmap(roadmapBody);
              })
              .catch(() => undefined);
          }
        }
      })
        .catch(caught => { if (active && !requestController.signal.aborted) setVersionsError(caught instanceof Error ? caught.message : "读取上一版本失败"); })
        .finally(() => { if (active && !requestController.signal.aborted && initial) setVersionsLoading(false); });
    };
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") loadCurrentRelease(false); };
    loadCurrentRelease(true);
    const refreshTimer = window.setInterval(refreshWhenVisible, 30_000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      controller?.abort();
      roadmapRefreshController?.abort();
      window.clearInterval(refreshTimer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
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
  const currentPlanForDisplay = currentPlan ? {
    ...currentPlan,
    tag: resolvedCurrentTag ?? currentPlan.tag,
    tasks: currentPlan.tag && publishedCurrentTag === currentPlan.tag
      ? currentPlan.tasks.filter(task => task.status !== "completed")
      : currentPlan.tasks,
  } : currentPlan;
  const launchPlanToShow = selected === "current" ? currentPlanForDisplay : (selectedTag ? activeVersionPlan?.launchPlan : null);
  const hasCurrentPlanContent = Boolean(currentPlanForDisplay && (currentPlanForDisplay.overview || currentPlanForDisplay.milestoneIds.length || currentPlanForDisplay.tasks.length));
  const milestonesToShow = selected === "current" ? roadmapContent?.milestones : activeVersionPlan?.milestones;
  const milestoneCount = selectedTag && !activeVersionPlan ? "…" : loading && selected === "current" ? "…" : milestonesToShow?.length ?? 0;
  const taskCount = selectedTag && !activeVersionPlan ? "…" : loading && selected === "current" ? "…" : launchPlanToShow?.tasks.length ?? 0;
  const selectedTestEvidence = selectedTag
    ? tagTestEvidence?.projectKey === projectKey && tagTestEvidence.tag === selectedTag ? tagTestEvidence : null
    : currentTestEvidence?.projectKey === projectKey ? currentTestEvidence : null;
  const relevantTestEvidence = Boolean(selectedTestEvidence && (!selectedTag || selectedTestEvidence.commit === activeVersionPlan?.commit));
  const evidenceCommit = relevantTestEvidence ? selectedTestEvidence?.commit : undefined;
  const testTree = useMemo(() => buildTestTree(projectId, projectName, environments, domains, relevantTestEvidence ? selectedTestEvidence?.cases ?? [] : []), [domains, environments, projectId, projectName, relevantTestEvidence, selectedTestEvidence]);
  const versionSelector = toolbarVersionTarget ? createPortal(<VersionSelector selected={selected} currentPlan={currentPlanForDisplay} versions={versions} versionsLoading={versionsLoading} versionsError={versionsError} hasEarlierVersions={hasEarlierVersions} earlierVersionsLoading={earlierVersionsLoading} earlierVersionsError={earlierVersionsError} onLoadEarlier={() => void loadEarlierVersions()} onSelect={value => { setSelected(value); onSelectedVersionChange?.(value); }}/>, toolbarVersionTarget) : null;
  const toolbarActions = toolbarActionsTarget ? createPortal(<>
    <button type="button" className="project-plan-test-button" onClick={() => { setSelectedTestTarget(null); setIsTestOpen(true); }} aria-haspopup="dialog" aria-expanded={isTestOpen} aria-label={testCounts ? `项目测试：通过 ${testCounts.passed}，失败 ${testCounts.failed}，未测 ${testCounts.untested}` : "项目测试结果读取中"}>
      <span>项目测试</span>
      {testCounts ? <small className="project-plan-test-counts" aria-hidden="true"><span>{testCounts.passed}</span><i>/</i><span>{testCounts.failed}</span><i>/</i><span>{testCounts.untested}</span></small> : <small>…</small>}
    </button>
    <button type="button" className={`project-plan-comparison-button${comparisonEnabled ? " is-active" : ""}`} onClick={onToggleComparison} aria-pressed={comparisonEnabled} disabled={comparisonLoading} title={comparisonError || (selectedTag ? "将所选历史版本与当前工作区比较" : comparisonEnabled ? `正在与 ${comparisonTag} 比较` : comparisonTag ? `与 ${comparisonTag} 比较` : "与上一已发布版本比较项目文档")}>
      {comparisonLoading ? "加载中…" : "比较模式"}
    </button>
  </>, toolbarActionsTarget) : null;
  return <>
    {versionSelector}
    {toolbarActions}
    <section className="project-plan-column project-plan-layout project-plan-single-panel" aria-label="项目里程与当前任务">
      <header className="project-plan-column__header project-plan-roadmap-header">
        <div className="project-plan-roadmap-tabs" role="tablist" aria-label="项目里程内容">
          <button type="button" role="tab" id="project-roadmap-milestones-tab" aria-controls="project-roadmap-content-panel" aria-selected={activeRoadmapTab === "milestones"} className={`project-plan-roadmap-tab${activeRoadmapTab === "milestones" ? " is-active" : ""}`} onClick={() => setActiveRoadmapTab("milestones")}>
            <span>项目里程</span><small>{milestoneCount}</small>
          </button>
          <button type="button" role="tab" id="project-roadmap-tasks-tab" aria-controls="project-roadmap-content-panel" aria-selected={activeRoadmapTab === "tasks"} className={`project-plan-roadmap-tab${activeRoadmapTab === "tasks" ? " is-active" : ""}`} onClick={() => setActiveRoadmapTab("tasks")}>
            <span>当前任务</span><small>{taskCount}</small>
          </button>
        </div>
        {activeRoadmapTab === "tasks" && selectedTag && selectedVersion ? <a href={selectedVersion.url} target="_blank" rel="noreferrer">在 GitHub 查看</a> : null}
      </header>
      <ScrollFadeViewport id="project-roadmap-content-panel" role="tabpanel" aria-labelledby={activeRoadmapTab === "milestones" ? "project-roadmap-milestones-tab" : "project-roadmap-tasks-tab"} className="project-plan-content-region" viewportClassName="project-plan-pane__body" aria-live="polite">
        {activeRoadmapTab === "milestones"
          ? loading ? <p className="workbench-empty">正在读取项目里程…</p>
            : error ? <p className="project-plan-pane__error" role="alert">{error}</p>
              : selectedTag && !activeVersionPlan ? <p className="workbench-empty">正在读取 {selectedTag} 的项目里程快照…</p>
                : selectedTag && activeVersionPlan?.error ? <p className="project-plan-pane__error" role="alert">{activeVersionPlan.error}</p>
                  : selectedTag && !activeVersionPlan?.hasSnapshot ? <p className="workbench-empty">这个 Tag 的提交中没有项目里程快照。</p>
                    : milestonesToShow?.length ? <ProjectMilestoneList key={`${projectKey}:${selected}`} roadmap={selected === "current" ? roadmapContent! : { milestones: milestonesToShow }} versionMilestoneIds={launchPlanToShow?.milestoneIds ?? []} versionLabel={selected === "current" ? currentPlanForDisplay?.tag ?? "" : selectedTag}/>
                      : <p className="workbench-empty">目前没有项目里程。Agent 可通过 MCP 添加里程并维护状态。</p>
          : selected.startsWith("tag:") && !activeVersionPlan ? <p className="workbench-empty">正在读取 {selectedTag} 的 Plan 快照…</p>
            : selected.startsWith("tag:") && activeVersionPlan?.error ? <p className="project-plan-pane__error" role="alert">{activeVersionPlan.error}</p>
              : selected.startsWith("tag:") && !activeVersionPlan?.hasSnapshot ? <p className="workbench-empty">这个 Tag 的提交中没有项目里程快照。后续 Tag 会按其提交保存的里程和 Plan。</p>
                : selected.startsWith("tag:") && !activeVersionPlan?.hasLaunchPlan ? <p className="workbench-empty">这个 Tag 的记录中没有可展示的 Plan。</p>
                  : selected === "current" && !hasCurrentPlanContent ? <p className="workbench-empty">当前没有 Plan 内容。Agent 可通过 MCP 添加版本任务、完成标准和关联测试目标。</p>
                    : launchPlanToShow ? <LaunchPlanTaskView key={`${projectKey}:${selected}`} plan={launchPlanToShow} milestones={milestonesToShow ?? []} testTree={testTree} hasTestRun={relevantTestEvidence} testCommit={evidenceCommit} projectName={projectName} environments={environments} domains={domains} onOpenTests={target => { setSelectedTestTarget(target ?? null); setIsTestOpen(true); }} onOpenDocument={onOpenDocument}/>
                      : <p className="workbench-empty">当前没有 Plan 内容。Agent 可通过 MCP 添加版本任务、完成标准和关联测试目标。</p>}
      </ScrollFadeViewport>
      {versionsLoading ? <footer className="project-plan-github-status" role="status">正在向 GitHub 拉取上一版本…</footer> : null}
    </section>
    {isTestOpen ? <Suspense fallback={null}><TestWindow key={selectedTestTarget ? testScopeKey(selectedTestTarget) : "all"} projectKey={projectKey} projectId={projectId} projectName={projectName} environments={environments} domains={domains} testRunsRevision={testRunsRevision} initialTarget={selectedTestTarget ?? undefined} onClose={() => setIsTestOpen(false)} /></Suspense> : null}
  </>;
}
