"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { WorkspaceSplit } from "@/Layout/workspace/WorkspaceLayout";

type TicketStatus = "queued" | "active" | "review" | "approved";
type TicketPlanStep = { id: string; title: string; status: "pending" | "in_progress" | "completed" | "blocked"; detail?: string };
type Ticket = { id: string; serialNumber: number; title: string; requirement: string; acceptanceCriteria?: string[]; executionPlan?: TicketPlanStep[]; status: TicketStatus; conversationId: string | null; createdAt: string; updatedAt: string };
type CodexApproval = { requestId: string; method: string; params: Record<string, any>; canAccept: boolean };
type ConversationActivity = { id: string; createdAt: string; turnId?: string; kind?: string; event: string; text?: string; details?: Record<string, any> };
type Transcript = { messages: Array<{ role: "user" | "assistant"; content: string; turnId?: string; provider?: string }>; activity?: ConversationActivity[] } | null;
type TicketResult = { error?: string; tickets?: Ticket[]; ticket?: Ticket; transcript?: Transcript; activity?: ConversationActivity };

const statusLabels: Record<TicketStatus, string> = { queued: "未开始", active: "执行中", review: "待审核", approved: "已通过" };
const ticketStatuses: TicketStatus[] = ["queued", "active", "review", "approved"];
const stepStatusLabels: Record<TicketPlanStep["status"], string> = { pending: "待执行", in_progress: "进行中", completed: "已完成", blocked: "受阻" };

function processStepsForTurn(records: ConversationActivity[]) {
  const steps = new Map<string, ConversationActivity>();
  for (const record of records) {
    const details = record.details || {};
    if (record.kind === "reasoning-summary") {
      const identity = details.itemId || details.summaryIndex || record.id;
      const key = `reasoning-summary:${String(identity)}`;
      const previous = steps.get(key);
      const summary = Array.isArray(details.summary) ? details.summary.join("\n") : typeof details.summary === "string" ? details.summary : "";
      steps.set(key, { ...record, event: "推理摘要", text: summary || `${previous?.text || ""}${record.text || ""}`, details: { itemId: identity } });
    } else if (record.kind === "tool") {
      const identity = details.callId || details.itemId || details.requestId || record.id;
      steps.set(`tool:${String(identity)}`, record);
    }
  }
  return [...steps.values()];
}

function formatTurnDuration(records: ConversationActivity[]) {
  const started = records.find((item) => item.event === "本轮开始" || item.details?.method === "turn/started");
  const completed = records.find((item) => item.event === "本轮完成" || item.details?.method === "turn/completed");
  const explicitDuration = records.find((item) => typeof item.details?.durationMs === "number")?.details?.durationMs;
  const startedAt = String(started?.details?.startedAt || started?.createdAt || "");
  const completedAt = String(completed?.details?.completedAt || completed?.createdAt || "");
  const durationMs = typeof explicitDuration === "number" ? explicitDuration : startedAt ? (Date.parse(completedAt || new Date().toISOString()) - Date.parse(startedAt)) : NaN;
  if (!Number.isFinite(durationMs)) return "";
  const seconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `用时 ${minutes}分 ${seconds % 60}秒` : `用时 ${seconds}秒`;
}

function messageTurns(messages: NonNullable<Transcript>["messages"]) {
  let currentTurn = "";
  return messages.map((message, index) => {
    if (message.turnId) currentTurn = message.turnId;
    else if (message.role === "user") currentTurn = `restored-turn-${index}`;
    return { ...message, turnId: message.turnId || currentTurn || `restored-turn-${index}` };
  });
}

function ticketUrl(id: string) {
  return `/api/harness?action=ticket&id=${encodeURIComponent(id)}&activity=summary`;
}

function formatCompletedAt(value: unknown) {
  if (typeof value !== "string" || !value) return "尚未完成";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN", { hour12: false });
}

