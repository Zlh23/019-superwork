'use strict';

const {
  interfaceOfHeading,
  ownerList,
  typeKey,
  isAsyncFrame,
  isFrameBox,
  bareSignature,
  normalizeTypeMarkers,
  extractFlow,
  collectStageExposedInterfaces,
} = require("./shared.cjs");

function judgeLinks(callOwners, interfacesByDomain) {
  // 兼容旧调用：不再用 Domain ### 反查「未连接」；声明↔调用改走 judgeProjectDeclCalls
  return [];
}

function callLabel(node) {
  return node.interface + "(" + node.args + ")" + (node.returns ? " → " + node.returns : "");
}

function judgeExternals(blocks) {
  const errors = [];
  function walk(nodes, caller, stage, state) {
    for (const node of nodes || []) {
      if (isAsyncFrame(node.kind) || node.kind === "loop") {
        // Stage 顶层的多个协程/线程/loop 各自允许一个外部开头
        const loopState = caller ? state : { first: null };
        walk(node.children, caller, stage, loopState);
        continue;
      }
      if (node.kind === "mount" || node.kind === "unmount") {
        continue;
      }
      if (node.kind === "opt") {
        walk(node.children, caller, stage, state);
        continue;
      }
      // 现代 Project：stage 里是 event，必须走进去，否则外部调用规则形同虚设
      if (node.kind === "event") {
        walk(node.children, node.domain || caller, stage, state);
        continue;
      }
      if (node.kind === "await") {
        walk(node.children, caller, stage, state);
        continue;
      }
      if (node.kind === "ask-human") {
        walk(node.children, caller, stage, state);
        continue;
      }
      if (node.kind === "request" || node.kind === "cross") {
        for (const child of node.children || []) {
          if (child.kind === "sub") walk(child.children, child.module, stage, state);
          else if (child.kind === "await") walk(child.children, caller, stage, state);
          else if (child.kind === "cross") walk([child], node.kind === "cross" ? node.exportName : caller, stage, state);
          else walk([child], caller, stage, state);
        }
        continue;
      }
      if (node.kind === "sub") {
        walk(node.children, node.module, stage, state);
        continue;
      }
      if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
        for (const arm of node.arms || []) {
          const armState = caller ? state : { first: null };
          walk(arm.children, caller, stage, node.kind === "par" || !caller ? armState : state);
        }
        continue;
      }
      if (node.kind !== "call") continue;
      const label = node.module + "." + callLabel(node);
      if (!caller) {
        // 每个显式 stage in 都是 Stage 森林的一棵独立根，不是前一根的后续调用。
        // 只有未声明为入口的第二个顶层 call 才是歧义的顺序外部调用。
        if (node._stageRole === "in") {
          walk(node.children, node.module, stage, { first: label });
          continue;
        }
        if (!state.first) state.first = label;
        else errors.push(stage + " 里 " + label + " 不能接在 " + state.first + " 后面再作为外部调用");
      }
      walk(node.children, node.module, stage, state);
    }
  }
  for (const block of blocks || []) walk(block.children, null, block.label, { first: null });
  return errors;
}

/** ask Human 出站 Type 不得与任何 cross.await 回程 Type 同名（避免 bar 变量串台） */
function judgeAwaitVariableClash(blocks, declaredInterfaceBodies) {
  const errors = [];
  function typeKeyOf(raw) {
    return String(raw || "")
      .replace(/^\{\{\s*/, "")
      .replace(/\s*\}\}$/, "")
      .trim();
  }
  const awaitIns = new Set();
  const askOuts = [];
  function walk(nodes, where) {
    for (const node of nodes || []) {
      if (node.kind === "ask-human") {
        const outT = typeKeyOf(node.args);
        if (outT) askOuts.push({ type: outT, where: where || "ask Human" });
        const aw = (node.children || []).find((c) => c.kind === "await");
        if (aw) walk(aw.children, where);
        continue;
      }
      if (node.kind === "cross") {
        const aw = (node.children || []).find((c) => c.kind === "await");
        if (aw) {
          const inT = typeKeyOf(aw.args);
          if (inT) awaitIns.add(inT);
          walk(aw.children, where);
        } else {
          walk(node.children, where);
        }
        continue;
      }
      if (node.kind === "await") {
        const inT = typeKeyOf(node.args);
        if (inT) awaitIns.add(inT);
        walk(node.children, where);
        continue;
      }
      if (node.arms) {
        for (const arm of node.arms) walk(arm.children, where);
      }
      if (node.children) walk(node.children, where);
    }
  }
  for (const block of blocks || []) walk(block.children, block.label);
  const bodies = declaredInterfaceBodies || {};
  for (const [domain, interfaces] of Object.entries(bodies)) {
    for (const [iface, kids] of Object.entries(interfaces || {})) {
      walk(kids, domain + "." + iface);
    }
  }
  for (const item of askOuts) {
    if (!awaitIns.has(item.type)) continue;
    errors.push(
      item.where +
        "：ask Human 发出 {{" +
        item.type +
        "}}，但流程里另有 cross.await({{" +
        item.type +
        "}})——变量时间轴串台（人对人用 Question，回 Agent 用 Answer）",
    );
  }
  return errors;
}

