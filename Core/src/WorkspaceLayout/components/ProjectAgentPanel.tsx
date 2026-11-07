"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type UIEvent } from "react";
import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";
import { ScrollFadeViewport } from "@/WorkspaceLayout/components/ScrollFadeViewport";

type AgentWorkItem = { id: string; text: string; status: "running" | "completed" | "failed" };
type AgentTurn = {
  id: string;
  timestamp: number | null;
  status: "completed" | "inProgress" | "failed";
  statusText?: string;
  userMessages: Array<{ id: string; text: string }>;
  workItems: AgentWorkItem[];
  finalAnswer: string;
};
type AgentEvent = {
  type: string;
  conversation?: { threadId?: string | null; turns?: AgentTurn[] };
  turn?: AgentTurn;
  item?: AgentWorkItem;
  itemId?: string;
  text?: string;
  status?: string;
  turnId?: string | null;
  reply?: string;
  message?: string;
};

const BOTTOM_THRESHOLD_PX = 24;

export function mergeAgentTurns(current: AgentTurn[], incoming: AgentTurn[]): AgentTurn[] {
  const merged = new Map<string, AgentTurn>();
  for (const turn of current) merged.set(turn.id, turn);
  for (const turn of incoming) merged.set(turn.id, turn);
  return [...merged.values()];
}

export function isConversationAtBottom(element: Pick<HTMLElement, "scrollHeight" | "scrollTop" | "clientHeight">, threshold = BOTTOM_THRESHOLD_PX): boolean {
  return element.scrollHeight - element.clientHeight - element.scrollTop <= threshold;
}

export function scrollConversationToBottom(element: Pick<HTMLElement, "scrollHeight" | "scrollTop" | "clientHeight">): void {
  element.scrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
}

function updateActiveTurn(turns: AgentTurn[], update: (turn: AgentTurn) => AgentTurn, turnId?: string | null): AgentTurn[] {
  let index = turnId ? turns.findIndex(turn => turn.id === turnId) : -1;
  if (index < 0) index = turns.findLastIndex(turn => turn.status === "inProgress");
  if (index < 0) index = turns.length - 1;
  if (index < 0) return turns;
  return turns.map((turn, turnIndex) => turnIndex === index ? update(turn) : turn);
}

function applyAgentEvent(turns: AgentTurn[], event: AgentEvent): AgentTurn[] {
  turns = mergeAgentTurns([], turns);
  switch (event.type) {
    case "turn": {
      if (!event.turn) return turns;
      return mergeAgentTurns(turns, [event.turn]);
    }
    case "status":
      return updateActiveTurn(turns, turn => ({ ...turn, statusText: event.status }));
    case "workItem":
      if (!event.item) return turns;
      return updateActiveTurn(turns, turn => {
        const index = turn.workItems.findIndex(item => item.id === event.item?.id);
        const workItems = index < 0
          ? [...turn.workItems, event.item!]
          : turn.workItems.map((item, i) => i === index ? event.item! : item);
        return { ...turn, workItems };
      });
    case "workDelta":
      if (!event.itemId || !event.text) return turns;
      return updateActiveTurn(turns, turn => {
        const index = turn.workItems.findIndex(item => item.id === event.itemId);
        const workItems = index < 0
          ? [...turn.workItems, { id: event.itemId!, text: event.text!, status: "running" as const }]
          : turn.workItems.map((item, i) => i === index ? { ...item, text: item.text + event.text! } : item);
        return { ...turn, workItems };
      });
    case "finalDelta":
      if (!event.text) return turns;
      return updateActiveTurn(turns, turn => ({ ...turn, finalAnswer: turn.finalAnswer + event.text }));
    case "done":
      return mergeAgentTurns([], updateActiveTurn(turns, turn => ({
        ...turn,
        id: event.turnId || turn.id,
        status: "completed",
        statusText: undefined,
        workItems: turn.workItems.map(item => item.status === "running" ? { ...item, status: "completed" } : item),
        finalAnswer: event.reply || turn.finalAnswer,
      }), event.turnId));
    case "error":
      if (!turns.some(turn => turn.status === "inProgress")) return turns;
      return updateActiveTurn(turns, turn => ({
        ...turn,
        status: "failed",
        statusText: undefined,
        workItems: [...turn.workItems.map(item => item.status === "running" ? { ...item, status: "failed" as const } : item), {
          id: `error-${turn.id}`,
          text: event.message || "项目 Agent 操作失败",
          status: "failed" as const,
        }],
      }));
    default:
      return turns;
  }
}

