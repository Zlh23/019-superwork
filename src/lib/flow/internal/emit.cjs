'use strict';

/** L3：IR + viewState → Mermaid graph / awaitSpans / stubs */
const { applyCollapsedEnvProjection } = require("./collapse.cjs");
const S = require("./shared.cjs");

const {
  typeKey,
  isFrameBox,
  isAsyncFrame,
  resolveInterfaceSig,
  cloneBlocks,
  envSlug,
  expandDeclaredEventBodies,
  injectFineEventPortIns,
  collectStageEventGroups,
} = S;

/** 方法方块只要函数名；括号/参数/返回值由箭头与上下文表达 */
function methodBoxName(methodOrSig) {
  const raw = String(methodOrSig || "").trim();
  if (!raw) return "";
  const bare = raw.replace(/\s*(?:→|->).*$/, "").replace(/\(.*$/, "").trim();
  return bare || raw;
}

function asyncFrameMermaidLabel(node, declaredInterfaces) {
  const sig = resolveInterfaceSig(declaredInterfaces, node.domain, node.method || node.label);
  return node.kind + " " + node.domain + " " + sig;
}

function asyncFramePillText(node, declaredInterfaces) {
  return resolveInterfaceSig(declaredInterfaces, node.domain, node.method || node.label) + " · " + node.kind;
}

function emitAsyncFrameOpen(out, node, declaredInterfaces) {
  out.push("Note over " + node.domain + ": async/open " + asyncFrameMermaidLabel(node, declaredInterfaces));
}

function emitAsyncFrameClose(out, node) {
  out.push("Note over " + node.domain + ": async/close " + node.domain);
}

/** 协程/线程：与 event 同款自环时间点，不再画虚线大框 */
function emitAsyncFrameAsSelfTick(out, node, declaredInterfaces, moduleEnv, warnings, emitChild) {
  if (!moduleEnv[node.domain]) {
    warnings.push(node.kind + " 找不到 Domain：" + node.domain);
    return;
  }
  const meth = methodBoxName(node.method || node.label);
  out.push(node.domain + "->>" + node.domain + ": " + node.kind);
  out.push("Note over " + node.domain + ": method " + meth);
  const leadName = node.method || node.label || "";
  for (const child of node.children || []) {
    if (
      child.kind === "call" &&
      child.module === node.domain &&
      child.method === leadName
    ) {
      for (const nested of child.children || []) emitChild(nested, node.domain);
      continue;
    }
    emitChild(child, node.domain);
  }
}


function emitFromIr(ir, active, activeAlts, collapsedEnvsInput) {
  const warnings = [];
  let callOwners = {};
  let flow = null;
  let envs = [];
  let links = [];
  let binds = [];
  let exportNames = new Set();
  let declaredInterfaces = {};
  let declaredEvents = {};
  let declaredEventBodies = {};
  let declaredEventBind = {};
  let declaredMethodBodies = {};
  let declaredMethodIo = {};
  let blocks = [];
  let moduleEnv = {};
  const collapsedEnvs =
    collapsedEnvsInput instanceof Set
      ? collapsedEnvsInput
      : new Set(collapsedEnvsInput || []);

    callOwners = Object.assign({}, ir.callOwners || {});
    envs = (ir.envs || []).map((e) => Object.assign({}, e, {
      modules: (e.modules || []).slice(),
      exports: (e.exports || []).slice(),
      ports: (e.ports || []).slice(),
      portFaces: Object.assign({}, e.portFaces || {}),
    }));
    links = (ir.links || []).map((x) => Object.assign({}, x));
    binds = (ir.binds || []).map((x) => Object.assign({}, x));
    exportNames = new Set(ir.exportNames || []);
    declaredInterfaces = Object.assign({}, ir.declaredInterfaces || {});
    declaredEvents = Object.assign({}, ir.declaredEvents || {});
    declaredEventBodies = cloneBlocks(ir.declaredEventBodies || {});
    declaredEventBind = cloneBlocks(ir.declaredEventBind || {});
    declaredMethodBodies = cloneBlocks(ir.declaredMethodBodies || {});
    declaredMethodIo = cloneBlocks(ir.declaredMethodIo || {});
    blocks = cloneBlocks(ir.blocks || []);
    moduleEnv = Object.assign({}, ir.moduleEnv || {});
    flow = "__from_ir__";

  const envNames = new Set(envs.map((item) => item.name));
  const linkNames = new Set(links.map((item) => item.name));

  // stage 里薄引用 → 展开声明体（必须在 indexPortIns 之前）
  for (const item of blocks) expandDeclaredEventBodies(item.children, declaredEventBodies, declaredEventBind, declaredMethodBodies);
  injectFineEventPortIns(blocks, moduleEnv, declaredEvents, declaredEventBind, declaredMethodBodies);


  function exportsAreBound(a, b) {
    if (!a || !b || a === b) return false;
    return binds.some(
      (item) =>
        (item.aExport === a && item.bExport === b) ||
        (item.aExport === b && item.bExport === a)
    );
  }

  function walkAsyncFrames(nodes) {
    for (const node of nodes || []) {
      if (isAsyncFrame(node.kind) || node.kind === "mount" || node.kind === "unmount") {
        if (!moduleEnv[node.domain]) warnings.push((node.kind === "mount" || node.kind === "unmount" ? node.kind + " " : "") + (node.asyncKind || node.kind) + " 找不到 Domain：" + node.domain);
      }
      if (node.kind === "event") {
        if (!moduleEnv[node.domain]) warnings.push("event 找不到 Domain：" + node.domain);
        else {
          const bag = declaredEvents[node.domain] || [];
          if (bag.length && !bag.includes(node.event)) {
            warnings.push(node.domain + " 未声明 event " + node.event);
          }
        }
      }
      if (isFrameBox(node.kind) || node.kind === "mount" || node.kind === "unmount" || node.kind === "event") walkAsyncFrames(node.children);
      else if (node.kind === "request" || node.kind === "cross" || node.kind === "call" || node.kind === "sub") walkAsyncFrames(node.children);
      else if (node.kind === "alt" || node.kind === "par") {
        for (const arm of node.arms || []) walkAsyncFrames(arm.children);
      }
    }
  }
  for (const block of blocks) walkAsyncFrames(block.children);

  const allTabGroups = [];
  let altSeq = 0;
  function collectDomains(nodes, into) {
    for (const node of nodes || []) {
      if (node.kind === "call" || node.kind === "sub" || node.kind === "annotate") {
        if (node.module) into.add(node.module);
      }
      if (node.kind === "event" || node.kind === "mount" || node.kind === "unmount" || isAsyncFrame(node.kind)) {
        if (node.domain) into.add(node.domain);
      }
      if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
        collectDomains(node.children, into);
        continue;
      }
      if (node.children) collectDomains(node.children, into);
      if (node.arms) for (const arm of node.arms) collectDomains(arm.children, into);
    }
  }

  /** 页签所属 Domain：优先 event 归属，其次 coroutine/thread，再次首个非 export Domain */
  function findAnchorDomain(nodes) {
    for (const node of nodes || []) {
      if (node.kind === "event" && node.domain) return node.domain;
      if (isAsyncFrame(node.kind) && node.domain) return node.domain;
      if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
        const hit = findAnchorDomain(node.children);
        if (hit) return hit;
        continue;
      }
      if (node.children) {
        const hit = findAnchorDomain(node.children);
        if (hit) return hit;
      }
      if (node.arms) {
        for (const arm of node.arms) {
          const hit = findAnchorDomain(arm.children);
          if (hit) return hit;
        }
      }
    }
    for (const node of nodes || []) {
      if (node.kind === "call" || node.kind === "sub") {
        if (node.module && !exportNames.has(node.module)) return node.module;
      }
      if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
        const hit = findAnchorDomain(node.children);
        if (hit) return hit;
      }
      if (node.children) {
        const hit = findAnchorDomain(node.children);
        if (hit) return hit;
      }
    }
    return "";
  }

  function collectEnvs(nodes, into) {
    for (const node of nodes || []) {
      if (node.kind === "env" && node.envName) into.add(node.envName);
      if (node.children) collectEnvs(node.children, into);
      if (node.arms) for (const arm of node.arms) collectEnvs(arm.children, into);
    }
  }

  function stampAlts(nodes, stageLabel) {
    for (const node of nodes || []) {
      // 仅 alt 互斥仍用页签；par 并行改由 stage event 互斥展开
      if (node.kind === "alt") {
        const groupId = String(++altSeq);
        const tabs = [];
        const domains = new Set();
        for (const arm of node.arms || []) {
          const label = String(arm.label || "").trim() || "分支";
          arm.altKey = groupId + "|" + label;
          arm.altLabel = label;
          arm.groupId = groupId;
          const armDomains = new Set();
          const armEnvs = new Set();
          collectDomains(arm.children, armDomains);
          collectEnvs(arm.children, armEnvs);
          for (const d of armDomains) domains.add(d);
          const anchorDomain =
            findAnchorDomain(arm.children) || [...armDomains][0] || "";
          tabs.push({
            id: arm.altKey,
            label,
            domains: [...armDomains],
            envs: [...armEnvs],
            anchorDomain,
          });
          stampAlts(arm.children, stageLabel);
        }
        allTabGroups.push({
          id: groupId,
          tabs,
          domains: [...domains],
          stage: stageLabel || "",
          mode: "alt",
        });
      } else if (node.kind === "par") {
        for (const arm of node.arms || []) stampAlts(arm.children, stageLabel);
      } else if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
        stampAlts(node.children, stageLabel);
      } else {
        if (node.children) stampAlts(node.children, stageLabel);
        if (node.arms) for (const arm of node.arms) stampAlts(arm.children, stageLabel);
      }
    }
  }
  for (const item of blocks) stampAlts(item.children, item.label);
  allTabGroups.push(...collectStageEventGroups(blocks));

  /** stage + env + port + Type → port-in 节点（对端 input） */
  const portInIndex = {};
  const emittedPortIns = new Set();
  function indexPortIns(nodes, stageLabel, envName) {
    for (const node of nodes || []) {
      if (node.kind === "env") {
        indexPortIns(node.children, stageLabel, node.envName);
        continue;
      }
      if (node.kind === "port-in") {
        if (!envName) {
          warnings.push("on " + node.portName + " 必须写在 env 段内");
          continue;
        }
        const key = stageLabel + "\0" + envName + "\0" + node.portName + "\0" + typeKey(node.args);
        if (portInIndex[key]) warnings.push("重复的 port input：" + envName + "." + node.portName + " " + node.args);
        portInIndex[key] = { node, envName, stageLabel };
        node._portInKey = key;
        node._envName = envName;
        indexPortIns(node.children, stageLabel, envName);
        continue;
      }
      if (node.kind === "alt" || node.kind === "par") {
        for (const arm of node.arms || []) indexPortIns(arm.children, stageLabel, envName);
        continue;
      }
      if (node.children) indexPortIns(node.children, stageLabel, envName);
    }
  }
  for (const item of blocks) indexPortIns(item.children, item.label, null);


  const out = ["sequenceDiagram"];
  /** 发射序消息 id：每条 ->> / -->> 一行一个 msg-N（与 layout 按 y 重编号对齐） */
  let messageSeq = 0;
  let lastMsgId = null;
  let lastCallMsgId = null;
  let lastCallFrom = null;
  let lastCallTo = null;
  /** L3 稳定 morph 身份：stage|event|发射序|箭头指纹（不进 UI 重算） */
  let emitEventKey = "";
  let emitEventLocalMsg = 0;
  const messageMorphKeys = [];
  /** 折叠前后端点都映射到 env 名，hop 才能 FLIP 而不是消失重建 */
  function morphEndpoint(name) {
    const n = String(name || "");
    if (moduleEnv[n]) return moduleEnv[n];
    for (const [envName, stub] of Object.entries(collapsedStubByEnv)) {
      if (stub === n) return envName;
    }
    return n;
  }
  const _outPush = out.push.bind(out);
  out.push = function (...lines) {
    for (const line of lines) {
      _outPush(line);
      if (typeof line === "string" && /->>|-->>/.test(line)) {
        const idx = messageSeq++;
        lastMsgId = "msg-" + idx;
        const m = line.match(/^(\w+)(->>|-->>)(\w+):\s*(.*)$/);
        const from = m ? m[1] : "";
        const arrow = m ? m[2] : "";
        const to = m ? m[3] : "";
        const label = m ? String(m[4] || "").trim() : "";
        const local = emitEventLocalMsg++;
        const fromE = morphEndpoint(from);
        const toE = morphEndpoint(to);
        // 跨 env hop：端点用 env 名、不带 local，折叠 stub 化后仍同一身份 → FLIP
        // 同 env 内：保留 local 区分多条 · 调用
        const keyParts = [
          "m",
          emitStage || "_",
          emitEventKey || "_",
          fromE,
          arrow,
          toE,
          label,
        ];
        if (fromE === toE) keyParts.push(String(local));
        messageMorphKeys.push(keyParts.join("\x1f"));
        const callM = line.match(/^(\w+)->>(\w+):\s*·\s*$/);
        if (callM) {
          lastCallMsgId = lastMsgId;
          lastCallFrom = callM[1];
          lastCallTo = callM[2];
        }
      }
    }
    return out.length;
  };
  const placedEnvs = new Set();
  const collapsedStubByEnv = {};
  let collapsedStubSeq = 0;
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
    out.push("box transparent " + item.name);
    if (collapsedEnvs.has(envName)) {
      const stub = collapsedStubId(envName);
      out.push("participant " + stub + " as " + item.name);
    } else {
      for (const name of orderParticipantsForBox(item)) {
        out.push("participant " + name + " as " + name);
      }
    }
    out.push("end");
  }

  /** 旧 export / 现 port 网侧 Domain 排到盒子朝向对端的边；中间放普通 Domain */
  function orderParticipantsForBox(item) {
    if (collapsedEnvs.has(item.name)) return [collapsedStubId(item.name)];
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
  /** 正在发射的 await span（等回程交付后写入 endMessageId） */
  let pendingAwaitSpan = null;
  const edges = [];
  /** >0 = 正在展开 on/await 入站处理；其下的 event 不是自检测 */
  let inboundDepth = 0;

  function entryDomainOf(nodes) {
    for (const child of nodes || []) {
      if (child.kind === "event") return child.domain;
      if (child.kind === "call") return child.module;
      if (child.kind === "mount" || child.kind === "unmount" || isAsyncFrame(child.kind)) return child.domain;
      if (child.kind === "await") {
        const nested = entryDomainOf(child.children);
        if (nested) return nested;
      }
    }
    return null;
  }

  function pickTabKey(arms) {
    if (!arms.length) return "";
    if (openedTabs == null) return arms[0].altKey;
    const hit = arms.find((arm) => openedTabs.has(arm.altKey));
    return hit ? hit.altKey : arms[0].altKey;
  }

  /** stage 顶层 event：同组必须且最多展开一个 */
  function isStageEventExpanded(eventKey) {
    if (openedTabs == null) return true;
    const group = allTabGroups.find((g) => g.tabs.some((t) => t.id === eventKey));
    if (!group) return true;
    if (group.tabs.length <= 1) return true;
    const hit = group.tabs.find((t) => openedTabs.has(t.id));
    // 未点选或空 Set → 默认第一项（始终有一个展开）
    const chosen = hit ? hit.id : group.tabs[0].id;
    return chosen === eventKey;
  }

  let emitEnv = null;
  let emitStage = null;

  function bareTypeLabel(value) {
    return String(value || "")
      .replace(/^\{\{\s*/, "")
      .replace(/\s*\}\}$/, "")
      .replace(/^«\s*/, "")
      .replace(/\s*»$/, "")
      .trim();
  }

  function beginAwaitSpan(waitDom, inType, startMessageId) {
    pendingAwaitSpan = {
      id: "await-" + awaitSpans.length,
      waitDomain: waitDom,
      startMessageId: startMessageId || null,
      endMessageId: null,
      inType: String(inType || "").trim(),
    };
  }

  function finishAwaitSpan() {
    if (
      pendingAwaitSpan &&
      pendingAwaitSpan.startMessageId &&
      pendingAwaitSpan.endMessageId
    ) {
      awaitSpans.push(pendingAwaitSpan);
    }
    pendingAwaitSpan = null;
  }

  function emitPortInHandler(handler, fromCaller) {
    if (!handler || !handler.node) return;
    const key = handler.node._portInKey;
    if (key && emittedPortIns.has(key)) return;
    if (key) emittedPortIns.add(key);
    const prevEnv = emitEnv;
    emitEnv = handler.envName;
    const isAwait = !!(handler.node._isAwait || handler.node.kind === "await");
    // 对端已折叠：只保留 hop；await 仍记录交付终点（stub）
    if (collapsedEnvs.has(handler.envName)) {
      if (isAwait) {
        if (pendingAwaitSpan && lastMsgId) {
          pendingAwaitSpan.endMessageId = lastMsgId;
          finishAwaitSpan();
        }
      }
      emitEnv = prevEnv;
      return;
    }
    const entry =
      (isAwait && handler.node._netEntry) ||
      entryDomainOf(handler.node.children) ||
      fromCaller;
    const waitDom = handler.node._awaitDomain || null;
    inboundDepth += 1;
    // 入站 event 仍记在 hop 标签里，供 L4 画在「port→对端 Domain」侧；两 port 之间不展示
    const firstEv = (handler.node.children || []).find((c) => c.kind === "event");
    if (firstEv && firstEv.event) {
      for (let i = out.length - 1; i >= 0; i--) {
        if (/->>|-->>/.test(out[i]) && /\s\/\s/.test(out[i])) {
          out[i] = out[i].replace(/\s*$/, "") + " · event " + firstEv.event;
          break;
        }
      }
    }
    // await：回程 Type 交回等待方，再合上 span，然后才是尾巴
    if (isAwait) {
      const over = waitDom || entry || fromCaller || names[0];
      const retType = String(handler.node.args || "").trim() || "·";
      if (waitDom && entry && waitDom !== entry) {
        out.push(entry + "-->>" + waitDom + ": " + retType);
        if (pendingAwaitSpan) pendingAwaitSpan.endMessageId = lastMsgId;
      } else if (pendingAwaitSpan && lastMsgId) {
        pendingAwaitSpan.endMessageId = lastMsgId;
      }
      finishAwaitSpan();
    }
    const cont = waitDom || entry;
    for (const child of handler.node.children || []) {
      if (child.kind === "event") emit(child, entry);
      else emit(child, cont, null, cont);
    }
    inboundDepth -= 1;
    emitEnv = prevEnv;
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

  function emit(node, caller, deferredWires, waitDomain) {
    if (node.kind === "env") {
      if (!envNames.has(node.envName)) warnings.push("env 找不到 Environment：" + node.envName);
      if (collapsedEnvs.has(node.envName)) {
        // 折叠 = 数据变简单：只扫边界 cross，内部 call/event 不进图；caller 用 stub
        const stub = collapsedStubId(node.envName);
        const prev = emitEnv;
        emitEnv = node.envName;
        emitCollapsedBoundary(node.children, stub);
        emitEnv = prev;
        return;
      }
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
    if (node.kind === "mount" || node.kind === "unmount") {
      if (!moduleEnv[node.domain]) {
        warnings.push(node.kind + " 找不到 Domain：" + node.domain);
        return;
      }
      const meth = methodBoxName(node.method || node.label);
      // mount/unmount：挂载标注，不是 coroutine/thread 自环入口（后者只用于 stage 里的 coroutine/thread 块）
      if (caller && caller !== node.domain) {
        out.push(caller + "->>" + node.domain + ": ·");
      }
      out.push(
        "Note over " +
          node.domain +
          ": method " +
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
        out,
        node,
        declaredInterfaces,
        moduleEnv,
        warnings,
        (child, dom) => emit(child, dom || caller, deferredWires),
      );
      return;
    }
    if (node.kind === "loop") {
      out.push("loop " + node.label);
      for (const child of node.children || []) emit(child, caller, deferredWires);
      out.push("end");
      return;
    }
    if (node.kind === "opt") {
      out.push("opt " + node.label);
      for (const child of node.children || []) emit(child, caller, deferredWires);
      out.push("end");
      return;
    }
    if (node.kind === "alt" || node.kind === "par") {
      const arms = node.arms || [];
      if (!arms.length) return;
      const over = caller || names[0];
      if (!over) {
        warnings.push(node.kind + " 没有可定位的 Domain");
        return;
      }
      if (node.kind === "par") {
        // 并行：各臂都发射；展开由 stage event 互斥控制
        for (const arm of arms) {
          for (const child of arm.children || []) emit(child, caller, deferredWires);
        }
        return;
      }
      const activeKey = pickTabKey(arms);
      for (const arm of arms) {
        if (arm.altKey !== activeKey) continue;
        for (const child of arm.children || []) emit(child, caller, deferredWires);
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
      // 图：入站 event 挂 hop；stage 自主 event 由芯片表达，不再画自环
      let kids = node.children || [];
      const wrap = kids[0];
      let boundMethod = "";
      if (wrap && wrap.kind === "call" && wrap.module === node.domain) {
        boundMethod = methodBoxName(wrap.method);
        kids = wrap.children || [];
      }
      if (inboundDepth === 0) {
        selfEvents.push(node.domain + "." + node.event);
        const eventKey =
          (emitStage || "") + "|" + node.domain + "." + node.event;
        if (!isStageEventExpanded(eventKey)) {
          // 收起：芯片可见，图上不占位
          emitEnv = prevEnv;
          return;
        }
      }
      // 入站：event 已由 emitPortInHandler 挂到刚画的 hop 箭头上，不再 Note 到时间轴
      if (boundMethod) {
        out.push("Note over " + node.domain + ": method " + boundMethod);
      }
      const evWait = waitDomain || node.domain;
      const prevEventKey = emitEventKey;
      const prevEventLocal = emitEventLocalMsg;
      emitEventKey = (emitStage || "") + "|" + node.domain + "." + node.event;
      emitEventLocalMsg = 0;
      for (const child of kids) emit(child, node.domain, deferredWires, evWait);
      emitEventKey = prevEventKey;
      emitEventLocalMsg = prevEventLocal;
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
          aw._awaitDomain = waitDomain || caller;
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
        // 出站 Domain = 结构声明的 port 朝向（port Http FrontNet），禁止搜 event
        const fromEnvName = emitEnv || moduleEnv[caller];
        const fromEnvItem = envs.find((e) => e.name === fromEnvName);
        const face = fromEnvItem && fromEnvItem.portFaces && fromEnvItem.portFaces[portName];
        const wireFrom =
          face ||
          node._netEntry ||
          (node._awaitLeadCall && node._awaitLeadCall.module) ||
          caller;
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
        if (collapsedEnvs.has(peer.peerEnv)) {
          const stub = collapsedStubId(peer.peerEnv);
          emitWireType(out, wireFrom, stub, outType + " / " + portName, false);
          // 对端折叠：hop 接到 stub；await 保持挂起，等折叠侧回程 cross 再合上并跑尾巴
          if (awaitNodes.length === 1 && (waitDomain || caller)) {
            const w = waitDomain || caller;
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
          }
          for (const part of otherParts) {
            if (part.kind === "annotate") emitAnnotate(out, caller, part, moduleEnv, warnings);
          }
          return;
        }
        const peerEntry = entryDomainOf(peer.handler.node.children);
        if (!peerEntry) {
          warnings.push("on " + peer.peerPort + " " + outType + " 下缺少 Domain 入口");
          return;
        }
        emitWireType(out, wireFrom, peerEntry, outType + " / " + portName, false);
        if (awaitNodes.length === 1 && (waitDomain || caller)) {
          const w = waitDomain || caller;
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
        }
        emitPortInHandler(peer.handler, peerEntry);
        if (awaitNodes.length === 1) {
          const aKey = awaitNodes[0]._portInKey;
          if (aKey && !emittedPortIns.has(aKey)) {
            warnings.push(
              "await " + awaitNodes[0].args + " 未等到回程（对端需 cross " + portName + " " + awaitNodes[0].args + "）"
            );
            pendingAwaitSpan = null;
          }
        }
        for (const part of otherParts) {
          if (part.kind === "annotate") emitAnnotate(out, caller, part, moduleEnv, warnings);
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
        warnings.push("~> " + target.module + "." + target.method + " 的输入必须是 Type：" + inType);
        return;
      }
      emitWireType(out, wireFrom, target.module, outType, false);
      for (const nested of target.children || []) emit(nested, target.module);
      function emitCrossClient(part) {
        if (part.kind === "annotate") {
          emitAnnotate(out, wireFrom, part, moduleEnv, warnings);
          return;
        }
        if (part.kind === "sub") {
          if (moduleEnv[part.module] && fromEnv && moduleEnv[part.module] !== fromEnv) {
            warnings.push("客户端响应订阅 ~> " + part.module + "." + part.method + " 应与发起 export 同 Environment");
          }
          const subType = String(part.args || part.returns || "").trim();
          if (!subType || !isLinkTypeLabel(subType)) {
            warnings.push("~> " + part.module + "." + part.method + " 必须带 Type");
            return;
          }
          emitWireType(out, target.module, part.module, subType, true);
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
        if (part.kind === "alt" || part.kind === "par" || part.kind === "opt" || part.kind === "loop" || isAsyncFrame(part.kind) || part.kind === "mount" || part.kind === "unmount") {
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
        warnings.push("~> " + target.module + "." + target.method + " 的输入必须是 Type（写成 {{Type}}）：" + inType);
        return;
      }
      if (target.returns && !isLinkTypeLabel(backType)) {
        warnings.push("~> " + target.module + "." + target.method + " 的输出必须是 Type（写成 {{Type}}）：" + target.returns);
        return;
      }
      emitWireType(out, caller, target.module, outType, false);
      // 网络层非阻塞：只画出站载荷，不画 Ack，不 activate
      for (const nested of target.children || []) emit(nested, target.module);
      function emitClientPart(part) {
        if (part.kind === "mount" || part.kind === "unmount") {
          const meth = methodBoxName(part.method || part.label);
          out.push(
            "Note over " +
              part.domain +
              ": method " +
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
            out,
            part,
            declaredInterfaces,
            moduleEnv,
            warnings,
            (child, dom) => emitClientPart(child),
          );
          return;
        }
        if (part.kind === "loop" || part.kind === "opt") {
          out.push(part.kind + " " + part.label);
          for (const child of part.children || []) emitClientPart(child);
          out.push("end");
          return;
        }
        if (part.kind === "alt" || part.kind === "par") {
          const arms = part.arms || [];
          if (!arms.length) return;
          out.push(part.kind + " " + arms[0].label);
          for (const child of arms[0].children || []) emitClientPart(child);
          const sep = part.kind === "alt" ? "else" : "and";
          for (const arm of arms.slice(1)) {
            out.push(sep + " " + arm.label);
            for (const child of arm.children || []) emitClientPart(child);
          }
          out.push("end");
          return;
        }
        if (part.kind === "sub") {
          if (moduleEnv[part.module] && callerEnv && moduleEnv[part.module] !== callerEnv) {
            warnings.push("客户端响应订阅 ~> " + part.module + "." + part.method + " 应与发起方同 Environment");
          }
          const subType = String(part.args || part.returns || "").trim();
          if (!subType) {
            warnings.push("~> " + part.module + "." + part.method + " 必须带 Type（Http 箭头不能为空）");
            return;
          }
          if (!isLinkTypeLabel(subType)) {
            warnings.push("~> " + part.module + "." + part.method + " 必须是 Type（写成 {{Type}}）：" + subType);
            return;
          }
          // 回程到达：只画线，不等待条（网络层非阻塞）
          emitWireType(out, target.module, part.module, subType, true);
          for (const nested of part.children || []) emit(nested, part.module);
          return;
        }
        if (part.kind === "annotate") {
          emitAnnotate(out, caller, part, moduleEnv, warnings);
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
            emitWireType(out, target.module, caller, ret, true);
          }
        }
      }
      return;
    }
    if (node.kind === "sub") {
      warnings.push("~> 只能写在 request 下面：" + node.module + "." + node.method);
      return;
    }
    if (node.kind === "annotate") {
      emitAnnotate(out, caller, node, moduleEnv, warnings);
      return;
    }
    if (node.kind !== "call") return;

    const methodLabel = methodBoxName(node.method);

    if (!caller) {
      // 外部入口：只在本 Domain 上画 method 方块
      out.push("Note over " + node.module + ": method " + methodLabel);
      for (const child of node.children || []) emit(child, node.module, deferredWires);
      return;
    }

    if (linkNames.has(caller)) {
      warnings.push(caller + " 不能调用 Domain；连接只传请求/响应");
      return;
    }

    edges.push({ from: caller, to: node.module, label: methodLabel });
    const fromEnv = moduleEnv[caller];
    const toEnv = moduleEnv[node.module];
    if (fromEnv && toEnv && fromEnv !== toEnv) {
      warnings.push(caller + " → " + node.module + " 跨 Environment：内部只能 call 本 env 的 export，跨 env 用 cross");
    } else if (fromEnv && toEnv && fromEnv === toEnv && exportNames.size && !exportNames.has(node.module) && exportNames.has(caller) === false) {
      // same env domain→domain OK
    }
    if (caller === node.module) {
      // 自调用：无独立 event 时只画 method 方块（不画空自箭头）
      out.push("Note over " + node.module + ": method " + methodLabel);
    } else {
      // 箭头不写方法名（无 event/信息则空标签）；方法归属画在目标 Domain 方块上
      out.push(caller + "->>" + node.module + ": ·");
      out.push("Note over " + node.module + ": method " + methodLabel);
    }
    const nextWait = waitDomain || caller;
    for (const child of node.children || []) emit(child, node.module, deferredWires, nextWait);
    if (node.returns && caller !== node.module) {
      out.push(node.module + "-->>" + caller + ": " + node.returns);
    } else if (node.returns && caller === node.module) {
      out.push("Note over " + node.module + ": → " + node.returns);
    }
  }

  const liveNames = [];
  for (const item of envs) {
    if (collapsedEnvs.has(item.name)) {
      liveNames.push(collapsedStubId(item.name));
    } else {
      for (const name of item.modules) liveNames.push(name);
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
    out.push("rect rgb(35, 35, 35)");
    out.push("Note over " + span + ": " + item.label);
    if (opened.has(item.label)) {
      emitStage = item.label;
      emittedPortIns.clear();
      for (const child of item.children) emit(child, null);
      emitStage = null;
    }
    out.push("end");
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
  const projected = applyCollapsedEnvProjection(out.join("\n"), {
    moduleEnv: mergedModuleEnv,
    collapsedEnvs,
    collapsedStubs: collapsedStubByEnv,
    awaitSpans,
    messageMorphKeys,
  });

  return {
    hasFlow: true,
    graph: projected.graph,
    warnings,
    stages: blocks.map((item) => item.label),
    tabGroups: allTabGroups,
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
    substages: [],
    substageLabels: {},
    activeSubstages: [],
    callOwners,
    humanLabels,
    selfEvents: [...new Set(selfEvents)],
    awaitSpans: projected.awaitSpans,
    messageMorphKeys: projected.messageMorphKeys || messageMorphKeys,
    edges,
    blocks,
    envs,
    links,
    binds,
    exportNames: [...exportNames],
    declaredEvents,
    declaredEventBodies,
    declaredEventBind,
    declaredMethodBodies,
    declaredMethodIo,
    moduleEnv: Object.assign({}, moduleEnv, stubModuleEnv),
    declaredInterfaces,
    collapsedStubs: Object.assign({}, collapsedStubByEnv),
  };
}

function isLinkTypeLabel(value) {
  const text = String(value || "").trim();
  if (/^\{\{[A-Z][A-Za-z0-9_]*\}\}$/.test(text)) return true;
  if (/^[A-Z][A-Za-z0-9_]*$/.test(text)) return true;
  return false;
}

/** 跨网 Type；占位单独插，避免拖长 activate 条 */
function emitWireType(out, from, to, type, dashed) {
  out.push(from + (dashed ? "-->>" : "->>") + to + ": " + type);
}
/** 注释连线：# 开头自由文字，不进公开接口校验 */
function emitAnnotate(out, caller, node, moduleEnv, warnings) {
  if (!caller) {
    warnings.push("# 注释连线需要有发起方上下文：" + node.module + ": " + node.text);
    return;
  }
  if (!moduleEnv[node.module]) {
    warnings.push("# 注释连线找不到 Domain：" + node.module);
    return;
  }
  const text = String(node.text || "").trim();
  if (!text) {
    warnings.push("# 注释连线缺少文字：" + node.module);
    return;
  }
  // Mermaid 把 ASCII # 当 markdown 标题，标签会被吃掉；用全角井号进图
  out.push(caller + "-->>" + node.module + ": ＃ " + text);
}

function emitGraph(ir, openStages, activeTabs, collapsedEnvs) {
  return emitFromIr(
    ir,
    openStages,
    activeTabs,
    collapsedEnvs instanceof Set ? collapsedEnvs : new Set(collapsedEnvs || []),
  );
}

module.exports = {
  emitGraph,
  emitFromIr,
};