function judgeSelfCalls(blocks) {
  const errors = [];
  // Stage 已暴露的公有 Interface：允许同 Domain Call 作为转 Stage（如 decide → buildDocs）
  const stageExposed = collectStageExposedInterfaces(blocks);
  function walk(nodes, caller) {
    for (const node of nodes || []) {
      if (isFrameBox(node.kind)) {
        walk(node.children, caller);
        continue;
      }
      if (node.kind === "mount" || node.kind === "unmount") {
        continue;
      }
      if (node.kind === "request") {
        for (const child of node.children || []) {
          if (child.kind === "sub") walk(child.children, child.module);
        }
        continue;
      }
      if (node.kind === "sub") {
        walk(node.children, node.module);
        continue;
      }
      if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
        for (const arm of node.arms || []) walk(arm.children, caller);
        continue;
      }
      if (node.kind !== "call") continue;
      if (caller && caller === node.module) {
        const key = node.module + "." + node.interface;
        if (!stageExposed.has(key)) {
          errors.push(node.module + " 调用自己的 " + callLabel(node) + "，不要画进 Project 图");
        }
      }
      walk(node.children, node.module);
    }
  }
  for (const block of blocks || []) walk(block.children, null);
  return errors;
}

function judgeEdges(edges, moduleEnv) {
  const groups = {};
  for (const edge of edges || []) {
    const env = (moduleEnv && moduleEnv[edge.to]) || "";
    const key = env + "\0" + edge.label;
    (groups[key] || (groups[key] = [])).push(edge);
  }
  const errors = [];
  for (const bag of Object.values(groups)) {
    const targets = [...new Set(bag.map((edge) => edge.to))];
    if (targets.length < 2) continue;
    for (const edge of bag) errors.push(edge.from + " 调用了 " + edge.label + "，却指向 " + edge.to);
  }
  return errors;
}

function typesInSignature(sig) {
  const names = [];
  const unwrap = (raw) => String(raw || "").trim().replace(/^\{\{\s*([A-Z][A-Za-z0-9_]*)\s*\}\}$/, "$1");
  const args = String(sig || "").match(/\(([^)]*)\)/);
  if (args) {
    for (const part of args[1].split(",")) {
      const name = unwrap(part);
      if (/^[A-Z][A-Za-z0-9_]*$/.test(name)) names.push(name);
    }
  }
  const ret = String(sig || "").match(/(?:→|->)\s*(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)\s*$/);
  if (ret) {
    const name = unwrap(ret[1]);
    if (/^[A-Z][A-Za-z0-9_]*$/.test(name)) names.push(name);
  }
  return names;
}

function collectTypes(source, headings) {
  const names = new Set();
  for (const match of String(source || "").matchAll(/^\s*call [A-Za-z_]\w*\.[A-Za-z_]\w*\(([^)]*)\)(?:\s*->\s*(\S+))?/gm)) {
    for (const name of typesInSignature("(" + match[1] + ")" + (match[2] ? " → " + match[2] : ""))) names.add(name);
  }
  for (const match of String(source || "").matchAll(/^\s*request [A-Za-z_]\w*\.[A-Za-z_]\w*(?:\(([^)]*)\))?(?:\s*->\s*(\S+))?/gm)) {
    for (const name of typesInSignature("(" + (match[1] || "") + ")" + (match[2] ? " → " + match[2] : ""))) names.add(name);
  }
  for (const heading of headings || []) {
    for (const name of typesInSignature(heading)) names.add(name);
  }
  return [...names];
}

