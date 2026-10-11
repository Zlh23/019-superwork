'use strict';

/**
 * SequenceModel：L3 结构化序列（Layout 唯一输入）。
 * emit 边推边记；collapse 直接投影；不再依赖 project 再 parse graph。
 */

function normalizeTypeLabel(text) {
  return String(text || "").replace(
    /\{\{\s*([A-Z][A-Za-z0-9_]*)\s*\}\}/g,
    "«$1»",
  );
}

function createSequenceRecorder() {
  const actors = [];
  const seen = Object.create(null);
  const rows = [];
  let boxEnv = "";
  let stageDepth = 0;
  let pendingStageLabel = "";

  function addActor(name, isHuman, envName) {
    if (!name || seen[name]) return;
    seen[name] = true;
    actors.push({
      name,
      isHuman: !!isHuman,
      envName: isHuman ? "" : envName || "",
    });
  }

  function ingest(line, executionScope) {
    const start = rows.length;
    ingestRaw(line);
    for (let i = start; i < rows.length; i++) rows[i].executionScope = { ...executionScope };
  }

  function ingestRaw(line) {
    const raw = String(line || "").trim();
    if (!raw) return;
    if (/^sequenceDiagram\b/i.test(raw)) return;

    const actorM = raw.match(/^actor\s+(\S+)/i);
    if (actorM) {
      addActor(actorM[1], true, "");
      return;
    }

    const boxM = raw.match(/^box\s+(?:transparent\s+)?(.+)$/i);
    if (boxM) {
      boxEnv = boxM[1].trim();
      return;
    }
    if (/^end\b/i.test(raw)) {
      if (stageDepth > 0) {
        stageDepth -= 1;
        return;
      }
      boxEnv = "";
      return;
    }

    const partM = raw.match(/^participant\s+(\S+)(?:\s+as\s+(\S+))?/i);
    if (partM) {
      addActor(partM[2] || partM[1], false, boxEnv);
      return;
    }

    if (/^rect\b/i.test(raw)) {
      stageDepth += 1;
      pendingStageLabel = "";
      return;
    }

    const noteM = raw.match(/^Note\s+over\s+([^:]+):\s*(.*)$/i);
    if (noteM) {
      const span = noteM[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const text = normalizeTypeLabel(String(noteM[2] || "").trim());
      if (
        stageDepth > 0 &&
        !pendingStageLabel &&
        span.length >= 2 &&
        !/^(?:in-event|out-event|interface|interface-step|event)\b/i.test(text)
      ) {
        pendingStageLabel = text;
        rows.push({ kind: "stage", label: text });
        return;
      }
      rows.push({ kind: "note", note: { actors: span, text } });
      return;
    }

    const msgM = raw.match(/^(\w+)\s*(-->>|->>)\s*(\w+)\s*:\s*(.*)$/);
    if (msgM) {
      const from = msgM[1];
      const to = msgM[3];
      rows.push({
        kind: "message",
        message: {
          from,
          to,
          label: normalizeTypeLabel(String(msgM[4] || "").trim()),
          dashed: msgM[2] === "-->>",
        },
      });
      addActor(from, false, "");
      addActor(to, false, "");
    }
  }

  function snapshot() {
    return {
      actors: actors.map((a) => ({
        name: a.name,
        isHuman: a.isHuman,
        envName: a.envName,
      })),
      rows: rows.slice(),
    };
  }

  /** 给最近一条带端口（label 含 " / "）的跨域 hop 追加后缀（如 · event Http.In） */
  function annotateLastPortHop(suffix) {
    const tag = String(suffix || "").trim();
    if (!tag) return false;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (row.kind !== "message" || !row.message) continue;
      const label = String(row.message.label || "");
      if (!/\s\/\s/.test(label)) continue;
      row.message.label = label.replace(/\s*$/, "") + " " + tag;
      return true;
    }
    return false;
  }

  function addSwitch(actor, expression, cases, executionScope) {
    const owner = String(actor || "").trim();
    const value = normalizeTypeLabel(String(expression || "").trim());
    const branches = (cases || [])
      .map((item) => ({
        label: String(item.label || "").trim(),
        target: String(item.target || "").trim(),
        immediate: item.immediate !== false,
      }))
      .filter((item) => item.label);
    if (!owner || !value || !branches.length) return;
    rows.push({ executionScope: { ...executionScope }, kind: "switch", decision: { actor: owner, expression: value, cases: branches } });
  }

  function addExecutionStep(step, executionScope) {
    rows.push({ kind: "execution-step", step: { id: step.opId, text: step.text || "" }, executionScope: { ...executionScope } });
  }
  return { ingest, snapshot, addActor, annotateLastPortHop, addSwitch, addExecutionStep };
}

