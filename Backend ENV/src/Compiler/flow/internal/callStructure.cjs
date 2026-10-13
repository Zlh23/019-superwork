'use strict';

const { createHash } = require("node:crypto");

/**
 * CallStructure：名称解析后的调用结构。
 * - children：仅 Call 产生的子 callSite（树视图 / 嵌套唯一来源）
 * - ops：本接口体线性投影（展开步骤 / emit 回链身份）
 */

const {
  resolveDirectCall,
  resolveCrossCall,
} = require("./resolve.cjs");
const { interfaceBodyOf, typeKey, collectStageExposedInterfaces } = require("./shared.cjs");
const { projectNoteSegments } = require("./projectNoteSegments.cjs");

function ifaceKey(domain, iface) {
  return domain + "." + String(iface || "").replace(/\(\)\s*$/, "");
}

function interfaceBoxName(sig) {
  return String(sig || "")
    .replace(/\(.*$/, "")
    .replace(/\s*·\s*.*$/, "")
    .trim();
}

function formatAstStep(node) {
  if (!node) return { kind: "note", text: "" };
  if (node.kind === "step") {
    return { kind: "pseudo", text: String(node.text || "").trim() };
  }
  if (node.kind === "call" || node.kind === "sub") {
    const ret = node.returns ? " → " + node.returns : "";
    return {
      kind: "call",
      text:
        node.module +
        "." +
        node.interface +
        "(" +
        (node.args || "") +
        ")" +
        ret,
    };
  }
  if (node.kind === "cross") {
    const port = node.portName || node.exportName;
    let text = port + ".cross(" + (node.args || "") + ")";
    if (node.toEnv) text += " => " + node.toEnv;
    const aw = (node.children || []).find((c) => c.kind === "await");
    if (aw) text += ".await(" + aw.args + ")";
    return { kind: "call", text };
  }
  if (node.kind === "ask-human") {
    let text = "ask " + node.human + " " + (node.args || "");
    const aw = (node.children || []).find((c) => c.kind === "await");
    if (aw) text += ".await(" + aw.args + ")";
    return { kind: "call", text };
  }
  if (node.kind === "await") {
    return { kind: "call", text: "await(" + (node.args || "") + ")" };
  }
  if (node.kind === "annotate") {
    return { kind: "note", text: String(node.text || "").trim() };
  }
  return { kind: "note", text: String(node.kind || "") };
}

/**
 * @param {object} ir
 * @param {{ domain: string, interface: string, envName?: string } | null} root
 */
function buildCallStructure(ir, root) {
  const cs = {
    roots: [],
    nodes: Object.create(null),
    interfaceRoots: Object.create(null),
    scopeRoots: Object.create(null),
    errors: [],
  };
  const occurrences = new Map();
  function nodeKey(node) {
    if (!node || typeof node !== "object") return String(node || "");
    return JSON.stringify([
      node.kind || "", node.module || "", node.domain || "", node.interface || "",
      node.portName || node.exportName || "", node.human || "", node.args || "",
      node.text || "", node.label || "", node.condition || "", node.localId || "",
    ]);
  }
  function stableId(prefix, scope, key) {
    const occurrenceKey = String(scope) + "\0" + prefix + "\0" + key;
    const occurrence = occurrences.get(occurrenceKey) || 0;
    occurrences.set(occurrenceKey, occurrence + 1);
    const digest = createHash("sha256")
      .update(occurrenceKey + "\0" + occurrence)
      .digest("hex")
      .slice(0, 16);
    return prefix + "-" + digest;
  }
  const stageExposed = collectStageExposedInterfaces(ir.blocks || []);

  function expandInterface(domain, iface, parentId, stack, isRoot) {
    const bare = interfaceBoxName(iface);
    const key = ifaceKey(domain, bare);
    if (stack.has(key)) {
      cs.errors.push("循环调用：" + [...stack, key].join(" → "));
      return null;
    }
    const envName = (ir.moduleEnv && ir.moduleEnv[domain]) || "";
    const siteId = stableId("call", parentId || "root", domain + "." + bare);
    const site = {
      id: siteId,
      kind: isRoot && (ir.declaredBehaviors?.[domain] || []).includes(bare) ? "stageScope" : isRoot || !stageExposed.has(key) ? "callSite" : "stageJump",
      domain,
      interface: bare,
      envName,
      declarationKind: (ir.declaredBehaviors?.[domain] || []).includes(bare) ? "stage-behavior" : "interface",
      text: domain + "." + bare + "()",
      children: [],
      ops: [],
      parentId,
      stageJump: !isRoot && stageExposed.has(key),
    };
    cs.nodes[siteId] = site;
    // Interface 是声明；callSite 是一次真实调用。相同 Interface 每次被调用
    // 都必须创建独立实例，只有顶层投影根才进入 interfaceRoots 索引。
    if (isRoot) {
      cs.interfaceRoots[key] = siteId; // Compatibility implementation lookup, not the public declaration list.
      if (site.kind === "stageScope") cs.scopeRoots[key] = siteId;
    }
    if (!parentId) cs.roots.push(siteId);

    // 转 Stage：嵌套的已暴露 Interface 不展开对方体
    if (!isRoot && stageExposed.has(key)) {
      return siteId;
    }

    const body = interfaceBodyOf(ir.declaredInterfaceBodies, domain, bare) || [];
    const nextStack = new Set(stack);
    nextStack.add(key);
    walkBody(body, domain, siteId, nextStack);
    return siteId;
  }

  function pushOp(parentId, node) {
    cs.nodes[parentId].ops.push(node.id);
    cs.nodes[node.id] = node;
  }

  function walkBody(body, ownerDomain, parentId, stack) {
    for (const node of body || []) {
      if (!node || typeof node !== "object") continue;
      const n = node;

      if (n.kind === "step") {
        const id = stableId("step", parentId, nodeKey(n));
        pushOp(parentId, {
          id,
          kind: "step",
          text: String(n.text || "").trim(),
          children: [],
          parentId,
        });
        continue;
      }

      if (n.kind === "call" || n.kind === "sub") {
        const hit = resolveDirectCall(ir, n.module, n.interface);
        const opId = stableId("op", parentId, nodeKey(n));
        let childId = null;
        if (!hit) {
          cs.errors.push(
            "未解析调用：" + ownerDomain + " → " + n.module + "." + n.interface,
          );
        } else {
          childId = expandInterface(
            hit.domain,
            hit.interface,
            parentId,
            stack,
            false,
          );
          if (childId && !cs.nodes[parentId].children.includes(childId)) {
            cs.nodes[parentId].children.push(childId);
          }
        }
        pushOp(parentId, {
          id: opId,
          kind: "call",
          text: formatAstStep(n).text,
          domain: hit ? hit.domain : n.module,
          interface: hit ? hit.interface : interfaceBoxName(n.interface),
          childCallSiteId: childId,
          children: [],
          parentId,
          ast: n,
        });
        if (n.children && n.children.length) {
          walkBody(n.children, n.module || ownerDomain, parentId, stack);
        }
        continue;
      }

      if (n.kind === "cross") {
        const hit = resolveCrossCall(ir, ownerDomain, n);
        const aw = (n.children || []).find((c) => c.kind === "await");
        const opId = stableId("op", parentId, nodeKey(n));
        const port = n.portName || n.exportName;
        const payloadType = typeKey(n.args);
        let childId = null;
        if (hit) {
          childId = expandInterface(
            hit.domain,
            hit.interface,
            parentId,
            stack,
            false,
          );
          if (childId && !cs.nodes[parentId].children.includes(childId)) {
            cs.nodes[parentId].children.push(childId);
          }
        }
        pushOp(parentId, {
          id: opId,
          kind: "cross",
          text: formatAstStep(n).text,
          port,
          type: payloadType,
          // cross 经桥发送/接收 Event；接收 Event 的 bind 再选择 Interface。
          outboundEvent: port + ".Out." + payloadType,
          inboundEvent: hit ? hit.event : "",
          awaitType: aw ? typeKey(aw.args) : "",
          toEnv: n.toEnv || "",
          childCallSiteId: childId,
          domain: hit ? hit.domain : "",
          interface: hit ? hit.interface : "",
          children: [],
          parentId,
          ast: n,
        });
        if (aw && aw.children && aw.children.length) {
          walkBody(aw.children, ownerDomain, parentId, stack);
        }
        continue;
      }

      if (n.kind === "ask-human") {
        const id = stableId("ask", parentId, nodeKey(n));
        const aw = (n.children || []).find((c) => c.kind === "await");
        pushOp(parentId, {
          id,
          kind: "ask",
          text: formatAstStep(n).text,
          human: n.human,
          type: typeKey(n.args),
          awaitType: aw ? typeKey(aw.args) : "",
          children: [],
          parentId,
          ast: n,
        });
        if (aw && aw.children && aw.children.length) {
          walkBody(aw.children, ownerDomain, parentId, stack);
        }
        continue;
      }

      if (n.kind === "await") {
        const id = stableId("await", parentId, nodeKey(n));
        pushOp(parentId, {
          id,
          kind: "await",
          text: "await(" + (n.args || "") + ")",
          type: typeKey(n.args),
          children: [],
          parentId,
          ast: n,
        });
        if (n.children && n.children.length) {
          walkBody(n.children, ownerDomain, parentId, stack);
        }
        continue;
      }

      if (n.kind === "event") {
        // Event 是 Domain 边界的通用数据输入/输出，不是 Interface Call。
        // Event→Interface 的 bind 用于选择接收方执行入口；它不能在当前
        // Interface 体内凭空制造父子关系。
        if (n.children && n.children.length) {
          walkBody(n.children, n.domain || ownerDomain, parentId, stack);
        }
        continue;
      }

      if (n.kind === "alt" || n.kind === "par" || n.kind === "switch") {
        const id = stableId("branch", parentId, nodeKey(n));
        const branch = {
          id,
          kind: "branch",
          text: n.kind === "switch" ? String(n.label || "switch") : n.kind,
          children: [],
          ops: [],
          parentId,
          ast: n,
        };
        pushOp(parentId, branch);
        for(const arm of n.arms||[]){
          const armId=stableId('branchArm',id,nodeKey({kind:'arm',label:arm.label,localId:arm.localId}));
          const armNode={id:armId,kind:'branchArm',text:String(arm.label||''),parentId:id,children:[],ops:[],ast:{kind:'arm',label:arm.label,localId:arm.localId}};
          cs.nodes[armId]=armNode;branch.children.push(armId);branch.ops.push(armId);
          walkBody(arm.children||[],ownerDomain,armId,stack);
        }
        continue;
      }

      if (n.arms) {
        for (const arm of n.arms) {
          walkBody(arm.children || [], ownerDomain, parentId, stack);
        }
      }
      if (n.children && n.children.length) {
        walkBody(n.children, ownerDomain, parentId, stack);
      }
    }
  }

  if (root && root.domain && root.interface) {
    expandInterface(root.domain, root.interface, null, new Set(), true);
  } else {
    const bodies = ir.declaredInterfaceBodies || {};
    for (const [domain, bag] of Object.entries(bodies)) {
      for (const iface of Object.keys(bag || {})) {
        const key = ifaceKey(domain, iface);
        expandInterface(domain, iface, null, new Set(), true);
      }
    }
  }

  return cs;
}

/** 展开步骤：来自 CallStructure.ops（稳定 id = CallStructure 节点 id） */
function interfaceOps(cs, domain, iface) {
  if (!cs) return [];
  const rootId = cs.interfaceRoots[ifaceKey(domain, iface)];
  const site = rootId && cs.nodes[rootId];
  if (!site) return [];
  const steps = [];
  function collect(ids){for(const oid of ids||[]){
    const n=cs.nodes[oid];if(!n)continue;
    if(n.kind==='step')steps.push({kind:'pseudo',text:n.text||'',stepId:n.id});
    else if(n.kind==='branch'||n.kind==='branchArm')collect(n.ops||n.children);
    else if(['call','cross','ask','await'].includes(n.kind))steps.push({kind:'call',text:n.text||'',stepId:n.id});
    else if(n.kind==='emit')steps.push({kind:'note',text:n.text||'',stepId:n.id});
  }}
  collect(site.ops);
  return steps;
}

function interfaceBodySteps(ir, domain, iface) {
  const cs = ir && ir.callStructure;
  if (cs) return interfaceOps(cs, domain, iface);
  // 无 CS 时退回（不应在正常管线发生）
  const bare = interfaceBoxName(iface);
  const body = interfaceBodyOf(ir.declaredInterfaceBodies, domain, bare) || [];
  const steps = [];
  function walk(nodes) {
    for (const node of nodes || []) {
      if (!node) continue;
      if (node.kind === "step") {
        steps.push({ kind: "pseudo", text: String(node.text || "").trim() });
        continue;
      }
      if (
        node.kind === "call" ||
        node.kind === "sub" ||
        node.kind === "cross" ||
        node.kind === "ask-human"
      ) {
        steps.push(formatAstStep(node));
        if (node.kind === "cross" || node.kind === "ask-human") {
          const aw = (node.children || []).find((c) => c.kind === "await");
          if (aw && aw.children) walk(aw.children);
        } else if (node.children && node.children.length) {
          walk(node.children);
        }
        continue;
      }
      if (node.kind === "annotate") {
        const s = formatAstStep(node);
        if (s.text) steps.push(s);
        continue;
      }
      if (node.arms) {
        for (const arm of node.arms) walk(arm.children || []);
      }
      if (node.children && node.kind !== "call" && node.kind !== "cross") {
        walk(node.children);
      }
    }
  }
  walk(body);
  return steps;
}

function callTreeSummary(cs, domain, iface) {
  const key = ifaceKey(domain, iface);
  const rootId = cs.interfaceRoots[key];
  if (!rootId) return null;

  function summarize(id, seen) {
    const n = cs.nodes[id];
    if (!n || !["callSite", "stageScope"].includes(n.kind)) return null;
    if (seen.has(id)) {
      return { interface: n.interface, domain: n.domain, children: [] };
    }
    seen.add(id);
    const children = [];
    for (const cid of n.children || []) {
      const sub = summarize(cid, seen);
      if (sub) children.push(sub);
    }
    seen.delete(id);
    return { interface: n.interface, domain: n.domain, children };
  }
  return summarize(rootId, new Set());
}

module.exports = {
  buildCallStructure,
  interfaceBodySteps,
  interfaceOps,
  projectNoteSegments,
  callTreeSummary,
  ifaceKey,
  interfaceBoxName,
  formatAstStep,
};
