"use strict";

/**
 * controlled-flow 静态语义检查。
 *
 * 原则：解析器可以收集诊断，但交给产品的 Plan 必须没有歧义。
 * 渲染器不得修复、猜测或忽略这里发现的问题。
 */

const { typeKey } = require("./shared.cjs");
const {
  buildCallStructure,
  interfaceOps,
  interfaceBoxName,
} = require("./callStructure.cjs");
const { projectNoteSegments } = require("./projectNoteSegments.cjs");

/** Interface 执行体允许的语句种类（闭合集合）。 */
const ALLOWED_BODY_KINDS = new Set([
  "step",
  "call",
  "sub",
  "cross",
  "await",
  "ask-human",
  "event",
  "alt",
  "switch",
  "opt",
  "loop",
  "par",
  "annotate",
  "request",
  "mount",
  "unmount",
  "env",
  "port-in",
  "stage-out",
]);

function interfaceName(sig) {
  const hit = String(sig || "").match(/^([A-Za-z_]\w*)\s*\(/);
  return hit ? hit[1] : "";
}

function returnType(sig) {
  const bare = String(sig || "").replace(/\s*\[[^\]]*\]\s*$/, "");
  const hit = bare.match(/(?:→|->)\s*(\{\{\s*[A-Za-z_]\w*\s*\}\}|[A-Za-z_]\w*)\s*$/);
  return hit ? typeKey(hit[1]) : "";
}

function signatureFor(ir, domain, iface) {
  return ((ir.declaredCallables || ir.declaredInterfaces || {})[domain] || []).find(
    (sig) => interfaceName(sig) === iface,
  );
}

