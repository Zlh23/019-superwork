"use strict";

/**
 * emit 运行时：emitLine / env box / port-in / sequenceOps / emitCore / stage 发射。
 */

const { applyCollapsedEnvProjection } = require("./collapse.cjs");
const { createStayRecorder, stayPathId } = require("./stayTree.cjs");
const { deriveStayEdges } = require("./deriveStayEdges.cjs");
const { projectNoteSteps, projectNoteSegments } = require("./projectNoteSegments.cjs");
const { buildExecutionTree, projectExpansionMembership } = require("./executionTree.cjs");
const {
  annotateSequencePresentation,
  createSequenceRecorder,
  pruneIdleActors,
} = require("./sequenceModel.cjs");
const { isAsyncFrame, typeKey, interfaceBodyOf } = require("./shared.cjs");
const {
  actorOf,
  mapActor,
  hasActorRemap,
  isLinkTypeLabel,
  interfaceBoxName,
  emitWireType,
  emitAnnotate,
} = require("./emitWires.cjs");
const { emitAsyncFrameAsSelfTick } = require("./emitAsyncFrames.cjs");
const { projectSequenceOps } = require("./sequenceOps.cjs");
const {
  interfaceBodySteps,
  interfaceOps,
  ifaceKey,
} = require("./callStructure.cjs");
const { entryDomainOf } = require("./emitWalk.cjs");
const { sortEnvsForSequence } = require("./envVisualOrder.cjs");