function AgentWorkProcess({ id, items, expanded, onToggle }: {
  id: string;
  items: AgentWorkItem[];
  expanded: boolean;
  onToggle: () => void;
}) {
  return <section className="project-agent-work" aria-label="本轮工作过程">
    <button
      type="button"
      className="project-agent-work__toggle"
      aria-expanded={expanded}
      aria-controls={id}
      data-hover-tooltip={expanded ? "收起本轮 Agent 工作过程" : "展开本轮 Agent 工作过程"}
      onClick={onToggle}
    >
      <span>工作过程</span><small>{items.length}</small><span aria-hidden="true" className="project-agent-work__chevron">{expanded ? "⌄" : "›"}</span>
    </button>
    <div id={id} className="project-agent-work__body" hidden={!expanded}>
      <ol>{items.map(item => <li key={item.id} data-work-status={item.status}>{item.text}</li>)}</ol>
    </div>
  </section>;
}

function AgentMessageCard({
  cardId,
  bodyId,
  label,
  timestamp,
  className,
  expanded,
  expandedHeight,
  expandedCardRef,
  expandedBodyRef,
  onBodyScroll,
  onToggle,
  children,
}: {
  cardId: string;
  bodyId: string;
  label: string;
  timestamp?: number | null;
  className: string;
  expanded: boolean;
  expandedHeight: number | null;
  expandedCardRef: RefObject<HTMLElement | null>;
  expandedBodyRef: RefObject<HTMLDivElement | null>;
  onBodyScroll: (event: UIEvent<HTMLDivElement>) => void;
  onToggle: (cardId: string) => void;
  children: ReactNode;
}) {
  const body = expanded
    ? <ScrollFadeViewport
        id={bodyId}
        ref={expandedBodyRef}
        className="project-agent-card__body-region"
        viewportClassName="project-agent-card__body is-expanded"
        onScroll={onBodyScroll}
      >{children}</ScrollFadeViewport>
    : <div id={bodyId} className="project-agent-card__body">{children}</div>;

  return <article
    ref={expanded ? expandedCardRef : null}
    style={expanded && expandedHeight ? { maxHeight: `${expandedHeight}px` } : undefined}
    className={`project-agent-message ${className}${expanded ? " project-agent-message--expanded" : ""}`}
    data-message-id={cardId}
  >
    <header>
      <strong>{label}</strong>
      {timestamp ? <time dateTime={new Date(timestamp * 1000).toISOString()}>{new Date(timestamp * 1000).toLocaleString()}</time> : null}
      <button type="button" className="project-agent-card-toggle" aria-expanded={expanded} aria-controls={bodyId} onClick={() => onToggle(cardId)}>{expanded ? "收起内容" : "展开内容"}</button>
    </header>
    {body}
  </article>;
}

