"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { lazy, Suspense } from "react";
import { WorkspaceSplit, WorkspaceSplitProvider, type SplitDefinition } from "@/shared/workspaceSplit";
import type { SuperworkDomain, SuperworkEnvironment } from "@/ProjectData/localWorkspaceContract";
import { testStatusCounts, type TestStatusCounts } from "@/ProjectValidation/testPresentation";
import type { LaunchPlan, ProjectRoadmapTask, RoadmapDocument, RoadmapTask } from "@/ProjectData/roadmapContract";

const TestWindow = lazy(() => import("@/ProjectValidation/components/TestWindow").then(module => ({ default: module.TestWindow })));

type RoadmapResponse = { document: RoadmapDocument; error?: string };
type GitHubVersion = { tag: string; commit: string; url: string; summary: string };
type VersionListResponse = { repository: string; versions: GitHubVersion[]; error?: string };
type VersionPlanResponse = { tag: string; commit: string; url: string; launchPlan: LaunchPlan | null; hasSnapshot: boolean; hasLaunchPlan: boolean; error?: string };
type PersistedPlanLayout = { splits: Record<string, number[]> };

const PLAN_LAYOUT_KEY = "superwork:plan-window-layout:v1";
const PLAN_WINDOW_SIZE_KEY = "superwork:plan-window-size:v1";
const PLAN_COLUMNS: SplitDefinition = {
  id: "plan-window-columns",
  axis: "horizontal",
  sizes: [0.17, 0.415, 0.415],
  minSizes: [150, 260, 260],
  cascade: true,
  labels: ["版本选择", "Roadmap", "Launch Plan"],
  children: [{ region: "launch-versions" }, { region: "roadmap" }, { region: "launch-plan" }],
};

function readPlanLayout(): PersistedPlanLayout | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PLAN_LAYOUT_KEY) || "null") as PersistedPlanLayout | null;
    const sizes = parsed?.splits?.[PLAN_COLUMNS.id];
    if (!Array.isArray(sizes) || sizes.length !== PLAN_COLUMNS.sizes.length || sizes.some(value => !Number.isFinite(value) || value <= 0)) return null;
    const total = sizes.reduce((sum, value) => sum + value, 0);
    return { splits: { [PLAN_COLUMNS.id]: sizes.map(value => value / total) } };
  } catch {
    return null;
  }
}

function writePlanLayout(state: PersistedPlanLayout): void {
  try {
    const sizes = state.splits[PLAN_COLUMNS.id];
    if (sizes?.length === PLAN_COLUMNS.sizes.length) window.localStorage.setItem(PLAN_LAYOUT_KEY, JSON.stringify({ splits: { [PLAN_COLUMNS.id]: sizes } }));
  } catch { /* Local layout persistence is optional. */ }
}

function RoadmapRecord({ roadmap }: { roadmap: RoadmapDocument["roadmap"] }) {
  const groups: Array<{ status: ProjectRoadmapTask["status"]; title: string }> = [
    { status: "in_progress", title: "进行中" },
    { status: "planned", title: "计划中" },
    { status: "completed", title: "已完成" },
  ];
  return <div className="project-plan-record">
    {roadmap.purpose ? <article className="project-plan-record__section project-plan-record__section--mission">
      <h3>项目定位</h3><p>{roadmap.purpose}</p>
    </article> : null}
    <section className="project-plan-roadmap-tasks" aria-label="项目任务">
      <header className="project-plan-roadmap-tasks__header"><h3>项目任务</h3><span>{roadmap.tasks.length} 项</span></header>
      {groups.map(group => {
        const tasks = roadmap.tasks.filter(task => task.status === group.status);
        if (!tasks.length) return null;
        return <section key={group.status} className={`project-plan-roadmap-tasks__group is-${group.status}`}>
          <h4>{group.title}<small>{tasks.length}</small></h4>
          <div>{tasks.map(task => <details key={task.id} className="project-plan-roadmap-task" open>
            <summary><span>{task.title}</span><small>{group.title}</small></summary>
            {task.details ? <p>{task.details}</p> : null}
          </details>)}</div>
        </section>;
      })}
    </section>
  </div>;
}