/**
 * 当前投影只保留真正参与可见语义的 actor。
 *
 * Environment 的完整 Domain 清单属于声明层，不能直接变成每个 stage 的空车道。
 * stage 行本身不引用 actor；消息与 note（Interface / Tag / 普通语义注释）才决定
 * 当前 sequenceModel 需要哪些 participant。顺序仍沿用声明顺序。
 */
function pruneIdleActors(model) {
  if (!model) return { actors: [], rows: [] };
  const used = new Set();
  for (const row of model.rows || []) {
    if (row.kind === "message" && row.message) {
      if (row.message.from) used.add(row.message.from);
      if (row.message.to) used.add(row.message.to);
      continue;
    }
    if (row.kind === "note" && row.note) {
      for (const name of row.note.actors || []) {
        if (name) used.add(name);
      }
    }
    if (row.kind === "switch" && row.decision?.actor) {
      used.add(row.decision.actor);
    }
  }
  return {
    actors: (model.actors || []).filter((actor) => used.has(actor.name)),
    rows: (model.rows || []).slice(),
  };
}

/**
 * 折叠投影 SequenceModel（与 graph 折叠规则对齐）。
 */
function projectSequenceModel(model, opts) {
  const collapsedEnvs =
    opts.collapsedEnvs instanceof Set
      ? opts.collapsedEnvs
      : new Set(opts.collapsedEnvs || []);
  if (!model || !collapsedEnvs.size) {
    return model
      ? {
          actors: model.actors.slice(),
          rows: model.rows.slice(),
        }
      : { actors: [], rows: [] };
  }

  const moduleEnv = opts.moduleEnv || {};
  const collapsedStubs = opts.collapsedStubs || {};
  const stubIds = new Set(Object.values(collapsedStubs));
  const collapsedDomain = new Set();
  for (const [dom, env] of Object.entries(moduleEnv)) {
    if (!collapsedEnvs.has(env)) continue;
    if (stubIds.has(dom)) continue;
    collapsedDomain.add(dom);
  }

  function stubFor(domain) {
    const env = moduleEnv[domain];
    if (env && collapsedStubs[env]) return collapsedStubs[env];
    return domain;
  }

  const actors = [];
  const seen = Object.create(null);
  function pushActor(name, isHuman, envName) {
    if (!name || seen[name]) return;
    if (collapsedDomain.has(name)) return;
    seen[name] = true;
    actors.push({
      name,
      isHuman: !!isHuman,
      envName: isHuman ? "" : envName || "",
    });
  }

  // 保留原 actor 顺序；折叠 env 在第一个成员的原槽位换成唯一 stub。
  // 不能先删除 Domain、再把 stub 追加到尾部，否则 Layout 会把后续
  // Environment 整组前移，并把折叠 Environment 排到最右侧。
  for (const a of model.actors || []) {
    if (a.isHuman) {
      pushActor(a.name, true, "");
      continue;
    }
    const envName = a.envName || moduleEnv[a.name] || "";
    if (collapsedEnvs.has(envName) || collapsedDomain.has(a.name)) {
      const stub = collapsedStubs[envName];
      if (stub) pushActor(stub, false, envName);
      continue;
    }
    pushActor(a.name, false, envName);
  }
  // 兼容没有任何原始 actor 的空 Environment；正常 Environment 的 stub
  // 已在上面的原位置插入，这里不会重复。
  for (const envName of collapsedEnvs) {
    const stub = collapsedStubs[envName];
    if (!stub) continue;
    // Layout 用 stub id；envName 挂在 envName 字段供上色/折叠
    if (!seen[stub]) {
      seen[stub] = true;
      actors.push({ name: stub, isHuman: false, envName });
    }
  }

  const rows = [];
  for (const row of model.rows || []) {
    if (row.kind === "execution-step") { rows.push({ ...row }); continue; }
    if (row.kind === "stage") {
      rows.push({ ...row, kind: "stage", label: row.label });
      continue;
    }
    if (row.kind === "note") {
      const names = (row.note.actors || []).slice();
      if (names.length === 1) {
        if (collapsedDomain.has(names[0])) continue;
        rows.push({
          ...row,
          kind: "note",
          note: { actors: names, text: row.note.text },
        });
        continue;
      }
      const mapped = [];
      for (const n of names) {
        let id = n;
        if (collapsedDomain.has(n)) id = stubFor(n);
        if (collapsedDomain.has(id)) continue;
        if (mapped[mapped.length - 1] === id) continue;
        mapped.push(id);
      }
      if (!mapped.length) continue;
      const span =
        mapped.length === 1
          ? [mapped[0]]
          : [mapped[0], mapped[mapped.length - 1]];
      rows.push({
        ...row,
        kind: "note",
        note: { actors: span, text: row.note.text },
      });
      continue;
    }
    if (row.kind === "switch") {
      const actor = collapsedDomain.has(row.decision.actor)
        ? stubFor(row.decision.actor)
        : row.decision.actor;
      rows.push({
        ...row,
        kind: "switch",
        decision: {
          actor,
          expression: row.decision.expression,
          cases: (row.decision.cases || []).map((item) => ({ ...item })),
        },
      });
      continue;
    }
    if (row.kind === "message") {
      let from = row.message.from;
      let to = row.message.to;
      const fromC = collapsedDomain.has(from);
      const toC = collapsedDomain.has(to);
      if (fromC && toC) {
        if (moduleEnv[from] && moduleEnv[from] === moduleEnv[to]) continue;
        from = stubFor(from);
        to = stubFor(to);
      } else if (fromC) {
        from = stubFor(from);
      } else if (toC) {
        to = stubFor(to);
      }
      if (from === to) continue;
      rows.push({
        ...row,
        kind: "message",
        message: {
          from,
          to,
          label: row.message.label,
          dashed: !!row.message.dashed,
        },
      });
    }
  }

  return { actors, rows };
}

