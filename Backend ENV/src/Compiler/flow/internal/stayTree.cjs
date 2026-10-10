/**
 * stayPathId 与可选帧栈 recorder（过渡保留）。
 * 权威 lit 边由 deriveStayEdges（可见消息 + awaitSpans）产出，不再依赖本帧栈挂边。
 */

function stayPathId(stage, eventKey) {
  const rootEvent = String(eventKey || "_").split(">")[0];
  return String(stage || "_") + "\x1f" + rootEvent;
}

function createStayRecorder(opts) {
  const getStage = opts.getStage;
  const getEventKey = opts.getEventKey;
  const edges = [];
  let seq = 0;
  /** @type {Array<{ actor: string, pathId: string, awaitBroken: boolean, anchorMsgId: string|null, openForkIds: string[], entryEvent: string|null, callSiteId: string|null }>} */
  const stack = [];

  function top() {
    return stack.length ? stack[stack.length - 1] : null;
  }

  function pushFrame(actor, callSiteId) {
    if (!actor) return;
    stack.push({
      actor: String(actor),
      pathId: stayPathId(getStage(), getEventKey()),
      awaitBroken: false,
      anchorMsgId: null,
      openForkIds: [],
      entryEvent: null,
      callSiteId: callSiteId || null,
    });
  }

  /** 顶层自主 event：本帧 lit 树的根是 in-event，不是第一条消息 */
  function markEntryEvent(actor, eventName) {
    const frame = findFrame(actor);
    if (!frame) return;
    const name = String(eventName || "").trim();
    if (name) frame.entryEvent = name;
  }

  function popFrame(actor) {
    if (!stack.length) return;
    if (actor && stack[stack.length - 1].actor !== actor) {
      // 容错：找到匹配帧再弹
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].actor === actor) {
          stack.splice(i, 1);
          return;
        }
      }
    }
    stack.pop();
  }

  function addEdge(actor, fromMsgId, toMsgId, parentId) {
    const frame = top();
    const pathId = (frame && frame.pathId) || stayPathId(getStage(), getEventKey());
    const id = "stay-" + seq;
    const edge = {
      id,
      seq: ++seq,
      pathId,
      actorId: actor,
      fromMessageId: fromMsgId || null,
      toMessageId: toMsgId,
      parentId: parentId || null,
      children: [],
      // 无 from 消息时：根边挂在入口 in-event 上（L4 投影到 in-tag Y）
      fromEvent: !fromMsgId && frame && frame.entryEvent ? frame.entryEvent : null,
      callSiteId: (frame && frame.callSiteId) || null,
    };
    edges.push(edge);
    if (parentId) {
      const p = edges.find((e) => e.id === parentId);
      if (p) p.children.push(id);
    }
    return edge;
  }

  /** 本 Domain 出站：挂一条 stay（同锚点多出站 = 树叉兄弟，动画并行） */
  function onOutbound(from, toMsgId) {
    const frame = findFrame(from);
    if (!frame) return;
    if (frame.awaitBroken) return;
    // 同一出站消息只挂一条（避免帧栈重复）
    if (edges.some((e) => e.actorId === from && e.toMessageId === toMsgId)) {
      return;
    }
    const edge = addEdge(from, frame.anchorMsgId, toMsgId, null);
    frame.openForkIds.push(edge.id);
  }

  /** 入站落到本 Domain：新锚点（回程/hop）；清掉 fork 批 */
  function onInbound(to, msgId) {
    const frame = findFrame(to);
    if (!frame) return;
    frame.anchorMsgId = msgId;
    frame.openForkIds = [];
    frame.awaitBroken = false;
  }

  function findFrame(actor) {
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].actor === actor) return stack[i];
    }
    return null;
  }

  function onAwaitBegin(waitDomain) {
    const frame = findFrame(waitDomain);
    if (!frame) return;
    frame.awaitBroken = true;
    frame.openForkIds = [];
  }

  function onAwaitEnd(waitDomain, endMsgId) {
    const frame = findFrame(waitDomain);
    if (!frame) return;
    frame.awaitBroken = false;
    frame.anchorMsgId = endMsgId || frame.anchorMsgId;
    frame.openForkIds = [];
  }

  /** 被调方：call 消息 → return 消息 一条 callee stay */
  function onCalleeStay(callee, callMsgId, returnMsgId) {
    if (!callee || !callMsgId || !returnMsgId) return;
    addEdge(callee, callMsgId, returnMsgId, null);
  }

  return {
    edges,
    pushFrame,
    popFrame,
    markEntryEvent,
    onOutbound,
    onInbound,
    onAwaitBegin,
    onAwaitEnd,
    onCalleeStay,
  };
}

module.exports = {
  createStayRecorder,
  stayPathId,
};
