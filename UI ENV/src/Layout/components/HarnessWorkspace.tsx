"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { EnvironmentDoc, EnvDomain, Feature } from "@/shared/bridge/appBridge";
import { HarnessChatPage } from "@/Layout/components/HarnessChatPage";
import { HarnessSettingsPage } from "@/Layout/components/HarnessSettingsPage";

export type HarnessStatus = {
  project: string;
  environment: string;
  repositoryConfigured: boolean;
  managedWorktreeConfigured: boolean;
  dataDirectoryConfigured: boolean;
  userApiBuilt: boolean;
  ready: boolean;
};
type TicketSummary = { ticket_id: string; title: string; status: "in_progress" | "blocked" | "resolved" | "withdrawn"; review_gate: "open" | "closed"; active_session_id?: string | null };
type Timestamp = string | number | number[];
type TicketRevision<T> = T & { revision: number; review_epoch: number; created_at: Timestamp };
type TicketQuestion = { question_id: string; question: string; answer?: string | null; status: "awaiting_user" | "answered"; asked_at: Timestamp };
type TicketView = {
  ticket_id: string; title: string; status: TicketSummary["status"]; blocked_reason?: "human_review" | "awaiting_user" | { other: string } | null;
  review_epoch: number; review_gate: "open" | "closed"; created_at: Timestamp;
  problem_revisions: Array<TicketRevision<{ text: string; author: string }>>;
  location_revisions: Array<TicketRevision<{ refined_description: string }>>;
  criteria_revisions: Array<TicketRevision<{ criteria: Array<{ index: number; text: string }> }>>;
  plan_revisions: Array<TicketRevision<{ steps: Array<{ id: string; title: string }> }>>;
  stage_progress: Array<{ phase_id: string; status: string; message?: string | null; created_at: Timestamp }>;
  progress_notes: Array<{ text: string; author: string; created_at: Timestamp }>;
  acceptance_records: Array<{ review_epoch: number; valid: boolean; rows: Array<{ criterion: string; result: "passed" | "failed"; evidence: string }>; created_at: Timestamp }>;
  questions: TicketQuestion[];
  tool_audits: Array<{ call_id: string; phase: string; tool_name: string; detail?: string | null; call_state?: string | null; created_at: Timestamp }>;
};
type ApiError = { error?: string };
type ApiResult<T> = T & ApiError;