/** 调试/测试：SequenceModel → sequenceDiagram 文本 */
function serializeSequenceModel(model) {
  const lines = ["sequenceDiagram"];
  const byEnv = Object.create(null);
  for (const a of (model && model.actors) || []) {
    if (a.isHuman) {
      lines.push("actor " + a.name);
      continue;
    }
    const env = a.envName || "_";
    if (!byEnv[env]) byEnv[env] = [];
    byEnv[env].push(a);
  }
  for (const env of Object.keys(byEnv)) {
    if (env === "_") {
      for (const a of byEnv[env]) {
        lines.push("participant " + a.name + " as " + a.name);
      }
      continue;
    }
    lines.push("box transparent " + env);
    for (const a of byEnv[env]) {
      // 折叠 stub：别名用 ENV 名（与旧 Mermaid graph 一致，便于测试/调试读）
      const alias = /^_E\d+$/.test(a.name) && a.envName ? a.envName : a.name;
      lines.push("participant " + a.name + " as " + alias);
    }
    lines.push("end");
  }
  let inStage = false;
  for (const row of (model && model.rows) || []) {
    if (row.kind === "stage") {
      if (inStage) lines.push("end");
      lines.push("rect rgb(35, 35, 35)");
      // span note for stage label — approximate with first/last actor
      const names = ((model && model.actors) || [])
        .filter((a) => !a.isHuman || true)
        .map((a) => a.name);
      const left = names[0] || "A";
      const right = names[names.length - 1] || left;
      lines.push(
        "Note over " +
          (left === right ? left : left + "," + right) +
          ": " +
          row.label,
      );
      inStage = true;
      continue;
    }
    if (row.kind === "note") {
      lines.push(
        "Note over " + row.note.actors.join(",") + ": " + row.note.text,
      );
      continue;
    }
    if (row.kind === "switch") {
      lines.push(
        "Switch over " + row.decision.actor + ": " + row.decision.expression +
        " :: " + (row.decision.cases || []).map((item) => item.label + "=>" + item.target).join(" | "),
      );
      continue;
    }
    if (row.kind === "message") {
      const arrow = row.message.dashed ? "-->>" : "->>";
      lines.push(
        row.message.from +
          arrow +
          row.message.to +
          ": " +
          row.message.label,
      );
    }
  }
  if (inStage) lines.push("end");
  return lines.join("\n");
}


