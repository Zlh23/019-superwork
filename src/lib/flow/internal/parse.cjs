'use strict';

/** L2：源码 → 全量 IR（不接受 UI 过滤） */
const S = require("./shared.cjs");

const {
  extractFlow,
  splitIndent,
  typeKey,
  isFrameBox,
  isAsyncFrame,
  attachChild,
  rememberOwner,
  parseFlowLine,
  isValidFlowNode,
  parseIoTags,
  formatIoTags,
  extractIoFromAst,
  ioTagsEqual,
  desugarCStatement,
  desugarMethodStatements,
  collectIndentedEntries,
  walkRememberOwners,
  expandDeclaredEventBodies,
  injectFineEventPortIns,
  bareSignature,
  normalizeTypeMarkers,
  collectStageEventGroups,
} = S;

function buildIr(source) {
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

  flow = extractFlow(source);
  if (flow == null) {
    return { hasFlow: false, warnings: ["没有 controlled-flow 块"], stages: [], alts: [], tabGroups: [], callOwners };
  }

  blocks = [];
  const seen = new Set();
  let env = null;
  let currentModule = null;
  let currentIsExport = false;
  let block = null;
  let stack = [];
  /** domain 下 event 声明体：准备链写在这里，stage 只引用入口 */
  let declEvent = null; // { domain, event, depth, children, stack }

  function flushDeclEvent() {
    if (!declEvent) return;
    const bag =
      declaredEventBodies[declEvent.domain] ||
      (declaredEventBodies[declEvent.domain] = {});
    bag[declEvent.event] = declEvent.children;
    declEvent = null;
  }

  const srcLines = flow.split(/\n/);
  for (let li = 0; li < srcLines.length; li++) {
    const raw = srcLines[li];
    const { depth, line } = splitIndent(raw);
    if (!line || line.startsWith("%%") || line.startsWith("project:")) continue;

    // # 说明 / $ 伪代码 — 序列图不出
    if (line.startsWith("#") || line.startsWith("$")) {
      continue;
    }

    // 结构元数据：phase / pretest / ai / human — 出图不取，右侧面板另析
    if (
      /^(phase|pretest)\b/.test(line) ||
      /^(ai|human)\b/.test(line)
    ) {
      continue;
    }

    // import bridge Name [[file]] — 引入网络交换能力；未 import 不得当内置用
    if (/^import\s+bridge\s+/.test(line)) {
      continue;
    }

    // use "Env".Domain.method|event — 跨文件引用（细到方法/事件名，可含点如 Http.In）
    let match = line.match(/^use\s+"([^"]+)"\.([A-Za-z_]\w*)\.([A-Za-z_][\w.]*)$/);
    if (!match) match = line.match(/^use\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\.([A-Za-z_][\w.]*)$/);
    if (match) {
      // 留给后续校验；此处不进 AST
      continue;
    }

    if (declEvent && depth <= declEvent.depth) flushDeclEvent();

    match = line.match(/^declare environment (.+)$/);
    if (match) {
      flushDeclEvent();
      env = { name: match[1].trim(), modules: [], exports: [], ports: [], portFaces: {} };
      envs.push(env);
      currentModule = null;
      currentIsExport = false;
      block = null;
      stack = [];
      continue;
    }

    match = line.match(/^bind (.+)\.([A-Za-z_]\w*) to (.+)\.([A-Za-z_]\w*)$/);
    if (match) {
      flushDeclEvent();
      // stage 内 bind/link：只记焊接，不拆掉当前 stage
      if (!block) {
        env = null;
        currentModule = null;
        currentIsExport = false;
        block = null;
        stack = [];
      }
      const aEnv = match[1].trim();
      const aExp = match[2];
      const bEnv = match[3].trim();
      const bExp = match[4];
      if (aEnv === bEnv) warnings.push("bind 两端不能是同一 Environment：" + line);
      else {
        const dup = binds.some(
          (b) =>
            (b.aEnv === aEnv && b.aExport === aExp && b.bEnv === bEnv && b.bExport === bExp) ||
            (b.aEnv === bEnv && b.aExport === bExp && b.bEnv === aEnv && b.bExport === aExp),
        );
        if (!dup) binds.push({ aEnv, aExport: aExp, aPort: aExp, bEnv, bExport: bExp, bPort: bExp });
      }
      continue;
    }

    // stage 内：link Http Web UI ENV to Game Backend ENV
    match = line.match(/^link\s+([A-Za-z_]\w*)\s+(.+)\s+to\s+(.+)$/);
    if (match && block) {
      const port = match[1];
      const aEnv = match[2].trim();
      const bEnv = match[3].trim();
      if (aEnv === bEnv) warnings.push("link 两端不能是同一 Environment：" + line);
      else {
        const dup = binds.some(
          (b) =>
            (b.aEnv === aEnv && b.aExport === port && b.bEnv === bEnv && b.bExport === port) ||
            (b.aEnv === bEnv && b.aExport === port && b.bEnv === aEnv && b.bExport === port),
        );
        if (!dup) binds.push({ aEnv, aExport: port, aPort: port, bEnv, bExport: port, bPort: port });
      }
      continue;
    }

    match = line.match(/^declare link ([A-Za-z_]\w*) between (.+) and (.+)$/);
    if (match) {
      flushDeclEvent();
      env = null;
      currentModule = null;
      currentIsExport = false;
      block = null;
      stack = [];
      const name = match[1];
      const left = match[2].trim();
      const right = match[3].trim();
      if (seen.has(name)) warnings.push("连接名重复：" + name);
      else if (left === right) warnings.push("连接两端不能是同一个 Environment：" + line);
      else {
        seen.add(name);
        links.push({ name, a: left, b: right });
      }
      continue;
    }

    // port Http FrontNet — 结构上声明埠朝向哪个 Domain（不再靠搜 event Port.In）
    match = line.match(/^port ([A-Za-z_]\w*)(?:\s+([A-Za-z_]\w*))?$/);
    if (match && !block && env) {
      flushDeclEvent();
      currentModule = null;
      currentIsExport = false;
      const portName = match[1];
      const face = match[2] || "";
      if (!(env.ports || (env.ports = [])).includes(portName)) env.ports.push(portName);
      if (!env.portFaces) env.portFaces = {};
      if (face) {
        if (env.portFaces[portName] && env.portFaces[portName] !== face) {
          warnings.push(
            "port " + portName + " 朝向重复声明：" + env.portFaces[portName] + " vs " + face,
          );
        }
        env.portFaces[portName] = face;
      } else {
        warnings.push(
          "port " + portName + " 应写成「port " + portName + " Domain」标明朝向（勿靠搜 event）",
        );
      }
      continue;
    }

    if (line.startsWith("domain ") || line.startsWith("module ") || line.startsWith("export ")) {
      flushDeclEvent();
      const isExport = line.startsWith("export ");
      const kind = isExport ? "export" : line.startsWith("domain ") ? "domain" : "module";
      match = line.match(/^(?:domain|module|export) ([A-Za-z_]\w*)$/);
      if (block) warnings.push("stage 内不能声明 " + kind + "：" + line);
      else if (!env) warnings.push(kind + " 不在 environment 中：" + line);
      else if (!match) warnings.push("无法解析：" + line);
      else if (seen.has(match[1])) warnings.push("名称重复：" + match[1]);
      else {
        seen.add(match[1]);
        env.modules.push(match[1]);
        if (isExport) {
          env.exports.push(match[1]);
          exportNames.add(match[1]);
        }
        currentModule = match[1];
        currentIsExport = isExport;
        if (!declaredInterfaces[currentModule]) declaredInterfaces[currentModule] = [];
        if (!declaredEvents[currentModule]) declaredEvents[currentModule] = [];
        if (!declaredEventBind[currentModule]) declaredEventBind[currentModule] = {};
        if (!declaredMethodBodies[currentModule]) declaredMethodBodies[currentModule] = {};
        if (!declaredMethodIo[currentModule]) declaredMethodIo[currentModule] = {};
      }
      continue;
    }

    // 先收旧版 indent event 声明体
    if (declEvent && depth > declEvent.depth) {
      const node = parseFlowLine(line, envs);
      if (!isValidFlowNode(node)) {
        warnings.push("event " + declEvent.domain + "." + declEvent.event + " 声明体无法解析：" + line);
        continue;
      }
      if (node.kind === "call" || node.kind === "sub") {
        const label = node.method + "(" + node.args + ")";
        rememberOwner(callOwners, label, node.module);
        if (node.returns) rememberOwner(callOwners, "__return__:" + node.returns, node.module);
      }
      const st = declEvent.stack;
      while (st.length && st[st.length - 1].depth >= depth) st.pop();
      const parent = st.length ? st[st.length - 1].node : null;
      if (parent) attachChild(parent, node);
      else declEvent.children.push(node);
      st.push({ depth, node });
      continue;
    }

    // C：event Name -> method()
    match = line.match(/^event ([A-Za-z_][\w.]*)\s*(?:->|→)\s*([A-Za-z_]\w*)\(\)\s*$/);
    if (match && !block && env && currentModule) {
      flushDeclEvent();
      const ev = match[1];
      const meth = match[2];
      const bag = declaredEvents[currentModule] || (declaredEvents[currentModule] = []);
      if (bag.includes(ev)) warnings.push(currentModule + " 重复声明 event：" + ev);
      else bag.push(ev);
      const bindsBag = declaredEventBind[currentModule] || (declaredEventBind[currentModule] = {});
      bindsBag[ev] = meth;
      continue;
    }

    // 旧：event Name（可带 indent 体）
    match = line.match(/^event ([A-Za-z_][\w.]*)$/);
    if (match && !block && env && currentModule) {
      flushDeclEvent();
      const ev = match[1];
      const bag = declaredEvents[currentModule] || (declaredEvents[currentModule] = []);
      if (bag.includes(ev)) warnings.push(currentModule + " 重复声明 event：" + ev);
      else bag.push(ev);
      declEvent = {
        domain: currentModule,
        event: ev,
        depth,
        children: [],
        stack: [],
      };
      continue;
    }

    // C：method(...) [-> Type] [Port.dir Type, ...] — 方括号为按时序的进出标记
    match = line.match(
      /^([A-Za-z_]\w*)\((.*)\)(?:\s*(?:→|->)\s*(\S+))?(?:\s*\[([^\]]*)\])?\s*\{?\s*$/,
    );
    if (match && !block && env && currentModule) {
      flushDeclEvent();
      const meth = match[1];
      const ioTags = parseIoTags(match[4] || "");
      for (const t of ioTags) {
        if (!t.ok) warnings.push(currentModule + "." + meth + " 无法解析 I/O 标记：" + t.raw);
      }
      const ioText = formatIoTags(ioTags);
      const sig =
        meth +
        "(" +
        match[2] +
        ")" +
        (match[3] ? " → " + match[3].trim() : "") +
        (ioText ? " [" + ioText + "]" : "");
      const bag = declaredInterfaces[currentModule] || (declaredInterfaces[currentModule] = []);
      const norm = normalizeTypeMarkers(bareSignature(meth + "(" + match[2] + ")" + (match[3] ? " → " + match[3].trim() : "")));
      if (!bag.some((item) => normalizeTypeMarkers(bareSignature(item)) === norm)) bag.push(sig);
      const ioBag = declaredMethodIo[currentModule] || (declaredMethodIo[currentModule] = {});
      if (ioTags.length) ioBag[meth] = ioTags.filter((t) => t.ok);

      let hasBody = false;
      for (let j = li + 1; j < srcLines.length; j++) {
        const peek = splitIndent(srcLines[j]);
        if (!peek.line) continue;
        hasBody = peek.depth > depth;
        break;
      }
      if (hasBody) {
        const collected = collectIndentedEntries(srcLines, li, depth);
        li = collected.endLi;
        const ast = desugarMethodStatements(
          collected.body,
          envs,
          warnings,
          currentModule + "." + meth,
        );
        const bodies = declaredMethodBodies[currentModule] || (declaredMethodBodies[currentModule] = {});
        bodies[meth] = ast;
        walkRememberOwners(ast, callOwners);
        if (ioBag[meth] && ioBag[meth].length) {
          const fromBody = extractIoFromAst(ast);
          if (!ioTagsEqual(ioBag[meth], fromBody)) {
            warnings.push(
              currentModule +
                "." +
                meth +
                " I/O 标记与方法体不一致：声明 [" +
                formatIoTags(ioBag[meth]) +
                "]，体序 [" +
                formatIoTags(fromBody) +
                "]",
            );
          }
        }
      }
      continue;
    }

    match = line.match(/^stage\s+(.+)$/);
    if (match) {
      flushDeclEvent();
      env = null;
      currentModule = null;
      currentIsExport = false;
      block = { label: match[1].trim(), children: [] };
      blocks.push(block);
      stack = [];
      continue;
    }

    if (!block) {
      warnings.push("无法归属：" + line);
      continue;
    }

    // stage 容器：靠更深缩进收体（不再使用花括号）
    {
      const head = line.replace(/\s*\{\s*$/, "");
      const container = parseFlowLine(head, envs);
      const isContainer =
        isValidFlowNode(container) &&
        (container.kind === "env" ||
          container.kind === "port-in" ||
          container.kind === "opt" ||
          container.kind === "loop" ||
          container.kind === "alt" ||
          container.kind === "par" ||
          isAsyncFrame(container.kind));
      let hasBody = false;
      for (let j = li + 1; j < srcLines.length; j++) {
        const peek = splitIndent(srcLines[j]);
        if (!peek.line) continue;
        hasBody = peek.depth > depth;
        break;
      }
      if (isContainer && hasBody) {
        const collected = collectIndentedEntries(srcLines, li, depth);
        li = collected.endLi;
        const kids = desugarMethodStatements(collected.body, envs, warnings, head);
        walkRememberOwners(kids, callOwners);
        if (container.kind === "alt" || container.kind === "par") {
          container.arms[0].children = kids;
        } else {
          container.children = kids;
        }
        while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
        const parent = stack.length ? stack[stack.length - 1].node : null;
        if (parent) attachChild(parent, container);
        else block.children.push(container);
        continue;
      }
      const elseHead = head.match(/^else\s+(.+)$/);
      if (elseHead && hasBody) {
        const collected = collectIndentedEntries(srcLines, li, depth);
        li = collected.endLi;
        const kids = desugarMethodStatements(collected.body, envs, warnings, head);
        walkRememberOwners(kids, callOwners);
        while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
        let altNode = null;
        const parent = stack.length ? stack[stack.length - 1].node : null;
        const bag = parent
          ? parent.kind === "alt" || parent.kind === "par"
            ? parent.arms[parent.arms.length - 1].children
            : parent.children
          : block.children;
        for (let bi = bag.length - 1; bi >= 0; bi--) {
          if (bag[bi].kind === "alt") {
            altNode = bag[bi];
            break;
          }
        }
        if (!altNode) {
          warnings.push("else 没有对应的 alt：" + head);
          continue;
        }
        altNode.arms.push({ label: elseHead[1].trim(), children: kids });
        continue;
      }
      const andHead = head.match(/^and\s+(.+)$/);
      if (andHead && hasBody) {
        const collected = collectIndentedEntries(srcLines, li, depth);
        li = collected.endLi;
        const kids = desugarMethodStatements(collected.body, envs, warnings, head);
        walkRememberOwners(kids, callOwners);
        while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
        let parNode = null;
        const parent = stack.length ? stack[stack.length - 1].node : null;
        const bag = parent
          ? parent.kind === "alt" || parent.kind === "par"
            ? parent.arms[parent.arms.length - 1].children
            : parent.children
          : block.children;
        for (let bi = bag.length - 1; bi >= 0; bi--) {
          if (bag[bi].kind === "par") {
            parNode = bag[bi];
            break;
          }
        }
        if (!parNode) {
          warnings.push("and 没有对应的 par：" + head);
          continue;
        }
        parNode.arms.push({ label: andHead[1].trim(), children: kids });
        continue;
      }
    }

    match = line.match(/^else\s+(.+)$/);
    if (match) {
      while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
      const top = stack.length ? stack[stack.length - 1] : null;
      if (!top || top.depth !== depth || top.node.kind !== "alt") {
        warnings.push("else 没有对应的 alt：" + line);
        continue;
      }
      top.node.arms.push({ label: match[1].trim(), children: [] });
      continue;
    }

    match = line.match(/^and\s+(.+)$/);
    if (match) {
      while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
      const top = stack.length ? stack[stack.length - 1] : null;
      if (!top || top.depth !== depth || top.node.kind !== "par") {
        warnings.push("and 没有对应的 par：" + line);
        continue;
      }
      top.node.arms.push({ label: match[1].trim(), children: [] });
      continue;
    }

    const node = parseFlowLine(line, envs);
    if (!isValidFlowNode(node)) {
      // 尝试 C 语句（stage 内平铺）
      const cnode = desugarCStatement(line, envs);
      if (isValidFlowNode(cnode)) {
        if (cnode.kind === "call" || cnode.kind === "sub") {
          rememberOwner(callOwners, cnode.method + "(" + cnode.args + ")", cnode.module);
          if (cnode.returns) rememberOwner(callOwners, "__return__:" + cnode.returns, cnode.module);
        }
        while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
        const parent = stack.length ? stack[stack.length - 1].node : null;
        if (parent) attachChild(parent, cnode);
        else block.children.push(cnode);
        stack.push({ depth, node: cnode });
        continue;
      }
      warnings.push("无法解析：" + line);
      continue;
    }
    if (node.kind === "call" || node.kind === "sub") {
      const label = node.method + "(" + node.args + ")";
      rememberOwner(callOwners, label, node.module);
      if (node.returns) rememberOwner(callOwners, "__return__:" + node.returns, node.module);
    }
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack.length ? stack[stack.length - 1].node : null;
    if (parent) attachChild(parent, node);
    else block.children.push(node);
    stack.push({ depth, node });
  }

  flushDeclEvent();

  for (const link of links) {
    if (!envs.some((item) => item.name === link.a)) warnings.push("连接 " + link.name + " 找不到 Environment：" + link.a);
    if (!envs.some((item) => item.name === link.b)) warnings.push("连接 " + link.name + " 找不到 Environment：" + link.b);
  }

  moduleEnv = {};
  for (const item of envs) for (const name of item.modules) moduleEnv[name] = item.name;

  for (const item of envs) {
    for (const [portName, face] of Object.entries(item.portFaces || {})) {
      if (!item.modules.includes(face)) {
        warnings.push(
          "port " + portName + " 朝向 " + face + " 不是 " + item.name + " 内的 Domain",
        );
      }
    }
    for (const portName of item.ports || []) {
      if (!(item.portFaces || {})[portName]) {
        warnings.push(
          item.name + " 的 port " + portName + " 未声明朝向（写成 port " + portName + " Domain）",
        );
      }
    }
  }

  for (const b of binds) {
    if (!envs.some((item) => item.name === b.aEnv)) warnings.push("bind 找不到 Environment：" + b.aEnv);
    if (!envs.some((item) => item.name === b.bEnv)) warnings.push("bind 找不到 Environment：" + b.bEnv);
    const aEnvItem = envs.find((item) => item.name === b.aEnv);
    const bEnvItem = envs.find((item) => item.name === b.bEnv);
    const aHasPort = aEnvItem && (aEnvItem.ports || []).includes(b.aPort || b.aExport);
    const bHasPort = bEnvItem && (bEnvItem.ports || []).includes(b.bPort || b.bExport);
    const aHasExport = exportNames.has(b.aExport) && moduleEnv[b.aExport];
    const bHasExport = exportNames.has(b.bExport) && moduleEnv[b.bExport];
    if (aHasPort && bHasPort) {
      // port ↔ port
    } else if (aHasExport && bHasExport) {
      if (moduleEnv[b.aExport] !== b.aEnv) {
        warnings.push("bind 左侧 export 不在该 Environment：" + b.aEnv + "." + b.aExport);
      }
      if (moduleEnv[b.bExport] !== b.bEnv) {
        warnings.push("bind 右侧 export 不在该 Environment：" + b.bEnv + "." + b.bExport);
      }
    } else {
      if (!aHasPort && !aHasExport) warnings.push("bind 左侧不是 port/export：" + b.aEnv + "." + b.aExport);
      if (!bHasPort && !bHasExport) warnings.push("bind 右侧不是 port/export：" + b.bEnv + "." + b.bExport);
    }
  }

  const envNames = new Set(envs.map((item) => item.name));
  const linkNames = new Set(links.map((item) => item.name));

  // stage 里薄引用 → 展开声明体（必须在 indexPortIns 之前）
  for (const item of blocks) expandDeclaredEventBodies(item.children, declaredEventBodies, declaredEventBind, declaredMethodBodies);
  // 细 event Port.In.Type → 注入 port-in（Project 不再手写 on）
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


  return {
      hasFlow: true,
      warnings: warnings.slice(),
      stages: blocks.map((item) => item.label),
      tabGroups: allTabGroups,
      tabs: allTabGroups.flatMap((g) => g.tabs.map((t) => t.id)),
      tabLabels: Object.fromEntries(
        allTabGroups.flatMap((g) => g.tabs.map((t) => [t.id, t.label])),
      ),
      envs,
      links,
      binds,
      blocks,
      exportNames: [...exportNames],
      declaredEvents,
      declaredEventBodies,
      declaredEventBind,
      declaredMethodBodies,
      declaredMethodIo,
      moduleEnv,
      declaredInterfaces,
      callOwners,
    };
}

function parseFlow(source) {
  return buildIr(source);
}

module.exports = {
  extractFlow,
  parseFlow,
  buildIr,
};
