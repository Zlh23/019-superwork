'use strict';

function extractFlow(source) {
  const match = String(source || "").match(/```controlled-flow[^\n]*\r?\n([\s\S]*?)```/);
  return match ? match[1] : null;
}

function splitIndent(raw) {
  const expanded = raw.replace(/\t/g, "  ").replace(/\r$/, "");
  const match = expanded.match(/^( *)(.*)$/);
  return { depth: match[1].length, line: match[2].trim() };
}

function hasCall(nodes) {
  return (nodes || []).some((node) => {
    if (node.kind === "call" || node.kind === "sub") return true;
    if (
      node.kind === "request" ||
      node.kind === "cross" ||
      node.kind === "event" ||
      node.kind === "env" ||
      node.kind === "port-in" ||
      node.kind === "await"
    )
      return hasCall(node.children);
    if (node.kind === "alt" || node.kind === "par") {
      return (node.arms || []).some((arm) => hasCall(arm.children));
    }
    return hasCall(node.children);
  });
}

function typeKey(value) {
  return String(value || "")
    .trim()
    .replace(/^\{\{\s*/, "")
    .replace(/\s*\}\}$/, "");
}

function isFrameBox(kind) {
  return kind === "loop" || kind === "opt" || kind === "coroutine" || kind === "thread";
}

function isAsyncFrame(kind) {
  return kind === "coroutine" || kind === "thread";
}

