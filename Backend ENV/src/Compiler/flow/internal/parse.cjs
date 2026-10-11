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
  desugarInterfaceStatements,
  collectIndentedEntries,
  walkRememberOwners,
  expandDeclaredEventBodies,
  injectFineEventPortIns,
  bareSignature,
  normalizeTypeMarkers,
  collectStageEventGroups,
  collectStageHandlerGroups,
  collectStageExposedInterfaces,
} = S;
const { buildCallStructure } = require("./callStructure.cjs");
const { resolvePlan } = require("./resolve.cjs");

/**
 * Stage 尾代码只声明 in；从已展开的 Domain Interface 的直接 out 或离开 switch
 * 推导 outs，供 StageMap 暴露出口孔。已手写 outputs 的 Stage 不覆盖。
 */
function deriveStageOutputsFromLeavingSwitches(blocks) {
  const byName = new Map();
  for (const block of blocks || []) {
    if (block && block.label) byName.set(block.label, block);
  }
  for (const block of blocks || []) {
    if (!block) continue;
    if ((block.outputs || []).length) continue;
    const found = [];
    const seen = new Set();
    function walk(nodes) {
      for (const node of nodes || []) {
        if (!node) continue;
        if (node.kind === "stage-out") {
          const dest = [...byName.values()].find((candidate) =>
            (candidate.inputs || []).some((entry) =>
              entry.domain === node.domain && entry.interface === node.interface));
          const entry = dest && (dest.inputs || [])[0];
          if (entry?.domain && entry?.interface) {
            const key = entry.domain + "." + entry.interface + "|";
            if (!seen.has(key)) {
              seen.add(key);
              found.push({
                domain: entry.domain,
                interface: entry.interface,
                condition: "",
                switchExpression: "",
              });
            }
          }
          continue;
        }
        if (node.kind === "switch") {
          for (const arm of node.arms || []) {
            const target = String((arm && arm.target) || "").trim();
            if (!target) continue;
            const dest = byName.get(target);
            const entry = dest && (dest.inputs || [])[0];
            if (!entry || !entry.domain || !entry.interface) continue;
            const condition = String((arm && arm.label) || "").trim();
            const key = entry.domain + "." + entry.interface + "|" + condition;
            if (seen.has(key)) continue;
            seen.add(key);
            found.push({
              domain: entry.domain,
              interface: entry.interface,
              condition,
              switchExpression: String(node.label || "").trim(),
            });
          }
        }
        if (node.children) walk(node.children);
        if (node.arms) {
          for (const arm of node.arms) walk(arm.children);
        }
      }
    }
    walk(block.children);
    if (found.length) block.outputs = found;
  }
}

