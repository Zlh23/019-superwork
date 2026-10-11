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
    if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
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

function interfaceOfHeading(sig) {
  const match = String(sig || "").match(/^([A-Za-z_]\w*)\s*\(/);
  return match ? match[1] : "";
}

function resolveInterfaceSig(declaredInterfaces, domain, interfaceName) {
  const name = String(interfaceName || "").trim();
  if (!name) return "()";
  if (/\(/.test(name)) return name.replace(/\s*→\s*/g, " → ").replace(/\s*->\s*/g, " → ");
  const bag = (declaredInterfaces && declaredInterfaces[domain]) || [];
  for (const sig of bag) {
    if (interfaceOfHeading(sig) === name) return String(sig).replace(/\s*→\s*/g, " → ").replace(/\s*->\s*/g, " → ").trim();
  }
  return name + "()";
}


function attachChild(parent, node) {
  if (!parent) return false;
  if (parent.kind === "alt" || parent.kind === "par" || parent.kind === "switch") {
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

/** Domain 名是否出现在任一 Environment.modules（用于与 Env 重名时消歧） */
function isKnownDomain(name, envs) {
  if (!name) return false;
  for (const e of envs || []) {
    if ((e.modules || []).includes(name)) return true;
  }
  return false;
}

/** 流程行 → AST 节点（stage / event 声明体共用） */
function parseFlowLine(line, envs) {
  let match = line.match(/^(coroutine|thread)\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
  if (match) {
    return { kind: match[1], domain: match[2], interface: match[3], label: match[3], children: [] };
  }
  match = line.match(/^mount\s+(coroutine|thread)\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
  if (match) {
    return { kind: "mount", asyncKind: match[1], domain: match[2], interface: match[3], label: match[3], children: [] };
  }
  match = line.match(/^unmount\s+(coroutine|thread)\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
  if (match) {
    return { kind: "unmount", asyncKind: match[1], domain: match[2], interface: match[3], label: match[3], children: [] };
  }
  match = line.match(/^loop\s+(.+)$/);
  if (match) return { kind: "loop", label: match[1].trim(), children: [] };
  match = line.match(/^opt\s+(.+)$/);
  if (match) return { kind: "opt", label: match[1].trim(), children: [] };
  match = line.match(/^alt\s+(.+)$/);
  if (match) return { kind: "alt", arms: [{ label: match[1].trim(), children: [] }] };
  match = line.match(/^switch\s+(.+)$/);
  if (match) return { kind: "switch", label: match[1].trim(), arms: [] };
  match = line.match(/^out\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*\(\s*\)\s*$/);
  if (match) return { kind: "stage-out", domain: match[1], interface: match[2], children: [] };
  match = line.match(/^par\s+(.+)$/);
  if (match) return { kind: "par", arms: [{ label: match[1].trim(), children: [] }] };
  match = line.match(/^~>\s*([A-Za-z_]\w*)\.([A-Za-z_]\w*)\((.*)\)(?:\s*->\s*(.+))?$/);
  if (match) {
    return {
      kind: "sub",
      module: match[1],
      interface: match[2],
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
  match = line.match(/^tag\.out\s+(\S+)(?:\s*=>\s*([A-Za-z_]\w*))?$/);
  if (match) {
    return {
      kind: "tagOut",
      label: match[1].trim(),
      toActor: match[2] || "",
      children: [],
    };
  }
  // 内置 Human：ask Human {{Out}}.await({{In}})
  match = line.match(
    /^ask\s+([A-Za-z_]\w*)\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)(?:\.await\s*\(\s*(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)\s*\))?$/,
  );
  if (match) {
    const node = {
      kind: "ask-human",
      human: match[1],
      args: match[2],
      children: [],
    };
    if (match[3]) {
      node.children = [{ kind: "await", args: match[3], children: [] }];
    }
    return node;
  }
  match = line.match(/^event (.+?)\s*(?:->|→)\s*([A-Za-z_]\w*)\(\)\s*$/);
  if (match) {
    const left = match[1].trim();
    const interfaceName = match[2];
    const parts = left.split(".");
    let domain = "";
    let eventName = "";
    let envSlug = "";
    let envName = "";
    if (
      parts.length >= 3 &&
      resolveEnvSlug(parts[0], envs) &&
      !isKnownDomain(parts[0], envs)
    ) {
      envSlug = parts[0];
      envName = resolveEnvSlug(parts[0], envs);
      domain = parts[1];
      eventName = parts.slice(2).join(".");
    } else if (parts.length >= 2) {
      domain = parts[0];
      eventName = parts.slice(1).join(".");
    } else {
      return { kind: "step", label: line, children: [] };
    }
    return {
      kind: "event",
      envSlug,
      envName,
      domain,
      event: eventName,
      entryInterface: interfaceName,
      children: [
        {
          kind: "call",
          module: domain,
          interface: interfaceName,
          args: "",
          returns: "",
          children: [],
        },
      ],
    };
  }
  match = line.match(/^event (.+)$/);
  if (match) {
    const parts = match[1].trim().split(".");
    // Env.Domain.Event：仅当首段是 Env 且不是 Domain 名（避免 handle Agent.Mcp.In
    // 在 Environment 也叫 Agent 时被拆成 Env=Agent Domain=Mcp Event=In）
    if (
      parts.length >= 3 &&
      resolveEnvSlug(parts[0], envs) &&
      !isKnownDomain(parts[0], envs)
    ) {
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
      interface: match[2],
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
  if (node.kind === "tagOut" && !node.label) return false;
  if (node.kind === "env" && !node.envName) return false;
  if (node.kind === "port-in" && (!node.portName || !node.args)) return false;
  if (node.kind === "await" && !node.args) return false;
  if (node.kind === "ask-human" && (!node.human || !node.args)) return false;
  if (node.kind === "step") return true;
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

function interfaceBodyOf(declaredInterfaceBodies, domain, interfaceName) {
  const bag = (declaredInterfaceBodies || {})[domain] || {};
  const body = bag[interfaceName];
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

  // $ 伪代码步骤：进入接口体 AST（CallStructure / 展开用）
  if (text.startsWith("$")) {
    return {
      kind: "step",
      text: text.replace(/^\$\s?/, "").trim(),
      children: [],
    };
  }

  let match = text.match(/^handle\s+(.+)$/);
  if (match) {
    const typed = match[1].trim().match(/^(trigger|notification|result)\s+(.+)$/);
    const node = parseFlowLine("event " + (typed ? typed[2] : match[1].trim()), envs);
    if (node && typed) node.eventKind = typed[1];
    return node;
  }

  match = text.match(/^mount\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s+as\s+(coroutine|thread)$/);
  if (match) {
    return parseFlowLine("mount " + match[3] + " " + match[1] + " " + match[2], envs);
  }
  match = text.match(/^unmount\s+([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s+as\s+(coroutine|thread)$/);
  if (match) {
    return parseFlowLine("unmount " + match[3] + " " + match[1] + " " + match[2], envs);
  }

  // ask Human {{T}}.await({{U}})
  match = text.match(
    /^ask\s+([A-Za-z_]\w*)\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)(?:\.await\s*\(\s*(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)\s*\))?$/,
  );
  if (match) {
    const node = parseFlowLine(text, envs);
    if (match[3] && node) node._awaitTail = true;
    return node;
  }

  // Bridge.out Type  （新语法；等价于 Bridge.cross({{Type}})）
  match = text.match(
    /^([A-Za-z_]\w*)\.out\s+(\{\{[A-Z][A-Za-z0-9_]*\}\}|[A-Z][A-Za-z0-9_]*)(?:\s*=>\s*(.+))?$/,
  );
  if (match) {
    const toEnv = match[3] ? match[3].trim() : "";
    const typeArg = /^\{\{/.test(match[2]) ? match[2] : "{{" + match[2] + "}}";
    const crossLine = toEnv
      ? "cross " + match[1] + " " + typeArg + " => " + toEnv
      : "cross " + match[1] + " " + typeArg;
    return parseFlowLine(crossLine, envs);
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
  const flowed = parseFlowLine(text, envs);
  if (flowed) return flowed;

  // 第三层内部：无 `$` 前缀的散文步骤
  return {
    kind: "step",
    text,
    children: [],
  };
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

function desugarInterfaceStatements(rawLines, envs, warnings, where) {
  const entries = [];
  for (const raw of rawLines || []) {
    if (raw && typeof raw === "object" && "line" in raw) {
      const t = String(raw.line || "").trim();
      // # 说明给人看（不进 AST）；$ 伪代码进 AST；// 行注释
      if (!t || t.startsWith("//") || t.startsWith("#")) continue;
      entries.push({ depth: raw.depth, line: stripImplementationFile(t) });
    } else {
      const t = String(raw || "").trim();
      if (!t || t.startsWith("//") || t.startsWith("#")) continue;
      entries.push({ depth: 0, line: stripImplementationFile(t) });
    }
  }
  return desugarIndentEntries(
    stripStructureEntries(entries),
    envs,
    warnings,
    where,
  );
}

function stripImplementationFile(value) {
  return String(value || "")
    .replace(/\s+[：:]\s*[A-Za-z0-9_.-]+\.[A-Za-z0-9_-]+\s*$/, "")
    .trim();
}

function desugarIndentEntries(entries, envs, warnings, where) {
  if (!entries.length) return [];

  // 三层缩进模型：相对父层 +2/+4/+6 = Message / Call / 内部，彼此是平铺语句，不是父子树。
  // 仅当某行后有更深缩进（await/alt/opt 体）时才收子节点。
  const depths = entries.map((e) => e.depth);
  const minD = Math.min.apply(null, depths);
  // 推断单位：常见为 2；用相邻深度差的最小正差
  let unit = 2;
  const sorted = [...new Set(depths)].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap > 0 && gap < unit) unit = gap;
  }

  const flat = [];
  let i = 0;
  while (i < entries.length) {
    const e = entries[i];
    const head = e.line.replace(/\s*\{\s*$/, "");

    const elseMatch = head.match(/^else\s+(.+)$/);
    if (elseMatch) {
      const childEntries = [];
      i += 1;
      while (i < entries.length && entries[i].depth > e.depth) {
        childEntries.push(entries[i]);
        i += 1;
      }
      const prev = flat[flat.length - 1];
      if (prev && prev.kind === "alt") {
        const kids = desugarIndentEntries(childEntries, envs, warnings, where);
        prev.arms.push({ label: elseMatch[1].trim(), children: kids });
        continue;
      }
      if (warnings) warnings.push((where || "方法体") + " 的 else 没有对应 alt：" + head);
      continue;
    }

    const childEntries = [];
    i += 1;
    while (i < entries.length && entries[i].depth > e.depth) {
      childEntries.push(entries[i]);
      i += 1;
    }

    if (/^switch\s+/.test(head)) {
      const headNode = parseFlowLine(head, envs);
      const caseDepth = childEntries.length
        ? Math.min(...childEntries.map((item) => item.depth))
        : e.depth + unit;
      let ci = 0;
      while (ci < childEntries.length) {
        const entry = childEntries[ci];
        const caseMatch = entry.depth === caseDepth
          ? entry.line.match(/^case\s+(.+?)(?:\s*=>\s*([A-Za-z_]\w*))?$/)
          : null;
        if (!caseMatch) {
          if (warnings) warnings.push((where || "方法体") + " 的 switch 只能包含 case：" + entry.line);
          ci += 1;
          continue;
        }
        const bodyEntries = [];
        ci += 1;
        while (ci < childEntries.length && childEntries[ci].depth > caseDepth) {
          bodyEntries.push(childEntries[ci]);
          ci += 1;
        }
        headNode.arms.push({
          label: caseMatch[1].trim(),
          target: String(caseMatch[2] || "").trim(),
          children: desugarIndentEntries(bodyEntries, envs, warnings, where),
        });
      }
      flat.push(headNode);
      continue;
    }

    // alt：只收更深缩进；同层 Message/Call 不吸收（避免错臂）
    if (/^alt\s+/.test(head)) {
      let headNode = parseFlowLine(head, envs);
      if (!isValidFlowNode(headNode)) headNode = desugarCStatement(head, envs);
      const kids = desugarIndentEntries(childEntries, envs, warnings, where);
      headNode.arms[0].children = kids;
      flat.push(headNode);
      continue;
    }

    let headNode = parseFlowLine(head, envs);
    if (!isValidFlowNode(headNode)) {
      headNode = desugarCStatement(head, envs);
    }
    if (!isValidFlowNode(headNode)) {
      if (warnings) warnings.push((where || "方法体") + " 无法解析：" + head);
      continue;
    }

    if (childEntries.length) {
      const kids = desugarIndentEntries(childEntries, envs, warnings, where);
      if (headNode.kind === "step") {
        flat.push(headNode);
        for (const k of kids) flat.push(k);
        continue;
      }
      if (headNode.kind === "alt" || headNode.kind === "par" || headNode.kind === "switch") {
        headNode.arms[0].children = kids;
      } else if (headNode.kind === "await") {
        headNode.children = kids;
      } else if (headNode.kind === "opt" || headNode.kind === "loop") {
        headNode.children = kids;
      } else {
        headNode.children = kids;
      }
    } else if (headNode.kind === "opt" || headNode.kind === "loop") {
      // 同层后续散文收进 opt/loop 体（三层模型下无法再深缩进）
      const absorbed = [];
      while (i < entries.length && entries[i].depth === e.depth) {
        const nh = String(entries[i].line || "").trim();
        if (/^(alt|else|opt|loop|par)\b/.test(nh)) break;
        if (/^[A-Za-z_]\w*\.out\b/.test(nh)) break;
        if (/^[A-Za-z_]\w*\.[A-Za-z_]\w*\(/.test(nh)) break;
        if (/^(await|ask|tag\.out)\b/.test(nh)) break;
        absorbed.push(entries[i]);
        i += 1;
      }
      if (absorbed.length) {
        headNode.children = desugarIndentEntries(absorbed, envs, warnings, where);
      }
    }

    flat.push(headNode);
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

  // 合并：同层 `Bridge.out T` + 随后 `await U` → 带 await 的 cross（不设 _awaitTail，避免吞掉后续同层语句）
  const merged = [];
  for (let j = 0; j < flat.length; j++) {
    const n = flat[j];
    if (
      n.kind === "await" &&
      merged.length &&
      merged[merged.length - 1].kind === "cross" &&
      !(merged[merged.length - 1].children || []).some((c) => c.kind === "await")
    ) {
      const cross = merged[merged.length - 1];
      cross.children = [n];
      continue;
    }
    merged.push(n);
  }

  const out = [];
  let callChain = null;
  for (let j = 0; j < merged.length; j++) {
    const n = merged[j];
    const isAwaitCross =
      (n.kind === "cross" || n.kind === "ask-human") &&
      (n._awaitTail || (n.children || []).some((c) => c.kind === "await"));
    if (isAwaitCross) {
      const aw =
        (n.children || []).find((c) => c.kind === "await") || (n.children || [])[0];
      const swallowRest = !!(n._awaitTail && aw);
      let swallowCut = -1;
      if (swallowRest) {
        const rest = merged.slice(j + 1);
        // 离开分支 switch 必须留在 Interface 体同层，不能被 .await() 吞进 await 子树。
        swallowCut = rest.findIndex((node) => node && node.kind === "switch");
        aw.children = swallowCut >= 0 ? rest.slice(0, swallowCut) : rest.slice();
        delete n._awaitTail;
      }
      if (n.kind === "cross" && callChain && callChain.kind === "call") {
        const lead = {
          module: callChain.module,
          interface: callChain.interface,
          args: callChain.args || "",
          returns: callChain.returns || "",
        };
        n._awaitLeadCall = lead;
        if (aw) aw._awaitLeadCall = lead;
      }
      const firstEv = ((aw && aw.children) || []).find((c) => c.kind === "event");
      if (n.kind === "cross" && firstEv && firstEv.domain) {
        n._netEntry = firstEv.domain;
        if (aw) aw._netEntry = firstEv.domain;
      }
      out.push(n);
      callChain = null;
      if (swallowRest) {
        if (swallowCut < 0) break;
        // 下一轮处理同层 switch
        j = j + swallowCut;
      }
      continue;
    }
    if (n.kind === "call") {
      // 同层 Call 一律平铺为兄弟；嵌套只来自更深缩进（子节点），不靠无返回值串链
      out.push(n);
      callChain = n;
      continue;
    }
    if (n.kind === "step") {
      out.push(n);
      callChain = null;
      continue;
    }
    if (n.kind === "cross") {
      out.push(n);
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
      const label = node.interface + "(" + node.args + ")";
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

/** Stage 的 in + out（页签 / 自调用许可 / 注入闭包） */
function collectStageExposedInterfaces(blocks) {
  const exposed = new Set();
  for (const block of blocks || []) {
    for (const o of block.inputs || []) {
      if (o.domain && o.interface) exposed.add(o.domain + "." + o.interface);
    }
    for (const o of block.outputs || []) {
      if (o.domain && o.interface) exposed.add(o.domain + "." + o.interface);
    }
    // 兼容：尚无 inputs 数组时扫顶层 call
    if (!(block.inputs && block.inputs.length)) {
      for (const node of block.children || []) {
        if (node.kind === "call" && node.module && node.interface) {
          const bare = String(node.interface || "").replace(/\s*\(.*$/, "").trim();
          if (bare) exposed.add(node.module + "." + bare);
        }
      }
    }
  }
  return exposed;
}

/** 某 Stage 的 out 集合（转 Stage / 薄跳转） */
function collectStageOutputKeys(block) {
  const outs = new Set();
  for (const o of (block && block.outputs) || []) {
    if (o.domain && o.interface) outs.add(o.domain + "." + o.interface);
  }
  return outs;
}

function ifaceKeyOfCall(node) {
  if (!node || !node.module || !node.interface) return "";
  const bare = String(node.interface || "").replace(/\s*\(.*$/, "").trim();
  return node.module + "." + bare;
}

/**
 * @param {boolean} [expandStageRoots=true] Stage 顶层暴露的 Interface 要展开；
 *   嵌套的已暴露 Interface 视为转 Stage 薄跳转，不灌体。
 */
function expandDeclaredEventBodies(
  nodes,
  declaredEventBodies,
  declaredEventBind,
  declaredInterfaceBodies,
  stageExposed,
  expandStageRoots,
) {
  const allowRootExpand = expandStageRoots !== false;
  const exposed = stageExposed instanceof Set ? stageExposed : null;
  for (const node of nodes || []) {
    if (node.kind === "event" && isThinEventInvoke(node)) {
      const bind = ((declaredEventBind || {})[node.domain] || {})[node.event];
      if (bind) {
        // 只挂瘦 call；方法体由下方 call 展开统一灌入（避免与 call 展开各灌一次）
        node.children = [
          {
            kind: "call",
            module: node.domain,
            interface: bind,
            args: "",
            returns: "",
            children: [],
          },
        ];
      } else {
        const body = ((declaredEventBodies || {})[node.domain] || {})[node.event];
        if (body && body.length) node.children = cloneBlocks(body);
      }
    }
    if (node.kind === "call" && !node._bodyExpanded) {
      const key = ifaceKeyOfCall(node);
      const isExposed = !!(exposed && key && exposed.has(key));
      if (isExposed && !allowRootExpand) {
        node._bodyExpanded = true;
        node._stageJump = true;
        node.children = [];
      } else {
        const body = interfaceBodyOf(declaredInterfaceBodies, node.module, node.interface);
        if (body && body.length) {
          node._bodyExpanded = true;
          const rest = (node.children || []).slice();
          // 瘦 call：整段换方法体；已有链式后续 call：方法体插到前面
          node.children = isThinCall(node)
            ? cloneBlocks(body)
            : cloneBlocks(body).concat(rest);
        }
      }
    }
    if (node.arms) {
      for (const arm of node.arms) {
        expandDeclaredEventBodies(
          arm.children,
          declaredEventBodies,
          declaredEventBind,
          declaredInterfaceBodies,
          exposed,
          false,
        );
      }
    }
    if (node.children) {
      expandDeclaredEventBodies(
        node.children,
        declaredEventBodies,
        declaredEventBind,
        declaredInterfaceBodies,
        exposed,
        false,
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

function hasExplicitAwaitHandler(nodes, handler, moduleEnv) {
  for (const node of nodes || []) {
    if (node.kind === "cross" && (node.portName || node.exportName) === handler.port) {
      const aw = (node.children || []).find((child) => child.kind === "await" && typeKey(child.args) === typeKey(handler.type));
      if (aw && (aw.children || []).some((child) => child.kind === "event" && child.event === handler.event && moduleEnv[child.domain] === handler.envName)) return true;
    }
    if (hasExplicitAwaitHandler(node.children, handler, moduleEnv)) return true;
    for (const arm of node.arms || []) if (hasExplicitAwaitHandler(arm.children, handler, moduleEnv)) return true;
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
 * 按 stage 里已展开的 cross Type 注入对端 Port.In.Type，并迭代到闭包。
 * 人发起 → Backend → Agent 再 Present 时，嵌套 cross 类型必须二次注入。
 * 避免无关 Port.In 全挂上；await 回程不靠注入。
 */
function injectFineEventPortIns(
  blocks,
  moduleEnv,
  declaredEvents,
  declaredEventBind,
  declaredInterfaceBodies,
  stageExposed,
) {
  const exposed =
    stageExposed instanceof Set
      ? stageExposed
      : collectStageExposedInterfaces(blocks);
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
    let guard = 0;
    while (guard++ < 32) {
      const needed = new Set();
      collectCrossTypes(block.children, needed);
      let injected = 0;
      for (const h of handlers) {
        if (!needed.has(typeKey(h.type)) && !needed.has(typeKey("{{" + h.type + "}}"))) {
          continue;
        }
        const typeArg = "{{" + h.type + "}}";
        if (stageHasPortIn(block.children, h.envName, h.port, typeArg)) continue;
        if (hasExplicitAwaitHandler(block.children, h, moduleEnv)) continue;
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
        injected += 1;
      }
      expandDeclaredEventBodies(
        block.children,
        {},
        declaredEventBind,
        declaredInterfaceBodies,
        exposed,
        true,
      );
      if (!injected) break;
    }
  }
}


/**
 * stage 顶层暴露的 Interface（call）或旧 event → 互斥展开组。
 * 不进入 env/port-in（注入细事件不是 Project 扳动的入口）。
 */
function collectStageEventGroups(blocks) {
  const groups = [];
  for (const item of blocks || []) {
    const tabs = [];
    function walkTop(nodes) {
      for (const node of nodes || []) {
        if (node.kind === "call") {
          const iface = String(node.interface || "").trim();
          const dom = String(node.module || "").trim();
          if (!iface || !dom) continue;
          tabs.push({
            id: item.label + "|" + dom + "." + iface,
            label: iface,
            domains: [dom],
            anchorDomain: dom,
          });
          continue;
        }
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
        if (node.kind === "par" || node.kind === "alt" || node.kind === "switch") {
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
        displayFrame: false,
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

/** Independent callbacks inside the sole stage entry; never stage input ports. */
function collectStageHandlerGroups(blocks) {
  const groups = [];
  for (const block of blocks || []) {
    const tabs = [];
    const seen = new Set();
    for (const root of block.children || []) {
      if (root.kind !== "call" || root._stageRole !== "in") continue;
      for (const node of root.children || []) {
        if (node.kind !== "event" || !node.domain || !node.event) continue;
        const id = block.label + "|" + node.domain + "." + node.event;
        if (seen.has(id)) continue;
        seen.add(id);
        tabs.push({ id, label: node.domain + "." + node.event, anchorDomain: node.domain, domains: [node.domain] });
      }
    }
    if (tabs.length) groups.push({ id: "handlers:" + block.label, stage: block.label, tabs, mode: "par" });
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
  interfaceOfHeading,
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
  interfaceBodyOf,
  parseIoTags,
  formatIoTags,
  extractIoFromAst,
  ioTagsEqual,
  desugarCStatement,
  desugarInterfaceStatements,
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
  collectStageHandlerGroups,
  collectStageExposedInterfaces,
  collectStageOutputKeys,
  ifaceKeyOfCall,
};
