"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { WorkspaceSplit, WorkspaceSplitProvider, type SplitDefinition } from "../../shared/workspaceSplit";
import type { ProjectGraphExternalEnvironment, SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import type { CurrentTestStatus, ReportScope, TestCaseResult, TestRunReport, TestRunScope, TestRunSummary } from "../../../../Backend/src/ProjectValidation/testRunContract";
import { buildTestTree, testCaseState, testStatusCounts, testTreeNodeCounts, type TestTreeNode } from "../testPresentation";
import styles from "./TestWindow.module.css";

type PersistedTestLayout = { splits: Record<string, number[]> };
const TEST_LAYOUT_KEY = "superwork:test-window-layout:v1";
const EMPTY_TEST_CASES: TestCaseResult[] = [];
const TEST_COLUMNS: SplitDefinition = {
  id: "test-window-columns",
  axis: "horizontal",
  sizes: [0.18, 0.4, 0.42],
  minSizes: [165, 290, 320],
  cascade: true,
  labels: ["运行", "测试项", "详情"],
  children: [{ region: "runs" }, { region: "cases" }, { region: "detail" }],
};

function readTestLayout(): PersistedTestLayout | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(TEST_LAYOUT_KEY) || "null") as PersistedTestLayout | null;
    const sizes = saved?.splits?.[TEST_COLUMNS.id];
    if (!Array.isArray(sizes) || sizes.length !== TEST_COLUMNS.sizes.length || sizes.some(size => !Number.isFinite(size) || size <= 0)) return null;
    const total = sizes.reduce((sum, size) => sum + size, 0);
    return { splits: { [TEST_COLUMNS.id]: sizes.map(size => size / total) } };
  } catch { return null; }
}

function writeTestLayout(state: PersistedTestLayout): void {
  try {
    const sizes = state.splits[TEST_COLUMNS.id];
    if (sizes?.length === TEST_COLUMNS.sizes.length) window.localStorage.setItem(TEST_LAYOUT_KEY, JSON.stringify({ splits: { [TEST_COLUMNS.id]: sizes } }));
  } catch { /* Layout persistence is optional. */ }
}

const stateLabel: Record<TestCaseResult["state"], string> = { passed: "通过", failed: "失败", review: "待复核", untested: "未运行" };
function shortSha(sha: string | null) { return sha ? sha.slice(0, 10) : "无 Git commit"; }
function scopeTitle(scope: ReportScope, targetLabels: Map<string, string>, projectName: string) {
  if (scope.kind === "project") return `${projectName} · 全部`;
  if (scope.kind === "tests") return "指定测试 · " + scope.ids.length + " 项";
  if (scope.kind === "task") return `任务 · ${scope.id}`;
  if (scope.kind === "milestone") return `里程碑 · ${scope.id}`;
  return targetLabels.get(scope.id) || scope.id;
}
function StateBadge({ state, freshness }: { state: TestCaseResult["state"]; freshness?: TestCaseResult["freshness"] }) {
  const label = freshness === "stale" ? "已过期" : freshness === "never" ? "从未运行" : stateLabel[state];
  return <span className={`${styles.runState} ${styles[`runState_${state}`]}`}>{label}</span>;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
}

