"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { useProjectEventListener } from "@/Context/useProjectEvents";

type ReviewAspect = { path: string; environment: string; domain: string; aspect: string; featureCount: number };
type ReviewRole = { id: string; name: string; provider: "local" | "codex"; model: string };
type ReviewItem = { aspectPath: string; status: "pending" | "running" | "completed" | "failed"; conversationId?: string; result?: string; error?: string; startedAt?: string; completedAt?: string };
type ReviewRun = { id: string; title: string; status: "queued" | "running" | "completed" | "failed"; items: ReviewItem[]; currentIndex: number; createdAt: string; completedAt?: string; error?: string; roleSnapshot?: ReviewRole };

const reviewStatus: Record<ReviewRun["status"] | ReviewItem["status"], string> = {
  queued: "排队中", running: "审查中", pending: "待审查", completed: "已完成", failed: "失败",
};

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `读取失败（${response.status}）`);
  return result;
}

async function postJson<T>(body: unknown): Promise<T> {
  const response = await fetch("/api/harness", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `操作失败（${response.status}）`);
  return result;
}

export function HarnessAspectReviewPanel({ projectName }: { projectName: string }) {
  const [aspects, setAspects] = useState<ReviewAspect[]>([]);
  const [roles, setRoles] = useState<ReviewRole[]>([]);
  const [reviewerRoleName, setReviewerRoleName] = useState("Aspect 审查员");
  const [reports, setReports] = useState<ReviewRun[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedReportId, setSelectedReportId] = useState("");
  const [sourceRoleId, setSourceRoleId] = useState("");
  const [detail, setDetail] = useState<ReviewRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reviewerRole = useMemo(() => roles.find((role) => role.name === reviewerRoleName) || null, [roles, reviewerRoleName]);
  const activeRun = reports.find((report) => report.status === "running" || report.status === "queued");

  const refreshCatalog = useCallback(async () => {
    const catalog = await getJson<{ aspects: ReviewAspect[]; roles: ReviewRole[]; reviewerRoleName: string }>("/api/harness?action=aspect-review-catalog");
    setAspects(catalog.aspects);
    setRoles(catalog.roles);
    setReviewerRoleName(catalog.reviewerRoleName);
    if (!sourceRoleId && catalog.roles.length) setSourceRoleId(catalog.roles[0].id);
  }, [sourceRoleId]);

  const refreshReports = useCallback(async () => {
    const reportList = await getJson<{ reports: ReviewRun[] }>("/api/harness?action=aspect-reviews");
    setReports(reportList.reports);
    const nextSelected = selectedReportId || reportList.reports.find((report) => report.status === "running" || report.status === "queued")?.id || reportList.reports[0]?.id || "";
    if (nextSelected) {
      setSelectedReportId(nextSelected);
      const response = await getJson<{ report: ReviewRun }>(`/api/harness?action=aspect-review&id=${encodeURIComponent(nextSelected)}`);
      setDetail(response.report);
    } else setDetail(null);
  }, [selectedReportId]);

  useEffect(() => { void Promise.all([refreshCatalog(), refreshReports()]).catch((reason) => setError(reason instanceof Error ? reason.message : String(reason))); }, [refreshCatalog, refreshReports]);
  useProjectEventListener(projectName, changed => {
    if (changed.paths?.some(path => path.includes(".Alpha_Workspace/harness/aspect-reviews"))) {
      void refreshReports().catch(reason => setError(reason instanceof Error ? reason.message : String(reason)));
    }
  });
  useEffect(() => {
    if (!activeRun) return;
    const timer = window.setInterval(() => { void refreshReports().catch((reason) => setError(reason instanceof Error ? reason.message : String(reason))); }, 5000);
    return () => window.clearInterval(timer);
  }, [activeRun, refreshReports]);

  const createRole = async () => {
    if (!sourceRoleId) return;
    setBusy(true); setError("");
    try { await postJson({ action: "aspect-review-role-create", sourceRoleId }); await refreshCatalog(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };

  const startReview = async () => {
    setBusy(true); setError("");
    try {
      const response = await postJson<{ report: ReviewRun }>({ action: "aspect-review-start", aspectPaths: selected });
      setSelectedReportId(response.report.id);
      setDetail(response.report);
      await refreshReports();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };

  return <section className="harness-aspect-review" aria-label="Aspect 审查">
    <aside className="harness-aspect-review__setup">
      <header><strong>Aspect 审查</strong><small>只读 · 按选择顺序逐项检查</small></header>
      {!reviewerRole ? <section className="harness-aspect-review__role-setup">
        <strong>创建审查角色</strong>
        <p>审查角色使用专用的只读提示词和单独的报告 MCP。请选择一个已有角色作为模型配置来源；不会继承其工具权限。</p>
        <label>模型配置来源<select value={sourceRoleId} onChange={(event) => setSourceRoleId(event.target.value)} disabled={busy || !roles.length}>
          <option value="">选择已配置角色</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name} · {role.provider === "codex" ? "Codex" : "本地模型"} · {role.model}</option>)}
        </select></label>
        <button type="button" disabled={busy || !sourceRoleId} onClick={() => void createRole()}>{busy ? "正在创建…" : "创建 Aspect 审查员"}</button>
        {!roles.length ? <small>请先在 Harness 设置中配置至少一个模型角色。</small> : null}
      </section> : <div className="harness-aspect-review__role"><span>审查角色</span><strong>{reviewerRole.name}</strong><small>{reviewerRole.provider === "codex" ? "Codex" : "本地模型"} · {reviewerRole.model}</small></div>}
      <div className="harness-aspect-review__aspect-head"><strong>选择 Aspect</strong><div><button type="button" disabled={busy || !!activeRun} onClick={() => setSelected(aspects.map((aspect) => aspect.path))}>全选</button><button type="button" disabled={busy || !!activeRun} onClick={() => setSelected([])}>清空</button></div></div>
      <div className="harness-aspect-review__aspect-list">{aspects.map((aspect) => <label key={aspect.path}>
        <input type="checkbox" checked={selected.includes(aspect.path)} disabled={busy || !!activeRun} onChange={(event) => setSelected((current) => event.target.checked ? [...current, aspect.path] : current.filter((item) => item !== aspect.path))} />
        <span><strong>{aspect.aspect}</strong><small>{aspect.environment} · {aspect.domain} · {aspect.featureCount} 个 Feature</small></span>
      </label>)}</div>
      <button className="harness-aspect-review__start" type="button" disabled={busy || !!activeRun || !reviewerRole || !selected.length} onClick={() => void startReview()}>{activeRun ? "审查执行中…" : `开始审查（${selected.length}）`}</button>
      <small className="harness-aspect-review__readonly-note">每个 Aspect 使用独立对话。模型只接收该 Aspect 的文档、源码与测试，只能通过 MCP 追加本轮报告。</small>
      {error ? <p className="harness-aspect-review__error" role="alert">{error}</p> : null}
      <div className="harness-aspect-review__reports"><strong>审查记录</strong>{reports.length ? reports.map((report) => <button type="button" key={report.id} aria-current={report.id === selectedReportId} onClick={() => { setSelectedReportId(report.id); void getJson<{ report: ReviewRun }>(`/api/harness?action=aspect-review&id=${encodeURIComponent(report.id)}`).then((result) => setDetail(result.report)).catch((reason) => setError(reason instanceof Error ? reason.message : String(reason))); }}><span>{report.title}</span><small>{reviewStatus[report.status]} · {report.items.filter((item) => item.status === "completed").length}/{report.items.length}</small></button>) : <small>尚无审查报告</small>}</div>
    </aside>
    <main className="harness-aspect-review__report" aria-label="Aspect 审查报告">
      {detail ? <>
        <header><div><strong>{detail.title}</strong><small>{reviewStatus[detail.status]} · {detail.items.filter((item) => item.status === "completed").length}/{detail.items.length} 个 Aspect</small></div>{detail.roleSnapshot ? <small>{detail.roleSnapshot.name} · {detail.roleSnapshot.model}</small> : null}</header>
        {detail.error ? <p className="harness-aspect-review__error" role="alert">{detail.error}</p> : null}
        <div className="harness-aspect-review__sections">{detail.items.map((item, index) => <article key={`${detail.id}:${item.aspectPath}`} data-status={item.status}>
          <header><strong>{index + 1}. {item.aspectPath}</strong><small>{reviewStatus[item.status]}</small></header>
          {item.conversationId ? <small>独立对话：{item.conversationId}</small> : null}
          {item.error ? <p className="harness-aspect-review__error">{item.error}</p> : null}
          {item.result ? <MarkdownView className="harness-aspect-review__markdown" markdown={item.result} /> : item.status === "running" ? <p>正在读取该 Aspect 的文档、源码和测试并审查…</p> : null}
        </article>)}</div>
      </> : <div className="harness-aspect-review__empty"><strong>选择 Aspect 并开始审查</strong><p>每项审查结果会逐段写入报告，全部完成后形成项目报告。</p></div>}
    </main>
  </section>;
}