function methodOfHeading(sig) {
  const match = String(sig || "").match(/^([A-Za-z_]\w*)\s*\(/);
  return match ? match[1] : "";
}

function resolveInterfaceSig(declaredInterfaces, domain, method) {
  const name = String(method || "").trim();
  if (!name) return "()";
  if (/\(/.test(name)) return name.replace(/\s*→\s*/g, " → ").replace(/\s*->\s*/g, " → ");
  const bag = (declaredInterfaces && declaredInterfaces[domain]) || [];
  for (const sig of bag) {
    if (methodOfHeading(sig) === name) return String(sig).replace(/\s*→\s*/g, " → ").replace(/\s*->\s*/g, " → ").trim();
  }
  return name + "()";
}


function attachChild(parent, node) {
  if (!parent) return false;
  if (parent.kind === "alt" || parent.kind === "par") {
    const arms = parent.arms || (parent.arms = []);
    if (!arms.length) arms.push({ label: "", children: [] });
    arms[arms.length - 1].children.push(node);
    return true;
  }
  (parent.children || (parent.children = [])).push(node);
  return true;
}

function rememberOwner(bag, label, domain) {
  const cur = bag[label];
  if (!cur) bag[label] = domain;
  else if (Array.isArray(cur)) {
    if (!cur.includes(domain)) cur.push(domain);
  } else if (cur !== domain) bag[label] = [cur, domain];
}

function ownerList(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function cloneBlocks(blocks) {
  return JSON.parse(JSON.stringify(blocks || []));
}

function envSlug(name) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, "_");
}

function resolveEnvSlug(slug, envs) {
  if (!slug) return "";
  const hit = (envs || []).find((e) => envSlug(e.name) === slug);
  return hit ? hit.name : "";
}

/** 流程行 → AST 节点（stage / event 声明体共用） */
function parseFlowLine(line, envs) {
  let match = line.match(/^(coroutine|thread)\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
  if (match) {
    return { kind: match[1], domain: match[2], method: match[3], label: match[3], children: [] };
  }
  match = line.match(/^mount\s+(coroutine|thread)\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
  if (match) {
    return { kind: "mount", asyncKind: match[1], domain: match[2], method: match[3], label: match[3], children: [] };
  }
  match = line.match(/^unmount\s+(coroutine|thread)\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
  if (match) {
    return { kind: "unmount", asyncKind: match[1], domain: match[2], method: match[3], label: match[3], children: [] };
  }
  match = line.match(/^loop\s+(.+)$/);
  if (match) return { kind: "loop", label: match[1].trim(), children: [] };
  match = line.match(/^opt\s+(.+)$/);
  if (match) return { kind: "opt", label: match[1].trim(), children: [] };
  match = line.match(/^alt\s+(.+)$/);
  if (match) return { kind: "alt", arms: [{ label: match[1].trim(), children: [] }] };
  match = line.match(/^par\s+(.+)$/);
  if (match) return { kind: "par", arms: [{ label: match[1].trim(), children: [] }] };
  match = line.match(/^~>\s*([A-Za-z_]\w*)\.([A-Za-z_]\w*)\((.*)\)(?:\s*->\s*(.+))?$/);
  if (match) {
    return {
      kind: "sub",
      module: match[1],
      method: match[2],
      args: match[3],
      returns: match[4] ? match[4].trim() : "",
      children: [],
    };
  }
  match = line.match(/^#\s*([A-Za-z_]\w*)\s*:\s*(.+)$/);
  if (match) {
    return { kind: "annotate", module: match[1], text: match[2].trim(), children: [] };
  }
  match = line.match(/^env (.+)$/);
  if (match) return { kind: "env", envName: match[1].trim(), children: [] };
  match = line.match(/^on ([A-Za-z_]\w*)\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)$/);
  if (match) {
    return { kind: "port-in", portName: match[1], args: match[2], children: [] };
  }
  match = line.match(/^await\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)$/);
  if (match) return { kind: "await", args: match[1], children: [] };
  match = line.match(/^event (.+)$/);
  if (match) {
    const parts = match[1].trim().split(".");
    if (parts.length >= 3 && resolveEnvSlug(parts[0], envs)) {
      return {
        kind: "event",
        envSlug: parts[0],
        envName: resolveEnvSlug(parts[0], envs),
        domain: parts[1],
        event: parts.slice(2).join("."),
        children: [],
      };
    }
    if (parts.length >= 2) {
      return {
        kind: "event",
        envSlug: "",
        envName: "",
        domain: parts[0],
        event: parts.slice(1).join("."),
        children: [],
      };
    }
  }
  match = line.match(/^cross ([A-Za-z_]\w*)\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)(?:\s*=>\s*(.+))?$/);
  if (match) {
    return {
      kind: "cross",
      exportName: match[1],
      portName: match[1],
      args: match[2],
      toEnv: match[3] ? match[3].trim() : "",
      children: [],
    };
  }
  match = line.match(/^request ([A-Za-z_]\w*)\.([A-Za-z_]\w*)(?:\((.*)\))?(?:\s*->\s*(.+))?$/);
  if (match) {
    return {
      kind: "request",
      link: match[1],
      api: match[2],
      args: match[3] || "",
      returns: match[4] ? match[4].trim() : "",
      children: [],
    };
  }
  match = line.match(/^call ([A-Za-z_]\w*)\.([A-Za-z_]\w*)\((.*)\)(?:\s*->\s*(.+))?$/);
  if (match) {
    return {
      kind: "call",
      module: match[1],
      method: match[2],
      args: match[3],
      returns: match[4] ? match[4].trim() : "",
      children: [],
    };
  }
  return null;
}

function isValidFlowNode(node) {
  if (!node) return false;
  if ((node.kind === "loop" || node.kind === "opt") && !node.label) return false;
  if (isAsyncFrame(node.kind) && (!node.domain || !node.label)) return false;
  if ((node.kind === "mount" || node.kind === "unmount") && (!node.domain || !node.label)) return false;
  if (node.kind === "annotate" && (!node.module || !node.text)) return false;
  if (node.kind === "event" && (!node.domain || !node.event)) return false;
  if (node.kind === "env" && !node.envName) return false;
  if (node.kind === "port-in" && (!node.portName || !node.args)) return false;
  if (node.kind === "await" && !node.args) return false;
  return true;
}

function isThinEventInvoke(node) {
  const kids = node.children || [];
  if (!kids.length) return true;
  if (kids.length === 1 && kids[0].kind === "call" && !(kids[0].children || []).length) return true;
  return false;
}

function isThinCall(node) {
  return node.kind === "call" && !(node.children && node.children.length);
}

function methodBodyOf(declaredMethodBodies, domain, method) {
  const bag = (declaredMethodBodies || {})[domain] || {};
  const body = bag[method];
  return body && body.length ? body : null;
}

/** start() [Http.out Connect, Http.in Profile] → 按时序的 port 进出标记 */
function parseIoTags(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  return text.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
    const m = part.match(
      /^([A-Za-z_]\w*)\.(out|in)\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Za-z_][\w]*)$/i,
    );
    if (!m) return { ok: false, raw: part };
    return {
      ok: true,
      raw: part,
      port: m[1],
      dir: m[2].toLowerCase(),
      type: typeKey(m[3]),
    };
  });
}

function formatIoTags(tags) {
  return (tags || [])
    .filter((t) => t && t.ok)
    .map((t) => t.port + "." + t.dir + " " + t.type)
    .join(", ");
}