function annotateSequencePresentation(model, humanLabels = [], messageCallSites = [], moduleEnv = {}, exportNames = [], collapsedStubs = {}) {
  const { sortEnvNamesForSequence } = require("./envVisualOrder.cjs");
  const humans = new Set(humanLabels.map(h => typeof h === "string" ? h : h.label));
  const exports = new Set(exportNames);
  const ports = new Set(Object.values(collapsedStubs));
  for (const actor of model.actors) {
    actor.isHuman = !!actor.isHuman || humans.has(actor.name);
    actor.envName = actor.isHuman ? "" : actor.envName || moduleEnv[actor.name] || "";
    actor.collapsed = ports.has(actor.name);
    actor.kind = actor.isHuman ? "human" : ports.has(actor.name) ? "port" : exports.has(actor.name) ? "export" : actor.envName ? "module" : "unknown";
  }
  model.environmentOrder = sortEnvNamesForSequence([...new Set(model.actors.map(a => a.envName).filter(Boolean))]);
  const roles = [[/^async\/open\b/i,"async-open"],[/^async\/close\b/i,"async-close"],[/^await\/open\b/i,"await-open"],[/^await\/close\b/i,"await-close"],[/^(?:mount|unmount)\b/i,"mount"],[/^in-event\s+/i,"event-in"],[/^out-event\s+/i,"event-out"],[/^event\s+/i,"event"],[/^interface-step\s+/i,"interface-step"],[/^interface\s+/i,"interface"],[/^tabs\/group\s+/i,"tabs-group"]];
  const envByActor = new Map([...Object.entries(moduleEnv), ...model.actors.map(actor => [actor.name, actor.envName])]);
  let messageIndex = 0, noteIndex = 0, decisionIndex = 0;
  const stages = new Set(model.rows.filter(row => row.kind === "stage").map(row => row.label));
  for (const row of model.rows) {
    if (row.kind === "message") {
      const message = row.message;
      message.id = "msg-" + messageIndex;
      message.pathId = require("./stayTree.cjs").stayPathId(row.executionScope?.stage, row.executionScope?.eventKey);
      message.selfLoop = message.from === message.to || /^event\s+/i.test(message.label) || /^(coroutine|thread)\s*$/i.test(message.label.trim());
      const payloadHead = message.label.replace(/\s*·\s*event\s+.+$/i, "").split(/\s*\/\s*/)[0].trim();
      const payload = /^«[^»]+»$/.test(payloadHead) || /^\{\{/.test(payloadHead) || /^\$\{/.test(payloadHead);
      const cross = envByActor.get(message.from) && envByActor.get(message.to) && envByActor.get(message.from) !== envByActor.get(message.to);
      message.kind = payload && cross ? "hop" : message.dashed ? "return" : message.label ? "call" : "other";
      message.callSiteId = messageCallSites[messageIndex++] || null;
      const raw = String(message.label || "").trim();
      const plain = raw.replace(/\{\{\s*([A-Z][A-Za-z0-9_]*)\s*\}\}|«([A-Z][A-Za-z0-9_]*)»|__TYPE_([A-Z][A-Za-z0-9_]*)__/g, (_, a,b,c) => a||b||c).replace(/\s+/g," ");
      message.role = /^[#＃]/.test(raw) ? "annotate" : /^request\s+/i.test(raw) ? "request" : /^~>\s*/.test(raw) ? "sub" : /^return\s+/i.test(raw) ? "return" : /^[A-Z][A-Za-z0-9_]*$/.test(plain) || /^\{\{/.test(raw) ? "payload" : "call";
      continue;
    }
    if (row.kind === "switch") { row.decision.id = "switch-" + decisionIndex++; continue; }
    if (row.kind !== "note") continue;
    if (!stages.has(row.note.text)) row.note.id = "note-" + noteIndex++;
    const note = row.note, raw = note.text;
    note.role = stages.has(raw) ? "stage" : roles.find(([pattern]) => pattern.test(raw))?.[1] || (humans.has(raw) || humans.has(raw.replace(/\(\)\s*$/, "").trim()) ? "human" : /^(?:start|finish|play|frame|tick)\(\)$/i.test(raw) ? "interface" : "plain");
    if (["event-in", "event-out", "event"].includes(note.role)) note.eventName = raw.replace(/^(?:in-event|out-event|event)\s+/i, "").trim();
    const match = raw.match(/^interface-step\s+(\S+)\s+::\s+([\s\S]+)$/i);
    note.displayText = match ? match[2].trim() : raw;
    if (note.role === "interface") {
      note.interfaceLabel = raw.replace(/^(?:interface|method)\s+/i, "").replace(/\s*·\s*.*$/, "").trim();
      const domain = note.actors[0];
      note.interfaceTarget = { envName: envByActor.get(domain) || "", domain, interface: note.interfaceLabel.replace(/\(.*$/, "").trim() };
    }
    if (match) {
      try { note.interfaceStepId = decodeURIComponent(match[1]); } catch { note.interfaceStepId = match[1]; }
    }
  }
  const { stayPathId } = require("./stayTree.cjs");
  model.rows.forEach((row, index) => {
    if (row.kind !== "switch") return;
    const path = stayPathId(row.executionScope?.stage, row.executionScope?.eventKey);
    for (const following of model.rows.slice(index + 1)) {
      if (following.kind === "stage") break;
      if (stayPathId(following.executionScope?.stage, following.executionScope?.eventKey) !== path) continue;
      if (following.kind === "message") row.decision.continuationAnchor = {kind:"message",id:following.message.id};
      if (following.kind === "note" && following.note.role === "interface") row.decision.continuationAnchor = {kind:"interface",id:following.note.id};
    }
  });
  model.pathTerminals = {};
  for (const row of model.rows) {
    const path = stayPathId(row.executionScope?.stage, row.executionScope?.eventKey);
    if (row.kind === "message") model.pathTerminals[path] = {kind:"message",id:row.message.id};
    else if (row.kind === "note" && ["interface", "event-in"].includes(row.note.role)) model.pathTerminals[path] = {kind:"interface",id:row.note.id};
  }
  const asyncStacks = new Map();
  for (const row of model.rows) {
    if (row.kind !== "note") continue;
    const note = row.note;
    note.mountBoundary = ["mount", "async-open", "human-close"].includes(note.role)
      || (note.role === "interface" && /·\s*(?:mount|unmount)\b/i.test(note.text));
    if (note.role === "async-open") {
      const parsed = note.text.match(/^async\/open\s+(coroutine|thread)\s+([A-Za-z_]\w*)\s+(.+)$/i);
      if (!parsed) continue;
      const domain = parsed[2];
      note.asyncFrame = {kind: parsed[1].toLowerCase(), domain, label: `${parsed[1]} ${domain} ${parsed[3].trim()}`};
      const stack = asyncStacks.get(domain) || [];
      stack.push(note);
      asyncStacks.set(domain, stack);
    } else if (note.role === "async-close") {
      const domain = note.text.match(/^async\/close\s+(\w+)/i)?.[1] || note.actors[0];
      const open = asyncStacks.get(domain)?.pop();
      if (open) open.asyncFrame.closeNoteId = note.id;
    }
  }
  const claimed = new Set();
  model.rows.forEach((row, index) => {
    if (row.kind !== "message") return;
    const message = row.message;
    if (message.from === message.to) return;
    for (const other of [model.rows[index + 1], model.rows[index - 1]]) {
      if (other?.kind === "note" && other.note.role === "interface" && other.note.actors.includes(message.to) && !claimed.has(other.note.id)) {
        message.targetInterfaceNoteId = other.note.id;
        claimed.add(other.note.id);
        break;
      }
    }
  });
  return model;
}

/** Resolve only explicitly declared Stage targets; ambiguity is not a proof. */
function projectOutputDecision(model, blocks, stage, output) {
  const matches = [];
  for (const row of model?.rows || []) {
    if (row.kind !== "switch" || !row.decision.id || row.executionScope?.stage !== stage) continue;
    if (output.pathId && require("./stayTree.cjs").stayPathId(row.executionScope?.stage, row.executionScope?.eventKey) !== output.pathId) continue;
    if (output.switchExpression && output.switchExpression !== row.decision.expression) continue;
    for (const branch of row.decision.cases || []) {
      const destination = (blocks || []).find(block => block.label === branch.target);
      if (!destination?.inputs?.some(input => input.domain === output.domain && input.interface === output.interface)) continue;
      if (output.condition && output.condition !== branch.label) continue;
      matches.push({id: row.decision.id, immediate: branch.immediate !== false, label: branch.label});
    }
  }
  return {ambiguous: matches.length > 1, anchor: matches.length === 1 ? matches[0] : undefined};
}

function projectOutputTerminal(model, stage, output) {
  const terminals = model?.pathTerminals || {};
  if (output.pathId) return terminals[output.pathId];
  const candidates = Object.entries(terminals).filter(([path]) => path.startsWith(stage + "\x1f"));
  return candidates.length === 1 ? candidates[0][1] : undefined;
}

function projectInputAnchor(model, stage, input) {
  const matches = (model?.rows || []).filter(row =>
    row.kind === "note" && row.note.role === "interface" && row.note.id &&
    row.executionScope?.stage === stage && (row.executionScope?.eventKey || "_") === "_" &&
    row.note.interfaceTarget?.domain === input.domain && row.note.interfaceTarget?.interface === input.interface);
  return matches.length === 1 ? {kind: "interface", id: matches[0].note.id} : undefined;
}

module.exports = {
  projectInputAnchor,
  projectOutputTerminal,
  projectOutputDecision,
  annotateSequencePresentation,
  normalizeTypeLabel,
  createSequenceRecorder,
  pruneIdleActors,
  projectSequenceModel,
  serializeSequenceModel,
};
