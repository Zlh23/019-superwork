/**
 * L3：Environment 开/关的结构投影。
 * 折叠 env 内 Domain 不出现在主线；只保留 stub + 跨 env hop（端点改写到 stub）。
 * 开/关是投影规则，不是渲染时再藏线。
 * messageMorphKeys 与消息行一一对应，折叠时随行保留（身份在 L3 定死）。
 */

function buildCollapsedDomainSet(moduleEnv, collapsedEnvs, collapsedStubs) {
  const collapsedEnvSet =
    collapsedEnvs instanceof Set ? collapsedEnvs : new Set(collapsedEnvs || []);
  const stubIds = new Set(Object.values(collapsedStubs || {}));
  const collapsedDomain = new Set();
  for (const [dom, env] of Object.entries(moduleEnv || {})) {
    if (!collapsedEnvSet.has(env)) continue;
    if (stubIds.has(dom)) continue;
    if (collapsedEnvSet.has(dom)) continue;
    collapsedDomain.add(dom);
  }
  return { collapsedEnvSet, collapsedDomain, stubIds };
}

function stubFor(domain, moduleEnv, collapsedStubs) {
  const env = moduleEnv[domain];
  if (env && collapsedStubs[env]) return collapsedStubs[env];
  return domain;
}

/** 单行消息改写；若应从主线删除则返回 null */
function projectMessageLine(line, collapsedDomain, moduleEnv, collapsedStubs) {
  const m = String(line || "").match(/^(\w+)(->>|-->>)(\w+):\s*(.*)$/);
  if (!m) return line;
  let from = m[1];
  const arrow = m[2];
  let to = m[3];
  const rest = m[4];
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
  return from + arrow + to + ": " + rest;
}

function applyCollapsedEnvProjection(graph, opts) {
  const oldKeys = Array.isArray(opts.messageMorphKeys)
    ? opts.messageMorphKeys.slice()
    : [];
  const collapsedEnvs =
    opts.collapsedEnvs instanceof Set
      ? opts.collapsedEnvs
      : new Set(opts.collapsedEnvs || []);
  if (!collapsedEnvs.size) {
    return {
      graph: String(graph || ""),
      awaitSpans: opts.awaitSpans || [],
      messageMorphKeys: oldKeys,
    };
  }

  const moduleEnv = opts.moduleEnv || {};
  const collapsedStubs = opts.collapsedStubs || {};
  const { collapsedDomain } = buildCollapsedDomainSet(
    moduleEnv,
    collapsedEnvs,
    collapsedStubs,
  );

  const oldMsgLines = String(graph || "")
    .split("\n")
    .filter((l) => /->>|-->>/.test(l));

  const out = [];
  const newKeys = [];
  let msgIdx = 0;
  for (const line of String(graph || "").split("\n")) {
    let m = line.match(/^participant\s+(\S+)\s+as\s+/);
    if (m && collapsedDomain.has(m[1])) continue;

    m = line.match(/^Note over\s+([^:]+):/);
    if (m) {
      const names = m[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (names.some((n) => collapsedDomain.has(n))) continue;
    }

    if (/->>|-->>/.test(line)) {
      const key = oldKeys[msgIdx] || "";
      msgIdx += 1;
      const next = projectMessageLine(
        line,
        collapsedDomain,
        moduleEnv,
        collapsedStubs,
      );
      if (next == null) continue;
      out.push(next);
      if (key) newKeys.push(key);
      continue;
    }

    out.push(line);
  }

  const newGraph = out.join("\n");
  const newMsgLines = newGraph.split("\n").filter((l) => /->>|-->>/.test(l));

  const awaitSpans = [];
  for (const span of opts.awaitSpans || []) {
    if (collapsedDomain.has(span.waitDomain)) continue;
    const si = Number(String(span.startMessageId || "").replace(/^msg-/, ""));
    const ei = Number(String(span.endMessageId || "").replace(/^msg-/, ""));
    if (!Number.isInteger(si) || !Number.isInteger(ei)) continue;
    const startLine = projectMessageLine(
      oldMsgLines[si],
      collapsedDomain,
      moduleEnv,
      collapsedStubs,
    );
    const endLine = projectMessageLine(
      oldMsgLines[ei],
      collapsedDomain,
      moduleEnv,
      collapsedStubs,
    );
    if (startLine == null || endLine == null) continue;
    const nsi = newMsgLines.indexOf(startLine);
    const nei = newMsgLines.indexOf(endLine);
    if (nsi < 0 || nei < 0 || nei < nsi) continue;
    awaitSpans.push({
      ...span,
      startMessageId: "msg-" + nsi,
      endMessageId: "msg-" + nei,
    });
  }

  return { graph: newGraph, awaitSpans, messageMorphKeys: newKeys };
}

module.exports = {
  applyCollapsedEnvProjection,
  projectMessageLine,
};