/** 从方法体 AST 按时序抽出 cross/await → out/in 标记 */
function extractIoFromAst(nodes, into) {
  const out = into || [];
  for (const node of nodes || []) {
    if (node.kind === "cross") {
      out.push({
        ok: true,
        port: node.portName || node.exportName,
        dir: "out",
        type: typeKey(node.args),
      });
      const aw = (node.children || []).find((c) => c.kind === "await");
      if (aw) {
        out.push({
          ok: true,
          port: node.portName || node.exportName,
          dir: "in",
          type: typeKey(aw.args),
        });
        extractIoFromAst(aw.children, out);
      }
      for (const c of node.children || []) {
        if (c.kind !== "await") extractIoFromAst([c], out);
      }
      continue;
    }
    if (node.arms) {
      for (const arm of node.arms) extractIoFromAst(arm.children, out);
    }
    if (node.children) extractIoFromAst(node.children, out);
  }
  return out;
}

function ioTagsEqual(a, b) {
  if ((a || []).length !== (b || []).length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      String(a[i].port).toLowerCase() !== String(b[i].port).toLowerCase() ||
      a[i].dir !== b[i].dir ||
      String(a[i].type).toLowerCase() !== String(b[i].type).toLowerCase()
    ) {
      return false;
    }
  }
  return true;
}

function desugarCStatement(line, envs) {

  let text = String(line || "").replace(/\/\/.*$/, "").trim();
  if (!text || text === "{" || text === "}") return null;
  text = text.replace(/^[A-Za-z_]\w*\s*:=\s*/, "");

  let match = text.match(/^handle\s+(.+)$/);
  if (match) return parseFlowLine("event " + match[1].trim(), envs);

  match = text.match(/^mount\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s+as\s+(coroutine|thread)$/);
  if (match) {
    return parseFlowLine("mount " + match[3] + " " + match[1] + " " + match[2], envs);
  }
  match = text.match(/^unmount\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s+as\s+(coroutine|thread)$/);
  if (match) {
    return parseFlowLine("unmount " + match[3] + " " + match[1] + " " + match[2], envs);
  }

  // Port.cross({{T}}) / Port.cross({{T}} => Env) / .await({{U}})
  match = text.match(
    /^([A-Za-z_]\w*)\.cross\s*\(\s*(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)(?:\s*=>\s*([^)]+?))?\s*\)(?:\.await\s*\(\s*(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)\s*\))?$/
  );
  if (match) {
    const toEnv = match[3] ? match[3].trim() : "";
    const crossLine = toEnv
      ? "cross " + match[1] + " " + match[2] + " => " + toEnv
      : "cross " + match[1] + " " + match[2];
    const cross = parseFlowLine(crossLine, envs);
    if (match[4]) {
      const aw = parseFlowLine("await " + match[4], envs);
      cross.children = [aw];
      cross._awaitTail = true;
    }
    return cross;
  }

  match = text.match(/^([A-Za-z_]\w*)\.([A-Za-z_]\w*)\((.*)\)(?:\s*(?:→|->)\s*(\S+))?$/);
  if (match) {
    const callLine =
      "call " +
      match[1] +
      "." +
      match[2] +
      "(" +
      match[3] +
      ")" +
      (match[4] ? " -> " + match[4] : "");
    return parseFlowLine(callLine, envs);
  }

  // 兼容旧关键字行 / # annotate
  return parseFlowLine(text, envs);
}

/**
 * 顺序语句（缩进块）→ AST。嵌套靠更深缩进；await 后同层剩余语句挂到 await.children。
 * entries: [{ depth, line }] 或纯字符串（无嵌套容器时）。
 */
function stripStructureEntries(entries) {
  const out = [];
  let skipBelow = null;
  for (const e of entries || []) {
    const t = String(e.line || "").trim();
    if (skipBelow != null) {
      if (e.depth > skipBelow) continue;
      skipBelow = null;
    }
    if (/^phase\b/.test(t) || /^pretest\b/.test(t)) {
      skipBelow = e.depth;
      continue;
    }
    if (/^(ai|human)\b/.test(t)) continue;
    out.push(e);
  }
  return out;
}