function buildCatalog(source) {
  const flow = extractFlow(source) || "";
  const environments = [];
  const declaredInterfaces = {};
  let env = null;
  let currentModule = null;
  for (const raw of flow.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("%%") || line.startsWith("project:")) continue;
    if (/^stage\s+/.test(line)) {
      env = null;
      currentModule = null;
      continue;
    }
    let match = line.match(/^declare environment (.+)$/);
    if (match) {
      env = { name: match[1].trim(), domains: [] };
      environments.push(env);
      currentModule = null;
      continue;
    }
    if (/^declare link /.test(line)) {
      env = null;
      currentModule = null;
      continue;
    }
    match = line.match(/^(?:domain|module) ([A-Za-z_]\w*)$/);
    if (match && env) {
      env.domains.push(match[1]);
      currentModule = match[1];
      if (!declaredInterfaces[currentModule]) declaredInterfaces[currentModule] = [];
      continue;
    }
    match = line.match(/^([A-Za-z_]\w*)\((.*)\)(?:\s*(?:→|->)\s*(\S+))?$/);
    if (match && env && currentModule) {
      const sig = match[1] + "(" + match[2] + ")" + (match[3] ? " → " + match[3].trim() : "");
      const bag = declaredInterfaces[currentModule] || (declaredInterfaces[currentModule] = []);
      if (!bag.includes(sig)) bag.push(sig);
    }
  }
  const envFiles = {};
  for (const match of flow.matchAll(/^declare environment\s+(.+)$/gm)) {
    const name = match[1].trim();
    const stem = "_" + name.replace(/\s+/g, "-");
    envFiles[name] = `${stem}/${stem}.md`;
  }
  // 兼容旧 @link-environment（若仍出现则覆盖约定路径）
  for (const match of flow.matchAll(/^%%\s*@link-environment\s+"([^"]+)"\s+\[\[([^\]]+)\]\]/gm)) {
    envFiles[match[1]] = match[2];
  }
  const domainFiles = {};
  for (const match of flow.matchAll(/^%%\s*@link-domain\s+([A-Za-z_]\w*)\s+\[\[([^\]]+)\]\]/gm)) domainFiles[match[1]] = match[2];
  const typesByDomain = {};
  for (const match of flow.matchAll(/^\s*call ([A-Za-z_]\w*)\.[A-Za-z_]\w*\(([^)]*)\)(?:\s*->\s*(\S+))?/gm)) {
    const names = typesInSignature("(" + match[2] + ")" + (match[3] ? " → " + match[3] : ""));
    if (!names.length) continue;
    const bag = typesByDomain[match[1]] || (typesByDomain[match[1]] = []);
    for (const name of names) if (!bag.includes(name)) bag.push(name);
  }
  for (const [domain, sigs] of Object.entries(declaredInterfaces)) {
    for (const sig of sigs) {
      for (const name of typesInSignature(sig)) {
        const bag = typesByDomain[domain] || (typesByDomain[domain] = []);
        if (!bag.includes(name)) bag.push(name);
      }
    }
  }
  return { environments, envFiles, domainFiles, typesByDomain, declaredInterfaces };
}

function judgeProjectDeclCalls(declaredInterfaces, callOwners) {
  const errors = [];
  const declared = declaredInterfaces || {};
  const used = new Set();
  for (const [label, owner] of Object.entries(callOwners || {})) {
    if (label.startsWith("__return__:")) continue;
    const want = normalizeTypeMarkers(bareSignature(label));
    for (const domain of ownerList(owner)) {
      used.add(domain + "\0" + want);
      const bag = declared[domain] || [];
      const ok = bag.some((sig) => normalizeTypeMarkers(bareSignature(sig)) === want);
      if (!ok) errors.push(domain + " 调用了 " + label + "，但 Project 的 domain 声明里没有这一项");
    }
  }
  for (const [domain, sigs] of Object.entries(declared)) {
    for (const sig of sigs) {
      const bare = normalizeTypeMarkers(bareSignature(sig));
      if (used.has(domain + "\0" + bare)) continue;
      // 公开口可只在 Domain 展开（网络层收发等）；Project Stage 不必穷尽每一条
    }
  }
  return errors;
}