function formatTokenUsage(value: unknown) {
  if (!value || typeof value !== "object") return "未提供";
  const usage = value as Record<string, unknown>;
  const total = usage.totalTokens;
  const input = usage.inputTokens;
  const output = usage.outputTokens;
  if (typeof total === "number") return `${total.toLocaleString()}（输入 ${typeof input === "number" ? input.toLocaleString() : "?"} · 输出 ${typeof output === "number" ? output.toLocaleString() : "?"}）`;
  if (typeof input === "number" || typeof output === "number") return `输入 ${typeof input === "number" ? input.toLocaleString() : "?"} · 输出 ${typeof output === "number" ? output.toLocaleString() : "?"}`;
  return "未提供";
}

async function request(url: string): Promise<TicketResult> {
  const response = await fetch(url, { cache: "no-store" });
  const result = await response.json() as TicketResult;
  if (!response.ok) throw new Error(result.error || `工单读取失败（${response.status}）`);
  return result;
}

export function HarnessTicketsPanel({ projectName, initialTicketId = "", onClose }: { projectName: string; initialTicketId?: string; onClose: () => void }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [statusFilter, setStatusFilter] = useState<TicketStatus>("queued");
  const [selectedId, setSelectedId] = useState("");
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [transcript, setTranscript] = useState<Transcript>(null);
  const [busy, setBusy] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState("");
  const [approvalAnswers, setApprovalAnswers] = useState<Record<string, string>>({});
  const [loadedActivity, setLoadedActivity] = useState<Record<string, ConversationActivity>>({});
  const [loadingActivity, setLoadingActivity] = useState<Record<string, boolean>>({});
  const [expandedMessages, setExpandedMessages] = useState<Set<string>>(new Set());
  const [expandedProcessTurns, setExpandedProcessTurns] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const selectedIdRef = useRef(selectedId);
  const refreshTimer = useRef<number | null>(null);
  const pendingRefresh = useRef<{ selectedTicketId?: string; listChanged: boolean; conversationChanged: boolean }>({ listChanged: false, conversationChanged: false });
  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);

  const load = useCallback(async (preferredId = selectedIdRef.current) => {
    setBusy(true);
    setError("");
    try {
      const result = await request("/api/harness?action=tickets");
      const items = result.tickets || [];
      setTickets(items);
      const targetId = items.some((item) => item.id === preferredId) ? preferredId : items[0]?.id || "";
      setSelectedId(targetId);
      if (!targetId) { setSelected(null); setTranscript(null); return; }
      const detail = await request(ticketUrl(targetId));
      setSelected(detail.ticket || null);
      setTranscript(detail.transcript || null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "无法读取工单");
    } finally { setBusy(false); }
  }, []);

  const refreshTicketList = useCallback(async () => {
    try {
      const result = await request("/api/harness?action=tickets");
      setTickets(result.tickets || []);
    } catch { /* A later ticket event can retry the list read. */ }
  }, []);

  useEffect(() => { void Promise.resolve().then(() => load(initialTicketId)); }, [initialTicketId, load]);
  const refreshSelectedTicket = useCallback(async (id = selectedIdRef.current) => {
    if (!id) return;
    try {
      const detail = await request(ticketUrl(id));
      if (selectedIdRef.current !== id) return;
      setSelected(detail.ticket || null);
      setTranscript(detail.transcript || null);
    } catch { /* A later project event can retry the read. */ }
  }, []);

  useEffect(() => {
    const onProjectChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ project?: string; paths?: string[] }>).detail;
      if (detail?.project !== projectName) return;
      const ticketId = detail.paths?.map((item) => item.match(/\.Alpha_Workspace\/harness\/tickets\/([0-9a-f-]{36})\.json$/i)?.[1]).find(Boolean);
      const changedConversationId = detail.paths?.map((item) => item.match(/\.Alpha_Workspace\/harness\/conversations\/([0-9a-f-]{36})\.(?:json|events\.jsonl)$/i)?.[1]).find(Boolean);
      const selectedConversationId = selected?.conversationId;
      if (!ticketId && (!changedConversationId || changedConversationId !== selectedConversationId) && !detail.paths?.includes(".Alpha_Workspace/harness/tickets")) return;
      pendingRefresh.current = {
        selectedTicketId: ticketId === selectedIdRef.current ? ticketId : pendingRefresh.current.selectedTicketId,
        listChanged: pendingRefresh.current.listChanged || !!ticketId || !!detail.paths?.includes(".Alpha_Workspace/harness/tickets"),
        conversationChanged: pendingRefresh.current.conversationChanged || changedConversationId === selectedConversationId,
      };
      if (refreshTimer.current !== null) return;
      refreshTimer.current = window.setTimeout(() => {
        refreshTimer.current = null;
        const pending = pendingRefresh.current;
        pendingRefresh.current = { listChanged: false, conversationChanged: false };
        if (pending.selectedTicketId) void load(pending.selectedTicketId);
        else if (pending.listChanged) void refreshTicketList();
        else if (pending.conversationChanged) void refreshSelectedTicket();
      }, 250);
    };
    window.addEventListener("alpha-workspace:project-changed", onProjectChanged);
    return () => {
      window.removeEventListener("alpha-workspace:project-changed", onProjectChanged);
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    };
  }, [load, projectName, refreshSelectedTicket, refreshTicketList, selected?.conversationId]);

  // Reveal externally selected tickets and follow their lifecycle without changing it.
  useEffect(() => {
    if (selected) setStatusFilter(selected.status);
  }, [selected?.id, selected?.status, initialTicketId]);

  const visibleTickets = tickets.filter((ticket) => ticket.status === statusFilter);
  const statusCounts = tickets.reduce<Record<TicketStatus, number>>((counts, ticket) => {
    counts[ticket.status] += 1;
    return counts;
  }, { queued: 0, active: 0, review: 0, approved: 0 });

  const openTicket = async (id: string) => {
    setSelectedId(id);
    setBusy(true);
    setError("");
    try {
      setLoadedActivity({});
      setLoadingActivity({});
      setExpandedMessages(new Set());
      setExpandedProcessTurns(new Set());
      const detail = await request(ticketUrl(id));
      setSelected(detail.ticket || null);
      setTranscript(detail.transcript || null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "无法读取工单");
    } finally { setBusy(false); }
  };

  const activity = transcript?.activity || [];
  const messages = useMemo(() => messageTurns(transcript?.messages || []), [transcript?.messages]);
  const lastAssistantTurn = [...messages].reverse().find((message) => message.role === "assistant")?.turnId;
  const activityByTurn = useMemo(() => {
    const grouped = new Map<string, ConversationActivity[]>();
    for (const record of activity) {
      const turnId = record.turnId || lastAssistantTurn;
      if (!turnId) continue;
      const group = grouped.get(turnId) || [];
      group.push(record);
      grouped.set(turnId, group);
    }
    return grouped;
  }, [activity, lastAssistantTurn]);
  const stepsByTurn = useMemo(() => new Map([...activityByTurn].map(([turnId, records]) => [turnId, processStepsForTurn(records)])), [activityByTurn]);
  const pendingApprovals = useMemo(() => {
    const resolved = new Set(activity.filter((item) => item.event === "用户已允许" || item.event === "用户已拒绝").map((item) => item.details?.requestId).filter(Boolean));
    return activity.filter((item) => item.event === "Codex 请求操作确认" && item.details?.requestId && !resolved.has(item.details.requestId)).map((item) => item.details as CodexApproval);
  }, [activity]);

  const loadActivityRecord = async (activityId: string) => {
    if (!selectedIdRef.current || loadedActivity[activityId] || loadingActivity[activityId]) return;
    setLoadingActivity((current) => ({ ...current, [activityId]: true }));
    try {
      const result = await request(`/api/harness?action=ticket-activity-record&id=${encodeURIComponent(selectedIdRef.current)}&activityId=${encodeURIComponent(activityId)}`);
      if (result.activity) setLoadedActivity((current) => ({ ...current, [activityId]: result.activity! }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "无法读取工单活动详情");
    } finally {
      setLoadingActivity((current) => ({ ...current, [activityId]: false }));
    }
  };

  const resolveApproval = async (approval: CodexApproval, decision: "accept" | "decline") => {
    if (approvalBusy) return;
    setApprovalBusy(approval.requestId);
    setError("");
    try {
      const response = await fetch("/api/harness", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "approval", requestId: approval.requestId, decision, answer: approvalAnswers[approval.requestId] || "" }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "处理 Codex 确认请求失败");
      const detail = await request(ticketUrl(selectedIdRef.current));
      setSelected(detail.ticket || null);
      setTranscript(detail.transcript || null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "处理 Codex 确认请求失败");
    } finally { setApprovalBusy(""); }
  };

  return <section className="harness-tickets" aria-label="Harness 工单">
    <WorkspaceSplit id="harnessTickets" className="harness-tickets__layout">
    <aside className="harness-tickets__list" aria-label="项目工单列表">
      <header><strong>项目工单</strong><button type="button" onClick={() => void load()} disabled={busy}>{busy ? "读取中…" : "刷新"}</button></header>
      <nav className="harness-tickets__status-tabs" role="tablist" aria-label="工单状态">
        {ticketStatuses.map((status, index) => <button key={status} type="button" role="tab"
          id={`ticket-status-${status}`} aria-selected={statusFilter === status} aria-controls="ticket-status-list"
          tabIndex={statusFilter === status ? 0 : -1}
          onClick={() => setStatusFilter(status)}
          onKeyDown={(event) => {
            const next = event.key === "ArrowRight" ? (index + 1) % ticketStatuses.length
              : event.key === "ArrowLeft" ? (index + ticketStatuses.length - 1) % ticketStatuses.length
              : event.key === "Home" ? 0 : event.key === "End" ? ticketStatuses.length - 1 : -1;
            if (next < 0) return;
            event.preventDefault();
            setStatusFilter(ticketStatuses[next]);
            (event.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();
          }}><span>{statusLabels[status]}</span>{statusCounts[status] > 0 ? <small>{statusCounts[status]}</small> : null}</button>)}
      </nav>
      <div id="ticket-status-list" role="tabpanel" aria-labelledby={`ticket-status-${statusFilter}`}>
      {visibleTickets.length ? visibleTickets.map((ticket) => <button key={ticket.id} type="button" className={ticket.id === selectedId ? "is-active" : ""} aria-current={ticket.id === selectedId ? "true" : undefined} onClick={() => void openTicket(ticket.id)} disabled={busy}>
        <strong>#{String(ticket.serialNumber).padStart(6, "0")} · {ticket.title}</strong><time dateTime={ticket.updatedAt}>{new Date(ticket.updatedAt).toLocaleString("zh-CN", { hour12: false })}</time>
      </button>) : <p className="harness-tickets__empty">{tickets.length ? `暂无${statusLabels[statusFilter]}工单` : "尚无工单"}</p>}
      </div>
    </aside>
    <main className="harness-tickets__detail">
      <header><div><strong>{selected ? `#${String(selected.serialNumber).padStart(6, "0")} · ${selected.title}` : "工单详情"}</strong>{selected ? <small>{statusLabels[selected.status] || selected.status} · 创建于 {new Date(selected.createdAt).toLocaleString("zh-CN", { hour12: false })}</small> : null}</div><button type="button" onClick={onClose}>返回聊天</button></header>
      {error ? <p className="harness-tickets__error" role="alert">{error}</p> : null}
      {selected ? <WorkspaceSplit id="harnessTicketDetails" className="harness-tickets__columns">
        <section className="harness-tickets__column" aria-label="工单需求和验收标准">
          <section className="harness-tickets__content-section harness-tickets__content-section--divider-after" aria-label="工单需求">
            <header className="harness-tickets__section-title"><strong>工单需求</strong></header>
            <div className="harness-tickets__section-body"><p>{selected.requirement}</p></div>
          </section>
          <section className="harness-tickets__content-section" aria-label="验收标准">
            <header className="harness-tickets__section-title"><strong>验收标准</strong></header>
            <div className="harness-tickets__section-body">{selected.acceptanceCriteria?.length ? <ul className="harness-tickets__criteria-list">{selected.acceptanceCriteria.map((criterion, index) => <li key={`${selected.id}:criterion:${index}`}><MarkdownView className="harness-window__message-markdown harness-tickets__section-copy" markdown={criterion} /></li>)}</ul> : <p className="harness-tickets__empty">工单执行者尚未填写验收标准。</p>}</div>
          </section>
        </section>
        <section className="harness-tickets__column" aria-label="执行计划">
          <section className="harness-tickets__content-section" aria-label="执行计划">
            <header className="harness-tickets__section-title"><strong>执行计划</strong>{selected.executionPlan?.length ? <small>{selected.executionPlan.filter((step) => step.status === "completed").length}/{selected.executionPlan.length} 步完成</small> : null}</header>
            <div className="harness-tickets__section-body">{selected.executionPlan?.length ? <ol className="harness-tickets__plan-list">{selected.executionPlan.map((step) => <li key={`${selected.id}:step:${step.id}`} data-status={step.status}>
              <details className="harness-tickets__plan-step">
                <summary><span className="harness-tickets__step-status">{stepStatusLabels[step.status]}</span><strong>{step.title}</strong>{step.status === "in_progress" ? <small>当前步骤</small> : null}</summary>
                {step.detail ? <MarkdownView className="harness-window__message-markdown harness-tickets__section-copy" markdown={step.detail} /> : <p className="harness-tickets__plan-step-empty">此步骤暂无补充说明。</p>}
              </details>
            </li>)}</ol> : <p className="harness-tickets__empty">工单执行者尚未制定执行计划。</p>}</div>
          </section>
        </section>
        <section className="harness-tickets__column harness-tickets__column--conversation" aria-label="工单对话">
          {selected.status === "active" ? pendingApprovals.map((approval) => <article key={approval.requestId} className="harness-window__approval" role="alert">
            <strong>工单 Agent 请求操作确认</strong>
            {approval.params?.reason ? <p>{approval.params.reason}</p> : null}
            {approval.params?.message ? <p>{approval.params.message}</p> : null}
            {approval.params?.command ? <><pre>{approval.params.command}</pre><small>工作目录：{approval.params.cwd || "未提供"}</small></> : null}
            {approval.params?.grantRoot ? <p>请求写入权限：{approval.params.grantRoot}</p> : null}
            {approval.params?.questions?.length ? <><p>{approval.params.questions.map((question: { header?: string; question?: string }) => [question.header, question.question].filter(Boolean).join("：")).join("\n")}</p><textarea aria-label="工单 Agent 请求的补充信息" value={approvalAnswers[approval.requestId] || ""} onChange={(event) => setApprovalAnswers((current) => ({ ...current, [approval.requestId]: event.target.value }))} /></> : null}
            {approval.method === "mcpServer/elicitation/request" ? <><p>MCP 请求的字段：{JSON.stringify(approval.params?.requestedSchema || {})}</p><textarea aria-label="工单 Agent MCP 交互响应 JSON" value={approvalAnswers[approval.requestId] ?? "{}"} onChange={(event) => setApprovalAnswers((current) => ({ ...current, [approval.requestId]: event.target.value }))} /></> : null}
            <details><summary>请求详情</summary><pre>{JSON.stringify({ method: approval.method, params: approval.params }, null, 2)}</pre></details>
            <div>{approval.canAccept ? <button type="button" disabled={!!approvalBusy} onClick={() => void resolveApproval(approval, "accept")}>{approvalBusy === approval.requestId ? "处理中…" : "允许"}</button> : <small>此类确认需在 Codex 客户端处理。</small>}<button type="button" disabled={!!approvalBusy} onClick={() => void resolveApproval(approval, "decline")}>拒绝</button></div>
          </article>) : null}
          {messages.length ? messages.map((message, index) => {
              const turnRecords = message.role === "assistant" ? activityByTurn.get(message.turnId) || [] : [];
              const steps = message.role === "assistant" ? stepsByTurn.get(message.turnId) || [] : [];
              const completedTurn = turnRecords.find((record) => record.event === "本轮完成" || record.event === "本轮失败" || record.details?.method === "turn/completed");
              const turnDetails = completedTurn?.details || {};
              const preview = message.content.replace(/\s+/g, " ").trim() || "空消息";
              const messageKey = `${selected.id}:${message.turnId}:${message.role}:${index}`;
              return <Fragment key={`${selected.id}:${message.turnId}:${message.role}:${index}`}>
                <details className={`harness-window__message harness-tickets__chat-message harness-window__message--${message.role}`} onToggle={(event) => setExpandedMessages((current) => {
                  const next = new Set(current);
                  if (event.currentTarget.open) next.add(messageKey); else next.delete(messageKey);
                  return next;
                })}>
                  <summary className="harness-window__message-summary">
                    <small>{message.role === "user" ? "外部 Agent" : "工单执行者"}</small>
                    <span className="harness-window__message-preview">{preview}</span>
                  </summary>
                  {expandedMessages.has(messageKey) ? <div className="harness-window__message-content">
                    {message.role === "assistant" ? <>
                      <details className="harness-window__turn-process" onToggle={(event) => setExpandedProcessTurns((current) => {
                        const next = new Set(current);
                        if (event.currentTarget.open) next.add(message.turnId); else next.delete(message.turnId);
                        return next;
                      })}>
                        <summary><span>{formatTurnDuration(turnRecords) || "查看过程"}</span><small>{steps.length ? `${steps.length} 个步骤` : "本轮没有可显示的工具活动"}</small></summary>
                        {expandedProcessTurns.has(message.turnId) ? steps.length ? <div className="harness-window__turn-steps">{steps.map((step) => {
                          const fullRecord = loadedActivity[step.id];
                          return <details key={step.id} className="harness-window__turn-step" onToggle={(event) => { if (event.currentTarget.open) void loadActivityRecord(step.id); }}>
                            <summary>{step.event}</summary>
                            {loadingActivity[step.id] ? <p>正在读取完整记录…</p> : fullRecord ? <>{fullRecord.text ? <p>{fullRecord.text}</p> : null}{fullRecord.details && Object.keys(fullRecord.details).length ? <pre>{JSON.stringify(fullRecord.details, null, 2)}</pre> : null}</> : <p>展开此步骤后读取完整工具调用与结果。</p>}
                          </details>;
                        })}</div> : <p className="harness-window__turn-empty">本轮没有记录到工具调用。</p> : null}
                      </details>
                      <MarkdownView className="harness-window__message-markdown" markdown={message.content} />
                      <div className="harness-window__turn-metadata" aria-label="本轮运行信息">
                        <span>{formatTurnDuration(turnRecords) || "用时未提供"}</span>
                        <span>完成于 {formatCompletedAt(turnDetails.completedAt || completedTurn?.createdAt)}</span>
                        <span>Token {formatTokenUsage(turnDetails.usage)}</span>
                      </div>
                    </> : <MarkdownView className="harness-window__message-markdown" markdown={message.content} />}
                  </div> : null}
                </details>
              </Fragment>;
            }) : <p className="harness-tickets__empty">{selected.status === "queued" ? "工单尚未开始。开始操作由外部 MCP 显式调用。" : selected.status === "review" ? "工单等待外部 Agent 审核。" : "该工单还没有对话记录。"}</p>}
        </section>
      </WorkspaceSplit> : <div className="harness-tickets__empty">选择一张工单查看详情。</div>}
    </main>
    </WorkspaceSplit>
  </section>;
}