function desugarMethodStatements(rawLines, envs, warnings, where) {
  const entries = [];
  for (const raw of rawLines || []) {
    if (raw && typeof raw === "object" && "line" in raw) {
      const t = String(raw.line || "").trim();
      // # 说明 / $ 伪代码（序列图不出）；// 行注释
      if (!t || t.startsWith("//") || t.startsWith("#") || t.startsWith("$"))
        continue;
      entries.push({ depth: raw.depth, line: t });
    } else {
      const t = String(raw || "").trim();
      if (!t || t.startsWith("//") || t.startsWith("#") || t.startsWith("$"))
        continue;
      entries.push({ depth: 0, line: t });
    }
  }
  return desugarIndentEntries(
    stripStructureEntries(entries),
    envs,
    warnings,
    where,
  );
}

function desugarIndentEntries(entries, envs, warnings, where) {
  if (!entries.length) return [];
  const base = Math.min.apply(
    null,
    entries.map((e) => e.depth),
  );
  const items = [];
  let i = 0;
  while (i < entries.length) {
    const e = entries[i];
    if (e.depth < base) break;
    if (e.depth > base) {
      if (warnings) warnings.push((where || "方法体") + " 缩进异常：" + e.line);
      i += 1;
      continue;
    }
    const head = e.line.replace(/\s*\{\s*$/, "");
    i += 1;
    const childEntries = [];
    while (i < entries.length && entries[i].depth > base) {
      childEntries.push(entries[i]);
      i += 1;
    }
    items.push({ head, childEntries });
  }

  const flat = [];
  for (const item of items) {
    const elseMatch = item.head.match(/^else\s+(.+)$/);
    if (elseMatch) {
      const prev = flat[flat.length - 1];
      if (prev && prev.kind === "alt") {
        const kids = desugarIndentEntries(item.childEntries, envs, warnings, where);
        prev.arms.push({ label: elseMatch[1].trim(), children: kids });
        continue;
      }
      if (warnings) warnings.push((where || "方法体") + " 的 else 没有对应 alt：" + item.head);
      continue;
    }

    if (item.childEntries.length) {
      let headNode = parseFlowLine(item.head, envs);
      if (!isValidFlowNode(headNode)) {
        headNode = desugarCStatement(item.head, envs);
      }
      if (!isValidFlowNode(headNode)) {
        if (warnings) warnings.push((where || "方法体") + " 无法解析块头：" + item.head);
        continue;
      }
      const kids = desugarIndentEntries(item.childEntries, envs, warnings, where);
      if (headNode.kind === "alt" || headNode.kind === "par") {
        headNode.arms[0].children = kids;
      } else {
        headNode.children = kids;
      }
      flat.push(headNode);
      continue;
    }

    const node = desugarCStatement(item.head, envs);
    if (!isValidFlowNode(node)) {
      if (warnings) warnings.push((where || "方法体") + " 无法解析：" + item.head);
      continue;
    }
    flat.push(node);
  }

  function attachToChain(chainRoot, node) {
    let cur = chainRoot;
    while (
      cur.children &&
      cur.children.length === 1 &&
      (cur.children[0].kind === "call" || cur.children[0].kind === "cross")
    ) {
      cur = cur.children[0];
    }
    (cur.children || (cur.children = [])).push(node);
  }

  // call→call 仍可链成流水线；带 await 的 cross 必须与前序 call 平铺（否则挂进网侧 Domain）。
  const out = [];
  let callChain = null;
  for (let j = 0; j < flat.length; j++) {
    const n = flat[j];
    const isAwaitCross =
      n.kind === "cross" &&
      (n._awaitTail ||
        ((n.children || []).some((c) => c.kind === "await")));
    if (isAwaitCross) {
      const aw =
        (n.children || []).find((c) => c.kind === "await") || n.children[0];
      if (n._awaitTail && aw) {
        aw.children = flat.slice(j + 1);
        delete n._awaitTail;
      }
      // leadCall：同层紧前 call（仅引用，不改父子）；等待条视觉起点
      if (callChain && callChain.kind === "call") {
        const lead = {
          module: callChain.module,
          method: callChain.method,
          args: callChain.args || "",
          returns: callChain.returns || "",
        };
        n._awaitLeadCall = lead;
        if (aw) aw._awaitLeadCall = lead;
      }
      // netEntry：尾巴里第一个 event 的 Domain（回程 hop 落点）
      const firstEv = ((aw && aw.children) || []).find((c) => c.kind === "event");
      if (firstEv && firstEv.domain) {
        n._netEntry = firstEv.domain;
        if (aw) aw._netEntry = firstEv.domain;
      }
      out.push(n);
      callChain = null;
      break;
    }
    if (n.kind === "call") {
      if (!callChain) {
        out.push(n);
        callChain = n;
      } else {
        attachToChain(callChain, n);
        callChain = n;
      }
      continue;
    }
    if (n.kind === "cross") {
      if (callChain) attachToChain(callChain, n);
      else out.push(n);
      callChain = null;
      continue;
    }
    out.push(n);
    callChain = null;
  }
  return out;
}

/** 从 parentDepth 之下收集缩进行，返回 entries 与最后消费的 li */
function collectIndentedEntries(srcLines, li, parentDepth) {
  const body = [];
  let cur = li;
  while (cur + 1 < srcLines.length) {
    const raw = srcLines[cur + 1];
    const { depth, line } = splitIndent(raw);
    if (!line) {
      cur += 1;
      continue;
    }
    if (line.startsWith("%%") || line.startsWith("project:")) break;
    if (depth <= parentDepth) break;
    cur += 1;
    body.push({ depth, line });
  }
  return { body, endLi: cur };
}



function walkRememberOwners(nodes, callOwners) {
  for (const node of nodes || []) {
    if (node.kind === "call" || node.kind === "sub") {
      const label = node.method + "(" + node.args + ")";
      rememberOwner(callOwners, label, node.module);
      if (node.returns) rememberOwner(callOwners, "__return__:" + node.returns, node.module);
    }
    if (node.arms) {
      for (const arm of node.arms) walkRememberOwners(arm.children, callOwners);
    }
    if (node.children) walkRememberOwners(node.children, callOwners);
  }
}

function bareSignature(value) {
  return String(value || "")
    .replace(/\s*\[[^\]]*\]\s*$/, "")
    .replace(/\s*(?:→|->)\s*\S+\s*$/, "")
    .trim();
}