function walk(nodes, visit) {
  for (const node of nodes || []) {
    if (!node || typeof node !== "object") continue;
    visit(node);
    for (const arm of node.arms || []) walk(arm.children, visit);
    walk(node.children, visit);
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function collectCalledInterfaces(bodies) {
  const called = new Set();
  for (const bag of Object.values(bodies || {})) {
    for (const body of Object.values(bag || {})) {
      walk(body, (node) => {
        if (node.kind !== "call" && node.kind !== "sub") return;
        const iface = interfaceBoxName(node.interface);
        if (node.module && iface) called.add(node.module + "." + iface);
      });
    }
  }
  return called;
}

function collectBoundInterfaces(eventBind) {
  const bound = new Set();
  for (const [domain, eventMap] of Object.entries(eventBind || {})) {
    for (const iface of Object.values(eventMap || {})) {
      const name = String(iface || "").replace(/\(\)\s*$/, "");
      if (name) bound.add(domain + "." + name);
    }
  }
  return bound;
}

function checkControlBlocks(domain, iface, body, errors) {
  walk(body, (node) => {
    if (node.kind === "alt" || node.kind === "par" || node.kind === "switch") {
      const arms = node.arms || [];
      if (!arms.length) {
        errors.push(`${domain}.${iface}: ${node.kind} 必须至少有一个分支`);
        return;
      }
      arms.forEach((arm, index) => {
        if (!Array.isArray(arm.children) || arm.children.length === 0) {
          errors.push(
            `${domain}.${iface}: ${node.kind} 第 ${index + 1} 个分支不能为空`,
          );
        }
      });
    }
    if (node.kind === "opt" || node.kind === "loop") {
      if (!Array.isArray(node.children) || node.children.length === 0) {
        errors.push(`${domain}.${iface}: ${node.kind} 体不能为空`);
      }
    }
  });
}

const PROSE_BRANCH_RE = /^(?:若|否则若|否则|else|elif|if)/i;

function bodyHasStructuralBranch(body) {
  let found = false;
  walk(body, (node) => {
    if (node.kind === "alt" || node.kind === "opt" || node.kind === "switch") found = true;
  });
  return found;
}

function checkProseBranches(domain, iface, body, errors) {
  if (bodyHasStructuralBranch(body)) return;
  walk(body, (node) => {
    if (node.kind !== "step") return;
    const text = String(node.text || "").trim();
    if (!PROSE_BRANCH_RE.test(text)) return;
    errors.push(
      `${domain}.${iface}: 分支「${text.slice(0, 40)}」须使用 switch/case，不能只用 $ 散文`,
    );
  });
}

function callKey(node) {
  if (!node || (node.kind !== "call" && node.kind !== "sub")) return "";
  const iface = interfaceBoxName(node.interface);
  return node.module && iface ? node.module + "." + iface : "";
}

/** 同 Domain、始终相邻的公开 Interface 没有真实边界，必须合并。 */
function checkAlwaysConsecutiveInterfaces(ir, errors) {
  const declarations = ir.declaredCallables || ir.declaredInterfaces || {};
  const bodies = ir.declaredInterfaceBodies || {};
  const entryKeys = collectBoundInterfaces(ir.declaredEventBind);
  for (const block of ir.blocks || []) {
    for (const input of block.inputs || []) {
      if (input.domain && input.interface) entryKeys.add(input.domain + "." + input.interface);
    }
  }

  const occurrences = new Map();
  const adjacent = new Map();
  const addOccurrence = (key, callerKey, prev, next) => {
    if (!key) return;
    const list = occurrences.get(key) || [];
    list.push({ callerKey, prev, next });
    occurrences.set(key, list);
  };
  const scanList = (nodes, callerKey) => {
    const list = nodes || [];
    for (let index = 0; index < list.length; index += 1) {
      const key = callKey(list[index]);
      if (key) {
        const prev = index > 0 ? callKey(list[index - 1]) : "";
        const next = index + 1 < list.length ? callKey(list[index + 1]) : "";
        addOccurrence(key, callerKey, prev, next);
        if (next) adjacent.set(key + "→" + next, true);
      }
      for (const arm of list[index]?.arms || []) scanList(arm.children, callerKey);
      scanList(list[index]?.children, callerKey);
    }
  };
  for (const [domain, bag] of Object.entries(bodies)) {
    for (const [iface, body] of Object.entries(bag || {})) {
      scanList(body, domain + "." + iface);
    }
  }

  const reported = new Set();
  for (const pair of adjacent.keys()) {
    const [left, right] = pair.split("→");
    const [leftDomain] = left.split(".");
    const [rightDomain] = right.split(".");
    if (!leftDomain || leftDomain !== rightDomain) continue;
    if (entryKeys.has(left) || entryKeys.has(right)) continue;
    const leftUses = occurrences.get(left) || [];
    const rightUses = occurrences.get(right) || [];
    if (!leftUses.length || !rightUses.length) continue;
    if (!leftUses.every((item) => item.next === right)) continue;
    if (!rightUses.every((item) => item.prev === left)) continue;
    if (reported.has(pair)) continue;
    reported.add(pair);
    errors.push(`${leftDomain}: Interface ${left.split(".")[1]}() 与 ${right.split(".")[1]}() 在所有调用点永远连续；请合并为一个 Interface`);
  }

  // A 的无条件顶层体固定调用 B，且 B 没有其他入口/调用者，也属于同一不可分边界。
  for (const [domain, signatures] of Object.entries(declarations)) {
    for (const sig of signatures || []) {
      const leftName = interfaceName(sig);
      const left = domain + "." + leftName;
      const body = (bodies[domain] || {})[leftName] || [];
      for (const node of body) {
        const right = callKey(node);
        if (!right || !right.startsWith(domain + ".") || entryKeys.has(right)) continue;
        const uses = occurrences.get(right) || [];
        if (
          !uses.length ||
          !uses.every((item) => item.callerKey === left && item.prev === "" && item.next === "")
        ) continue;
        const pair = left + "→" + right;
        if (reported.has(pair)) continue;
        reported.add(pair);
        errors.push(`${domain}: Interface ${leftName}() 固定调用且独占 ${right.split(".")[1]}()；请合并为一个 Interface`);
      }
    }
  }
}

/**
 * @param {object} ir parseFlow 产生的完整 IR
 * @returns {{ok: boolean, errors: string[]}}
 */
function validatePlanIR(ir) {
  const errors = [];

  if (!ir || !ir.hasFlow) {
    return { ok: false, errors: ["缺少 controlled-flow"] };
  }

  // 严格模式：解析、缩进、I/O 和名称解析诊断全部是阻断错误。
  errors.push(...(ir.warnings || []));
  errors.push(...(ir.resolveErrors || []));

  const stageNames = new Set();
  for (const block of ir.blocks || []) {
    if (stageNames.has(block.label)) errors.push(`重复 Stage：${block.label}`);
    stageNames.add(block.label);
  }
  const parents = ir.stageParents || {};
  for (const [child, parent] of Object.entries(parents)) {
    if (!stageNames.has(parent)) errors.push(`Stage「${child}」的父 Stage「${parent}」不存在`);
    const seen = new Set([child]);
    let cursor = parent;
    while (cursor) {
      if (seen.has(cursor)) { errors.push(`Stage 包含关系存在循环：${child}`); break; }
      seen.add(cursor);
      cursor = parents[cursor];
    }
  }

  const usesExplicitStageInputs = (ir.blocks || []).some(
    (block) => (block.inputs || []).length > 0,
  );
  if (usesExplicitStageInputs) {
    for (const block of ir.blocks || []) {
      if (block.pending) continue;
      const inputs = block.inputs || [];
      if (inputs.length !== 1) {
        errors.push(
          `stage「${block.label}」必须且只能声明一个 in；当前 ${inputs.length} 个。Stage in 表示阶段入口，不是功能列表`,
        );
      }
    }
  }

  const declarations = ir.declaredCallables || ir.declaredInterfaces || {};
  const bodies = ir.declaredInterfaceBodies || {};
  const called = collectCalledInterfaces(bodies);
  const bound = collectBoundInterfaces(ir.declaredEventBind);
  // Stage 直接暴露的 Interface 也算「有入口」
  for (const block of ir.blocks || []) {
    walk(block.children || [], (node) => {
      if (node.kind === "call" && node.module && node.interface) {
        bound.add(node.module + "." + node.interface);
      }
    });
  }

  for (const item of ir.pendingDesigns || []) {
    if (item.kind === "interface" && (called.has(item.name) || bound.has(item.name))) {
      errors.push(`Pending 执行边界：${item.name} 的实现设计尚未确定（${item.file}），不能作为完整流程投影`);
    }
  }
  for (const [domain, signatures] of Object.entries(declarations)) {
    const seen = new Set();
    for (const sig of signatures || []) {
      const iface = interfaceName(sig);
      if (!iface) {
        errors.push(`${domain}: 无法识别 Interface 声明「${sig}」`);
        continue;
      }
      if (seen.has(iface)) errors.push(`${domain}.${iface}: Interface 重复声明`);
      seen.add(iface);

      const key = domain + "." + iface;
      if ((ir.pendingDesigns || []).some(item => item.kind === "interface" && item.name === key)) continue;
      if (!called.has(key) && !bound.has(key)) {
        errors.push(`${domain}.${iface}: 孤立 Interface（未被 Event 绑定、Stage 暴露或调用）`);
      }

      const body = (bodies[domain] || {})[iface];
      if (!Array.isArray(body) || body.length === 0) {
        errors.push(`${domain}.${iface}: Interface 必须有非空执行体`);
        continue;
      }

      checkControlBlocks(domain, iface, body, errors);
      checkProseBranches(domain, iface, body, errors);

      walk(body, (node) => {
        const kind = String(node.kind || "");
        if (kind && !ALLOWED_BODY_KINDS.has(kind)) {
          errors.push(`${domain}.${iface}: 不允许的语句种类「${kind}」`);
        }
        if (node.kind === "step" && !String(node.text || "").trim()) {
          errors.push(`${domain}.${iface}: 存在空步骤`);
        }
        if (node.kind !== "call" && node.kind !== "sub") return;

        const targetSig = signatureFor(ir, node.module, node.interface);
        if (!targetSig) return; // 名称解析器会给出更准确的错误。
        const expected = returnType(targetSig);
        const actual = typeKey(node.returns);
        if (expected && !actual) {
          errors.push(
            `${domain}.${iface}: 调用 ${node.module}.${node.interface} 必须接收返回值 {{${expected}}}`,
          );
        } else if (!expected && actual) {
          errors.push(
            `${domain}.${iface}: ${node.module}.${node.interface} 未声明返回值，不能接收 {{${actual}}}`,
          );
        } else if (expected && actual && expected !== actual) {
          errors.push(
            `${domain}.${iface}: 调用 ${node.module}.${node.interface} 返回 {{${expected}}}，不能接收 {{${actual}}}`,
          );
        }
      });
    }
  }

  for (const [domain, eventMap] of Object.entries(ir.declaredEventBind || {})) {
    const seenEvents = new Set();
    for (const [event, iface] of Object.entries(eventMap || {})) {
      if (seenEvents.has(event)) {
        errors.push(`${domain}.${event}: Event 重复声明`);
      }
      seenEvents.add(event);
      if (!signatureFor(ir, domain, String(iface).replace(/\(\)\s*$/, ""))) {
        errors.push(`${domain}.${event}: Event 绑定了不存在的 Interface ${iface}`);
      }
    }
  }

  errors.push(...(ir.declarationErrors || []));
  const isBehavior = (domain, name) => (ir.declaredBehaviors?.[domain] || []).includes(name);
  for (const block of ir.blocks || []) {
    for (const entry of block.inputs || []) {
      const privateRoot = isBehavior(entry.domain, entry.interface);
      if ((entry.kind === "scope") !== privateRoot) errors.push(`stage「${block.label}」: scope 必须引用私有 behavior，in 必须引用公开 Interface：${entry.domain}.${entry.interface}`);
    }
  }
  for (const [domain, events] of Object.entries(ir.declaredEventBind || {})) {
    for (const [event, name] of Object.entries(events || {})) {
      if (isBehavior(domain, name)) errors.push(`${domain}.${event}: Event 不能绑定私有阶段行为 ${name}`);
    }
  }
  function checkEventScope(nodes, awaitOwner, context) {
    for (const node of nodes || []) {
      if ((node.kind === "call" || node.kind === "sub") && isBehavior(node.module, node.interface)) errors.push(`${context}: 私有阶段行为不能作为普通 Call：${node.module}.${node.interface}`);
      if (node.kind === "event" && node.eventKind === "result") {
        const expected = awaitOwner ? awaitOwner.port + ".In." + awaitOwner.type : "";
        if (!expected || node.event !== expected) errors.push(`${context}: result ${node.domain}.${node.event} 必须属于匹配的 await 续体`);
        if (node.entryInterface) errors.push(`${context}: result 不得绑定独立公开 Interface`);
      }
      if (node.kind === "cross") {
        for (const child of node.children || []) {
          const owner = child.kind === "await" ? {port: node.portName || node.exportName, type: typeKey(child.args)} : awaitOwner;
          checkEventScope(child.kind === "await" ? child.children : [child], owner, context);
        }
      } else {
        checkEventScope(node.children, node.kind === "await" ? null : awaitOwner, context);
      }
      for (const arm of node.arms || []) checkEventScope(arm.children, awaitOwner, context);
    }
  }
  for (const [domain, methods] of Object.entries(bodies)) {
    for (const [name, nodes] of Object.entries(methods || {})) checkEventScope(nodes, null, domain + "." + name);
  }

  checkAlwaysConsecutiveInterfaces(ir, errors);

  // Stage 暴露 Interface（call）或旧 event 引用。
  for (const block of ir.blocks || []) {
    for (const node of block.children || []) {
      if (node.kind === "call") {
        if (!signatureFor(ir, node.module, node.interface)) {
          errors.push(
            `stage「${block.label}」: 暴露了不存在的 Interface ${node.module}.${node.interface}`,
          );
        }
        continue;
      }
      if (node.kind !== "event") continue;
      const label = `${node.domain}.${node.event}`;
      const boundIface = ((ir.declaredEventBind || {})[node.domain] || {})[node.event];
      if (!boundIface) {
        errors.push(
          `stage「${block.label}」: event ${label} 未在 Domain 中定义（旧 Event 写法）`,
        );
        continue;
      }
      if (node.entryInterface && node.entryInterface !== boundIface) {
        errors.push(
          `stage「${block.label}」: 不得在 Stage 改写 Event 绑定；${label} 在 Domain 为 → ${boundIface}()，Stage 写成 → ${node.entryInterface}()`,
        );
      }
    }
  }

  const cs = ir.callStructure || buildCallStructure(ir, null);
  if (cs && cs.errors && cs.errors.length) {
    errors.push(...cs.errors);
  }
  for (const [domain, signatures] of Object.entries(declarations)) {
    for (const sig of signatures || []) {
      const iface = interfaceName(sig);
      if (!iface) continue;
      const ops = interfaceOps(cs, domain, iface);
      const segments = projectNoteSegments(ops);
      if (!segments.ok) {
        for (const message of segments.errors) {
          errors.push(`${domain}.${iface}: ${message}`);
        }
      }
    }
  }

  const result = unique(errors);
  return { ok: result.length === 0, errors: result };
}

module.exports = {
  ALLOWED_BODY_KINDS,
  interfaceName,
  returnType,
  projectNoteSegments,
  validatePlanIR,
};