function versionOverview(summary: string): string {
  const characters = Array.from(summary.trim());
  if (!characters.length) return "";
  return characters.length <= 12 ? characters.join("") : `${characters.slice(0, 11).join("")}…`;
}

function TaskList({ items }: { items: RoadmapTask[] }) {
  return <ul className="project-plan-task-list">{items.map((item, index) => <li key={`${index}:${item.text}`} className={item.completed ? "is-complete" : undefined}>
    <span aria-label={item.completed ? "已完成" : "未完成"}>{item.completed ? "✓" : "○"}</span><p>{item.text}</p>
  </li>)}</ul>;
}

function LaunchPlanView({ plan }: { plan: LaunchPlan }) {
  const groups = [
    { title: "功能更新", items: plan.featureUpdates },
    { title: "前序版本遗留修复", items: plan.debugAndFixes },
    { title: "执行步骤", items: plan.steps },
  ];
  return <div className="project-plan-launch">
    {plan.summary || plan.overview ? <article className="project-plan-launch__overview">
      {plan.summary ? <h3>{plan.summary}</h3> : null}
      {plan.overview ? <p>{plan.overview}</p> : null}
    </article> : null}
    {groups.map(group => {
      const complete = group.items.filter(item => item.completed).length;
      return <details key={group.title} className="project-plan-launch__section" open>
        <summary><span>{group.title}</span><small>{complete}/{group.items.length} 完成</small></summary>
        <div className="project-plan-launch__content">{group.items.length ? <TaskList items={group.items}/> : <p className="project-plan-launch__empty">暂无事项。</p>}</div>
      </details>;
    })}
    {plan.verification.length ? <details className="project-plan-launch__section" open>
      <summary><span>验证证据</span><small>{plan.verification.length} 项</small></summary>
      <div className="project-plan-launch__content"><ul>{plan.verification.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul></div>
    </details> : null}
  </div>;
}

export function RoadmapWindow({ projectKey, projectId, projectName, environments, domains, roadmapRevision, testRunsRevision, onClose }: { projectKey: string; projectId: string; projectName: string; environments: Array<Pick<SuperworkEnvironment, "id" | "name">>; domains: SuperworkDomain[]; roadmapRevision: number; testRunsRevision: number; onClose: () => void }) {
  const [roadmap, setRoadmap] = useState<RoadmapResponse | null>(null);
  const [versions, setVersions] = useState<GitHubVersion[]>([]);
  const [repository, setRepository] = useState("");
  const [versionsError, setVersionsError] = useState("");
  const [versionPlan, setVersionPlan] = useState<VersionPlanResponse | null>(null);
  const [selected, setSelected] = useState("current");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [versionRefreshRevision, setVersionRefreshRevision] = useState(0);
  const [roadmapRetryRevision, setRoadmapRetryRevision] = useState(0);
  const [versionRetryRevision, setVersionRetryRevision] = useState(0);
  const [testRetryRevision, setTestRetryRevision] = useState(0);
  const [roadmapRetryAttempt, setRoadmapRetryAttempt] = useState(0);
  const [versionRetryAttempt, setVersionRetryAttempt] = useState(0);
  const [testRetryAttempt, setTestRetryAttempt] = useState(0);
  const [isTestOpen, setIsTestOpen] = useState(false);
  const [testCounts, setTestCounts] = useState<TestStatusCounts | null>(null);
  const [windowSize, setWindowSize] = useState<{ width: number; height: number } | null>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const restoreFrame = window.requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(window.localStorage.getItem(PLAN_WINDOW_SIZE_KEY) || "null") as { width?: number; height?: number } | null;
        if (saved && Number.isFinite(saved.width) && Number.isFinite(saved.height) && (saved.width || 0) >= 640 && (saved.height || 0) >= 360) {
          setWindowSize({ width: saved.width!, height: saved.height! });
        }
      } catch { /* A saved window size is optional. */ }
    });

    const persistSize = () => {
      window.requestAnimationFrame(() => {
        const rect = panelRef.current?.getBoundingClientRect();
        if (!rect || rect.width < 640 || rect.height < 360) return;
        try { window.localStorage.setItem(PLAN_WINDOW_SIZE_KEY, JSON.stringify({ width: Math.round(rect.width), height: Math.round(rect.height) })); }
        catch { /* A saved window size is optional. */ }
      });
    };
    window.addEventListener("pointerup", persistSize);
    window.addEventListener("mouseup", persistSize);
    return () => {
      window.cancelAnimationFrame(restoreFrame);
      window.removeEventListener("pointerup", persistSize);
      window.removeEventListener("mouseup", persistSize);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as RoadmapResponse;
        if (!response.ok) throw new Error(body.error || "读取 Roadmap 失败");
        setRoadmap(body);
        setError("");
        setRoadmapRetryAttempt(0);
      })
      .catch(caught => { if (!controller.signal.aborted) { setError(caught instanceof Error ? caught.message : "读取 Roadmap 失败"); setRoadmapRetryAttempt(attempt => attempt + 1); } })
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
        const response = await fetch(`/api/test-runs?${new URLSearchParams({ projectKey, limit: "1" })}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json() as { runs?: Array<{ runId: string }>; error?: string };
        if (!response.ok) throw new Error(body.error || "读取测试结果失败");
        if (current) setTestRetryAttempt(0);
        const latest = body.runs?.[0];
        if (!latest) {
          if (current) setTestCounts(testStatusCounts(projectId, environments, domains, []));
          return;
        }
        const detailResponse = await fetch(`/api/test-runs/${encodeURIComponent(latest.runId)}?${new URLSearchParams({ projectKey })}`, { cache: "no-store", signal: controller.signal });
        const detail = await detailResponse.json() as { cases?: import("@/ProjectValidation/testRunContract").TestCaseResult[]; error?: string };
        if (!detailResponse.ok) throw new Error(detail.error || "读取测试结果失败");
        if (current) setTestCounts(testStatusCounts(projectId, environments, domains, detail.cases || []));
      } catch {
        if (current && !controller.signal.aborted) { setTestCounts(null); setTestRetryAttempt(attempt => attempt + 1); }
      }
    };
    void loadTestCounts();
    return () => { current = false; controller.abort(); };
  }, [domains, environments, projectId, projectKey, testRetryRevision, testRunsRevision]);

  useEffect(() => {
    if (!testRetryAttempt) return;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(testRetryAttempt, 5));
    const timer = window.setTimeout(() => setTestRetryRevision(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [testRetryAttempt]);

  useEffect(() => {
    const timer = window.setInterval(() => setVersionRefreshRevision(value => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, versions: "1", refresh: versionRefreshRevision ? "1" : "0" })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as VersionListResponse;
        if (!response.ok) throw new Error(body.error || "读取 GitHub Tags 失败");
        setVersions(body.versions);
        setRepository(body.repository);
        setVersionsError("");
        setVersionRetryAttempt(0);
      })
      .catch(caught => { if (!controller.signal.aborted) { setVersionsError(caught instanceof Error ? caught.message : "读取 GitHub Tags 失败"); setVersionRetryAttempt(attempt => attempt + 1); } })
      .finally(() => { if (!controller.signal.aborted) setVersionsLoading(false); });
    return () => controller.abort();
  }, [projectKey, versionRefreshRevision, versionRetryRevision]);

  useEffect(() => {
    if (!versionsError) return;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(versionRetryAttempt, 5));
    const timer = window.setTimeout(() => setVersionRetryRevision(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [versionRetryAttempt, versionsError]);

  useEffect(() => {
    if (!selected.startsWith("tag:")) return;
    const tag = selected.slice(4);
    const controller = new AbortController();
    void fetch(`/api/roadmap?${new URLSearchParams({ projectKey, tag })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as VersionPlanResponse;
        if (!response.ok) throw new Error(body.error || `读取 ${tag} 的 Launch Plan 失败`);
        setVersionPlan(body);
      })
      .catch(caught => { if (!controller.signal.aborted) setVersionPlan({ tag, commit: "", url: "", launchPlan: null, hasSnapshot: false, hasLaunchPlan: false, error: caught instanceof Error ? caught.message : "读取 Launch Plan 失败" }); });
    return () => controller.abort();
  }, [projectKey, selected]);

  useEffect(() => {
    panelRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !isTestOpen) onClose(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTestOpen, onClose]);

  const roadmapContent = roadmap?.document.roadmap;
  const launchPlans = roadmap?.document.launchPlans ?? {};
  const gitHubTags = useMemo(() => new Set(versions.map(version => version.tag)), [versions]);
  const plannedPlans = Object.entries(launchPlans).filter(([key]) => key !== "current" && !gitHubTags.has(key));
  const selectedPlannedPlan = selected.startsWith("planned:") ? launchPlans[selected.slice(8)] : null;
  const currentPlan = launchPlans.current;
  const selectedTag = selected.startsWith("tag:") ? selected.slice(4) : "";
  const selectedVersion = versions.find(version => version.tag === selectedTag);
  const activeVersionPlan = versionPlan?.tag === selectedTag ? versionPlan : null;
  const launchPlanToShow = selected === "current" ? currentPlan : selectedPlannedPlan || (selectedTag ? activeVersionPlan?.launchPlan : null);
  const hasCurrentPlanContent = Boolean(currentPlan && (currentPlan.overview || currentPlan.featureUpdates.length || currentPlan.debugAndFixes.length || currentPlan.steps.length || currentPlan.verification.length));
  const selectedTitle = selected === "current" ? "当前" : selectedPlannedPlan ? selected.slice(8) : selectedTag;
  return <div className="project-plan-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panelRef} className="project-plan-window" style={windowSize || undefined} role="dialog" aria-modal="true" aria-labelledby="project-plan-title" tabIndex={-1}>
      <header className="project-plan-window__header">
        <h2 id="project-plan-title">Roadmap · Launch Plan</h2>
        <span className="project-plan-window__project">{projectKey}</span>
        <div className="project-plan-window__actions">
          <button type="button" onClick={onClose} aria-label="关闭 Roadmap 窗口" title="关闭">×</button>
        </div>
      </header>
      <WorkspaceSplitProvider definitions={PLAN_COLUMNS} readPersistedLayout={readPlanLayout} writePersistedLayout={writePlanLayout}>
        <WorkspaceSplit id={PLAN_COLUMNS.id} className="project-plan-browser" style={{ "--domain-accent": "#7598b8" } as CSSProperties}>
          <aside className="project-plan-roadmap" aria-label="Launch Plan 版本选择">
            <header className="project-plan-roadmap__header"><h3>版本</h3>{repository ? <span title={repository}>{repository}</span> : null}</header>
            <div className="project-plan-roadmap__list">
              <section className="project-plan-roadmap__group">
                <h4>当前工作区</h4>
                <button type="button" className={`project-plan-roadmap__item${selected === "current" ? " is-selected" : ""}`} onClick={() => setSelected("current")}>
                  <span>当前</span><small>编辑中</small>
                </button>
              </section>
              {plannedPlans.length ? <section className="project-plan-roadmap__group">
                <h4>待发布</h4>
                {plannedPlans.map(([key]) => <button type="button" key={key} className={`project-plan-roadmap__item${selected === `planned:${key}` ? " is-selected" : ""}`} onClick={() => setSelected(`planned:${key}`)}>
                  <span>{key}</span><small>待发布</small>
                </button>)}
              </section> : null}
              <section className="project-plan-roadmap__group project-plan-roadmap__group--github">
                <h4>GitHub Tags</h4>
              {versionsLoading ? <p className="project-plan-roadmap__empty">正在读取 Tags…</p>
                  : versionsError ? <p className="project-plan-roadmap__error" title={versionsError}>无法读取 GitHub Tags · 正在自动重试</p>
                    : versions.length ? versions.map(version => <button type="button" key={version.tag} className={`project-plan-roadmap__item${selected === `tag:${version.tag}` ? " is-selected" : ""}`} onClick={() => setSelected(`tag:${version.tag}`)}>
                      <span>{version.tag}</span><small title={version.summary || undefined}>{versionOverview(version.summary)}</small>
                    </button>)
                      : <p className="project-plan-roadmap__empty">尚无已推送的 GitHub Tag</p>}
              </section>
            </div>
          </aside>
          <section className="project-plan-column project-plan-global" aria-label="Roadmap">
            <header className="project-plan-column__header"><h3>Roadmap</h3></header>
            <div className="project-plan-window__body" aria-live="polite">
              {loading ? <p className="workbench-empty">正在读取 Roadmap…</p>
                : error ? <p className="project-plan-window__error" role="alert">{error}</p>
                  : roadmapContent && (roadmapContent.purpose || roadmapContent.tasks.length) ? <RoadmapRecord roadmap={roadmapContent}/>
                    : <p className="workbench-empty">Roadmap 目前没有项目任务。Agent 可通过 MCP 添加项目级任务并维护状态。</p>}
            </div>
          </section>
          <section className="project-plan-column project-plan-version" aria-label={`${selectedTitle} Launch Plan`}>
            <header className="project-plan-column__header">
              <div><h3>Launch Plan</h3><small>{selectedTitle || "版本"}{selectedTag && activeVersionPlan?.commit ? ` · Commit ${activeVersionPlan.commit.slice(0, 12)}` : ""}</small></div>
              <div className="project-plan-column__actions">
                <button type="button" className="project-plan-test-button" onClick={() => setIsTestOpen(true)} aria-haspopup="dialog" aria-expanded={isTestOpen} aria-label={testCounts ? `测试：通过 ${testCounts.passed}，失败 ${testCounts.failed}，未测 ${testCounts.untested}` : "测试结果读取中"}>
                  <span>测试</span>
                  {testCounts ? <small className="project-plan-test-counts"><span>通过 {testCounts.passed}</span><span>失败 {testCounts.failed}</span><span>未测 {testCounts.untested}</span></small> : <small>…</small>}
                </button>
                {selectedTag && selectedVersion ? <a href={selectedVersion.url} target="_blank" rel="noreferrer">在 GitHub 查看</a> : selected.startsWith("planned:") ? <span>待发布</span> : null}
              </div>
            </header>
            <div className="project-plan-window__body" aria-live="polite">
              {selected.startsWith("tag:") && !activeVersionPlan ? <p className="workbench-empty">正在读取 {selectedTag} 的 Launch Plan 快照…</p>
                : selected.startsWith("tag:") && activeVersionPlan?.error ? <p className="project-plan-window__error" role="alert">{activeVersionPlan.error}</p>
                  : selected.startsWith("tag:") && !activeVersionPlan?.hasSnapshot ? <p className="workbench-empty">这个 Tag 的提交中没有 Roadmap 快照。后续 Tag 会按其提交保存的历史状态显示 Launch Plan。</p>
                    : selected.startsWith("tag:") && !activeVersionPlan?.hasLaunchPlan ? <p className="workbench-empty">这个 Tag 的 roadmap.json 快照中没有可展示的 Launch Plan。</p>
                      : selected === "current" && !hasCurrentPlanContent ? <p className="workbench-empty">当前没有 Launch Plan 内容。Agent 可通过 MCP 记录版本范围、功能更新、前序版本遗留修复及执行步骤。</p>
                        : launchPlanToShow ? <LaunchPlanView plan={launchPlanToShow}/>
                          : <p className="workbench-empty">当前没有 Launch Plan 内容。Agent 可通过 MCP 记录版本范围、功能更新、前序版本遗留修复及执行步骤。</p>}
            </div>
          </section>
        </WorkspaceSplit>
      </WorkspaceSplitProvider>
    </section>
    {isTestOpen ? <Suspense fallback={null}><TestWindow projectKey={projectKey} projectId={projectId} projectName={projectName} environments={environments} domains={domains} testRunsRevision={testRunsRevision} onClose={() => setIsTestOpen(false)} /></Suspense> : null}
  </div>;
}
