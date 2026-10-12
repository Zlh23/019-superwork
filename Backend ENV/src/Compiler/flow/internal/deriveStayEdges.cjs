'use strict';

const { stayPathId } = require("./stayTree.cjs");

/**
 * 从最终可见消息序列 + awaitSpans 推导 stayEdges。
 * 与 emit 帧栈无关；压缩/完整展开同一规则。
 *
 * 规则（每 Domain 独立）：
 * 1. 入站 → anchor = 该消息（await 等待期内除外）
 * 2. 出站 → 只有已有明确 Interface / 消息起点时才挂 stay(anchor→本消息)；然后 anchor = 本消息
 * 3. await(waitDomain)：start 消息仍可出站挂边；其后至 end（含）内该 Domain 不再挂 lit 出站；end 时 anchor = end
 * 4. Human / 自环不产生 stay；缺少 L3 起点时不合成根边
 */

function msgIndex(id) {
  const n = Number(String(id || "").replace(/^msg-/, ""));
  return Number.isInteger(n) ? n : -1;
}

function controlRows(sequenceModel) {
  const rows = (sequenceModel && sequenceModel.rows) || [];
  const out = [];
  for (const row of rows) {
    if (row.kind === "message" && row.message) {
      const id = row.message.id;
      out.push({
        kind: "message",
        id,
        from: String(row.message.from || ""),
        to: String(row.message.to || ""),
        messageIndex: msgIndex(id),
      });
      continue;
    }
    if (row.kind === "note" && row.note) {
      if (row.note.role !== "interface" || !row.note.id) continue;
      const actor = String((row.note.actors || [])[0] || "");
      if (actor) out.push({ kind: "interface", id: row.note.id, actor });
      continue;
    }
    if (row.kind === "switch" && row.decision) {
      out.push({
        kind: "switch",
        id: row.decision.id,
        actor: String(row.decision.actor || ""),
        immediate: (row.decision.cases || []).length > 0 &&
          (row.decision.cases || []).every((c) => c.immediate !== false),
      });
    }
  }
  return out;
}

function humanSet(humans, sequenceModel) {
  const set = new Set(
    (humans || []).map((h) => (typeof h === "string" ? h : h && h.label)).filter(Boolean),
  );
  for (const a of (sequenceModel && sequenceModel.actors) || []) {
    if (a && a.isHuman && a.name) set.add(a.name);
  }
  return set;
}

/**
 * @param {{
 *   sequenceModel: { actors?: any[], rows?: any[] },
 *   awaitSpans?: Array<{ waitDomain: string, startMessageId: string, endMessageId: string }>,
 *   humans?: Array<string | { label: string }>,
 *   stage?: string,
 *   eventKey?: string,
 * }} opts
 */
function deriveStayEdges(opts) {
  const optsIn = opts || {};
  const awaits = optsIn.awaitSpans || [];
  const humans = humanSet(optsIn.humans, optsIn.sequenceModel);
  const pathId = stayPathId(optsIn.stage || "_", optsIn.eventKey || "_");
  const pathForAnchor = (point) => {
    if (point?.kind !== "message") return null;
    const key = (optsIn.messageMorphKeys || [])[msgIndex(point.id)];
    const parts = String(key || "").split("\x1f");
    return parts[0] === "m" && parts.length >= 3
      ? stayPathId(parts[1], parts[2]) : null;
  };

  /** @type {Map<string, string|null>} */
  const anchor = new Map();
  const edges = [];
  let seq = 0;

  const anchorOf = (kind, id) => ({ kind, id });

  function isHuman(name) {
    return !name || humans.has(name);
  }

  /** start 之后、end 之内（含 end）：等待中，不出 lit */
  function awaitingAt(domain, index) {
    for (const span of awaits) {
      if (String(span.waitDomain || "") !== domain) continue;
      const s = msgIndex(span.startMessageId);
      const e = msgIndex(span.endMessageId);
      if (s < 0 || e < 0) continue;
      if (index > s && index <= e) return span;
    }
    return null;
  }

  function isAwaitEnd(domain, index) {
    for (const span of awaits) {
      if (String(span.waitDomain || "") !== domain) continue;
      if (msgIndex(span.endMessageId) === index) return true;
    }
    return false;
  }

  function pushEdge(actorId, fromAnchor, toAnchor) {
    if (!actorId || !toAnchor || !toAnchor.id) return;
    if (fromAnchor && fromAnchor.kind === toAnchor.kind && fromAnchor.id === toAnchor.id) return;
    if (edges.some((e) => e.actorId === actorId && e.toAnchor?.kind === toAnchor.kind && e.toAnchor?.id === toAnchor.id)) {
      return;
    }
    const id = "stay-" + seq;
    edges.push({
      id,
      seq: ++seq,
      pathId: pathForAnchor(toAnchor) || pathForAnchor(fromAnchor) || pathId,
      actorId,
      fromAnchor: fromAnchor || null,
      toAnchor,
      parentId: null,
      children: [],
      fromEvent: null,
      callSiteId: null,
    });
  }

  // sequenceModel 提供 interface / switch 的真实时序端点。这里完成语义推导，
  // L4 只把稳定 id 映射为坐标，禁止再按距离猜端点。
  const terminal = new Map();
  for (const item of controlRows(optsIn.sequenceModel)) {
      if (item.kind === "interface") {
        if (isHuman(item.actor)) continue;
        const point = anchorOf("interface", item.id);
        if (!anchor.has(item.actor)) anchor.set(item.actor, point);
        else terminal.set(item.actor, point);
        continue;
      }
      if (item.kind === "switch") {
        if (!isHuman(item.actor) && item.immediate && anchor.has(item.actor)) {
          terminal.set(item.actor, anchorOf("switch", item.id));
        }
        continue;
      }

      const { from, to, id, messageIndex: i } = item;
      if (!from || !to || from === to) continue;
      const point = anchorOf("message", id);
      if (!isHuman(from) && !awaitingAt(from, i)) {
        // 没有 L3 合法起点就不造根 lit；禁止交给 L4 按几何猜接口。
        if (anchor.has(from)) pushEdge(from, anchor.get(from), point);
        anchor.set(from, point);
        terminal.delete(from);
      }
      if (!isHuman(to)) {
        if (isAwaitEnd(to, i) || !awaitingAt(to, i)) {
          anchor.set(to, point);
          terminal.delete(to);
        }
      }
  }
  for (const [actorId, toAnchor] of terminal) {
    pushEdge(actorId, anchor.get(actorId) || null, toAnchor);
  }
  return edges;
}

module.exports = { deriveStayEdges };
