/**
 * L3：Environment 开/关的结构投影。
 * 折叠只投影 SequenceModel；graph 文本不再参与主链。
 * messageMorphKeys 与消息行一一对应，折叠时随存活消息保留。
 */

const { projectSequenceModel } = require("./sequenceModel.cjs");
const { deriveStayEdges } = require("./deriveStayEdges.cjs");

function buildCollapsedDomainSet(moduleEnv, collapsedEnvs, collapsedStubs) {
  const collapsedEnvSet =
    collapsedEnvs instanceof Set ? collapsedEnvs : new Set(collapsedEnvs || []);
  const stubIds = new Set(Object.values(collapsedStubs || {}));
  const collapsedDomain = new Set();
  for (const [dom, env] of Object.entries(moduleEnv || {})) {
    if (!collapsedEnvSet.has(env)) continue;
    if (stubIds.has(dom)) continue;
    collapsedDomain.add(dom);
  }
  return { collapsedEnvSet, collapsedDomain, stubIds };
}

function stubFor(domain, moduleEnv, collapsedStubs) {
  const env = moduleEnv[domain];
  if (env && collapsedStubs[env]) return collapsedStubs[env];
  return domain;
}

/** 单条消息端点改写；若应从主线删除则返回 null */
function projectMessageEndpoints(message, collapsedDomain, moduleEnv, collapsedStubs) {
  if (!message) return null;
  let from = message.from;
  let to = message.to;
  const fromC = collapsedDomain.has(from);
  const toC = collapsedDomain.has(to);
  if (fromC && toC) {
    if (moduleEnv[from] && moduleEnv[from] === moduleEnv[to]) return null;
    from = stubFor(from, moduleEnv, collapsedStubs);
    to = stubFor(to, moduleEnv, collapsedStubs);
  } else if (fromC) {
    from = stubFor(from, moduleEnv, collapsedStubs);
  } else if (toC) {
    to = stubFor(to, moduleEnv, collapsedStubs);
  }
  if (from === to) return null;
  return {
    from,
    to,
    label: message.label,
    dashed: !!message.dashed,
  };
}

/** @deprecated 兼容旧测：单行 graph 消息改写 */
function projectMessageLine(line, collapsedDomain, moduleEnv, collapsedStubs) {
  const m = String(line || "").match(/^(\w+)(->>|-->>)(\w+):\s*(.*)$/);
  if (!m) return line;
  const next = projectMessageEndpoints(
    {
      from: m[1],
      to: m[3],
      label: m[4],
      dashed: m[2] === "-->>",
    },
    collapsedDomain,
    moduleEnv,
    collapsedStubs,
  );
  if (next == null) return null;
  return (
    next.from +
    (next.dashed ? "-->>" : "->>") +
    next.to +
    ": " +
    next.label
  );
}

function applyCollapsedEnvProjection(graph, opts) {
  const oldKeys = Array.isArray(opts.messageMorphKeys)
    ? opts.messageMorphKeys.slice()
    : [];
  const oldCallSites = Array.isArray(opts.messageCallSites)
    ? opts.messageCallSites.slice()
    : [];
  const rawModel = opts.sequenceModel || { actors: [], rows: [] };
  const collapsedEnvs =
    opts.collapsedEnvs instanceof Set
      ? opts.collapsedEnvs
      : new Set(opts.collapsedEnvs || []);
  const moduleEnv = opts.moduleEnv || {};
  const collapsedStubs = opts.collapsedStubs || {};

  const projectedModel = projectSequenceModel(rawModel, {
    collapsedEnvs,
    moduleEnv,
    collapsedStubs,
  });

  function stayFromModel(model, spans) {
    const stageRow = (model.rows || []).find((r) => r.kind === "stage");
    const humanNames = (model.actors || [])
      .filter((a) => a && a.isHuman)
      .map((a) => a.name);
    return deriveStayEdges({
      sequenceModel: model,
      awaitSpans: spans || [],
      humans: humanNames,
      stage: (stageRow && stageRow.label) || "_",
    });
  }

  if (!collapsedEnvs.size) {
    const spans = opts.awaitSpans || [];
    return {
      graph: "",
      awaitSpans: spans,
      stayEdges: stayFromModel(projectedModel, spans),
      messageMorphKeys: oldKeys,
      messageCallSites: oldCallSites,
      sequenceModel: projectedModel,
    };
  }

  const { collapsedDomain } = buildCollapsedDomainSet(
    moduleEnv,
    collapsedEnvs,
    collapsedStubs,
  );

  const oldMsgs = (rawModel.rows || []).filter(
    (r) => r.kind === "message" && r.message,
  );
  const oldToNew = new Map();
  const newKeys = [];
  const newCallSites = [];
  let newIdx = 0;
  for (let i = 0; i < oldMsgs.length; i++) {
    const next = projectMessageEndpoints(
      oldMsgs[i].message,
      collapsedDomain,
      moduleEnv,
      collapsedStubs,
    );
    if (next == null) continue;
    oldToNew.set(i, newIdx);
    newKeys.push(oldKeys[i] || "");
    newCallSites.push(oldCallSites[i] || null);
    newIdx += 1;
  }

  const awaitSpans = [];
  for (const span of opts.awaitSpans || []) {
    let waitDomain = span.waitDomain;
    if (collapsedDomain.has(waitDomain)) {
      waitDomain = stubFor(waitDomain, moduleEnv, collapsedStubs);
    }
    if (collapsedDomain.has(waitDomain)) continue;
    const si = Number(String(span.startMessageId || "").replace(/^msg-/, ""));
    const ei = Number(String(span.endMessageId || "").replace(/^msg-/, ""));
    if (!Number.isInteger(si) || !Number.isInteger(ei)) continue;
    if (!oldToNew.has(si) || !oldToNew.has(ei)) continue;
    const nsi = oldToNew.get(si);
    const nei = oldToNew.get(ei);
    if (nei < nsi) continue;
    awaitSpans.push({
      ...span,
      waitDomain,
      startMessageId: "msg-" + nsi,
      endMessageId: "msg-" + nei,
    });
  }

  // 折叠后消息端点/下标已变：stay 必须按投影后序列重算，不能 remap 旧边。
  const stayEdges = stayFromModel(projectedModel, awaitSpans);

  return {
    graph: "",
    awaitSpans,
    stayEdges,
    messageMorphKeys: newKeys,
    messageCallSites: newCallSites,
    sequenceModel: projectedModel,
  };
}

module.exports = {
  applyCollapsedEnvProjection,
  projectMessageLine,
  projectMessageEndpoints,
};