function runEmitRuntime(ctx) {
  const warnings = ctx.warnings;
  const envs = sortEnvsForSequence(ctx.envs);
  const humans = ctx.humans;
  const binds = ctx.binds;
  const links = ctx.links;
  const exportNames = ctx.exportNames;
  const declaredInterfaces = ctx.declaredInterfaces;
  const declaredEventBind = ctx.declaredEventBind;
  const declaredInterfaceBodies = ctx.declaredInterfaceBodies;
  const blocks = ctx.blocks;
  let moduleEnv = ctx.moduleEnv;
  const collapsedEnvs = ctx.collapsedEnvs;
  const callStructure = ctx.callStructure;
  const envNames = ctx.envNames;
  const linkNames = ctx.linkNames;
  const bridges = ctx.bridges;
  const portInIndex = ctx.portInIndex;
  const allTabGroups = ctx.allTabGroups;
  const active = ctx.active;
  const activeAlts = ctx.activeAlts;
  const callOwners = ctx.callOwners;
  const expandedInterfaceInput = ctx.expandedInterfaceInput;

  const bridgeRuleIds = (name) => {
    const b = bridges.find((x) => x.name === name);
    return new Set((b && b.rules ? b.rules : []).map((r) => r.id));
  };

  function exportsAreBound(a, b) {
    if (!a || !b || a === b) return false;
    return binds.some(
      (item) =>
        (item.aExport === a && item.bExport === b) ||
        (item.aExport === b && item.bExport === a),
    );
  }

  const emittedPortIns = new Set();
  const projectedStageOutputs = [];

  /** 发射序消息 id：每条 ->> / -->> 一行一个 msg-N（与 layout 按 y 重编号对齐） */
  let messageSeq = 0;
  let lastMsgId = null;
  let lastCallMsgId = null;
  let lastCallFrom = null;
  let lastCallTo = null;
  /** L3 稳定 morph 身份：stage|event|发射序|箭头指纹（不进 UI 重算） */
  let emitStage = "";
  let emitEventKey = "";
  const messageMorphKeys = [];
  const messageCallSites = [];
  let expandedInterface = expandedInterfaceInput || null;
  // UI 显式传入的步骤来自 Layout 文档阅读界面，必须与左栏正文同源；
  // 旧调用方未传步骤时才回退 CallStructure 投影。
  if (expandedInterface) {
    const fromCs = interfaceOps(
      callStructure,
      expandedInterface.domain,
      expandedInterface.interface,
    );
    const supplied = Array.isArray(expandedInterface.steps)
      ? expandedInterface.steps
      : [];
    const matchedOps = new Set();
    expandedInterface = Object.assign({}, expandedInterface, {
      steps: supplied.length
        ? supplied.map(step => {
            const match = fromCs.find(op => !matchedOps.has(op.stepId) && op.kind === step.kind && op.text === step.text);
            if (match) matchedOps.add(match.stepId);
            return {...step, stepId: step.stepId || match?.stepId};
          })
        : fromCs.length
        ? fromCs
        : interfaceBodySteps(
            { declaredInterfaceBodies, callStructure },
            expandedInterface.domain,
            expandedInterface.interface,
          ),
    });
  }
  const expandedBare = expandedInterface
    ? interfaceBoxName(expandedInterface.interface)
    : "";
  const expandedInterfaceId = expandedInterface
    ? [expandedInterface.envName, expandedInterface.domain, expandedBare].join("|")
    : "";
  const expandedRootKey = expandedInterface
    ? ifaceKey(expandedInterface.domain, expandedBare)
    : "";
  const expandedRootCallSiteId =
    (expandedRootKey &&
      callStructure.interfaceRoots &&
      callStructure.interfaceRoots[expandedRootKey]) ||
    "";
  const expandedSteps = expandedInterface
    ? (expandedInterface.steps || []).map((step, index) =>
        Object.assign({}, step, {
          index,
          // 优先使用 CallStructure 节点 id；否则退回合成 id
          stepId:
            step.stepId || expandedInterfaceId + "|step-" + index,
        }),
      )
    : [];
  let activeInterfaceStepId = null;
  let expandedSequenceOps = null;
  /** 折叠前后端点都映射到 env 名，hop 才能 FLIP 而不是消失重建 */
  function morphEndpoint(name) {
    const n = String(name || "");
    if (moduleEnv[n]) return moduleEnv[n];
    for (const [envName, stub] of Object.entries(collapsedStubByEnv)) {
      if (stub === n) return envName;
    }
    return n;
  }
  let executionSiteId = null;
  let executionInvocationPath = [];
  const executionBranches = [];
  let executionBranchIndex = 0;
  let executionStepIndex = 0;
  const executionScope = () => {
    const chain = [];
    let id = executionSiteId;
    while (id) {
      const node = callStructure.nodes[id];
      if (!node) break;
      if (["callSite", "stageScope"].includes(node.kind)) chain.unshift(id);
      id = node.parentId;
    }
    const root = executionInvocationPath.at(-1);
    const nested = root ? chain.slice(chain.indexOf(root) + 1) : chain;
    return { stage: emitStage || "_", eventKey: emitEventKey || "_", callSiteId: executionSiteId,
      callSites: [...executionInvocationPath, ...nested], branches: executionBranches.map(b => ({ ...b })) };
  };

  const seqRec = createSequenceRecorder();
  /** 唯一出图口：写 sequenceModel，并同步 morphKeys / stay */
  function emitLine(line) {
    if (typeof line !== "string") return;
    seqRec.ingest(line, executionScope());
    if (!/->>|-->>/.test(line)) return;
    const idx = messageSeq++;
    lastMsgId = "msg-" + idx;
    const m = line.match(/^(\w+)(->>|-->>)(\w+):\s*(.*)$/);
    const from = m ? m[1] : "";
    const arrow = m ? m[2] : "";
    const to = m ? m[3] : "";
    const label = m ? String(m[4] || "").trim() : "";
    const fromE = morphEndpoint(from);
    const toE = morphEndpoint(to);
    // 调用位置区分重复消息；ENV 折叠只改变端点表示。
    const keyParts = [
      "m",
      emitStage || "_",
      emitEventKey || "_",
      fromE,
      arrow,
      toE,
      label,
      JSON.stringify([executionScope().callSites, activeInterfaceStepId, executionScope().branches]),
    ];
    messageMorphKeys.push(keyParts.join("\x1f"));
    messageCallSites.push(activeInterfaceStepId);
    const callM = line.match(/^(\w+)->>(\w+):\s*·\s*$/);
    if (callM) {
      lastCallMsgId = lastMsgId;
      lastCallFrom = callM[1];
      lastCallTo = callM[2];
    }
    // stay/lit 不再在 emitLine 挂边；见 deriveStayEdges（消息序列后处理）
  }
  const placedEnvs = new Set();
  const collapsedStubByEnv = {};
  let collapsedStubSeq = 0;
  // 内置 Human：Mermaid actor（人形），不进任何 Environment box
  for (const h of humans) {
    emitLine("actor " + h);
  }
  function collapsedStubId(envName) {
    if (collapsedStubByEnv[envName]) return collapsedStubByEnv[envName];
    const id = "_E" + collapsedStubSeq++;
    collapsedStubByEnv[envName] = id;
    moduleEnv[id] = envName;
    return id;
  }
  function emitEnvBox(envName) {
    if (!envName || placedEnvs.has(envName)) return;
    const item = envs.find((envItem) => envItem.name === envName);
    if (!item) return;
    placedEnvs.add(envName);
    // 内置 Human：特殊 actor，可声明 Domain/event，但不画 Environment box
    if (humans.includes(envName)) {
      if (collapsedEnvs.has(envName)) collapsedStubId(envName);
      return;
    }
    // 折叠只做投影：这里始终放出全部 Domain；末尾 applyCollapsedEnvProjection 再收成 stub
    if (collapsedEnvs.has(envName)) collapsedStubId(envName);
    emitLine("box transparent " + item.name);
    for (const name of orderParticipantsForBox(item)) {
      emitLine("participant " + name + " as " + name);
    }
    emitLine("end");
  }

  /** 旧 export / 现 port 网侧 Domain 排到盒子朝向对端的边；中间放普通 Domain */
  function orderParticipantsForBox(item) {
    // 折叠投影前始终按完整 Domain 排，不提前换成 stub
    const expSet = new Set(item.exports || []);
    const modulesOnly = item.modules.filter((name) => !expSet.has(name));
    const exportsOnly = item.modules.filter((name) => expSet.has(name));

    const envIndex = {};
    envs.forEach((envItem, index) => {
      envIndex[envItem.name] = index;
    });
    const myIdx = envIndex[item.name];

    function faceForPeer(peerEnv) {
      if (peerEnv == null || envIndex[peerEnv] == null) return null;
      if (envIndex[peerEnv] < myIdx) return "left";
      if (envIndex[peerEnv] > myIdx) return "right";
      return null;
    }

    if (exportsOnly.length) {
      const leftFacing = [];
      const rightFacing = [];
      for (const exp of exportsOnly) {
        let faceLeft = false;
        let faceRight = false;
        for (const b of binds) {
          let peer = null;
          if (b.aExport === exp && b.aEnv === item.name) peer = b.bEnv;
          if (b.bExport === exp && b.bEnv === item.name) peer = b.aEnv;
          const face = faceForPeer(peer);
          if (face === "left") faceLeft = true;
          if (face === "right") faceRight = true;
        }
        if (faceLeft && !faceRight) leftFacing.push(exp);
        else if (faceRight && !faceLeft) rightFacing.push(exp);
        else if (faceLeft) leftFacing.push(exp);
        else rightFacing.push(exp);
      }
      return [...leftFacing, ...modulesOnly, ...rightFacing];
    }

    // port 模型：结构声明的 portFaces 贴到 bind 朝向
    const ports = item.ports || [];
    if (!ports.length) return item.modules.slice();

    function edgeOwnersForPort(portName) {
      const face = (item.portFaces || {})[portName];
      if (face && item.modules.includes(face)) return [face];
      return [];
    }

    const leftFacing = [];
    const rightFacing = [];
    const placed = new Set();
    for (const portName of ports) {
      let faceLeft = false;
      let faceRight = false;
      for (const b of binds) {
        const aPort = b.aPort || b.aExport;
        const bPort = b.bPort || b.bExport;
        let peer = null;
        if (aPort === portName && b.aEnv === item.name) peer = b.bEnv;
        if (bPort === portName && b.bEnv === item.name) peer = b.aEnv;
        const face = faceForPeer(peer);
        if (face === "left") faceLeft = true;
        if (face === "right") faceRight = true;
      }
      for (const own of edgeOwnersForPort(portName)) {
        if (placed.has(own)) continue;
        if (faceLeft && !faceRight) leftFacing.push(own);
        else if (faceRight && !faceLeft) rightFacing.push(own);
        else if (faceLeft) leftFacing.push(own);
        else rightFacing.push(own);
        placed.add(own);
      }
    }
    const middle = item.modules.filter((name) => !placed.has(name));
    return [...leftFacing, ...middle, ...rightFacing];
  }
  for (const item of envs) emitEnvBox(item.name);

  const opened = active instanceof Set ? active : new Set(active || []);
  // null = 每组默认第一页；Set = 显式选中的 tabs key（每组至多一个）
  const openedTabs =
    activeAlts == null
      ? null
      : activeAlts instanceof Set
        ? activeAlts
        : new Set(activeAlts);
  const humanLabels = [];
  /** Domain.EventName：无人/无入站调用触发的入口 event（自检测 → 图上自环） */
  const selfEvents = [];
  /** L3 等待条：语义区间，不用 Mermaid activate / await Note */
  const awaitSpans = [];
  /**
   * 嵌套 await 栈（外层 cross.await 包内层 ask/cross.await）。
   * 禁止单槽覆盖：否则外层 Agent 等待条会被内层 Human 等待冲掉。
   */
  const awaitSpanStack = [];
  const stay = createStayRecorder({
    getStage: () => emitStage,
    getEventKey: () => emitEventKey,
  });
  {
    const wrap = (fn) => (id, ...rest) => fn(actorOf(id), ...rest);
    stay.pushFrame = wrap(stay.pushFrame.bind(stay));
    stay.popFrame = wrap(stay.popFrame.bind(stay));
    stay.onInbound = wrap(stay.onInbound.bind(stay));
    stay.onOutbound = wrap(stay.onOutbound.bind(stay));
    stay.onAwaitBegin = wrap(stay.onAwaitBegin.bind(stay));
    stay.onAwaitEnd = wrap(stay.onAwaitEnd.bind(stay));
  }
  const edges = [];
  /** >0 = 正在展开 on/await 入站处理；其下的 event 不是自检测 */
  let inboundDepth = 0;


  function pickTabKey(arms) {
    if (!arms.length) return "";
    if (openedTabs == null) return arms[0].altKey;
    const hit = arms.find((arm) => openedTabs.has(arm.altKey));
    return hit ? hit.altKey : arms[0].altKey;
  }

  /** stage 顶层 event：同组必须且最多展开一个 */
  function isStageEventExpanded(eventKey) {
    if (openedTabs == null) return true;
    const group = [...allTabGroups, ...(ctx.handlerGroups || [])].find((g) => g.tabs.some((t) => t.id === eventKey));
    if (!group) return true;
    if (group.tabs.length <= 1) return true;
    const hit = group.tabs.find((t) => openedTabs.has(t.id));
    // 未点选或空 Set → 默认第一项（始终有一个展开）
    const chosen = hit ? hit.id : group.tabs[0].id;
    return chosen === eventKey;
  }

  let emitEnv = null;


  function bareTypeLabel(value) {
    return String(value || "")
      .replace(/^\{\{\s*/, "")
      .replace(/\s*\}\}$/, "")
      .replace(/^«\s*/, "")
      .replace(/\s*»$/, "")
      .trim();
  }

  function currentAwaitSpan() {
    return awaitSpanStack.length
      ? awaitSpanStack[awaitSpanStack.length - 1]
      : null;
  }

  function beginAwaitSpan(waitDom, inType, startMessageId) {
    waitDom = actorOf(waitDom);
    awaitSpanStack.push({
      id: "await-" + awaitSpans.length + "-" + awaitSpanStack.length,
      waitDomain: waitDom,
      startMessageId: startMessageId || null,
      endMessageId: null,
      inType: String(inType || "").trim(),
    });
  }

  function finishAwaitSpan() {
    const span = awaitSpanStack.pop() || null;
    if (span && span.startMessageId && span.endMessageId) {
      span.id = "await-" + awaitSpans.length;
      awaitSpans.push(span);
    }
  }

  /** 丢弃当前（未闭合）顶层 await，不写入；用于未等到回程 */
  function dropAwaitSpan() {
    awaitSpanStack.pop();
  }

  function armLeavesStage(arm) {
    return !!String((arm && arm.target) || "").trim();
  }

  function isLeavingSwitch(node) {
    return (
      !!node &&
      node.kind === "switch" &&
      (node.arms || []).some(armLeavesStage)
    );
  }

  function findLeavingSwitch(nodes) {
    for (const n of nodes || []) {
      if (isLeavingSwitch(n)) return n;
      if (n && n.children) {
        const hit = findLeavingSwitch(n.children);
        if (hit) return hit;
      }
      if (n && n.arms) {
        for (const arm of n.arms) {
          const hit = findLeavingSwitch(arm.children);
          if (hit) return hit;
        }
      }
    }
    return null;
  }

  function shortSwitchExpr(node) {
    return (
      String((node && node.label) || "ok")
        .replace(/\{\{|\}\}/g, "")
        .replace(/[«»]/g, "")
        .replace(/^ValidationResult\.?/i, "")
        .replace(/^\./, "")
        .trim() || "ok"
    );
  }

  function leavingSwitchCases(node) {
    return (node.arms || []).map((arm) => {
      const target = String(arm.target || "").trim();
      const label = String(arm.label || "")
        .replace(/^文档/, "")
        .trim();
      // 通过/Build：先续跑后续任务再离开；有错误：从菱形立刻离开。
      const immediate = !(
        target === "Build" || /通过|成功|ready/i.test(label)
      );
      return { label, target, immediate };
    });
  }

  /** 投影离开菱形；actor 必须是产生被判断 value 的 Domain（如 Compiler）。 */
  function emitLeavingSwitchDiamond(actor, node) {
    if (!actor || !node || node._diamondEmitted) return;
    seqRec.addSwitch(actorOf(actor), shortSwitchExpr(node), leavingSwitchCases(node), executionScope());
    node._diamondEmitted = true;
  }

  /** 调用方 Interface 体是否含带 => 的离开 switch（控制脊压缩对端展开的判据）。 */
  function interfaceBodyHasLeavingSwitch(domain) {
    const bag = declaredInterfaceBodies[domain] || {};
    for (const body of Object.values(bag)) {
      if (findLeavingSwitch(body)) return true;
    }
    return false;
  }

  /**
   * 控制脊压对端时：只收集/投影文档已写明的适配表面。
   * outbound = interface + callHop；returns = 文档声明的 callReturn。
   * 不展开对端整树，也不发明未声明回程。
   */
  function collectOpaquePeerSurface(peerEntry, peerBound) {
    const rootId =
      peerBound &&
      callStructure.interfaceRoots &&
      callStructure.interfaceRoots[ifaceKey(peerEntry, peerBound)];
    if (!rootId) {
      return {
        valueDomain: peerEntry,
        outbound: peerBound
          ? [{ kind: "interface", domain: peerEntry, interface: peerBound }]
          : [],
        returns: [],
      };
    }
    const seq = projectSequenceOps(callStructure, rootId, {});
    const outbound = [];
    const returns = [];
    let valueDomain = peerEntry;
    for (const item of seq || []) {
      if (item.kind === "interface") {
        valueDomain = item.domain || valueDomain;
        outbound.push(item);
        continue;
      }
      if (item.kind === "callHop") {
        outbound.push(item);
        continue;
      }
      if (item.kind === "callReturn") {
        returns.push(item);
        continue;
      }
      // step / drive / enterSite / leaveSite：压对端时跳过
    }
    return { valueDomain, outbound, returns };
  }

  function emitOpaqueSurfaceItems(items) {
    for (const item of items || []) {
      if (item.kind === "interface") {
        if (item.domain && item.interface && !humans.includes(actorOf(item.domain))) {
          emitLine(
            "Note over " +
              actorOf(item.domain) +
              ": interface " +
              item.interface,
          );
        }
        continue;
      }
      if (item.kind === "callHop") {
        emitLine(actorOf(item.from) + "->>" + actorOf(item.to) + ": ·");
        continue;
      }
      if (item.kind === "callReturn") {
        emitWireType(emitLine, item.from, item.to, item.label || "·", true);
      }
    }
  }

  /**
   * 按序投影子节点；给 cross 挂上下一个离开 switch（await 的 sibling，不在 aw.children 里）。
   */
  function emitSeq(kids, caller, deferredWires, waitDomain) {
    const list = kids || [];
    for (let i = 0; i < list.length; i++) {
      const child = list[i];
      if (child && child.kind === "cross") {
        child._followingLeavingSwitch = findLeavingSwitch(list.slice(i + 1));
      }
      emit(child, caller, deferredWires, waitDomain);
    }
  }

  function emitPortInHandler(handler, fromCaller) {
    if (!handler || !handler.node) return;
    const isAwait = !!(handler.node._isAwait || handler.node.kind === "await");
    // await：每个 await 节点只合一次；on（如 onPresent）：同 Type 可被主线多次 cross 再进
    if (isAwait) {
      if (handler.node._emittedPortIn) return;
      handler.node._emittedPortIn = true;
    }
    const prevEnv = emitEnv;
    emitEnv = handler.envName;
    // 折叠只做末尾投影：此处必须展开完整入站体（含 ask Human / 回程 cross），
    // 否则外层 await 合不上，人机等待条也会消失。
    // fromCaller = 回程 hop 落点（已按同人/face 代发算好）；await 交付线再用 _awaitDomain。
    const entry = isAwait
      ? fromCaller ||
        handler.node._awaitDomain ||
        entryDomainOf(handler.node.children)
      : entryDomainOf(handler.node.children) || fromCaller;
    const waitDom = handler.node._awaitDomain || null;
    inboundDepth += 1;
    // 入站 event 仍记在 hop 标签里（内部语义）；不画成边界 tag
    const firstEv = (handler.node.children || []).find((c) => c.kind === "event");
    if (firstEv && firstEv.event) {
      seqRec.annotateLastPortHop("· event " + firstEv.event);
    }
    // await：回程 Type 交回等待方，再合上 span，然后才是尾巴
    if (isAwait) {
      const over = waitDom || entry || fromCaller || names[0];
      const retType = String(handler.node.args || "").trim() || "·";
      const cur = currentAwaitSpan();
      if (waitDom && entry && waitDom !== entry) {
        emitLine(entry + "-->>" + waitDom + ": " + retType);
        if (cur) cur.endMessageId = lastMsgId;
      } else if (cur && lastMsgId) {
        cur.endMessageId = lastMsgId;
      }
      finishAwaitSpan();
    } else if (entry) {
      // onXxx 入站方法：先解 CallStructure 根，再压 stay 帧（帧挂 callSiteId）
      let bound = "";
      const ev = (handler.node.children || []).find((c) => c.kind === "event");
      const wrap =
        ev &&
        (ev.children || []).find(
          (c) => c.kind === "call" && c.module === (ev.domain || entry),
        );
      if (wrap) bound = interfaceBoxName(wrap.interface);
      else if (ev) {
        bound =
          ((declaredEventBind[ev.domain] || {})[ev.event] &&
            interfaceBoxName((declaredEventBind[ev.domain] || {})[ev.event])) ||
          "";
      }
      const rootId =
        bound &&
        callStructure.interfaceRoots &&
        callStructure.interfaceRoots[ifaceKey(entry, bound)];
      stay.pushFrame(entry, rootId || null);
      if (lastMsgId) stay.onInbound(entry, lastMsgId);
      const cont = waitDom || entry;
      if (rootId) {
        emitOpsOfCallSite(rootId, entry, null, cont, {
          skipNote: false,
          isExpandedRoot: false,
        });
        stay.popFrame(entry);
        inboundDepth -= 1;
        emitEnv = prevEnv;
        return;
      }
    }
    const cont = waitDom || entry;
    for (const child of handler.node.children || []) {
      if (child.kind === "event") emit(child, entry);
      else emit(child, cont, null, cont);
    }
    if (!isAwait && entry) stay.popFrame(entry);
    inboundDepth -= 1;
    emitEnv = prevEnv;
  }

  /**
   * 播放 sequenceOps（由 CallStructure 投影）。
   * cross/ask 的 hop 几何仍经 drive→emit(ast)；嵌套只来自 enterSite。
   */
  function emitOpsOfCallSite(siteId, callerDomain, deferredWires, waitDom, opts) {
    const site = callStructure.nodes[siteId];
    if (!site || !["callSite", "stageScope"].includes(site.kind)) return;
    const skipNote = !!(opts && opts.skipNote);
    const isExpandedRoot = !!(opts && opts.isExpandedRoot);
    const seq = projectSequenceOps(callStructure, siteId, {
      skipInterfaceNote: skipNote,
    });
    if (isExpandedRoot) {
      expandedSequenceOps = seq;
    }
    const savedExecutionSite = executionSiteId;
    const savedInvocationPath = executionInvocationPath;
    executionInvocationPath = [...executionInvocationPath, siteId];
    executionSiteId = siteId;
    const savedStep = activeInterfaceStepId;
    if (isExpandedRoot) {
      activeInterfaceStepId = null;
    }
    try {
      playSequenceOps(seq, deferredWires, waitDom, {
        isExpandedRoot,
        rootSiteId: siteId,
      });
    } finally {
      executionSiteId = savedExecutionSite;
      executionInvocationPath = savedInvocationPath;
      if (isExpandedRoot) {
        activeInterfaceStepId = savedStep;
      }
    }
  }

  function playSequenceOps(seq, deferredWires, waitDom, opts) {
    for (const item of seq || []) {
      if (item.callSiteId) executionSiteId = item.callSiteId;
      if (item.opId) activeInterfaceStepId = item.opId;

      if (item.kind === "interface") {
        if (!humans.includes(actorOf(item.domain))) {
          emitLine(
            "Note over " +
              actorOf(item.domain) +
              ": interface " +
              item.interface,
          );
        }
        continue;
      }

      if (item.kind === "step") {
        seqRec.addExecutionStep(item, executionScope());
        // 展开步骤是 overlay 注释数据，不进入原生时序行；否则点击 Interface
        // 会改变消息 Y、Environment 高度和整个图的布局。
        continue;
      }

      if (item.kind === "callHop") {
        emitLine(actorOf(item.from) + "->>" + actorOf(item.to) + ": ·");
        continue;
      }

      if (item.kind === "enterSite") {
        stay.pushFrame(item.domain, item.childCallSiteId);
        if (item.crossDomain && lastMsgId) {
          stay.onInbound(item.domain, lastMsgId);
        }
        continue;
      }

      if (item.kind === "leaveSite") {
        stay.popFrame(item.domain);
        continue;
      }

      if (item.kind === "callReturn") {
        emitLine(
          actorOf(item.from) +
            "-->>" +
            actorOf(item.to) +
            ": " +
            item.label,
        );
        continue;
      }

      if (item.kind === "callReturnNote") {
        emitLine(
          "Note over " + actorOf(item.domain) + ": → " + item.label,
        );
        continue;
      }

      if (item.kind === "drive" && item.ast) {
        // sequenceOps 已经确定当前 op/callSite 身份；直接驱动具体语义，
        // 不再经过任何第二套 Interface 展开状态机。
        emitCore(item.ast, item.domain, deferredWires, waitDom);
      }
    }
  }

  /** 折叠 env：只投影边界 cross（下行扫 port-in/coroutine 等），内部 call/event/Note 不进模型 */
  function emitCollapsedBoundary(nodes, stub) {
    for (const node of nodes || []) {
      if (node.kind === "alt") {
        const arms = node.arms || [];
        const activeKey = pickTabKey(arms);
        for (const arm of arms) {
          if (arm.altKey !== activeKey) continue;
          emitCollapsedBoundary(arm.children, stub);
        }
        continue;
      }
      if (node.kind === "par") {
        // 并行各臂都是边界视角：全部扫描（不只当前 tab）
        for (const arm of node.arms || []) emitCollapsedBoundary(arm.children, stub);
        continue;
      }
      if (node.kind === "cross") {
        emit(node, stub);
        continue;
      }
      // port-in / coroutine / thread / opt / loop / call…：只下行找 cross
      if (node.children) emitCollapsedBoundary(node.children, stub);
      if (node.arms) {
        for (const arm of node.arms) emitCollapsedBoundary(arm.children, stub);
      }
    }
  }

  // AST compatibility paths share the resolved instance identities with sequenceOps.
  const astOpsBySite = new Map();
  for (const site of Object.values(callStructure.nodes)) {
    if (!Array.isArray(site.ops)) continue;
    const index = new WeakMap();
    const visit = id => {
      const op = callStructure.nodes[id];
      if (!op) return;
      if (op.ast) index.set(op.ast, op);
      for (const child of op.children || []) visit(child);
    };
    for (const id of site.ops) visit(id);
    astOpsBySite.set(site.id, index);
  }
  function emit(node, caller, deferredWires, waitDomain) {
    const op = astOpsBySite.get(executionSiteId)?.get(node);
    const previousStep = activeInterfaceStepId;
    if (op) activeInterfaceStepId = op.id;
    const siteId = node.kind === "call" && !node._stageJump
      ? op?.childCallSiteId || callStructure.interfaceRoots[ifaceKey(node.module, interfaceBoxName(node.interface))] : null;
    const previousSite = executionSiteId, previousPath = executionInvocationPath;
    if (siteId) {
      executionSiteId = siteId;
      executionInvocationPath = [...executionInvocationPath, siteId];
    }
    try { return emitCore(node, caller, deferredWires, waitDomain); }
    finally {
      executionSiteId = previousSite;
      executionInvocationPath = previousPath;
      activeInterfaceStepId = previousStep;
    }
  }

  function emitExecutionArm(id, kind, arm, index, caller, deferredWires, selected = false) {
    executionBranches.push({ id, kind, armId: `${id}:arm-${index}`, label: arm.label || "", atSiteId: executionSiteId, selected });
    try { for (const child of arm.children || []) emit(child, caller, deferredWires); }
    finally { executionBranches.pop(); }
  }

  function emitCore(node, caller, deferredWires, waitDomain) {
    if (node.kind === "env") {
      if (!envNames.has(node.envName)) warnings.push("env 找不到 Environment：" + node.envName);
      // 折叠只做末尾投影。这里若走 emitCollapsedBoundary，会把已由 cross→on 展开过的
      // 回程 cross 再用 stub 重画一遍（人机 await 语义也乱）。
      if (collapsedEnvs.has(node.envName)) collapsedStubId(node.envName);
      const prev = emitEnv;
      emitEnv = node.envName;
      for (const child of node.children || []) emit(child, caller, deferredWires);
      emitEnv = prev;
      return;
    }
    if (node.kind === "port-in") {
      // 普通遍历不展开；由 cross 按 Type 接到对端 on
      return;
    }
    if (node.kind === "tagOut") {
      if (!caller && !node.toActor) {
        warnings.push("tag.out 需要在 Domain 方法体内：" + node.label);
        return;
      }
      if (!emitEventKey) {
        warnings.push("tag.out 应在已展开的 stage event 内：" + node.label);
        return;
      }
      const who = node.toActor
        ? actorOf(node.toActor)
        : actorOf(caller);
      emitLine("Note over " + who + ": out-event " + node.label);
      return;
    }
    if (node.kind === "mount" || node.kind === "unmount") {
      if (!moduleEnv[node.domain]) {
        warnings.push(node.kind + " 找不到 Domain：" + node.domain);
        return;
      }
      const meth = interfaceBoxName(node.interface || node.label);
      // mount/unmount：挂载标注，不是 coroutine/thread 自环入口（后者只用于 stage 里的 coroutine/thread 块）
      if (caller && caller !== node.domain) {
        emitLine(caller + "->>" + node.domain + ": ·");
      }
      emitLine(
        "Note over " +
          node.domain +
          ": interface " +
          meth +
          " · " +
          node.kind +
          " " +
          node.asyncKind,
      );
      return;
    }
    if (isAsyncFrame(node.kind)) {
      // 协程/线程：自环时间点 + 方法方块；体内按书写序发射（不再把 cross 抬到体外）
      emitAsyncFrameAsSelfTick(
        emitLine,
        node,
        declaredInterfaces,
        moduleEnv,
        warnings,
        (child, dom) => emit(child, dom || caller, deferredWires),
      );
      return;
    }
    if (node.kind === "loop") {
      // Project 大同步不画 loop/opt/alt 框；分支语义留在 Domain 内，此处只下行
      for (const child of node.children || []) emit(child, caller, deferredWires);
      return;
    }
    if (node.kind === "opt") {
      for (const child of node.children || []) emit(child, caller, deferredWires);
      return;
    }
    if (node.kind === "switch") {
      const arms = node.arms || [];
      // Project/stage 的 switch/case/out 只供给 StageMap 拓扑，不进下方 Control Flow。
      const isStageSwitch = arms.some((arm) =>
        (arm.children || []).some((child) => child && child.kind === "stage-out"),
      );
      if (isStageSwitch) return;
      // 只有带 => 离开目标的 Domain switch 才投影为菱形；纯本地分支只下行其子调用。
      if (isLeavingSwitch(node)) {
        // 控制脊已在 value 生产 Domain（如 Compiler）上预置菱形时，这里不再挂到调用方。
        if (!node._diamondEmitted) {
          emitLeavingSwitchDiamond(caller || names[0], node);
        }
        return;
      }
      const branchId = `branch-${executionBranchIndex++}`;
      for (let i = 0; i < arms.length; i++) emitExecutionArm(branchId, "choice", arms[i], i, caller, deferredWires);
      return;
    }
    // 直接 Stage out 只属于 StageMap 拓扑；Control Flow 不画选择或假 exit 节点。
    if (node.kind === "stage-out") {
      const eventName = emitEventKey.split(">").pop()?.split("|").pop() || "";
      const dot = eventName.indexOf(".");
      projectedStageOutputs.push({ stage: emitStage, pathId: stayPathId(emitStage, emitEventKey), domain: node.domain, interface: node.interface,
        ...(dot >= 0 ? { sourceDomain: eventName.slice(0, dot), sourceEvent: eventName.slice(dot + 1) } : {}) });
      return;
    }
    if (node.kind === "alt" || node.kind === "par") {
      const arms = node.arms || [];
      const branchId = `branch-${executionBranchIndex++}`;
      if (!arms.length) return;
      const over = caller || names[0];
      if (!over) {
        warnings.push(node.kind + " 没有可定位的 Domain");
        return;
      }
      if (node.kind === "par") {
        for (let i = 0; i < arms.length; i++) emitExecutionArm(branchId, "parallel", arms[i], i, caller, deferredWires);
        return;
      }
      // Interface 体内 alt（无 stage tab altKey）：画出全部臂（各一次）
      const hasTabKeys = arms.some((a) => a.altKey);
      if (!hasTabKeys) {
        for (let ai = 0; ai < arms.length; ai++) {
          const arm = arms[ai];
          const tag = ai === 0 ? "alt" : "else";
          const lab = String(arm.label || "").trim();
          if (lab) {
            emitLine(
              "Note over " + actorOf(over) + ": " + tag + " " + lab,
            );
          }
          emitExecutionArm(branchId, "choice", arm, ai, caller, deferredWires);
        }
        return;
      }
      const activeKey = pickTabKey(arms);
      for (const arm of arms) {
        if (arm.altKey !== activeKey) continue;
        emitExecutionArm(branchId, "choice", arm, arms.indexOf(arm), caller, deferredWires, true);
      }
      return;
    }

    if (node.kind === "event") {
      if (!moduleEnv[node.domain]) {
        warnings.push("event 找不到 Domain：" + node.domain + "." + node.event);
        return;
      }
      if (node.envName && moduleEnv[node.domain] !== node.envName) {
        warnings.push(
          "event " + node.envSlug + "." + node.domain + "." + node.event + " 与 Domain 所在 env 不符（" + moduleEnv[node.domain] + "）"
        );
      }
      const prevEnv = emitEnv;
      if (!emitEnv && node.envName) emitEnv = node.envName;
      if (emitEnv && moduleEnv[node.domain] !== emitEnv) {
        warnings.push("event " + node.domain + "." + node.event + " 不在当前 env " + emitEnv);
      }
      // 图：内部入站挂 hop；顶层自主 event 用边界 in-tag（六边形），不用自环、不改内部 event
      let kids = node.children || [];
      const wrap = kids[0];
      let boundInterface = "";
      if (wrap && wrap.kind === "call" && wrap.module === node.domain) {
        boundInterface = interfaceBoxName(wrap.interface);
        kids = wrap.children || [];
      }
      const prevEventKey = emitEventKey;
      const leafKey = (emitStage || "") + "|" + node.domain + "." + node.event;
      if (inboundDepth === 0) {
        selfEvents.push(node.domain + "." + node.event);
        const eventKey =
          (emitStage || "") + "|" + node.domain + "." + node.event;
        if (!isStageEventExpanded(eventKey)) {
          // 收起：不占流程图时间轴
          emitEnv = prevEnv;
          return;
        }
        emitEventKey = prevEventKey ? prevEventKey + ">" + leafKey : leafKey;
        // 边界 tag：本 event 块的外部输入（stay 树根，不是事后装饰）
        emitLine(
          "Note over " + actorOf(node.domain) + ": in-event " + node.event,
        );
      }
      if (inboundDepth !== 0) {
        emitEventKey = prevEventKey ? prevEventKey + ">" + leafKey : leafKey;
      }
      // 内部入站：仍挂 hop · event（L4 不把它们画成 tag）
      // Human 只送出 event：不画 interface 方块
      if (boundInterface && !humans.includes(actorOf(node.domain))) {
        emitLine("Note over " + actorOf(node.domain) + ": interface " + boundInterface);
      }
      const evWait = waitDomain || node.domain;
      // 入站 on 已由 emitPortInHandler 压帧；此处只给 stage 自入口压帧
      const stayHere = inboundDepth === 0;
      if (stayHere) {
        const entrySiteId =
          boundInterface &&
          callStructure.interfaceRoots &&
          callStructure.interfaceRoots[ifaceKey(node.domain, boundInterface)];
        stay.pushFrame(node.domain, entrySiteId || null);
        stay.markEntryEvent(node.domain, node.event);
      }
      // event→interface 的薄绑定已在上面解包，root call 不会再经过 emit wrapper；
      // 在这里显式开启同一方法作用域，保证子调用发射的消息仍带 stepId。
      const boundIsExpanded = !!(
        boundInterface &&
        expandedInterface &&
        node.domain === expandedInterface.domain &&
        moduleEnv[node.domain] === expandedInterface.envName &&
        boundInterface === expandedBare
      );
      const savedStep = activeInterfaceStepId;
      if (boundIsExpanded) {
        activeInterfaceStepId = null;
      }
      try {
        const rootId =
          boundInterface &&
          callStructure.interfaceRoots &&
          callStructure.interfaceRoots[ifaceKey(node.domain, boundInterface)];
        // 顶层 event：接口体只从 CallStructure.ops 投影（不再灌 AST kids）
        if (rootId && inboundDepth === 0) {
          emitOpsOfCallSite(rootId, node.domain, deferredWires, evWait, {
            skipNote: true,
            isExpandedRoot: boundIsExpanded,
          });
        } else {
          for (const child of kids) emit(child, node.domain, deferredWires, evWait);
        }
      } finally {
        if (boundIsExpanded) {
          // sequenceOps 已完整发射根 Interface 的 step；旧 cursor 补发会把
          // 同一批步骤再画一遍，形成两个历史实现叠加。
          activeInterfaceStepId = savedStep;
        }
      }
      if (stayHere) stay.popFrame(node.domain);
      emitEventKey = prevEventKey;
      emitEnv = prevEnv;
      return;
    }

    if (node.kind === "cross") {
      if (deferredWires) {
        deferredWires.push({ caller, node });
        return;
      }
      if (!caller) {
        warnings.push("cross 不能作为外部开头：" + node.exportName);
        return;
      }
      const portName = node.portName || node.exportName;
      const callerEnv = moduleEnv[caller];
      const callerEnvItem = envs.find((item) => item.name === callerEnv);
      const isPortCross = !!(callerEnvItem && (callerEnvItem.ports || []).includes(portName));

      if (isPortCross) {
        const outType = String(node.args || "").trim();
        if (!outType || !isLinkTypeLabel(outType)) {
          warnings.push("cross " + portName + " 必须带 Type（写成 {{Type}}）");
          return;
        }
        const awaitNodes = (node.children || []).filter((c) => c.kind === "await");
        const otherParts = (node.children || []).filter((c) => c.kind !== "await");
        if (otherParts.some((c) => c.kind === "event" || c.kind === "call" || c.kind === "cross")) {
          warnings.push("cross " + portName + " 下除 await 外不应嵌对端流程；对端请用 on");
        }
        if (awaitNodes.length > 1) {
          warnings.push("cross " + portName + " 下至多一个 await");
          return;
        }
        const fromEnv = emitEnv || callerEnv;
        // await {{InType}}：在本侧 port 上登记回程 input，等对端 cross 同 Type 回来再继续
        if (awaitNodes.length === 1) {
          const aw = awaitNodes[0];
          if (!isLinkTypeLabel(String(aw.args || "").trim())) {
            warnings.push("await 必须带 Type（写成 {{Type}}）");
            return;
          }
          const aKey =
            (emitStage || "") + "\0" + fromEnv + "\0" + portName + "\0" + typeKey(aw.args);
          aw.portName = portName;
          aw._portInKey = aKey;
          aw._envName = fromEnv;
          // 硬规则：谁 cross.await，谁就是等待方（同一个人）；不继承外层 waitDomain
          aw._awaitDomain = caller;
          aw._isAwait = true;
          if (portInIndex[aKey] && !portInIndex[aKey].node._isAwait) {
            warnings.push("await 与已有 on " + portName + " " + aw.args + " 冲突");
          }
          portInIndex[aKey] = { node: aw, envName: fromEnv, stageLabel: emitStage || "" };
        }
        const peerCandidates = [];
        for (const b of binds) {
          let peerEnv = null;
          let peerPort = null;
          if (b.aEnv === fromEnv && b.aExport === portName) {
            peerEnv = b.bEnv;
            peerPort = b.bExport;
          } else if (b.bEnv === fromEnv && b.bExport === portName) {
            peerEnv = b.aEnv;
            peerPort = b.aExport;
          }
          if (!peerEnv) continue;
          if (node.toEnv && peerEnv !== node.toEnv) continue;
          const key = (emitStage || "") + "\0" + peerEnv + "\0" + peerPort + "\0" + typeKey(outType);
          const handler = portInIndex[key];
          if (handler && !peerCandidates.some((c) => c.key === key)) {
            peerCandidates.push({ peerEnv, peerPort, handler, key });
          }
        }
        if (!peerCandidates.length) {
          warnings.push(
            "cross " + portName + " " + outType + " 找不到对端 on（env=" + fromEnv + (node.toEnv ? " => " + node.toEnv : "") + "）"
          );
          return;
        }
        if (peerCandidates.length > 1 && !node.toEnv) {
          warnings.push(
            "cross " + portName + " " + outType + " 匹配多个对端 on，请写 => Environment"
          );
          return;
        }
        const peer = peerCandidates[0];
        // 出站箭头：有 port face 且 await 挂在 face 的 lead call 上 → 仍从 face 画（T004 FrontNet）
        // 否则从实际 caller 画（Agent 各角色自己 send）
        const fromEnvName = emitEnv || moduleEnv[caller];
        const fromEnvItem = envs.find((e) => e.name === fromEnvName);
        const face = fromEnvItem && fromEnvItem.portFaces && fromEnvItem.portFaces[portName];
        const leadMod = node._awaitLeadCall && node._awaitLeadCall.module;
        const wireFrom =
          (face && leadMod && leadMod === face ? face : null) ||
          caller ||
          face ||
          node._netEntry ||
          leadMod;
        if (face && moduleEnv[face] && moduleEnv[face] !== fromEnvName) {
          warnings.push(
            "port " + portName + " 朝向 " + face + " 不在 env " + fromEnvName,
          );
        }
        if (!face) {
          warnings.push(
            "env " +
              (fromEnvName || "?") +
              " 的 port " +
              portName +
              " 未声明朝向 Domain（写成 port " +
              portName +
              " Domain）",
          );
        }
        // 对端折叠：仍展开完整对端流程（含 ask Human）；末尾投影把 Domain 收成 stub。
        // 禁止在此短接到 stub，否则人机 await 消失，只剩外层「像被网络堵住」。
        // 回程 hop 落点：
        // - Bridge 声明 rule same_party：谁 cross.await 谁收（文档规则，非写死特例）
        // - 否则若 face 代发（lead===face，如 Http/FrontNet）：hop 到 face，再 face-->>等待方
        // - 否则落到等待方
        const awaitDom = peer.handler.node._isAwait
          ? peer.handler.node._awaitDomain
          : null;
        const peerEnvItem = envs.find((e) => e.name === peer.peerEnv);
        const peerFace =
          peerEnvItem &&
          peerEnvItem.portFaces &&
          peerEnvItem.portFaces[peer.peerPort];
        const peerLeadMod =
          peer.handler.node._awaitLeadCall &&
          peer.handler.node._awaitLeadCall.module;
        const sameParty = bridgeRuleIds(peer.peerPort).has("same_party");
        const faceProxy =
          !sameParty &&
          !!(
            peerFace &&
            peerLeadMod &&
            peerLeadMod === peerFace &&
            awaitDom &&
            awaitDom !== peerFace
          );
        const peerEntry =
          (faceProxy ? peerFace : null) ||
          awaitDom ||
          entryDomainOf(peer.handler.node.children);
        if (!peerEntry) {
          warnings.push("on " + peer.peerPort + " " + outType + " 下缺少 Domain 入口");
          return;
        }
        emitWireType(emitLine, wireFrom, peerEntry, outType + " / " + portName, false);
        if (awaitNodes.length === 1 && caller) {
          const w = caller;
          const aw = awaitNodes[0];
          const lead = node._awaitLeadCall || aw._awaitLeadCall;
          const startMsgId =
            lead &&
            lastCallMsgId &&
            lastCallTo === lead.module &&
            lastCallFrom === w
              ? lastCallMsgId
              : lastMsgId;
          beginAwaitSpan(w, aw.args, startMsgId);
          // 控制脊：调用方同层已有离开 switch 时，不对端整树展开。
          // 普通跨 ENV 流程（如 T004 Http）仍完整展开对端。
          const spineOpaque = interfaceBodyHasLeavingSwitch(w);
          if (spineOpaque) {
            let peerBound = "";
            const peerEv = (peer.handler.node.children || []).find((c) => c.kind === "event");
            if (peerEv) {
              const wrap = (peerEv.children || []).find(
                (c) => c.kind === "call" && c.module === (peerEv.domain || peerEntry),
              );
              peerBound = wrap
                ? interfaceBoxName(wrap.interface)
                : interfaceBoxName(
                    ((declaredEventBind[peerEv.domain] || {})[peerEv.event]) || "",
                  );
            }
            // 适配表面来自正式文档投影：先出站，再菱形，再文档声明的回程，最后 await 外回程。
            const surfaced = collectOpaquePeerSurface(peerEntry, peerBound);
            emitOpaqueSurfaceItems(surfaced.outbound);
            const leavingOnReturn =
              findLeavingSwitch(aw.children) || node._followingLeavingSwitch;
            const valueDomain = surfaced.valueDomain || peerEntry;
            if (leavingOnReturn) {
              emitLeavingSwitchDiamond(valueDomain, leavingOnReturn);
            }
            emitOpaqueSurfaceItems(surfaced.returns);
            const retType = String(aw.args || "").trim() || "·";
            emitWireType(emitLine, peerEntry, w, retType + " / " + portName, true);
            const cur = currentAwaitSpan();
            if (cur) cur.endMessageId = lastMsgId;
            finishAwaitSpan();
            aw._emittedPortIn = true;
            for (const child of aw.children || []) {
              emit(child, w, deferredWires, waitDomain);
            }
          } else {
            emitPortInHandler(peer.handler, peerEntry);
            if (!aw._emittedPortIn) {
              warnings.push(
                "await " + aw.args + " 未等到回程（对端需 cross " + portName + " " + aw.args + "）",
              );
              dropAwaitSpan();
            }
          }
        } else {
          emitPortInHandler(peer.handler, peerEntry);
        }
        for (const part of otherParts) {
          if (part.kind === "annotate") emitAnnotate(emitLine, caller, part, moduleEnv, warnings);
        }
        return;
      }

      if (!exportNames.has(node.exportName)) {
        warnings.push("cross 未知 export/port：" + node.exportName);
        return;
      }
      if (moduleEnv[caller] && moduleEnv[node.exportName] && moduleEnv[caller] !== moduleEnv[node.exportName]) {
        warnings.push("cross " + node.exportName + " 必须从同 Environment 发起（当前 " + caller + "）");
      }
      const wireFrom = node.exportName;
      const serverSubs = [];
      const clientParts = [];
      const fromEnv = moduleEnv[wireFrom];
      for (const child of node.children || []) {
        if (child.kind === "sub" && moduleEnv[child.module] && moduleEnv[child.module] !== fromEnv) {
          serverSubs.push(child);
        } else {
          clientParts.push(child);
        }
      }
      if (serverSubs.length !== 1) {
        warnings.push("cross " + node.exportName + " 下必须恰好一个对端 ~> 订阅");
        return;
      }
      const target = serverSubs[0];
      if (!exportNames.has(target.module)) {
        warnings.push("cross 对端必须是 export：" + target.module);
        return;
      }
      if (!exportsAreBound(wireFrom, target.module)) {
        warnings.push("cross " + wireFrom + " 与 " + target.module + " 没有 bind");
        return;
      }
      const outType = String(node.args || "").trim();
      const inType = String(target.args || "").trim() || outType;
      if (!outType || !isLinkTypeLabel(outType)) {
        warnings.push("cross " + node.exportName + " 必须带 Type（写成 {{Type}}）");
        return;
      }
      if (!isLinkTypeLabel(inType)) {
        warnings.push("~> " + target.module + "." + target.interface + " 的输入必须是 Type：" + inType);
        return;
      }
      emitWireType(emitLine, wireFrom, target.module, outType, false);
      for (const nested of target.children || []) emit(nested, target.module);
      function emitCrossClient(part) {
        if (part.kind === "annotate") {
          emitAnnotate(emitLine, wireFrom, part, moduleEnv, warnings);
          return;
        }
        if (part.kind === "sub") {
          if (moduleEnv[part.module] && fromEnv && moduleEnv[part.module] !== fromEnv) {
            warnings.push("客户端响应订阅 ~> " + part.module + "." + part.interface + " 应与发起 export 同 Environment");
          }
          const subType = String(part.args || part.returns || "").trim();
          if (!subType || !isLinkTypeLabel(subType)) {
            warnings.push("~> " + part.module + "." + part.interface + " 必须带 Type");
            return;
          }
          emitWireType(emitLine, target.module, part.module, subType, true);
          for (const nested of part.children || []) emit(nested, part.module);
          return;
        }
        if (part.kind === "cross") {
          emit(part, wireFrom);
          return;
        }
        if (part.kind === "call") {
          warnings.push("cross 回程请用 ~>，不要 call");
          return;
        }
        if (part.kind === "alt" || part.kind === "par" || part.kind === "switch" || part.kind === "opt" || part.kind === "loop" || isAsyncFrame(part.kind) || part.kind === "mount" || part.kind === "unmount") {
          emit(part, wireFrom);
          return;
        }
        warnings.push("cross 下无法解析的分支：" + part.kind);
      }
      for (const part of clientParts) emitCrossClient(part);
      return;
    }

    if (node.kind === "request") {
      if (deferredWires) {
        deferredWires.push({ caller, node });
        return;
      }
      if (!caller) {
        warnings.push("request 不能作为外部开头：" + node.link + "." + node.api);
        return;
      }
      if (!linkNames.has(node.link)) warnings.push("request 未知连接：" + node.link);
      const awaiting = !!node.returns;
      const callerEnv = moduleEnv[caller];
      const serverSubs = [];
      const clientParts = [];
      for (const child of node.children || []) {
        if (child.kind === "sub" && moduleEnv[child.module] && moduleEnv[child.module] !== callerEnv) {
          serverSubs.push(child);
        } else {
          clientParts.push(child);
        }
      }
      if (serverSubs.length !== 1) {
        warnings.push("request " + node.link + "." + node.api + " 下必须恰好一个服务端 ~> 订阅（对端 Domain 订阅该 API）");
        return;
      }
      const target = serverSubs[0];
      // 图上不画 Link 列：两端 Domain 直接相邻，箭头只标 Type
      const outType = String(node.args || "").trim();
      const inType = String(target.args || "").trim() || outType;
      const backType = String(target.returns || "").trim();
      if (!outType) {
        warnings.push("request " + node.link + "." + node.api + " 必须带输入 Type，例如 request Http.send({{Open}})");
        return;
      }
      if (!isLinkTypeLabel(outType)) {
        warnings.push("request " + node.link + "." + node.api + " 的输入必须是 Type（写成 {{Type}}）：" + outType);
        return;
      }
      if (!isLinkTypeLabel(inType)) {
        warnings.push("~> " + target.module + "." + target.interface + " 的输入必须是 Type（写成 {{Type}}）：" + inType);
        return;
      }
      if (target.returns && !isLinkTypeLabel(backType)) {
        warnings.push("~> " + target.module + "." + target.interface + " 的输出必须是 Type（写成 {{Type}}）：" + target.returns);
        return;
      }
      emitWireType(emitLine, caller, target.module, outType, false);
      // 网络层非阻塞：只画出站载荷，不画 Ack，不 activate
      for (const nested of target.children || []) emit(nested, target.module);
      function emitClientPart(part) {
        if (part.kind === "mount" || part.kind === "unmount") {
          const meth = interfaceBoxName(part.interface || part.label);
          emitLine(
            "Note over " +
              part.domain +
              ": interface " +
              meth +
              " · " +
              part.kind +
              " " +
              part.asyncKind,
          );
          return;
        }
        if (isAsyncFrame(part.kind)) {
          emitAsyncFrameAsSelfTick(
        emitLine,
            part,
            declaredInterfaces,
            moduleEnv,
            warnings,
            (child, dom) => emitClientPart(child),
          );
          return;
        }
        if (part.kind === "loop" || part.kind === "opt") {
          for (const child of part.children || []) emitClientPart(child);
          return;
        }
        if (part.kind === "alt" || part.kind === "par" || part.kind === "switch") {
          const arms = part.arms || [];
          if (!arms.length) return;
          for (const child of arms[0].children || []) emitClientPart(child);
          return;
        }
        if (part.kind === "sub") {
          if (moduleEnv[part.module] && callerEnv && moduleEnv[part.module] !== callerEnv) {
            warnings.push("客户端响应订阅 ~> " + part.module + "." + part.interface + " 应与发起方同 Environment");
          }
          const subType = String(part.args || part.returns || "").trim();
          if (!subType) {
            warnings.push("~> " + part.module + "." + part.interface + " 必须带 Type（Http 箭头不能为空）");
            return;
          }
          if (!isLinkTypeLabel(subType)) {
            warnings.push("~> " + part.module + "." + part.interface + " 必须是 Type（写成 {{Type}}）：" + subType);
            return;
          }
          // 回程到达：只画线，不等待条（网络层非阻塞）
          emitWireType(emitLine, target.module, part.module, subType, true);
          for (const nested of part.children || []) emit(nested, part.module);
          return;
        }
        if (part.kind === "annotate") {
          emitAnnotate(emitLine, caller, part, moduleEnv, warnings);
          return;
        }
        if (part.kind === "call") {
          warnings.push("响应到达后请用 ~> 订阅（如 ~> FrontNet.onSnapshot），不要 call；否则又变成同步等待");
          return;
        }
        warnings.push("request 下无法解析的客户端分支：" + part.kind);
      }
      for (const part of clientParts) emitClientPart(part);
      // 若 request 写了 -> Type（业务回程），画在嵌套之后
      if (awaiting) {
        const ret = backType || String(node.returns || "").trim();
        if (ret) {
          if (!isLinkTypeLabel(ret)) {
            warnings.push("request " + node.link + "." + node.api + " 的回程必须是 Type（写成 {{Type}}）：" + ret);
          } else {
            emitWireType(emitLine, target.module, caller, ret, true);
          }
        }
      }
      return;
    }
    if (node.kind === "sub") {
      warnings.push("~> 只能写在 request 下面：" + node.module + "." + node.interface);
      return;
    }
    if (node.kind === "annotate") {
      emitAnnotate(emitLine, caller, node, moduleEnv, warnings);
      return;
    }
    if (node.kind === "ask-human") {
      const human = String(node.human || "Human").trim();
      if (!humans.includes(human)) {
        warnings.push("ask " + human + "：未 declare human");
        return;
      }
      if (!caller) {
        warnings.push("ask Human 必须在方法内");
        return;
      }
      const outType = String(node.args || "").trim();
      if (!outType || !isLinkTypeLabel(outType)) {
        warnings.push("ask Human 必须带 Type（写成 {{Type}}）");
        return;
      }
      const awaitNodes = (node.children || []).filter((c) => c.kind === "await");
      emitLine(actorOf(caller) + "->>" + human + ": " + outType);
      // Human 是 stay 树一环（被问方），不是跳过
      stay.pushFrame(human);
      if (lastMsgId) stay.onInbound(human, lastMsgId);
      if (awaitNodes.length === 1) {
        const aw = awaitNodes[0];
        const inType = String(aw.args || "").trim();
        if (!inType || !isLinkTypeLabel(inType)) {
          warnings.push("ask Human 的 await 必须带 Type（写成 {{Type}}）");
          stay.popFrame(human);
          return;
        }
        beginAwaitSpan(caller, inType, lastMsgId);
        emitLine(human + "-->>" + actorOf(caller) + ": " + inType);
        const cur = currentAwaitSpan();
        if (cur) {
          cur.endMessageId = lastMsgId;
          finishAwaitSpan();
        }
        for (const child of aw.children || []) emit(child, caller);
      }
      stay.popFrame(human);
      return;
    }
    if (node.kind === "step") {
      seqRec.addExecutionStep({ opId: `execution-step:${executionStepIndex++}`, text: node.text }, executionScope());
      // `$` 只进 CallStructure / 展开投影；序列图不画
      return;
    }
    if (node.kind !== "call") return;

    const interfaceLabel = interfaceBoxName(node.interface);
    // alt 臂内瘦 Call：体在声明里，AST 未灌入；转 Stage 的 JUMP 保持空体
    let callKids = node.children || [];
    if (!node._stageJump && !callKids.length) {
      const body = interfaceBodyOf(
        declaredInterfaceBodies,
        node.module,
        interfaceLabel,
      );
      if (body && body.length) callKids = body;
    }

    if (!caller) {
      const canonicalBody = interfaceBodyOf(declaredInterfaceBodies, node.module, interfaceLabel);
      if (!node._stageJump && canonicalBody) callKids = canonicalBody;
      // 外部入口：只在本 Domain 上画 interface 方块
      emitLine("Note over " + actorOf(node.module) + ": interface " + interfaceLabel);
      stay.pushFrame(node.module);
      emitSeq(callKids, node.module, deferredWires);
      stay.popFrame(node.module);
      return;
    }

    if (linkNames.has(caller)) {
      warnings.push(caller + " 不能调用 Domain；连接只传请求/响应");
      return;
    }

    edges.push({ from: caller, to: node.module, label: interfaceLabel });
    const fromEnv = moduleEnv[caller];
    const toEnv = moduleEnv[node.module];
    if (fromEnv && toEnv && fromEnv !== toEnv) {
      warnings.push(caller + " → " + node.module + " 跨 Environment：内部只能 call 本 env 的 export，跨 env 用 cross");
    } else if (fromEnv && toEnv && fromEnv === toEnv && exportNames.size && !exportNames.has(node.module) && exportNames.has(caller) === false) {
      // same env domain→domain OK
    }
    let callMsgId = null;
    if (caller === node.module) {
      // 自调用：无独立 event 时只画 interface 方块（不画空自箭头）
      emitLine("Note over " + actorOf(node.module) + ": interface " + interfaceLabel);
    } else {
      // 箭头不写方法名（无 event/信息则空标签）；方法归属画在目标 Domain 方块上
      emitLine(actorOf(caller) + "->>" + actorOf(node.module) + ": ·");
      callMsgId = lastMsgId;
      emitLine("Note over " + actorOf(node.module) + ": interface " + interfaceLabel);
    }
    // 被调 Domain 方法体不继承外层 waitDomain（否则子代理 MCP await 会被记成主代理）
    stay.pushFrame(node.module);
    if (callMsgId) stay.onInbound(node.module, callMsgId);
    emitSeq(callKids, node.module, deferredWires);
    if (node.returns && caller !== node.module) {
      emitLine(actorOf(node.module) + "-->>" + actorOf(caller) + ": " + node.returns);
      // return 出站已由 push 钩子记 stay；不再整段 call→return 糊过 await
    } else if (node.returns && caller === node.module) {
      emitLine("Note over " + actorOf(node.module) + ": → " + node.returns);
    }
    stay.popFrame(node.module);
  }

  const liveNames = [];
  for (const h of humans) liveNames.push(h);
  for (const item of envs) {
    // 折叠投影前 Note over 仍跨完整参与者；stub 仅用于投影改写
    if (collapsedEnvs.has(item.name)) collapsedStubId(item.name);
    if (humans.includes(item.name)) continue;
    for (const name of item.modules) {
      if (hasActorRemap(name)) continue;
      liveNames.push(name);
    }
  }
  const names = liveNames;
  const left = names[0];
  const right = names[names.length - 1];
  const span = left && right && left !== right ? left + "," + right : left;

  for (const item of blocks) {
    if (!span) {
      warnings.push("阶段没有可定位的模块：" + item.label);
      continue;
    }
    // 未打开的 stage 不再画空壳 rect；切换靠上层 StageMap，图上只留当前 stage 内容。
    if (!opened.has(item.label)) continue;
    emitLine("rect rgb(35, 35, 35)");
    emitLine("Note over " + span + ": " + item.label);
    emitStage = item.label;
    emittedPortIns.clear();
    for (const child of item.children) emit(child, null);
    // Stage out 由 Stage rail / switch 出口表达，不再画图上「exit」假注释
    emitStage = null;
    emitLine("end");
  }

  const defaultTabs = allTabGroups.map((g) => (g.tabs[0] && g.tabs[0].id) || "").filter(Boolean);
  const activeTabList =
    openedTabs == null
      ? defaultTabs
      : allTabGroups
          .map((g) => {
            const hit = g.tabs.find((t) => openedTabs.has(t.id));
            return hit ? hit.id : (g.tabs[0] && g.tabs[0].id) || "";
          })
          .filter(Boolean);

  const stubModuleEnv = {};
  for (const envName of Object.keys(collapsedStubByEnv)) {
    stubModuleEnv[collapsedStubByEnv[envName]] = envName;
  }

  const mergedModuleEnv = Object.assign({}, moduleEnv, stubModuleEnv);
  const projected = applyCollapsedEnvProjection("", {
    moduleEnv: mergedModuleEnv,
    collapsedEnvs,
    collapsedStubs: collapsedStubByEnv,
    awaitSpans,
    messageMorphKeys,
    messageCallSites,
    stayEdges: [],
    sequenceModel: pruneIdleActors(seqRec.snapshot()),
  });

  // Human ENV 的 Domain（如 Intent）出图落在 actor Human；芯片锚点一并 remap
  for (const g of allTabGroups) {
    for (const t of g.tabs || []) {
      if (t.anchorDomain) t.anchorDomain = actorOf(t.anchorDomain);
      if (Array.isArray(t.domains)) {
        t.domains = t.domains.map((d) => actorOf(d));
      }
    }
    if (Array.isArray(g.domains)) {
      g.domains = g.domains.map((d) => actorOf(d));
    }
  }

  const sequenceModel = projected.sequenceModel || seqRec.snapshot();
  for (const row of sequenceModel.rows || []) {
    const site = callStructure?.nodes?.[row.executionScope?.callSiteId];
    if (row.kind === "note" && site?.declarationKind === "stage-behavior" && row.note.text === "interface " + site.interface) row.note.declarationKind = "stage-behavior";
  }
  annotateSequencePresentation(sequenceModel, humanLabels, projected.messageCallSites || messageCallSites, moduleEnv, exportNames, collapsedStubByEnv);
  const awaitSpansOut = projected.awaitSpans || awaitSpans;
  const stageRow = (sequenceModel.rows || []).find((r) => r.kind === "stage");
  const stayEdges = deriveStayEdges({
    sequenceModel,
    messageMorphKeys: projected.messageMorphKeys || messageMorphKeys,
    awaitSpans: awaitSpansOut,
    humans,
    stage: (stageRow && stageRow.label) || emitStage || "_",
  });

  return {
    hasFlow: true,
    warnings,
    stages: blocks.map((item) => item.label),
    tabGroups: allTabGroups.map(group => ({
      ...group,
      displayFrame: group.displayFrame !== false,
      tabs: group.tabs.map(tab => {
        const domain = tab.anchorDomain;
        const env = domain && (moduleEnv[domain] || (collapsedStubByEnv[domain] ? domain : ""));
        return env && collapsedStubByEnv[env]
          ? { ...tab, anchorDomain: collapsedStubByEnv[env] } : tab;
      }),
    })),
    tabs: allTabGroups.flatMap((g) => g.tabs.map((t) => t.id)),
    tabLabels: Object.fromEntries(
      allTabGroups.flatMap((g) => g.tabs.map((t) => [t.id, t.label])),
    ),
    activeTabs: activeTabList,
    alts: allTabGroups.flatMap((g) => g.tabs.map((t) => t.id)),
    altLabels: Object.fromEntries(
      allTabGroups.flatMap((g) => g.tabs.map((t) => [t.id, t.label])),
    ),
    activeAlts: activeTabList,
    callOwners,
    humanLabels,
    selfEvents: [...new Set(selfEvents)],
    awaitSpans: awaitSpansOut,
    stayEdges,
    executionTree: buildExecutionTree({ sequenceModel, stayEdges, callStructure }),
    messageMorphKeys: projected.messageMorphKeys || messageMorphKeys,
    messageCallSites: projected.messageCallSites || messageCallSites,
    sequenceModel,
    projectedStageOutputs,
    callStructure,
    sequenceOps: expandedSequenceOps,
    interfaceExpansion: expandedInterface
      ? {
          interfaceId: expandedInterfaceId,
          expandedCallSiteId: expandedRootCallSiteId || null,
          target: expandedInterface,
          steps: projectNoteSteps(expandedSteps),
          segmentation: projectNoteSegments(projectNoteSteps(expandedSteps)),
          membership: projectExpansionMembership({ sequenceModel, callStructure, rootCallSiteId: expandedRootCallSiteId, steps: expandedSteps }),
          sequenceOps: expandedSequenceOps,
        }
      : null,
    edges,
    blocks,
    envs,
    links,
    binds,
    exportNames: [...exportNames],
    declaredEvents: ctx.declaredEvents,
    declaredEventBodies: ctx.declaredEventBodies,
    declaredEventBind,
    declaredInterfaceBodies,
    declaredInterfaceIo: ctx.declaredInterfaceIo,
    moduleEnv: Object.assign({}, moduleEnv, stubModuleEnv),
    declaredInterfaces,
    collapsedStubs: Object.assign({}, collapsedStubByEnv),
  };
}

module.exports = { runEmitRuntime };