function normalizeTypeMarkers(value) {
  return String(value || "").replace(/\{\{\s*([A-Z][A-Za-z0-9_]*)\s*\}\}/g, "$1");
}

function expandDeclaredEventBodies(
  nodes,
  declaredEventBodies,
  declaredEventBind,
  declaredMethodBodies,
) {
  for (const node of nodes || []) {
    if (node.kind === "event" && isThinEventInvoke(node)) {
      const bind = ((declaredEventBind || {})[node.domain] || {})[node.event];
      if (bind) {
        const body = ((declaredMethodBodies || {})[node.domain] || {})[bind];
        if (body && body.length) {
          node.children = [
            {
              kind: "call",
              module: node.domain,
              method: bind,
              args: "",
              returns: "",
              children: cloneBlocks(body),
            },
          ];
        }
      } else {
        const body = ((declaredEventBodies || {})[node.domain] || {})[node.event];
        if (body && body.length) node.children = cloneBlocks(body);
      }
    }
    if (node.kind === "call" && isThinCall(node)) {
      const body = methodBodyOf(declaredMethodBodies, node.module, node.method);
      if (body && body.length) node.children = cloneBlocks(body);
    }
    if (node.arms) {
      for (const arm of node.arms) {
        expandDeclaredEventBodies(
          arm.children,
          declaredEventBodies,
          declaredEventBind,
          declaredMethodBodies,
        );
      }
    }
    if (node.children) {
      expandDeclaredEventBodies(
        node.children,
        declaredEventBodies,
        declaredEventBind,
        declaredMethodBodies,
      );
    }
  }
}

/** Http.In.Connect → { port: Http, type: Connect } */
function parseFinePortInEvent(eventName) {
  const m = String(eventName || "").match(/^([A-Za-z_]\w*)\.In\.([A-Za-z_]\w+)$/);
  if (!m) return null;
  return { port: m[1], type: m[2] };
}

function stageHasPortIn(nodes, envName, portName, typeArg) {
  for (const node of nodes || []) {
    if (node.kind === "env") {
      if (node.envName === envName && stageHasPortIn(node.children, envName, portName, typeArg)) {
        return true;
      }
      if (stageHasPortIn(node.children, envName, portName, typeArg)) return true;
      continue;
    }
    if (node.kind === "port-in") {
      if (
        node.portName === portName &&
        typeKey(node.args) === typeKey(typeArg)
      ) {
        return true;
      }
    }
    if (node.arms) {
      for (const arm of node.arms) {
        if (stageHasPortIn(arm.children, envName, portName, typeArg)) return true;
      }
    }
    if (node.children && stageHasPortIn(node.children, envName, portName, typeArg)) {
      return true;
    }
  }
  return false;
}