function timestampDate(value: Timestamp): Date {
  if (Array.isArray(value) && value.length >= 9) {
    const [year, ordinal, hour, minute, second, nanosecond, offsetHour, offsetMinute, offsetSecond] = value;
    const offset = (offsetHour * 3600) + (offsetMinute * 60) + offsetSecond;
    return new Date(Date.UTC(year, 0, ordinal, hour, minute, second, Math.floor(nanosecond / 1_000_000)) - offset * 1000);
  }
  return new Date(value as string | number);
}
function dateLabel(value?: Timestamp) {
  if (!value) return "—";
  const date = timestampDate(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN", { hour12: false });
}
function statusLabel(status?: string) {
  if (status === "blocked") return "已阻塞";
  if (status === "resolved") return "已解决";
  if (status === "withdrawn") return "已撤回";
  return "处理中";
}
function statusClass(status?: string) { return `harness-status harness-status--${status || "unknown"}`; }
function flattenFeatures(domain: EnvDomain): Array<{ group: string; feature: Feature }> {
  return (domain.documents || []).flatMap((document) => (document.reading?.featureGroups || []).flatMap((group) => group.features.map((feature) => ({ group: group.title, feature }))));
}

export function HarnessWorkspace({ project, environment, onClose }: { project: string; environment?: EnvironmentDoc; onClose: () => void }) {
  const [section, setSection] = useState<"chat" | "tickets" | "runtime" | "architecture" | "settings">("tickets");
  const [status, setStatus] = useState<HarnessStatus | null>(null);
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [ticket, setTicket] = useState<TicketView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [questionAnswers, setQuestionAnswers] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [auditOpen, setAuditOpen] = useState(false);
  const [activeDomain, setActiveDomain] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; kind: "move" | "resize"; offsetX: number; offsetY: number; startX: number; startY: number; width: number; height: number } | null>(null);
  const [windowPosition, setWindowPosition] = useState<{ left: number; top: number } | null>(null);
  const [windowSize, setWindowSize] = useState<{ width: number; height: number } | null>(null);

  const api = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T> => {
    const response = await fetch(url, { ...init, cache: "no-store", headers: { ...(init?.headers || {}), ...(init?.body ? { "Content-Type": "application/json" } : {}) } });
    const payload = await response.json().catch(() => ({})) as ApiResult<T>;
    if (!response.ok) throw new Error(payload.error || `Harness 请求失败（${response.status}）`);
    return payload;
  }, []);

  const loadTicket = useCallback(async (id: string) => {
    if (!id || !status?.ready) return;
    try {
      const result = await api<{ ticket: TicketView }>(`/api/harness?project=${encodeURIComponent(project)}&action=get&ticketId=${encodeURIComponent(id)}`);
      setTicket(result.ticket);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "读取工单失败");
    }
  }, [api, project, status?.ready]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const statusResult = await api<{ status: HarnessStatus }>(`/api/harness?project=${encodeURIComponent(project)}&action=status`);
      setStatus(statusResult.status);
      if (!statusResult.status.ready) {
        setTickets([]);
        setTicket(null);
        return;
      }
      const listResult = await api<{ tickets: TicketSummary[] }>(`/api/harness?project=${encodeURIComponent(project)}&action=list`);
      setTickets(listResult.tickets);
      setSelectedId((current) => listResult.tickets.some((item) => item.ticket_id === current) ? current : listResult.tickets[0]?.ticket_id || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "读取 Harness 状态失败");
    } finally {
      setLoading(false);
    }
  }, [api, project]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void loadTicket(selectedId); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadTicket, selectedId]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const startWindowDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button, nav, input, textarea, select, a")) return;
    const rect = dialogRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { pointerId: event.pointerId, kind: "move", offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, startX: event.clientX, startY: event.clientY, width: rect.width, height: rect.height };
    setWindowPosition({ left: rect.left, top: rect.top });
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveWindow = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const rect = dialogRef.current?.getBoundingClientRect();
    if (!drag || drag.pointerId !== event.pointerId || !rect) return;
    if (drag.kind === "resize") {
      setWindowSize({
        width: Math.max(Math.min(720, window.innerWidth - 32), Math.min(window.innerWidth - 32, drag.width + event.clientX - drag.startX)),
        height: Math.max(Math.min(420, window.innerHeight - 32), Math.min(window.innerHeight - 32, drag.height + event.clientY - drag.startY)),
      });
      return;
    }
    setWindowPosition({
      left: Math.max(0, Math.min(window.innerWidth - rect.width, event.clientX - drag.offsetX)),
      top: Math.max(0, Math.min(window.innerHeight - Math.min(rect.height, 56), event.clientY - drag.offsetY)),
    });
  };
  const startWindowResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = dialogRef.current?.getBoundingClientRect();
    if (!rect) return;
    setWindowPosition({ left: rect.left, top: rect.top });
    dragRef.current = { pointerId: event.pointerId, kind: "resize", offsetX: 0, offsetY: 0, startX: event.clientX, startY: event.clientY, width: rect.width, height: rect.height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const stopWindowDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const act = useCallback(async (payload: Record<string, string>) => {
    setSaving(true); setError("");
    try {
      const result = await api<{ ticket?: TicketView; question?: TicketQuestion }>(`/api/harness?project=${encodeURIComponent(project)}`, { method: "POST", body: JSON.stringify(payload) });
      if (result.ticket) {
        setTicket(result.ticket);
        setTickets((items) => items.map((item) => item.ticket_id === result.ticket!.ticket_id ? { ...item, title: result.ticket!.title, status: result.ticket!.status, review_gate: result.ticket!.review_gate } : item));
      } else if (selectedId) await loadTicket(selectedId);
      await refresh();
      return true;
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Harness 操作失败");
      return false;
    } finally { setSaving(false); }
  }, [api, loadTicket, project, refresh, selectedId]);

  const currentCriteria = ticket?.criteria_revisions.filter((item) => item.review_epoch === ticket.review_epoch).at(-1)?.criteria || [];
  const finalAcceptance = ticket?.acceptance_records.filter((item) => item.review_epoch === ticket.review_epoch && item.valid).at(-1);
  const acceptanceComplete = currentCriteria.length > 0 && !!finalAcceptance && finalAcceptance.rows.length === currentCriteria.length && finalAcceptance.rows.every((row) => row.result === "passed" && row.evidence.trim());
  const openQuestions = ticket?.questions.filter((question) => question.status === "awaiting_user") || [];
  const canResolve = ticket?.status === "blocked" && ticket.blocked_reason === "human_review" && acceptanceComplete && openQuestions.length === 0;
  const currentProblem = ticket?.problem_revisions.at(-1)?.text || "尚无问题描述";
  const currentLocation = ticket?.location_revisions.filter((item) => item.review_epoch === ticket.review_epoch).at(-1)?.refined_description || "尚未完成问题复核定位";
  const plan = ticket?.plan_revisions.filter((item) => item.review_epoch === ticket.review_epoch).at(-1)?.steps || [];
  const domains = environment?.parts.domains || [];
  const selectedDomain = domains.find((item) => item.name === activeDomain) || domains[0];
  const domainFeatures = useMemo(() => selectedDomain ? flattenFeatures(selectedDomain) : [], [selectedDomain]);
  const counts = useMemo(() => tickets.reduce((out, item) => { out[item.status] = (out[item.status] || 0) + 1; return out; }, {} as Record<string, number>), [tickets]);

  return <div className="harness-workspace-overlay" role="presentation">
    <div ref={dialogRef} className="harness-workspace" role="dialog" aria-modal="false" aria-label="Harness 工作台" style={{ ...(windowPosition ? { left: windowPosition.left, top: windowPosition.top, transform: "none" } : {}), ...(windowSize ? { width: windowSize.width, height: windowSize.height } : {}) }}>
    <header className="harness-workspace__header" onPointerDown={startWindowDrag} onPointerMove={moveWindow} onPointerUp={stopWindowDrag} onPointerCancel={stopWindowDrag}>
      <div className="harness-brand"><span className="harness-brand__mark">H</span><div><strong>Harness</strong><small>Codex Harness Runtime · {project}</small></div></div>
      <nav className="harness-primary-nav" aria-label="Harness 区域">
        <button className={section === "chat" ? "is-active" : ""} onClick={() => setSection("chat")}>聊天</button>
        <button className={section === "tickets" ? "is-active" : ""} onClick={() => setSection("tickets")}>工单工作台</button>
        <button className={section === "runtime" ? "is-active" : ""} onClick={() => setSection("runtime")}>运行状态</button>
        <button className={section === "architecture" ? "is-active" : ""} onClick={() => setSection("architecture")}>模块与契约</button>
        <button className={section === "settings" ? "is-active" : ""} onClick={() => setSection("settings")}>设置</button>
      </nav>
      <div className="harness-workspace__actions">
        <span className={status?.ready ? "harness-connection is-ready" : "harness-connection"}><i />{status?.ready ? "已连接" : "未配置"}</span>
        <button type="button" className="harness-icon-button" title="刷新状态" aria-label="刷新 Harness 状态" onClick={() => void refresh()} disabled={loading}>⟳</button>
        <button type="button" className="harness-icon-button" title="关闭 Harness" aria-label="关闭 Harness 工作台" onClick={onClose}>×</button>
      </div>
    </header>

    {error ? <div className="harness-banner harness-banner--error" role="alert">{error}</div> : null}
    {!status?.ready && !loading ? <div className="harness-banner harness-banner--setup" role="status">
      <strong>Harness 数据服务尚未连接</strong>
      <span>工作台需要与 Agent STDIO MCP 共用同一个现有工单数据库。请先在 Backend ENV 配置 HARNESS_MCP_DATA_DIR，并构建 Codex Harness Runtime 的 harness_ui_api。工单操作在服务配置完成前保持禁用。</span>
    </div> : null}

    {section === "chat" ? <HarnessChatPage project={project} onOpenSettings={() => setSection("settings")}/> : null}

    {section === "tickets" ? <div className="harness-ticket-workspace">
      <aside className="harness-ticket-sidebar">
        <div className="harness-ticket-sidebar__title"><div><span>工单</span><strong>{tickets.length}</strong></div><button type="button" onClick={() => setShowCreate((value) => !value)} disabled={!status?.ready} aria-label="创建工单">＋</button></div>
        <div className="harness-ticket-counts"><span className="harness-count harness-count--green">{counts.resolved || 0}<small>已解决</small></span><span className="harness-count harness-count--yellow">{counts.in_progress || 0}<small>处理中</small></span><span className="harness-count harness-count--red">{counts.blocked || 0}<small>已阻塞</small></span></div>
        <div className="harness-ticket-list" aria-label="工单列表">
          {loading ? <p className="harness-empty">正在读取工单…</p> : tickets.length ? tickets.map((item) => <button type="button" key={item.ticket_id} className={`harness-ticket-row${selectedId === item.ticket_id ? " is-active" : ""}`} onClick={() => setSelectedId(item.ticket_id)}>
            <span className={statusClass(item.status)}>{statusLabel(item.status)}</span><strong>{item.title}</strong><small>{item.ticket_id}</small>
          </button>) : <p className="harness-empty">没有工单</p>}
        </div>
      </aside>

      <main className="harness-ticket-detail">
        {showCreate ? <form className="harness-create-ticket" onSubmit={async (event) => { event.preventDefault(); if (!newTitle.trim() || !newDescription.trim()) return; const ok = await act({ action: "create", title: newTitle, description: newDescription }); if (ok) { setNewTitle(""); setNewDescription(""); setShowCreate(false); } }}>
          <div className="harness-panel-heading"><div><small>新建</small><h2>创建工单</h2></div><button type="button" className="harness-text-button" onClick={() => setShowCreate(false)}>取消</button></div>
          <label>标题<input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} maxLength={200} required /></label>
          <label>原始问题描述<textarea value={newDescription} onChange={(event) => setNewDescription(event.target.value)} rows={6} maxLength={200000} required /></label>
          <button className="harness-primary-button" disabled={saving || !status?.ready}>创建工单</button>
        </form> : ticket ? <>
          <div className="harness-ticket-heading"><div><span className={statusClass(ticket.status)}>{statusLabel(ticket.status)}</span><span className="harness-ticket-heading__id">{ticket.ticket_id}</span><h1>{ticket.title}</h1><small>创建于 {dateLabel(ticket.created_at)} · 复核周期 {ticket.review_epoch} · 执行闸门 {ticket.review_gate === "open" ? "开放" : "关闭"}</small></div>
            {ticket.status === "blocked" && ticket.blocked_reason === "human_review" ? <button className="harness-primary-button" onClick={() => void act({ action: "resolve", ticket_id: ticket.ticket_id })} disabled={!canResolve || saving} title={!canResolve ? "需要所有验收项通过且没有待回答问题" : "人工验收并解决工单"}>人工解决</button> : null}
          </div>
          <div className="harness-ticket-columns">
            <div className="harness-ticket-main-column">
              <section className="harness-section"><h2>原始问题</h2><p className="harness-problem-text">{currentProblem}</p>{ticket.problem_revisions.length > 1 ? <details><summary>查看全部 {ticket.problem_revisions.length} 次问题记录</summary>{ticket.problem_revisions.map((revision) => <article key={revision.revision}><small>第 {revision.revision} 次 · {revision.author} · {dateLabel(revision.created_at)}</small><p>{revision.text}</p></article>)}</details> : null}</section>
              <section className="harness-section"><h2>复核后问题定位</h2><p>{currentLocation}</p></section>
              <section className="harness-section"><h2>验收条件</h2>{currentCriteria.length ? <div className="harness-acceptance-table-wrap"><table className="harness-acceptance-table"><thead><tr><th>最初验收条件</th><th>最终验收记录</th></tr></thead><tbody>{currentCriteria.map((criterion) => { const result = finalAcceptance?.rows.find((row) => row.criterion === criterion.text); return <tr key={`${ticket.review_epoch}:${criterion.index}`}><td>{criterion.text}</td><td><b className={result?.result === "passed" ? "is-passed" : result?.result === "failed" ? "is-failed" : "is-pending"}>{result?.result === "passed" ? "通过" : result?.result === "failed" ? "未通过" : "待验收"}</b>{result?.evidence ? <p>{result.evidence}</p> : null}</td></tr>; })}</tbody></table></div> : <p className="harness-muted">当前复核周期尚未登记验收条件。</p>}</section>
              <section className="harness-section"><h2>执行计划</h2>{plan.length ? <ol className="harness-plan">{plan.map((step) => { const history = ticket.stage_progress.filter((entry) => entry.phase_id === step.id); const last = history.at(-1); return <li key={step.id}><span>{step.id}</span><strong>{step.title}</strong><small>{last?.status === "completed" ? "已完成" : last?.status === "blocked" ? "已阻塞" : last?.status === "started" ? "进行中" : "待开始"}</small></li>; })}</ol> : <p className="harness-muted">当前复核周期尚未登记执行计划。</p>}</section>
              <section className="harness-section"><h2>用户问答 <span className="harness-section__count">{ticket.questions.length}</span></h2>{ticket.questions.length ? <div className="harness-question-list">{ticket.questions.map((question) => <article className="harness-question" key={question.question_id}><div><strong>{question.question}</strong><small>{question.status === "answered" ? "已回答" : "等待用户回答"} · {dateLabel(question.asked_at)}</small></div>{question.answer ? <p className="harness-question__answer">{question.answer}</p> : <form onSubmit={async (event) => { event.preventDefault(); const answer = questionAnswers[question.question_id]?.trim(); if (answer && await act({ action: "answer", ticket_id: ticket.ticket_id, question_id: question.question_id, answer })) setQuestionAnswers((current) => ({ ...current, [question.question_id]: "" })); }}><textarea value={questionAnswers[question.question_id] || ""} onChange={(event) => setQuestionAnswers((current) => ({ ...current, [question.question_id]: event.target.value }))} rows={2} placeholder="输入回答"/><button className="harness-secondary-button" disabled={saving || !questionAnswers[question.question_id]?.trim()}>提交回答</button></form>}</article>)}</div> : <p className="harness-muted">当前没有用户问题。</p>}</section>
            </div>
            <aside className="harness-ticket-history"><h2>进展历史 <span className="harness-section__count">{ticket.stage_progress.length + ticket.progress_notes.length + ticket.tool_audits.length}</span></h2>
              <div className="harness-history-list">{[
                ...ticket.stage_progress.map((entry) => ({ key: `stage:${entry.phase_id}:${entry.created_at}`, kind: "阶段", title: `${entry.phase_id} · ${entry.status}`, body: entry.message || "计划阶段状态已更新", date: entry.created_at })),
                ...ticket.progress_notes.map((entry, index) => ({ key: `progress:${index}:${entry.created_at}`, kind: "进展", title: entry.text.slice(0, 72), body: `${entry.author} · ${entry.text}`, date: entry.created_at })),
              ].sort((a, b) => {
                const left = timestampDate(a.date).getTime();
                const right = timestampDate(b.date).getTime();
                return Number.isFinite(left) && Number.isFinite(right) ? left - right : String(a.date).localeCompare(String(b.date));
              }).map((entry) => <article className="harness-history-card" key={entry.key}><small>{entry.kind} · {dateLabel(entry.date)}</small><strong>{entry.title}</strong><p>{entry.body}</p></article>)}
                {ticket.stage_progress.length + ticket.progress_notes.length === 0 ? <p className="harness-muted">暂无进展记录。</p> : null}
              </div>
              <details className="harness-audit-disclosure" open={auditOpen} onToggle={(event) => setAuditOpen(event.currentTarget.open)}><summary>工具审计 <span>{ticket.tool_audits.length}</span></summary><div className="harness-audit-list">{ticket.tool_audits.length ? ticket.tool_audits.map((event, index) => <article key={`${event.call_id}:${event.phase}:${index}`}><strong>{event.tool_name} · {event.phase}</strong><small>{event.call_state || "记录"} · {dateLabel(event.created_at)}</small>{event.detail ? <p>{event.detail}</p> : null}</article>) : <p className="harness-muted">尚无工具审计记录。</p>}</div></details>
              {ticket.status === "blocked" && ticket.blocked_reason === "human_review" ? <button className="harness-danger-button" onClick={() => void act({ action: "withdraw", ticket_id: ticket.ticket_id })} disabled={saving}>软撤回工单</button> : null}
            </aside>
          </div>
        </> : <div className="harness-empty-state"><span>H</span><h2>{loading ? "正在连接 Harness" : "选择一个工单"}</h2><p>{loading ? "正在读取运行状态与工单数据。" : "从左侧选择工单，查看执行计划、验收和进展。"}</p></div>}
      </main>
    </div> : null}

    {section === "runtime" ? <main className="harness-overview-pane"><div className="harness-page-title"><small>运行与连接</small><h1>运行状态</h1><p>Harness MCP 由 Agent 宿主通过 STDIO 启动；工单工作台通过本机 Backend 读取同一数据目录。</p></div><div className="harness-runtime-grid">
      {[["Agent MCP 数据目录",status?.dataDirectoryConfigured,"HARNESS_MCP_DATA_DIR"],["项目仓库",status?.repositoryConfigured,"HARNESS_MCP_REPOSITORY_ROOT"],["托管 Worktree",status?.managedWorktreeConfigured,"HARNESS_MCP_MANAGED_WORKTREE_ROOT"],["Harness UI API",status?.userApiBuilt,"harness_ui_api"]].map(([label, ready, key]) => <article className="harness-runtime-card" key={String(key)}><div><span className={ready ? "harness-runtime-dot is-ready" : "harness-runtime-dot"}/><strong>{label}</strong></div><code>{String(key)}</code><small>{ready ? "已就绪" : "未配置"}</small></article>)}
      </div><section className="harness-runtime-note"><h2>连接要求</h2><p>工单 UI 与 Agent MCP 必须使用相同的 HARNESS_MCP_DATA_DIR。项目仓库、托管 worktree 和数据目录必须是独立的绝对路径；托管 worktree 与数据目录不能放在仓库内或互相嵌套。</p><p>当前连接状态：<strong>{status?.ready ? "可读取工单并执行人工审核操作" : "尚未就绪"}</strong></p></section></main> : null}

    {section === "settings" ? <HarnessSettingsPage project={project} status={status}/> : null}

    {section === "architecture" ? <div className="harness-architecture-pane"><aside className="harness-domain-nav" aria-label="Harness Domains">{domains.map((domain) => <button type="button" key={domain.name} className={selectedDomain?.name === domain.name ? "is-active" : ""} onClick={() => setActiveDomain(domain.name)}>{domain.name}<small>{flattenFeatures(domain).length} Features</small></button>)}</aside><main className="harness-domain-content">{selectedDomain ? <><header><small>Codex Harness Runtime / Domain</small><h1>{selectedDomain.name}</h1><p>{selectedDomain.intro}</p></header><div className="harness-feature-grid">{domainFeatures.map(({ group, feature }) => <article className="harness-feature-card" key={`${group}:${feature.summary}`}><small>{group}{feature.isFuture ? " · Future" : ""}</small><h2>{feature.title || feature.summary}</h2><p>{feature.descriptionMarkdown.replace(/^#{1,6}\s+/gm, "").slice(0, 700)}</p>{feature.implementation ? <code>{feature.implementation.path}:{feature.implementation.line}</code> : null}</article>)}</div></> : <p className="harness-muted">尚未载入 Environment Domain 文档。</p>}</main></div> : null}
    <button type="button" className="harness-workspace__resize" aria-label="调整 Harness 窗口大小" onPointerDown={startWindowResize} onPointerMove={moveWindow} onPointerUp={stopWindowDrag} onPointerCancel={stopWindowDrag} />
    </div>
  </div>;
}
