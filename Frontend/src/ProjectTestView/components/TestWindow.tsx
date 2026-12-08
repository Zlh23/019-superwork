"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { WorkspaceSplit, WorkspaceSplitProvider, type SplitDefinition } from "../../shared/workspaceSplit";
import type { SuperworkDomain, SuperworkEnvironment } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import type { CurrentTestStatus, TestCaseResult, TestRunReport, TestRunScope, TestRunSummary } from "../../../../Backend/src/ProjectValidation/testRunContract";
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

const stateLabel: Record<TestCaseResult["state"], string> = { passed: "通过", failed: "失败", untested: "未测" };
function shortSha(sha: string | null) { return sha ? sha.slice(0, 10) : "无 Git commit"; }
function scopeTitle(scope: TestRunScope, targetLabels: Map<string, string>, projectName: string) {
  return scope.kind === "project" ? `${projectName} · 全部` : targetLabels.get(scope.id) || scope.id;
}
function StateBadge({ state }: { state: TestCaseResult["state"] }) {
  const label = stateLabel[state];
  return <span className={`${styles.runState} ${styles[`runState_${state}`]}`}>{label}</span>;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
}

type TestWindowProps = { projectKey: string; projectId: string; projectName: string; environments: Array<Pick<SuperworkEnvironment, "id" | "name">>; domains: SuperworkDomain[]; testRunsRevision: number; initialTarget?: TestRunScope; onClose: () => void };
export function TestWindow(props: TestWindowProps) {
  const { projectKey, projectId, projectName, environments, domains, testRunsRevision, initialTarget, onClose } = props;
  const [runs, setRuns] = useState<TestRunSummary[]>([]);
  const [currentStatus, setCurrentStatus] = useState<CurrentTestStatus | null>(null);
  const [activeReport, setActiveReport] = useState<TestRunReport | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedTestId, setSelectedTestId] = useState("");
  const [caseQuery, setCaseQuery] = useState("");
  const [caseFilter, setCaseFilter] = useState<"all" | "failed" | "untested" | "passed">("all");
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
  const sortedCases = useMemo(() => [...visibleCases].sort((a, b) => {
    const order = { failed: 0, untested: 1, passed: 2 };
    return order[testCaseState(a)] - order[testCaseState(b)] || a.title.localeCompare(b.title);
  }), [visibleCases]);
  const targetCases = useMemo(() => initialTarget && initialTarget.kind !== "project"
    ? sortedCases.filter(item => item.targetIds.includes(initialTarget.id))
    : sortedCases, [initialTarget, sortedCases]);
  const manualEntries = useMemo(() => {
    const entries = currentStatus?.manualEntries ?? [];
    if (!initialTarget || initialTarget.kind === "project") return entries;
    const ids = new Set([initialTarget.id]);
    if (initialTarget.kind === "environment" || initialTarget.kind === "domain") {
      const scopedDomains = domains.filter(domain => initialTarget.kind === "domain"
        ? domain.id === initialTarget.id
        : domain.environmentId === initialTarget.id);
      for (const domain of scopedDomains) {
        ids.add(domain.id);
        for (const contract of domain.interfaces) ids.add(contract.id);
      }
    }
    return entries.filter(entry => entry.targets.some(target => ids.has(target.id)));
  }, [currentStatus, domains, initialTarget]);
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
  const testTree = useMemo(() => buildTestTree(projectId, projectName, environments, domains, targetCases), [domains, environments, projectId, projectName, targetCases]);
  const visibleTestIds = useMemo(() => new Set(filteredCases.map(item => item.testId)), [filteredCases]);
  const coverageCounts = useMemo(() => testStatusCounts(projectId, environments, domains, targetCases), [domains, environments, projectId, targetCases]);
  const currentCoverageCounts = useMemo(() => testStatusCounts(projectId, environments, domains, currentStatus?.cases ?? EMPTY_TEST_CASES), [currentStatus, domains, environments, projectId]);
  const activeCase = filteredCases.find(item => item.testId === selectedTestId) || filteredCases[0] || null;
  const summaries = coverageCounts;
  const currentState = currentCoverageCounts.failed ? "failed" : currentCoverageCounts.untested || !currentStatus?.cases.length ? "untested" : "passed";

  const renderNode = (node: TestTreeNode) => {
    const counts = testTreeNodeCounts(node, targetCases);
    const rows = node.cases.filter(item => visibleTestIds.has(item.testId));
    const directlyCovered = node.coverageIds.some(id => targetCases.some(item => item.targetIds.includes(id)));
    return <details key={node.id} className="source-tree-directory" open={node.kind !== "interface"}>
      <summary className={styles.treeSummary}>
        <span className="source-tree-directory__name">{node.title}</span>
        <span className={styles.treeCounts}>
          {counts.passed ? <small className={styles.treePassed}>通过 {counts.passed}</small> : null}
          {counts.failed ? <small className={styles.treeFailed}>失败 {counts.failed}</small> : null}
          {counts.untested ? <small className={styles.treeUntested}>未测 {counts.untested}</small> : null}
        </span>
      </summary>
      <div className={`source-tree-children ${styles.treeChildren}`}>
        {node.children.map(renderNode)}
        {rows.map(item => <button key={item.testId} type="button" className={`${styles.caseItem} ${activeCase?.testId === item.testId ? styles.caseSelected : ""}`} onClick={() => setSelectedTestId(item.testId)} aria-current={activeCase?.testId === item.testId ? "true" : undefined}>
          <span className={styles.caseTitle}>{item.title}</span><small className={styles.caseDuration}>{item.durationMs == null ? "" : `${Math.round(item.durationMs)} ms`}</small><StateBadge state={testCaseState(item)} />
        </button>)}
        {!directlyCovered ? <div className={styles.treeCoverageEmpty}><span>无直接测试</span><StateBadge state="untested" /></div> : null}
      </div>
    </details>;
  };

  return <div className={styles.backdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={windowRef} className={styles.window} role="dialog" aria-modal="true" aria-labelledby="project-test-title" tabIndex={-1}>
        <header className={styles.header}>
          <div className={styles.headerTitle}><h2 id="project-test-title">项目测试{initialTarget ? ` · ${scopeTitle(initialTarget, targetLabels, projectName)}` : ""}</h2><span className={styles.project}>{projectName}</span></div>
          <div className={styles.headerActions}>
            {currentSelected && currentStatus ? <div className={styles.headerRun}><StateBadge state={currentStatus.state} /><small>当前状态</small><small>{currentStatus.sourceRevision.slice(0, 10)}</small></div>
              : activeRun ? <div className={styles.headerRun}><StateBadge state={activeRun.state} /><small>{scopeTitle(activeRun.scope, targetLabels, projectName)}</small><small>{shortSha(activeRun.commit)}</small></div> : null}
            <button type="button" className={styles.close} onClick={onClose} aria-label="关闭测试" title="关闭">×</button>
          </div>
        </header>
        <section className={styles.summary} aria-label="测试结果">
          <div className={styles.summaryCounts}>
            <span className={styles.summaryPassed}>通过 <strong>{summaries?.passed || 0}</strong></span>
            <span className={styles.summaryFailed}>失败 <strong>{summaries?.failed || 0}</strong></span>
            <span className={styles.summaryUntested}>未测 <strong>{summaries?.untested || 0}</strong></span>
          </div>
          {currentSelected && currentStatus ? <time>源码核对于 {formatTime(currentStatus.observedAt)}</time> : activeRun ? <time>{formatTime(activeRun.startedAt)}</time> : null}
        </section>
        <WorkspaceSplitProvider definitions={TEST_COLUMNS} readPersistedLayout={readTestLayout} writePersistedLayout={writeTestLayout}>
          <WorkspaceSplit id={TEST_COLUMNS.id} className={styles.content} style={{ "--domain-accent": "#8290a0" } as CSSProperties}>
            <nav className={styles.runList} aria-label="运行">
              <header className={styles.panelHeader}><h3>运行</h3><span aria-live="polite">{loading ? "读取中…" : ""}</span></header>
              <button type="button" className={`${styles.runItem} ${currentSelected ? styles.runItemSelected : ""}`} onClick={() => { setSelectedRunId("current"); setSelectedTestId(""); }}>
                <span className={styles.runItemTop}><StateBadge state={currentState} /><small>当前</small></span><span className={styles.runScope}>当前测试状态</span><strong>{currentStatus?.summary.total ?? 0} 项</strong><time>{currentStatus ? formatTime(currentStatus.observedAt) : loading ? "读取中…" : "不可用"}</time>
              </button>
              {!loading && !runs.length ? <p className={styles.empty}>{error ? `读取失败：${error}` : "暂无历史运行"}</p> : null}
              {runs.map(run => <button key={run.runId} type="button" className={`${styles.runItem} ${activeRun?.runId === run.runId ? styles.runItemSelected : ""}`} onClick={() => { setSelectedRunId(run.runId); setSelectedTestId(""); }}>
                <span className={styles.runItemTop}><StateBadge state={run.state} /><small>{shortSha(run.commit)}</small></span><span className={styles.runScope} title={scopeTitle(run.scope, targetLabels, projectName)}>{scopeTitle(run.scope, targetLabels, projectName)}</span><strong>{run.caseCount} 项</strong><time>{formatTime(run.startedAt)}</time>
              </button>)}
              {error && runs.length ? <p className={styles.inlineError}>{error} · 正在自动重试</p> : null}
            </nav>
            <section className={styles.caseList} aria-label="测试项">
              <header className={styles.panelHeader}><h3>测试项</h3><span>{filteredCases.length}{filteredCases.length !== targetCases.length ? ` / ${targetCases.length}` : ""}</span></header>
              <div className={styles.caseFilters}>
                <input aria-label="搜索测试项" value={caseQuery} onChange={event => setCaseQuery(event.target.value)} placeholder="搜索" />
                <select aria-label="筛选测试状态" value={caseFilter} onChange={event => setCaseFilter(event.target.value as typeof caseFilter)}>
                  <option value="all">全部</option><option value="failed">失败</option><option value="untested">未测</option><option value="passed">通过</option>
                </select>
              </div>
              {renderNode(testTree)}
              {currentSelected && manualEntries.length ? <section className={styles.detailSection} aria-label="人工测试目录">
                <h4>人工测试（独立于自动运行）</h4>
                {manualEntries.map(entry => <article key={entry.id} className={styles.caseItem}>
                  <strong className={styles.caseTitle}>{entry.title}</strong>
                  <div className={styles.targetList}>{entry.targets.map(target => <code key={`${target.kind}:${target.id}`}>{targetLabels.get(target.id) || target.id}</code>)}</div>
                  <p>{entry.verification}</p>
                  <small>预期：{entry.expectedOutput}</small>
                </article>)}
              </section> : null}
              {(currentSelected ? Boolean(currentStatus) : Boolean(visibleReport)) && filteredCases.length === 0 ? <p className={styles.caseListEmpty}>{targetCases.length ? "无匹配项" : "无测试项"}</p> : null}
              {!currentSelected && !visibleReport && activeRun && detailLoading ? <p className={styles.caseListEmpty}>读取中…</p> : null}
            </section>
            <main className={styles.detail} aria-label="测试详情">
              {activeCase ? <>
                <header className={styles.detailHeader}><div><span className={styles.detailEyebrow}>{activeCase.file || "未知文件"} · {activeCase.testId}</span><h3>{activeCase.title}</h3></div><StateBadge state={testCaseState(activeCase)} /></header>
                <div className={styles.detailBody}>
              {detailError ? <p className={styles.detailRefreshError}>{detailError} · 正在自动重试</p> : null}
                  <section className={styles.detailSection}><h4>关联目标</h4>{activeCase.targetIds.length ? <div className={styles.targetList}>{activeCase.targetIds.map(id => <code key={id}>{targetLabels.get(id) || id}</code>)}</div> : <p className={styles.muted}>未关联目标</p>}</section>
                  <section className={styles.detailSection}><h4>预期结果</h4><pre className={styles.expectation}>{activeCase.expectedOutput}</pre></section>
                  <section className={styles.detailSection}><h4>实际结果</h4><pre className={styles.actualOutput}>{activeCase.actualOutput}</pre></section>
                  {activeCase.requiresReview ? <section className={styles.reviewBox}><h4>语义审查 · {activeCase.review.state === "pending" ? "待审查" : activeCase.review.state}</h4>{activeCase.review.rationale ? <p>{activeCase.review.rationale}</p> : null}{activeCase.review.evidence ? <pre>{activeCase.review.evidence}</pre> : null}</section> : null}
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