export function ProjectAgentPanel({ projectKey, projectName, taskId, taskTitle }: { projectKey: string; projectName: string; taskId: string; taskTitle: string }) {
  const streamUnavailable = typeof EventSource === "undefined";
  const [turns, setTurns] = useState<AgentTurn[]>([]);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [expandedCardHeight, setExpandedCardHeight] = useState<number | null>(null);
  const [expandedWorkProcessIds, setExpandedWorkProcessIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [snapshotReady, setSnapshotReady] = useState(false);
  const [threadReady, setThreadReady] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const expandedCardRef = useRef<HTMLElement>(null);
  const expandedBodyRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const expandedCardStickToBottom = useRef(true);
  const initializedScroll = useRef(false);
  const receivedSnapshot = useRef(false);
  const activeTurnId = useRef<string | null>(null);

  useEffect(() => {
    if (streamUnavailable) return;
    if (!taskId) return;
    const source = new EventSource(`/api/project/agent?${new URLSearchParams({ projectKey, taskId, events: "1" })}`);
    source.onopen = () => setError("");
    source.onmessage = message => {
      let event: AgentEvent;
      try { event = JSON.parse(message.data) as AgentEvent; }
      catch { return; }
      if (event.type === "snapshot") {
        const nextTurns = Array.isArray(event.conversation?.turns) ? event.conversation.turns : [];
        setThreadReady(Boolean(event.conversation?.threadId));
        if (!receivedSnapshot.current) {
          receivedSnapshot.current = true;
          setSnapshotReady(true);
        }
        activeTurnId.current = nextTurns.findLast(turn => turn.status === "inProgress")?.id ?? null;
        setTurns(current => mergeAgentTurns(current, nextTurns));
        setLoading(false);
        setError("");
        return;
      }
      if (event.type === "error") setError(event.message || "项目 Agent 实时连接失败");
      if (event.type === "turn" && event.turn) activeTurnId.current = event.turn.id;
      if (event.type === "done" || event.type === "error") {
        const completedId = activeTurnId.current;
        activeTurnId.current = event.type === "done" ? event.turnId || completedId : null;
      }
      setTurns(current => applyAgentEvent(current, event));
    };
    source.onerror = () => {
      if (!receivedSnapshot.current) setError("项目 Agent 实时连接中断，正在重连…");
    };
    return () => source.close();
  }, [projectKey, taskId, streamUnavailable]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !snapshotReady || initializedScroll.current) return;
    scrollConversationToBottom(list);
    initializedScroll.current = true;
    stickToBottom.current = true;
  }, [snapshotReady]);

  useLayoutEffect(() => {
    if (!expandedCardId) {
      return;
    }
    const list = listRef.current;
    const card = expandedCardRef.current;
    if (!list || !card || !snapshotReady) return;
    const measureRemainingHeight = () => {
      const listBounds = list.getBoundingClientRect();
      const cardBounds = card.getBoundingClientRect();
      const cardTop = listBounds.top + 8;
      const topDelta = cardBounds.top - cardTop;
      if (Math.abs(topDelta) > 1) list.scrollTop += topDelta;
      const alignedCardTop = card.getBoundingClientRect().top;
      const available = Math.max(1, Math.floor(listBounds.bottom - alignedCardTop - 8));
      setExpandedCardHeight(current => current === available ? current : available);
    };
    measureRemainingHeight();
    const observer = new ResizeObserver(measureRemainingHeight);
    observer.observe(list);
    window.addEventListener("resize", measureRemainingHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureRemainingHeight);
    };
  }, [expandedCardId, snapshotReady]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !snapshotReady || !initializedScroll.current) return;
    if (expandedCardId) {
      const body = expandedBodyRef.current;
      if (body && expandedCardStickToBottom.current) scrollConversationToBottom(body);
    } else if (stickToBottom.current) {
      scrollConversationToBottom(list);
    }
  }, [snapshotReady, turns, expandedCardId]);

  const toggleCard = (cardId: string) => {
    const next = expandedCardId === cardId ? null : cardId;
    expandedCardStickToBottom.current = true;
    setExpandedCardHeight(null);
    setExpandedCardId(next);
  };
  const onExpandedBodyScroll = (event: UIEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    expandedCardStickToBottom.current = isConversationAtBottom(event.currentTarget);
  };
  const toggleWorkProcess = (cardId: string) => {
    setExpandedWorkProcessIds(current => {
      const next = new Set(current);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  return <ScrollFadeViewport
    ref={listRef}
    className="project-agent-conversation-region"
    viewportClassName="project-agent-conversation"
    role="log"
    aria-label={`${projectName} · ${taskTitle} 的 Agent 对话记录`}
    aria-live="polite"
    onScroll={event => {
      if (event.target !== event.currentTarget) return;
      stickToBottom.current = isConversationAtBottom(event.currentTarget);
    }}
  >
    {streamUnavailable ? <p className="project-agent-error" role="alert">当前环境不支持项目 Agent 实时连接</p> : null}
    {loading && !streamUnavailable ? <p className="project-agent-notice">正在读取此 Plan 任务的 Agent 对话…</p> : null}
    {!loading && turns.length === 0 ? <p className="project-agent-notice">{threadReady ? "此任务的 Agent 对话已就绪，当前暂无对话记录。" : "正在准备此 Plan 任务的 Agent 对话…"}</p> : null}
    {turns.map(turn => <div
      key={turn.id}
      className="project-agent-turn"
      data-turn-status={turn.status}
    >
      {turn.userMessages.map(message => {
        const cardId = `${turn.id}:user:${message.id}`;
        const bodyId = `project-agent-card-${encodeURIComponent(cardId).replaceAll("%", "_")}`;
        const expanded = expandedCardId === cardId;
        return <AgentMessageCard key={message.id} cardId={cardId} bodyId={bodyId} label="主 Agent" timestamp={turn.timestamp} className="project-agent-user-message" expanded={expanded} expandedHeight={expandedCardHeight} expandedCardRef={expandedCardRef} expandedBodyRef={expandedBodyRef} onBodyScroll={onExpandedBodyScroll} onToggle={toggleCard}>
          <MarkdownView className="project-agent-message__content" markdown={message.text}/>
        </AgentMessageCard>;
      })}
      {turn.statusText || turn.workItems.length || turn.finalAnswer ? (() => {
        const cardId = `${turn.id}:agent`;
        const bodyId = `project-agent-card-${encodeURIComponent(cardId).replaceAll("%", "_")}`;
        const workBodyId = `${bodyId}-work`;
        const expanded = expandedCardId === cardId;
        const workProcessExpanded = expandedWorkProcessIds.has(cardId);
        return <AgentMessageCard key={cardId} cardId={cardId} bodyId={bodyId} label="项目 Agent" className="project-agent-agent-message" expanded={expanded} expandedHeight={expandedCardHeight} expandedCardRef={expandedCardRef} expandedBodyRef={expandedBodyRef} onBodyScroll={onExpandedBodyScroll} onToggle={toggleCard}>
          {turn.statusText ? <p className="project-agent-status" role="status">{turn.statusText}</p> : null}
          {turn.workItems.length ? <AgentWorkProcess id={workBodyId} items={turn.workItems} expanded={workProcessExpanded} onToggle={() => toggleWorkProcess(cardId)}/> : null}
          {turn.finalAnswer ? <MarkdownView className="project-agent-message__content" markdown={turn.finalAnswer}/> : null}
        </AgentMessageCard>;
      })() : null}
    </div>)}
    {error ? <p className="project-agent-error" role="alert">{error}</p> : null}
  </ScrollFadeViewport>;
}