function collectCrossTypes(nodes, into) {
  for (const node of nodes || []) {
    if (node.kind === "cross") {
      into.add(typeKey(node.args || node.exportName || ""));
    }
    if (node.arms) {
      for (const arm of node.arms) collectCrossTypes(arm.children, into);
    }
    if (node.children) collectCrossTypes(node.children, into);
  }
}

/**
 * 仅按本 stage 里已展开的 cross Type 注入对端 Port.In.Type。
 * 避免 Start 挂上 Snapshot 等无关入口；await 回程不靠注入。
 */
function injectFineEventPortIns(
  blocks,
  moduleEnv,
  declaredEvents,
  declaredEventBind,
  declaredMethodBodies,
) {
  const handlers = [];
  for (const domain of Object.keys(declaredEvents || {})) {
    const envName = moduleEnv[domain];
    if (!envName) continue;
    for (const ev of declaredEvents[domain] || []) {
      const parsed = parseFinePortInEvent(ev);
      if (!parsed) continue;
      handlers.push({
        envName,
        domain,
        event: ev,
        port: parsed.port,
        type: parsed.type,
      });
    }
  }
  if (!handlers.length) return;

  for (const block of blocks || []) {
    const needed = new Set();
    collectCrossTypes(block.children, needed);
    for (const h of handlers) {
      if (!needed.has(typeKey(h.type)) && !needed.has(typeKey("{{" + h.type + "}}"))) {
        continue;
      }
      const typeArg = "{{" + h.type + "}}";
      if (stageHasPortIn(block.children, h.envName, h.port, typeArg)) continue;
      const evNode = {
        kind: "event",
        envSlug: "",
        envName: "",
        domain: h.domain,
        event: h.event,
        children: [],
      };
      block.children.push({
        kind: "env",
        envName: h.envName,
        children: [
          {
            kind: "port-in",
            portName: h.port,
            args: typeArg,
            children: [evNode],
          },
        ],
      });
    }
    expandDeclaredEventBodies(
      block.children,
      {},
      declaredEventBind,
      declaredMethodBodies,
    );
  }
}


/**
 * stage 顶层 event → 互斥展开组（替代 par 页签）。
 * 不进入 env/port-in（那些是注入的细事件，不是 Project 扳动的 stage event）。
 */
function collectStageEventGroups(blocks) {
  const groups = [];
  for (const item of blocks || []) {
    const tabs = [];
    function walkTop(nodes) {
      for (const node of nodes || []) {
        if (node.kind === "event") {
          const ev = String(node.event || "").trim();
          const dom = String(node.domain || "").trim();
          if (!ev || !dom) continue;
          const short = ev.includes(".") ? ev.slice(ev.lastIndexOf(".") + 1) : ev;
          tabs.push({
            id: item.label + "|" + dom + "." + ev,
            label: short,
            domains: [dom],
            anchorDomain: dom,
          });
          continue;
        }
        if (node.kind === "par" || node.kind === "alt") {
          for (const arm of node.arms || []) walkTop(arm.children);
          continue;
        }
        if (node.kind === "env" || node.kind === "port-in") continue;
        if (node.children) walkTop(node.children);
      }
    }
    walkTop(item.children);
    if (tabs.length) {
      groups.push({
        id: "ev:" + item.label,
        tabs,
        domains: [...new Set(tabs.map((t) => t.anchorDomain).filter(Boolean))],
        stage: item.label,
        mode: "par",
      });
    }
  }
  return groups;
}

module.exports = {
  extractFlow,
  splitIndent,
  hasCall,
  typeKey,
  isFrameBox,
  isAsyncFrame,
  methodOfHeading,
  resolveInterfaceSig,
  attachChild,
  rememberOwner,
  ownerList,
  cloneBlocks,
  envSlug,
  resolveEnvSlug,
  parseFlowLine,
  isValidFlowNode,
  isThinEventInvoke,
  isThinCall,
  methodBodyOf,
  parseIoTags,
  formatIoTags,
  extractIoFromAst,
  ioTagsEqual,
  desugarCStatement,
  desugarMethodStatements,
  stripStructureEntries,
  desugarIndentEntries,
  collectIndentedEntries,
  walkRememberOwners,
  expandDeclaredEventBodies,
  injectFineEventPortIns,
  parseFinePortInEvent,
  bareSignature,
  normalizeTypeMarkers,
  collectStageEventGroups,
};