type TestWindowProps = { projectKey: string; projectId: string; projectName: string; environments: Array<Pick<SuperworkEnvironment, "id" | "name">>; externalEnvironments?: ProjectGraphExternalEnvironment[]; domains: SuperworkDomain[]; testRunsRevision: number; initialTarget?: TestRunScope; onClose: () => void };
export function TestWindow(props: TestWindowProps) {
  const { projectKey, projectId, projectName, environments, externalEnvironments = [], domains, testRunsRevision, initialTarget, onClose } = props;
  const [runs, setRuns] = useState<TestRunSummary[]>([]);
  const [currentStatus, setCurrentStatus] = useState<CurrentTestStatus | null>(null);
  const [activeReport, setActiveReport] = useState<TestRunReport | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedTestId, setSelectedTestId] = useState("");
  const [caseQuery, setCaseQuery] = useState("");
  const [caseFilter, setCaseFilter] = useState<"all" | "failed" | "review" | "untested" | "passed">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [detailRetryAttempt, setDetailRetryAttempt] = useState(0);
  const windowRef = useRef<HTMLElement>(null);
  const refresh = useCallback(async () => {
    try {
      const [response, statusResponse] = await Promise.all([
        fetch(`/api/test-runs?projectKey=${encodeURIComponent(projectKey)}&limit=50`, { cache: "no-store" }),
        fetch(`/api/test-runs/current?projectKey=${encodeURIComponent(projectKey)}`, { cache: "no-store" }),
      ]);
      const result = await response.json() as { runs?: TestRunSummary[]; error?: string };
      const status = await statusResponse.json() as CurrentTestStatus & { error?: string };
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      if (!statusResponse.ok) throw new Error(status.error || `HTTP ${statusResponse.status}`);
      setRuns(result.runs || []);
      setCurrentStatus(status);
      setError("");
      setRetryAttempt(0);
      setDetailRefreshKey(key => key + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); setRetryAttempt(attempt => attempt + 1); }
    finally { setLoading(false); }
  }, [projectKey]);
  const currentSelected = !selectedRunId || selectedRunId === "current";
  const activeRunId = currentSelected ? "" : runs.find(run => run.runId === selectedRunId)?.runId || "";
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh, testRunsRevision]);
  useEffect(() => {
    if (!error) return;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(retryAttempt, 5));
    const timer = window.setTimeout(() => void refresh(), delay);
    return () => window.clearTimeout(timer);
  }, [error, refresh, retryAttempt]);
  useEffect(() => {
    if (!activeRunId) return;
    const controller = new AbortController();
    const load = async () => {
      setDetailLoading(true);
      setDetailError("");
      try {
        const response = await fetch(`/api/test-runs/${encodeURIComponent(activeRunId)}?projectKey=${encodeURIComponent(projectKey)}`, { cache: "no-store", signal: controller.signal });
        const result = await response.json() as TestRunReport & { error?: string };
        if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
        setActiveReport(result);
        setDetailError("");
        setDetailRetryAttempt(0);
      } catch (reason) { if (!controller.signal.aborted) { setDetailError(reason instanceof Error ? reason.message : String(reason)); setDetailRetryAttempt(attempt => attempt + 1); } }
      finally { if (!controller.signal.aborted) setDetailLoading(false); }
    };
    void load();
    return () => controller.abort();
  }, [activeRunId, projectKey, detailRefreshKey]);

  useEffect(() => {
    if (!detailError || !activeRunId) return;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(detailRetryAttempt, 5));
    const timer = window.setTimeout(() => setDetailRefreshKey(key => key + 1), delay);
    return () => window.clearTimeout(timer);
  }, [activeRunId, detailError, detailRetryAttempt]);

  useEffect(() => {
    windowRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); };
  }, [onClose]);

  const activeRun = runs.find(run => run.runId === activeRunId) || null;
  const visibleReport = activeReport?.runId === activeRunId ? activeReport : null;
  const visibleCases = currentSelected ? currentStatus?.cases ?? EMPTY_TEST_CASES : visibleReport?.cases ?? EMPTY_TEST_CASES;
  const registrations = useMemo(() => new Map((currentStatus?.ownedTests ?? []).map(test => [test.id, test])), [currentStatus]);
  const owners = useMemo(() => new Map([...registrations].map(([id, test]) => [id, test.owner])), [registrations]);
  const sortedCases = useMemo(() => visibleCases.map(item => {
    const title = registrations.get(item.testId)?.title;
    return title ? { ...item, title } : item;
  }).sort((a, b) => {
    const order = { failed: 0, review: 1, untested: 2, passed: 3 };
    return order[testCaseState(a)] - order[testCaseState(b)] || a.title.localeCompare(b.title);
  }), [registrations, visibleCases]);
  const targetCases = useMemo(() => {
    if (!initialTarget || initialTarget.kind === "project") return sortedCases;
    return sortedCases.filter(item => {
      const owner = owners.get(item.testId);
      if (!owner) return item.targetIds.includes(initialTarget.id);
      if (initialTarget.kind === "domain") return "domainId" in owner ? owner.domainId === initialTarget.id : item.targetIds.includes(initialTarget.id);
      if (initialTarget.kind === "interface") return owner.kind === "interface" && owner.id === initialTarget.id;
      if ("externalEnvironmentId" in owner) return owner.externalEnvironmentId === initialTarget.id || item.targetIds.includes(initialTarget.id);
      return domains.some(domain => domain.id === owner.domainId && domain.environmentId === initialTarget.id);
    });
  }, [domains, initialTarget, owners, sortedCases]);
  const staleCount = targetCases.filter(c => c.freshness === "stale").length;
  const filteredCases = useMemo(() => {
    const query = caseQuery.trim().toLocaleLowerCase();
    return targetCases.filter(item => {
      if (caseFilter !== "all" && testCaseState(item) !== caseFilter) return false;
      if (!query) return true;
      return [item.title, item.file || "", item.testId, ...item.targetIds].join(" ").toLocaleLowerCase().includes(query);
    });
  }, [targetCases, caseFilter, caseQuery]);
  const targetLabels = useMemo(() => {
    const labels = new Map<string, string>();
    labels.set(projectId, projectName);
    for (const environment of environments) labels.set(environment.id, environment.name);
    for (const domain of domains) {
      labels.set(domain.id, domain.name);
      for (const item of domain.data) labels.set(item.id, item.title);
      for (const item of domain.features) labels.set(item.id, item.title);
      for (const item of domain.interfaces) labels.set(item.id, item.title);
    }
    return labels;
  }, [domains, environments, projectId, projectName]);
  const testTree = useMemo(() => buildTestTree(projectId, projectName, environments, domains, targetCases, owners, externalEnvironments), [domains, environments, externalEnvironments, owners, projectId, projectName, targetCases]);
  const visibleTestIds = useMemo(() => new Set(filteredCases.map(item => item.testId)), [filteredCases]);
  const coverageCounts = useMemo(() => testStatusCounts(projectId, environments, domains, targetCases), [domains, environments, projectId, targetCases]);
  const currentCoverageCounts = useMemo(() => testStatusCounts(projectId, environments, domains, currentStatus?.cases ?? EMPTY_TEST_CASES), [currentStatus, domains, environments, projectId]);
  const activeCase = filteredCases.find(item => item.testId === selectedTestId) || filteredCases[0] || null;
  const summaries = coverageCounts;
  const currentState = currentCoverageCounts.failed ? "failed" : currentCoverageCounts.untested || !currentStatus?.cases.length ? "untested" : currentCoverageCounts.review ? "review" : "passed";

  const renderNode = (node: TestTreeNode) => {
    const counts = testTreeNodeCounts(node, targetCases);
    const rows = node.cases.filter(item => visibleTestIds.has(item.testId));
    if (!counts.failed && !counts.review && !counts.untested && !counts.passed) return null;
    return <details key={node.id} className="source-tree-directory" open={node.kind !== "interface" && node.kind !== "feature"}>
      <summary className={styles.treeSummary}>
        <span className="source-tree-directory__name">{node.title}</span>
        <span className={styles.treeCounts}>
          {counts.passed ? <small className={styles.treePassed}>通过 {counts.passed}</small> : null}
          {counts.failed ? <small className={styles.treeFailed}>失败 {counts.failed}</small> : null}
          {counts.review ? <small className={styles.treeUntested}>待复核 {counts.review}</small> : null}
          {counts.untested ? <small className={styles.treeUntested}>未运行 {counts.untested}</small> : null}
        </span>
      </summary>
      <div className={`source-tree-children ${styles.treeChildren}`}>
        {node.children.map(renderNode)}
        {rows.map(item => <button key={item.testId} type="button" className={`${styles.caseItem} ${activeCase?.testId === item.testId ? styles.caseSelected : ""}`} onClick={() => setSelectedTestId(item.testId)} aria-current={activeCase?.testId === item.testId ? "true" : undefined}>
          <span className={styles.caseTitle}>{item.title}</span><small className={styles.caseDuration}>{item.durationMs == null ? "" : `${Math.round(item.durationMs)} ms`}</small><StateBadge state={testCaseState(item)} freshness={item.freshness} />
        </button>)}

      </div>
    </details>;
  };

  return <div className={styles.backdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={windowRef} className={styles.window} role="dialog" aria-modal="true" aria-labelledby="project-test-title" tabIndex={-1}>
        <header className={styles.header}>
          <div className={styles.headerTitle}><h2 id="project-test-title">项目测试{initialTarget ? ` · ${scopeTitle(initialTarget, targetLabels, projectName)}` : ""}</h2><span className={styles.project}>{projectName}</span></div>
          <div className={styles.headerActions}>
            {currentSelected && currentStatus ? <div className={styles.headerRun}><StateBadge state={currentStatus.state} /><small>测试项</small><small>{currentStatus.sourceRevision.slice(0, 10)}</small></div>
              : activeRun ? <div className={styles.headerRun}><StateBadge state={activeRun.state} /><small>{scopeTitle(activeRun.scope, targetLabels, projectName)}</small><small>{shortSha(activeRun.commit)}</small></div> : null}
            <button type="button" className={styles.close} onClick={onClose} aria-label="关闭测试" title="关闭">×</button>
          </div>
        </header>
        <section className={styles.summary} aria-label="测试结果">
          <div className={styles.summaryCounts}>
            <span>测试项</span><span className={styles.summaryPassed}>通过 <strong>{summaries?.passed || 0}</strong></span>
            <span className={styles.summaryFailed}>失败 <strong>{summaries?.failed || 0}</strong></span>
            <span className={styles.summaryUntested}>待复核 <strong>{summaries.review}</strong></span>
            <span className={styles.summaryUntested}>未运行 <strong>{summaries.untested - staleCount}</strong></span>
            {staleCount > 0 && <span className={styles.summaryUntested}>已过期 <strong>{staleCount}</strong></span>}
          </div>
          {currentSelected && currentStatus ? <time>源码核对于 {formatTime(currentStatus.observedAt)}</time> : activeRun ? <time>{formatTime(activeRun.startedAt)}</time> : null}
        </section>
        <WorkspaceSplitProvider definitions={TEST_COLUMNS} readPersistedLayout={readTestLayout} writePersistedLayout={writeTestLayout}>
          <WorkspaceSplit id={TEST_COLUMNS.id} className={styles.content} style={{ "--domain-accent": "#8290a0" } as CSSProperties}>
            <nav className={styles.runList} aria-label="运行">
              <header className={styles.panelHeader}><h3>运行</h3><span aria-live="polite">{loading ? "读取中…" : ""}</span></header>
              <button type="button" className={`${styles.runItem} ${currentSelected ? styles.runItemSelected : ""}`} onClick={() => { setCaseQuery(""); setSelectedRunId("current"); setSelectedTestId(""); }}>
                <span className={styles.runItemTop}><StateBadge state={currentState} /><small>当前</small></span><span className={styles.runScope}>当前测试项</span><strong>{currentStatus?.summary.total ?? 0} 项</strong><time>{currentStatus ? formatTime(currentStatus.observedAt) : loading ? "读取中…" : "不可用"}</time>
              </button>
              {!loading && !runs.length ? <p className={styles.empty}>{error ? `读取失败：${error}` : "暂无历史运行"}</p> : null}
              {runs.map(run => <button key={run.runId} type="button" className={`${styles.runItem} ${activeRun?.runId === run.runId ? styles.runItemSelected : ""}`} onClick={() => { setCaseQuery(""); setSelectedRunId(run.runId); setSelectedTestId(""); }}>
                <span className={styles.runItemTop}><StateBadge state={run.state} /><small>{shortSha(run.commit)}</small></span><span className={styles.runScope} title={scopeTitle(run.scope, targetLabels, projectName)}>{scopeTitle(run.scope, targetLabels, projectName)}</span><strong>{run.caseCount} 项</strong><time>{formatTime(run.startedAt)}</time>
              </button>)}
              {error && runs.length ? <p className={styles.inlineError}>{error} · 正在自动重试</p> : null}
            </nav>
            <section className={styles.caseList} aria-label="测试项">
              <header className={styles.panelHeader}><h3>测试项</h3><span>{filteredCases.length}{filteredCases.length !== targetCases.length ? ` / ${targetCases.length}` : ""}</span></header>
              <div className={styles.caseFilters}>
                <input aria-label="搜索测试项" value={caseQuery} onChange={event => setCaseQuery(event.target.value)} placeholder="搜索" />
                <select aria-label="筛选测试状态" value={caseFilter} onChange={event => setCaseFilter(event.target.value as typeof caseFilter)}>
                  <option value="all">全部</option><option value="failed">失败</option><option value="review">待复核</option><option value="untested">未运行</option><option value="passed">通过</option>
                </select>
              </div>
              {renderNode(testTree)}
              {(currentSelected ? Boolean(currentStatus) : Boolean(visibleReport)) && filteredCases.length === 0 ? <p className={styles.caseListEmpty}>{targetCases.length ? "无匹配项" : "无测试项"}</p> : null}
              {!currentSelected && !visibleReport && activeRun && detailLoading ? <p className={styles.caseListEmpty}>读取中…</p> : null}
            </section>
            <main className={styles.detail} aria-label="测试详情">
              {activeCase ? <>
                <header className={styles.detailHeader}><div><span className={styles.detailEyebrow}>{activeCase.file || "原生套件"} · {activeCase.testId}</span><h3>{activeCase.title}</h3></div><StateBadge state={testCaseState(activeCase)} freshness={activeCase.freshness} /></header>
                <div className={styles.detailBody}>
              {detailError ? <p className={styles.detailRefreshError}>{detailError} · 正在自动重试</p> : null}
                  <section className={styles.detailSection}><h4>关联目标</h4>{activeCase.targetIds.length ? <div className={styles.targetList}>{activeCase.targetIds.map(id => <code key={id}>{targetLabels.get(id) || id}</code>)}</div> : <p className={styles.muted}>未关联目标</p>}</section>
                  <section className={styles.detailSection}><h4>预期结果</h4><pre className={styles.expectation}>{activeCase.expectedOutput}</pre></section>
                  <section className={styles.detailSection}><h4>实际结果</h4><pre className={styles.actualOutput}>{activeCase.actualOutput}</pre></section>
                  {activeCase.requiresReview ? <section className={styles.reviewBox}><h4>复核 · {activeCase.review.state === "pending" ? "待复核" : activeCase.review.state === "accepted" ? "已接受" : "已拒绝"}</h4>{activeCase.review.rationale ? <p>{activeCase.review.rationale}</p> : null}{activeCase.review.evidence ? <pre>{activeCase.review.evidence}</pre> : null}</section> : null}
                  <section className={styles.detailSection}><h4>诊断与输出</h4><div className={styles.rawEvents}>{activeCase.events.filter(event => event.type !== "test:result").length ? activeCase.events.filter(event => event.type !== "test:result").map((event, index) => <article key={`${event.type}-${index}`}><span>{event.type}</span>{event.message ? <pre>{event.message}</pre> : null}{event.error ? <pre>{JSON.stringify(event.error, null, 2)}</pre> : null}</article>) : <article><span>运行证据</span><pre>{activeCase.actualOutput}</pre></article>}</div></section>
                </div>
              </> : <div className={styles.detailEmpty}><strong>{currentSelected ? currentStatus ? targetCases.length ? "无匹配项" : "当前没有测试结果" : "读取中…" : activeRun && detailLoading ? "读取中…" : activeRun ? detailError || (visibleReport && targetCases.length ? "无匹配项" : "无测试项") : "选择当前状态或历史运行"}</strong>{activeRun && detailError ? <small>正在自动重试</small> : null}</div>}
            </main>
          </WorkspaceSplit>
        </WorkspaceSplitProvider>
      <div className={styles.resizeHandle} aria-hidden="true" />
    </section>
  </div>;
}
