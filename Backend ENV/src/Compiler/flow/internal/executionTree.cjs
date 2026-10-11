'use strict';
const { stayPathId } = require('./stayTree.cjs');

/** Compilation trace → ordered invocation tree. No geometry or UI state is read. */
function buildExecutionTree({ sequenceModel, stayEdges = [], callStructure }) {
  const root = { kind: 'sequence', id: 'execution', children: [] };
  const paths = new Map();
  const seenStays = new Set();
  let messageIndex = 0, noteIndex = 0, switchIndex = 0, invocationIndex = 0;
  const stages = new Set((sequenceModel.rows || []).filter(r => r.kind === 'stage').map(r => r.label));
  const siteChain = (id) => {
    const out = [], seen = new Set();
    while (id && !seen.has(id)) {
      seen.add(id);
      const node = callStructure?.nodes?.[id];
      if (!node) break;
      if (['callSite', 'stageScope'].includes(node.kind)) out.unshift(node.id);
      id = node.parentId;
    }
    return out;
  };
  function append(scope, leaf) {
    const pathId = stayPathId(scope?.stage || '_', scope?.eventKey || '_');
    let state = paths.get(pathId);
    if (!state) {
      const path = { kind: 'sequence', id: `path:${pathId}`, pathId, children: [] };
      root.children.push(path);
      state = { path, chain: [], stack: [path] };
      paths.set(pathId, state);
    }
    const sites = scope?.callSites || siteChain(scope?.callSiteId);
    const groups = [];
    const addBranches = (siteId) => {
      for (const branch of scope?.branches || []) {
        if (branch.atSiteId !== siteId) continue;
        groups.push({ key: branch.id, kind: branch.kind, id: branch.id,
          ...(branch.selected ? { selectedChildId: branch.armId } : {}) });
        groups.push({ key: branch.armId, kind: 'sequence', id: branch.armId, label: branch.label });
      }
    };
    addBranches(null);
    for (const siteId of sites) {
      const site = callStructure.nodes[siteId];
      groups.push({ key: siteId, kind: 'sequence', domain: site.domain, ...(site.kind === "stageScope" ? { stageScope: true, scopeId: site.id, behavior: site.interface } : { callSiteId: site.id, interface: site.interface }) });
      addBranches(siteId);
    }
    const chain = groups.map(g => g.key);
    let common = 0;
    while (common < chain.length && common < state.chain.length && chain[common] === state.chain[common]) common++;
    state.stack.length = common + 1;
    for (let i = common; i < groups.length; i++) {
      const { key, ...group } = groups[i];
      const invocation = { ...group, id: group.id || `invocation:${invocationIndex++}`, children: [] };
      state.stack.at(-1).children.push(invocation);
      state.stack.push(invocation);
    }
    state.chain = chain;
    state.stack.at(-1).children.push(leaf);
  }
  for (const row of sequenceModel.rows || []) {
    let anchor, leaf;
    if (row.kind === 'execution-step') {
      append(row.executionScope, { kind: 'step', id: row.step.id, text: row.step.text });
      continue;
    }
    if (row.kind === 'message') {
      anchor = { kind: 'message', id: row.message.id || `msg-${messageIndex}` };
      messageIndex++;
      leaf = { kind: 'message', id: anchor.id };
    } else if (row.kind === 'note') {
      if (stages.has(row.note.text)) continue;
      anchor = { kind: 'interface', id: row.note.id || `note-${noteIndex}` };
      noteIndex++;
      leaf = { kind: 'element', id: anchor.id };
    } else if (row.kind === 'switch') {
      anchor = { kind: 'switch', id: row.decision.id || `switch-${switchIndex}` };
      switchIndex++;
      leaf = { kind: 'element', id: anchor.id };
    } else continue;
    const stays = stayEdges.filter(e => !seenStays.has(e.id) && e.toAnchor?.kind === anchor.kind && e.toAnchor?.id === anchor.id);
    if (anchor.kind === 'interface') append(row.executionScope, leaf);
    for (const stay of stays) {
      seenStays.add(stay.id);
      append(row.executionScope, { kind: 'stay', id: stay.id });
    }
    if (anchor.kind !== 'interface') append(row.executionScope, leaf);
  }
  return root;
}
/** Explicit compiled ownership; unrelated neighbouring rows never imply membership. */
function projectExpansionMembership({ sequenceModel, callStructure, rootCallSiteId, steps = [] }) {
  const stepIds = new Set(steps.map(step => step.stepId).filter(Boolean));
  const stepMessageIds = Object.fromEntries([...stepIds].map(id => [id, []]));
  const messageIds = [];
  const ancestors = (id) => {
    const chain = new Set();
    while (id && !chain.has(id)) {
      chain.add(id);
      id = callStructure?.nodes?.[id]?.parentId;
    }
    return chain;
  };
  for (const row of sequenceModel.rows || []) {
    if (row.kind !== 'message') continue;
    const scope = row.executionScope || {};
    const chain = ancestors(scope.callSiteId);
    for (const id of scope.callSites || []) for (const parent of ancestors(id)) chain.add(parent);
    const direct = row.message.callSiteId;
    for (const parent of ancestors(direct)) chain.add(parent);
    const owners = [...stepIds].filter(id => chain.has(id) || direct === id);
    if (!owners.length && !(rootCallSiteId && chain.has(rootCallSiteId))) continue;
    messageIds.push(row.message.id);
    for (const id of owners) stepMessageIds[id].push(row.message.id);
  }
  return { messageIds, stepMessageIds };
}
module.exports = { buildExecutionTree, projectExpansionMembership };