function buildIr(source) {
  const warnings = [];
  let callOwners = {};
  let flow = null;
  let envs = [];
  let humans = [];
  let links = [];
  let binds = [];
  let bridges = [];
  let exportNames = new Set();
  let declaredInterfaces = {};
  const declaredBehaviors = {};
  const declarationKinds = {};
  const declarationErrors = [];
  let declaredEvents = {};
  let declaredEventBodies = {};
  let declaredEventBind = {};
  let declaredInterfaceBodies = {};
  let declaredInterfaceIo = {};
  const pendingDesigns = [];
  let blocks = [];
  let moduleEnv = {};

  const inlinePending = require("../../../ProjectDocuments/structureMeta.cjs").extractPendingDesigns(source);
  flow = extractFlow(source);
  if (inlinePending.length) flow = (flow || "") + "\n" + inlinePending.map(item => "pending-design " + encodeURIComponent(JSON.stringify(item))).join("\n");
  if (flow == null) {
    return { hasFlow: false, warnings: ["没有 controlled-flow 块"], stages: [], alts: [], tabGroups: [], callOwners, humans: [] };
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
    let { depth, line } = splitIndent(raw);
    let isBehaviorDeclaration = false;
    if (!line || line.startsWith("%%")) continue;

    if (line.startsWith("pending-design ")) {
      const item = JSON.parse(decodeURIComponent(line.slice(15)));
      pendingDesigns.push(item);
      if (item.kind === "stage") {
        const pendingBlock = {label:item.name, parent:item.parent || undefined, pending:true, children:[], inputs:[], outputs:[]};
        const index = item.parent ? blocks.findIndex(block => block.parent === item.parent) : -1;
        if (index < 0) blocks.push(pendingBlock); else blocks.splice(index,0,pendingBlock);
      }
      continue;
    }

    // loadProjectSource 会先拼各 Environment，再拼 Project。Project 标记必须
    // 结束最后一个 Environment 的解析上下文，否则 Project 的 import/bridge
    // 会被误记到最后一个 ENV（空壳 ENV 尤其容易暴露这个问题）。
    if (line.startsWith("project:")) {
      flushDeclEvent();
      env = null;
      currentModule = null;
      currentIsExport = false;
      block = null;
      stack = [];
      continue;
    }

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

    // import bridge Name [[file]] — 记下本 ENV 引入的桥（无 port/link 时自动朝向与焊接）
    let match = line.match(/^import\s+bridge\s+([A-Za-z_]\w*)(?:\s+\[\[([^\]]+)\]\])?/);
    if (match) {
      if (env) {
        if (!env.importedBridges) env.importedBridges = [];
        if (!env.importedBridges.includes(match[1])) env.importedBridges.push(match[1]);
      }
      continue;
    }

    // declare bridge Name — 通道形态 + 本通道规则（rule …）
    match = line.match(/^declare\s+bridge\s+([A-Za-z_]\w*)$/);
    if (match) {
      flushDeclEvent();
      const bridge = { name: match[1], rules: [] };
      bridges.push(bridge);
      env = null;
      currentModule = null;
      currentIsExport = false;
      block = null;
      stack = [];
      // 吸后续缩进行：out/in/rule
      let j = li + 1;
      for (; j < srcLines.length; j++) {
        const { depth: d2, line: l2 } = splitIndent(srcLines[j]);
        if (!l2 || l2.startsWith("%%")) continue;
        if (d2 === 0) break;
        if (l2.startsWith("#")) continue;
        const ruleMatch = l2.match(/^rule\s+([A-Za-z_]\w*)\s*$/);
        if (ruleMatch) {
          const id = ruleMatch[1];
          if (!bridge.rules.some((r) => r.id === id)) {
            bridge.rules.push({ id });
          }
          continue;
        }
        // out plain / in plain：形态声明，暂只认存在
        if (/^(out|in)\s+/.test(l2)) continue;
      }
      li = j - 1;
      continue;
    }

    // use "Env".Domain.interface|event — 跨文件引用（细到方法/事件名，可含点如 Http.In）
    match = line.match(/^use\s+"([^"]+)"\.([A-Za-z_]\w*)\.([A-Za-z_][\w.]*)$/);
    if (!match) match = line.match(/^use\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\.([A-Za-z_][\w.]*)$/);
    if (match) {
      // 留给后续校验；此处不进 AST
      continue;
    }

    if (declEvent && depth <= declEvent.depth) flushDeclEvent();

    match = line.match(/^declare human(?:\s+([A-Za-z_]\w*))?$/);
    if (match) {
      flushDeclEvent();
      const name = (match[1] || "Human").trim();
      if (!humans.includes(name)) humans.push(name);
      env = null;
      currentModule = null;
      currentIsExport = false;
      block = null;
      stack = [];
      continue;
    }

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

    // Project：bridge Mcp Agent ENV to Backend ENV（Message 接线；兼容旧 link）
    match = line.match(/^bridge\s+([A-Za-z_]\w*)\s+(.+)\s+to\s+(.+)$/);
    if (match && !env) {
      flushDeclEvent();
      const port = match[1];
      const aEnv = match[2].trim();
      const bEnv = match[3].trim();
      if (aEnv === bEnv) warnings.push("bridge 两端不能是同一 Environment：" + line);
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

    // stage 内：link Http Web UI ENV to Game Backend ENV（旧）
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
        if (!declaredInterfaceBodies[currentModule]) declaredInterfaceBodies[currentModule] = {};
        if (!declaredInterfaceIo[currentModule]) declaredInterfaceIo[currentModule] = {};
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
        const label = node.interface + "(" + node.args + ")";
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

    // C：event Name -> interface()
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

    if (env && currentModule && /^behavior\s+/.test(line)) {
      isBehaviorDeclaration = true;
      const name = line.replace(/^behavior\s+/, "").split("(")[0].trim();
      const names = declaredBehaviors[currentModule] || (declaredBehaviors[currentModule] = []);
      if (names.includes(name)) warnings.push(currentModule + " 重复声明 behavior：" + name);
      else names.push(name);
      line = line.replace(/^behavior\s+/, "");
    }

    // C：interface(...) [-> Type] [Port.dir Type, ...] — 方括号为按时序的进出标记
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
      const kinds = declarationKinds[currentModule] || (declarationKinds[currentModule] = {});
      const kind = isBehaviorDeclaration ? "stage-behavior" : "interface";
      if (kinds[meth] && kinds[meth] !== kind) declarationErrors.push(currentModule + "." + meth + ": 私有阶段行为与公开 Interface 不能同名声明");
      kinds[meth] = kind;
      const bag = declaredInterfaces[currentModule] || (declaredInterfaces[currentModule] = []);
      const norm = normalizeTypeMarkers(bareSignature(meth + "(" + match[2] + ")" + (match[3] ? " → " + match[3].trim() : "")));
      if (!bag.some((item) => normalizeTypeMarkers(bareSignature(item)) === norm)) bag.push(sig);
      const ioBag = declaredInterfaceIo[currentModule] || (declaredInterfaceIo[currentModule] = {});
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
        const ast = desugarInterfaceStatements(
          collected.body,
          envs,
          warnings,
          currentModule + "." + meth,
        );
        const bodies = declaredInterfaceBodies[currentModule] || (declaredInterfaceBodies[currentModule] = {});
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
      const declaration = match[1].trim().match(/^(.+?)\s+parent\s+(.+)$/);
      block = { label: declaration ? declaration[1].trim() : match[1].trim(), children: [], inputs: [], outputs: [] };
      if (declaration) block.parent = declaration[2].trim();
      blocks.push(block);
      stack = [];
      continue;
    }

    if (!block) {
      warnings.push("无法归属：" + line);
      continue;
    }

    // Stage in / out Interface（分支上提：并列 out = 选择）
    {
      const inMatch = line.match(
        /^(?:in|scope)\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*\(\s*\)\s*$/,
      );
      if (inMatch && !stack.length) {
        const domain = inMatch[1];
        const iface = inMatch[2];
        const rootKind = line.startsWith("scope ") ? "scope" : "in";
        block.inputs.push({ domain, interface: iface, kind: rootKind });
        const callNode = {
          kind: "call",
          module: domain,
          interface: iface,
          args: "",
          returns: "",
          children: [],
          _stageRole: "in",
          _scopeRoot: rootKind === "scope",
        };
        block.children.push(callNode);
        rememberOwner(callOwners, iface + "()", domain);
        continue;
      }
      const outMatch = line.match(
        /^out\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*\(\s*\)\s*$/,
      );
      if (outMatch && !stack.length) {
        block.outputs.push({
          domain: outMatch[1],
          interface: outMatch[2],
        });
        continue;
      }
    }

    // stage 容器：靠更深缩进收体（不再使用花括号）
    {
      const head = line.replace(/\s*\{\s*$/, "");
      let container = parseFlowLine(head, envs);
      const isContainer =
        isValidFlowNode(container) &&
        (container.kind === "env" ||
          container.kind === "port-in" ||
          container.kind === "opt" ||
          container.kind === "loop" ||
          container.kind === "alt" ||
          container.kind === "switch" ||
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
        const kids = desugarInterfaceStatements(collected.body, envs, warnings, head);
        if (container.kind === "switch") {
          const parsed = desugarInterfaceStatements(
            [{ depth, line: head }, ...collected.body],
            envs,
            warnings,
            head,
          );
          if (parsed[0]?.kind === "switch") container = parsed[0];
        }
        walkRememberOwners(kids, callOwners);
        if (container.kind === "alt" || container.kind === "par") {
          container.arms[0].children = kids;
        } else if (container.kind === "switch") {
          // arms 已由 switch/case 结构解析；不把 case 当作普通 children。
        } else {
          container.children = kids;
        }
        if (container.kind === "switch") {
          for (const arm of container.arms || []) {
            for (const out of arm.children || []) {
              if (out.kind !== "stage-out") continue;
              block.outputs.push({
                domain: out.domain,
                interface: out.interface,
                condition: arm.label,
                switchExpression: container.label,
              });
            }
          }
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
        const kids = desugarInterfaceStatements(collected.body, envs, warnings, head);
        walkRememberOwners(kids, callOwners);
        while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
        let altNode = null;
        const parent = stack.length ? stack[stack.length - 1].node : null;
        const bag = parent
          ? parent.kind === "alt" || parent.kind === "par" || parent.kind === "switch"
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
        const kids = desugarInterfaceStatements(collected.body, envs, warnings, head);
        walkRememberOwners(kids, callOwners);
        while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
        let parNode = null;
        const parent = stack.length ? stack[stack.length - 1].node : null;
        const bag = parent
          ? parent.kind === "alt" || parent.kind === "par" || parent.kind === "switch"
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
          rememberOwner(callOwners, cnode.interface + "(" + cnode.args + ")", cnode.module);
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
      const label = node.interface + "(" + node.args + ")";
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

  // 旧写法：stage 下直接 Domain.iface() → 视为单个 in，out 为空
  for (const item of blocks) {
    if (!item.inputs) item.inputs = [];
    if (!item.outputs) item.outputs = [];
    if (item.inputs.length) continue;
    const topCalls = (item.children || []).filter(
      (n) => n && n.kind === "call" && n.module && n.interface,
    );
    if (!topCalls.length) continue;
    warnings.push(
      "stage " +
        item.label +
        " 请改用 in/out 声明；已把顶层 Call 当作 in（out 为空）",
    );
    for (const c of topCalls) {
      const bare = String(c.interface || "").replace(/\s*\(.*$/, "").trim();
      item.inputs.push({ domain: c.module, interface: bare });
      c._stageRole = "in";
    }
  }

  for (const link of links) {
    if (!envs.some((item) => item.name === link.a)) warnings.push("连接 " + link.name + " 找不到 Environment：" + link.a);
    if (!envs.some((item) => item.name === link.b)) warnings.push("连接 " + link.name + " 找不到 Environment：" + link.b);
  }

  moduleEnv = {};
  for (const item of envs) for (const name of item.modules) moduleEnv[name] = item.name;

  // 无 port/link：按 import bridge 自动朝向（默认本 ENV 第一个 Domain）并两两焊接
  {
    const byBridge = {};
    for (const item of envs) {
      for (const bName of item.importedBridges || []) {
        if (!item.ports) item.ports = [];
        if (!item.portFaces) item.portFaces = {};
        if (!item.ports.includes(bName)) item.ports.push(bName);
        if (!item.portFaces[bName] && item.modules && item.modules.length) {
          item.portFaces[bName] = item.modules[0];
        }
        (byBridge[bName] || (byBridge[bName] = [])).push(item.name);
      }
    }
    for (const [bName, envNames] of Object.entries(byBridge)) {
      for (let i = 0; i < envNames.length; i++) {
        for (let j = i + 1; j < envNames.length; j++) {
          const aEnv = envNames[i];
          const bEnv = envNames[j];
          const dup = binds.some(
            (b) =>
              (b.aEnv === aEnv && b.aPort === bName && b.bEnv === bEnv && b.bPort === bName) ||
              (b.aEnv === bEnv && b.aPort === bName && b.bEnv === aEnv && b.bPort === bName),
          );
          if (!dup) {
            binds.push({
              aEnv,
              aExport: bName,
              aPort: bName,
              bEnv,
              bExport: bName,
              bPort: bName,
            });
          }
        }
      }
    }
  }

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

  // Keep forbidden private behavior Calls unexpanded so validation can reject them
  // before a self-reference recursively clones its own stage scope.
  function fenceBehaviorCalls(nodes) {
    for (const node of nodes || []) {
      if ((node.kind === "call" || node.kind === "sub") && (declaredBehaviors[node.module] || []).includes(node.interface)) {
        node._bodyExpanded = true;
        node._stageJump = true;
      }
      fenceBehaviorCalls(node.children);
      for (const arm of node.arms || []) fenceBehaviorCalls(arm.children);
    }
  }
  for (const methods of Object.values(declaredInterfaceBodies)) {
    for (const nodes of Object.values(methods)) fenceBehaviorCalls(nodes);
  }

  // stage 里：展开各 Stage 的 in；嵌套 Call 仅当命中**本 Stage 的 out** 时薄跳转
  for (const item of blocks) {
    const stageOuts = new Set();
    for (const o of item.outputs || []) {
      if (o.domain && o.interface) stageOuts.add(o.domain + "." + o.interface);
    }
    expandDeclaredEventBodies(
      item.children,
      declaredEventBodies,
      declaredEventBind,
      declaredInterfaceBodies,
      stageOuts,
      true,
    );
  }
  // Stage 尾代码只写 in；out 由 Domain Interface 内直接 out / `case … => Stage` 推导。
  deriveStageOutputsFromLeavingSwitches(blocks);
  // 推导后再展开一次：薄跳转需要已填充的 outs
  for (const item of blocks) {
    const stageOuts = new Set();
    for (const o of item.outputs || []) {
      if (o.domain && o.interface) stageOuts.add(o.domain + "." + o.interface);
    }
    if (!stageOuts.size) continue;
    expandDeclaredEventBodies(
      item.children,
      declaredEventBodies,
      declaredEventBind,
      declaredInterfaceBodies,
      stageOuts,
      true,
    );
  }
  const stageExposed = collectStageExposedInterfaces(blocks);
  // 细 event Port.In.Type → 注入 port-in（Project 不再手写 on）
  injectFineEventPortIns(
    blocks,
    moduleEnv,
    declaredEvents,
    declaredEventBind,
    declaredInterfaceBodies,
    stageExposed,
  );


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
      else if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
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

  function stampAlts(nodes, stageLabel, fromIface) {
    for (const node of nodes || []) {
      // 仅 stage 结构层的 alt 进页签并盖 altKey；
      // Interface 体内的 alt 必须保留全部臂给时序图，不得盖 altKey。
      if (node.kind === "alt") {
        if (fromIface) {
          for (const arm of node.arms || []) {
            stampAlts(arm.children, stageLabel, true);
          }
          continue;
        }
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
          stampAlts(arm.children, stageLabel, fromIface);
        }
        allTabGroups.push({
          id: groupId,
          tabs,
          domains: [...domains],
          stage: stageLabel || "",
          displayFrame: true,
        mode: "alt",
        });
      } else if (node.kind === "par") {
        for (const arm of node.arms || []) stampAlts(arm.children, stageLabel, fromIface);
      } else if (node.kind === "call" || node.kind === "sub") {
        stampAlts(node.children, stageLabel, true);
      } else if (node.kind === "env" || node.kind === "port-in" || node.kind === "await") {
        stampAlts(node.children, stageLabel, fromIface);
      } else {
        if (node.children) stampAlts(node.children, stageLabel, fromIface);
        if (node.arms) for (const arm of node.arms) stampAlts(arm.children, stageLabel, fromIface);
      }
    }
  }
  for (const item of blocks) stampAlts(item.children, item.label, false);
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
      if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
        for (const arm of node.arms || []) indexPortIns(arm.children, stageLabel, envName);
        continue;
      }
      if (node.children) indexPortIns(node.children, stageLabel, envName);
    }
  }
  for (const item of blocks) indexPortIns(item.children, item.label, null);

  const ir = {
      hasFlow: true,
      warnings: warnings.slice(),
      stages: blocks.map((item) => item.label),
      stageParents: Object.fromEntries(blocks.filter((item) => item.parent).map((item) => [item.label, item.parent])),
      tabGroups: allTabGroups,
      handlerGroups: collectStageHandlerGroups(blocks),
      tabs: allTabGroups.flatMap((g) => g.tabs.map((t) => t.id)),
      tabLabels: Object.fromEntries(
        allTabGroups.flatMap((g) => g.tabs.map((t) => [t.id, t.label])),
      ),
      envs,
      humans,
      links,
      binds,
      bridges,
      blocks,
      exportNames: [...exportNames],
      declaredEvents,
      declaredEventBodies,
      declaredEventBind,
      declaredInterfaceBodies,
      declaredInterfaceIo,
      moduleEnv,
      declarationErrors,
      declaredCallables: declaredInterfaces,
      declaredBehaviors,
      declaredInterfaces: Object.fromEntries(Object.entries(declaredInterfaces).map(([domain, signatures]) => [domain, signatures.filter(sig => !(declaredBehaviors[domain] || []).includes(sig.split("(")[0]))])),
      callOwners,
    };
  ir.pendingDesigns = pendingDesigns;
  ir.stageScopes = blocks.map(block => {
    const root = block.children.find(node => node.kind === "call" && node._stageRole === "in");
    return { stage: block.label, rootKind: root?._scopeRoot ? "scope" : "in", owner: root?.module || "", behavior: root?.interface || "",
      handlers: (root?.children || []).filter(node => node.kind === "event").map(node => {
        const continuations = [];
        function findReturns(nodes) {
          for (const item of nodes || []) {
            if (item.kind === "cross") {
              for (const aw of item.children || []) {
                if (aw.kind !== "await") continue;
                for (const result of aw.children || []) {
                  if (result.kind === "event" && result.eventKind === "result") continuations.push({kind: "result", bridge: item.portName || item.exportName, requestType: typeKey(item.args), replyType: typeKey(aw.args), domain: result.domain, event: result.event, correlation: "invocation"});
                }
              }
            }
            findReturns(item.children);
            for (const arm of item.arms || []) findReturns(arm.children);
          }
        }
        findReturns(node.children);
        return { domain: node.domain, event: node.event, kind: node.eventKind || "legacy", continuations };
      }) };
  });
  ir.callStructure = buildCallStructure(ir, null);
  ir.resolveErrors = [
    ...resolvePlan(ir),
    ...(ir.callStructure.errors || []),
  ];
  if (ir.resolveErrors.length) {
    ir.warnings = ir.warnings.concat(
      ir.resolveErrors.map((e) => "resolve: " + e),
    );
  }
  return ir;
}

function parseFlow(source) {
  return buildIr(source);
}

module.exports = {
  extractFlow,
  parseFlow,
  buildIr,
};
