'use strict';

const {
  isAsyncFrame,
  isFrameBox,
  collectStageExposedInterfaces,
} = require("./shared.cjs");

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

module.exports = {
  judgeExternals,
  judgeAwaitVariableClash,
  judgeSelfCalls,
};