function judgeDeclaredUsed(declaredInterfaces, callOwners) {
  // 不再要求「声明必在某 Stage 出现」；只保证 Stage 里出现的 call/~> 都已声明（见 judgeProjectDeclCalls）
  return [];
}

function judgeInterfaceDecls(declaredInterfaces, interfacesByDomain) {
  const errors = [];
  const declared = declaredInterfaces || {};
  const docs = interfacesByDomain || {};
  const domains = new Set([...Object.keys(declared), ...Object.keys(docs)]);
  for (const domain of domains) {
    const want = (declared[domain] || []).map((sig) => normalizeTypeMarkers(bareSignature(sig)));
    const got = (docs[domain] || []).map((sig) => normalizeTypeMarkers(bareSignature(sig)));
    if (!(declared[domain] || []).length && (docs[domain] || []).length) {
      errors.push(domain + " 在 Project 声明里缺少公开接口列表（写在 domain 下一层缩进）");
      continue;
    }
    for (const sig of declared[domain] || []) {
      const bare = normalizeTypeMarkers(bareSignature(sig));
      if (!got.includes(bare)) errors.push(domain + " 在 Project 声明了 " + sig + "，但 Domain 文档没有对应 ### 接口");
    }
    for (const sig of docs[domain] || []) {
      const bare = normalizeTypeMarkers(bareSignature(sig));
      if (!want.includes(bare)) errors.push(domain + " 的 Domain 文档有 ### " + sig + "，但 Project 的 domain 声明里没有这一项");
    }
  }
  return errors;
}

function projectDirectCalls(blocks) {
  const map = {};
  function add(key, child) {
    const bag = map[key] || (map[key] = []);
    if (!bag.includes(child)) bag.push(child);
  }
  function nestedCalls(nodes, into) {
    for (const child of nodes || []) {
      if (child.kind === "call" || child.kind === "sub") into.push(child);
      else if (child.kind === "request") {
        // 本口直接发出的跨网 request 算直接下级；request 内 ~> / call 属于对端，不算本口展开
        into.push({ module: child.link, interface: child.api });
      } else if (child.kind === "loop" || child.kind === "opt" || isAsyncFrame(child.kind)) nestedCalls(child.children, into);
      else if (child.kind === "mount") continue;
      else if (child.kind === "alt" || child.kind === "par" || child.kind === "switch") {
        for (const arm of child.arms || []) nestedCalls(arm.children, into);
      }
    }
  }
  function walk(nodes) {
    for (const node of nodes || []) {
      if (node.kind === "loop" || node.kind === "opt" || isAsyncFrame(node.kind)) {
        walk(node.children);
        continue;
      }
      if (node.kind === "mount" || node.kind === "unmount") {
        continue;
      }
      if (node.kind === "request") {
        walk(node.children);
        continue;
      }
      if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
        for (const arm of node.arms || []) walk(arm.children);
        continue;
      }
      if (node.kind === "sub") {
        const key = node.module + "." + node.interface;
        const nested = [];
        nestedCalls(node.children, nested);
        for (const child of nested) add(key, child.module + "." + child.interface);
        walk(node.children);
        continue;
      }
      if (node.kind !== "call") continue;
      const key = node.module + "." + node.interface;
      const nested = [];
      nestedCalls(node.children, nested);
      for (const child of nested) add(key, child.module + "." + child.interface);
      walk(node.children);
    }
  }
  for (const block of blocks || []) walk(block.children);
  return map;
}

const BUILTIN_TYPES = new Set([]);
function isBuiltinType(name) {
  return BUILTIN_TYPES.has(String(name || "").trim());
}


module.exports = {
  bareSignature,
  normalizeTypeMarkers,
  judgeLinks,
  callLabel,
  judgeExternals,
  judgeAwaitVariableClash,
  judgeSelfCalls,
  judgeEdges,
  typesInSignature,
  collectTypes,
  buildCatalog,
  judgeProjectDeclCalls,
  judgeDeclaredUsed,
  judgeInterfaceDecls,
  projectDirectCalls,
  BUILTIN_TYPES,
  isBuiltinType,
};
