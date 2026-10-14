'use strict';

/**
 * 名称解析：把 cross / call 解析到目标 Interface。
 * 嵌套只来自真实调用；declare 不产生父子。
 */

const { typeKey } = require("./shared.cjs");

/**
 * @param {object} ir FlowIR
 * @param {string} domain
 * @returns {string} env name
 */
function envOfDomain(ir, domain) {
  return (ir.moduleEnv && ir.moduleEnv[domain]) || "";
}

/**
 * @param {object} ir
 * @param {string} envName
 */
function envRecord(ir, envName) {
  return (ir.envs || []).find((e) => e.name === envName) || null;
}

/**
 * 解析 Domain.Interface 直接调用。
 * @returns {{ domain: string, interface: string, envName: string } | null}
 */
function resolveDirectCall(ir, moduleName, interfaceName) {
  const iface = String(interfaceName || "").replace(/\(\)\s*$/, "").trim();
  if (!moduleName || !iface) return null;
  const bodies = (ir.declaredInterfaceBodies || {})[moduleName];
  const declared = (ir.declaredCallables || ir.declaredInterfaces || {})[moduleName] || [];
  const known =
    (bodies && Object.prototype.hasOwnProperty.call(bodies, iface)) ||
    declared.some((sig) => String(sig).replace(/\(.*$/, "") === iface);
  if (!known) return null;
  return {
    domain: moduleName,
    interface: iface,
    envName: envOfDomain(ir, moduleName),
  };
}

/**
 * Port.cross({{Type}}) → 对端 Domain 上 Port.In.Type 绑定的 Interface。
 * @param {object} ir
 * @param {string} fromDomain 发起 cross 的 Domain
 * @param {{ portName?: string, exportName?: string, args?: string, toEnv?: string }} cross
 * @returns {{ domain: string, interface: string, envName: string, event: string } | null}
 */
function resolveCrossCall(ir, fromDomain, cross) {
  // 命中形状保持兼容：成功返回同一结构对象，失败返回 null。
  return crossDecision(ir, fromDomain, cross).hit;
}

/**
 * @param {object} ir
 * @param {string} domain
 * @param {string} event
 * @returns {{ domain: string, interface: string, envName: string } | null}
 */
function resolveEventBind(ir, domain, event) {
  const bind = ((ir.declaredEventBind || {})[domain] || {})[event];
  if (!bind) return null;
  return {
    domain,
    interface: String(bind).replace(/\(\)\s*$/, "").trim(),
    envName: envOfDomain(ir, domain),
  };
}

/**
 * 收集解析错误（未声明接口、cross 无法落到 Interface）。
 * @param {object} ir
 * @param {unknown[]} body
 * @param {string} ownerDomain
 * @param {string[]} into
 */
function collectResolveErrors(ir, body, ownerDomain, into, stack) {
  const seen = stack || new Set();
  for (const node of body || []) {
    if (!node || typeof node !== "object") continue;
    if (node.kind === "call" || node.kind === "sub") {
      const hit = resolveDirectCall(ir, node.module, node.interface);
      if (!hit) {
        into.push(
          "未解析调用：" +
            ownerDomain +
            " → " +
            node.module +
            "." +
            node.interface +
            "()",
        );
      } else {
        const key = hit.domain + "." + hit.interface;
        if (!seen.has(key)) {
          seen.add(key);
          const kids =
            ((ir.declaredInterfaceBodies || {})[hit.domain] || {})[
              hit.interface
            ] || [];
          collectResolveErrors(ir, kids, hit.domain, into, seen);
          seen.delete(key);
        }
      }
    } else if (node.kind === "cross") {
      const hit = resolveCrossCall(ir, ownerDomain, node);
      // outbound-only cross（回程/通知）没有对端 In 绑定：不是错误，只不是 Call
      if (hit) {
        const key = hit.domain + "." + hit.interface;
        if (!seen.has(key)) {
          seen.add(key);
          const kids =
            ((ir.declaredInterfaceBodies || {})[hit.domain] || {})[
              hit.interface
            ] || [];
          collectResolveErrors(ir, kids, hit.domain, into, seen);
          seen.delete(key);
        }
      }
    }
    if (node.arms) {
      for (const arm of node.arms) {
        collectResolveErrors(ir, arm.children, ownerDomain, into, seen);
      }
    }
    if (node.children) {
      collectResolveErrors(ir, node.children, ownerDomain, into, seen);
    }
  }
}

/** Interface 名是否属于该 Domain 的实际声明。 */
function interfaceExists(ir, domain, iface) {
  const name = String(iface || "").replace(/\(\)\s*$/, "").trim();
  if (!name) return false;
  const bodies = (ir.declaredInterfaceBodies || {})[domain];
  const declared = (ir.declaredCallables || ir.declaredInterfaces || {})[domain] || [];
  return (
    (bodies && Object.prototype.hasOwnProperty.call(bodies, name)) ||
    declared.some((sig) => String(sig).replace(/\(.*$/, "") === name)
  );
}

/** 该 Environment 内按实际声明归属查找 Port.In.Type 的接收订阅（Domain → Interface）。 */
function findInSubscriptions(ir, envName, port, type) {
  const env = envRecord(ir, envName);
  if (!env) return [];
  const event = port + ".In." + type;
  const hits = [];
  for (const domain of env.modules || []) {
    const bind = ((ir.declaredEventBind || {})[domain] || {})[event];
    if (bind) hits.push({ domain, interface: String(bind).replace(/\(\)\s*$/, "").trim() });
  }
  return hits;
}

/** 与 fromEnv 通过该 port 连接的候选 Environment（link/bind）。 */
function connectedEnvs(ir, fromEnv, port) {
  const out = [];
  for (const l of ir.links || []) {
    if (l.name !== port) continue;
    if (l.a === fromEnv) out.push(l.b);
    else if (l.b === fromEnv) out.push(l.a);
  }
  for (const b of ir.binds || []) {
    if ((b.aPort || b.aExport) !== port) continue;
    if (b.aEnv === fromEnv) out.push(b.bEnv);
    else if (b.bEnv === fromEnv) out.push(b.aEnv);
  }
  return out;
}

/**
 * 按已确认 Bridge 策略解析 cross 接收端；返回诊断错误数组（合法情形返回空）。
 * resolveCrossCall 的 hit/null 返回保持兼容，本函数只负责诊断，不改 callStructure 行为。
 */
function resolveCrossTarget(ir, fromDomain, cross) {
  return crossDecision(ir, fromDomain, cross).errors;
}

/**
 * 单一决策核心：按已确认 Bridge 策略同时给出命中（hit）与诊断（errors）。
 * resolveCrossCall 取 hit（保持 hit/null 形状），resolveCrossTarget 取 errors。
 * 命中解析到实际声明归属的接收 Domain/Interface，而非仅自动首个 Domain port face。
 */
function crossDecision(ir, fromDomain, cross) {
  const port = String(cross.portName || cross.exportName || "").trim();
  const type = typeKey(cross.args);
  const errors = [];
  if (!port || !type) return { hit: null, errors };

  // 旧 Export→Export cross 属退役传输，其迁移诊断由 emit 拥有；此处不命中、不报错。
  if ((ir.exportNames || []).includes(port)) return { hit: null, errors };

  const fromEnv = envOfDomain(ir, fromDomain);
  const srcEnv = envRecord(ir, fromEnv);
  // 源 Bridge/port 未声明仍是错误：Bridge 名必须在 ir.bridges 真实 declare，
  // 且源 Environment 确实拥有/导入该 port。import bridge 会把名字自动写入
  // env.ports，因此不能只凭 env.ports 判定，否则漏报未 declare 的 Bridge。
  const bridgeDeclared = (ir.bridges || []).some((b) => b && b.name === port);
  if (!bridgeDeclared || !srcEnv || !(srcEnv.ports || []).includes(port)) {
    errors.push("cross 源 Bridge/port 未声明：" + fromDomain + " → " + port + " " + type);
    return { hit: null, errors };
  }

  const toEnv = String(cross.toEnv || "").replace(/^"|"$/g, "").trim();
  if (toEnv) {
    // 显式 => ENV：必须在该 Environment 内找到且只找到一个匹配 In 订阅并解析到有效 Interface。
    const env = envRecord(ir, toEnv);
    if (!env) {
      errors.push("cross 显式目标 Environment 不存在：" + toEnv);
      return { hit: null, errors };
    }
    const subs = findInSubscriptions(ir, toEnv, port, type);
    if (!subs.length) {
      errors.push("cross 显式目标缺少接收订阅：" + toEnv + " " + port + ".In." + type);
    } else if (subs.length > 1) {
      errors.push("cross 显式目标接收端歧义：" + toEnv + " " + port + ".In." + type);
    } else if (!interfaceExists(ir, subs[0].domain, subs[0].interface)) {
      errors.push("cross 显式目标 Interface 无效：" + subs[0].domain + "." + subs[0].interface);
    } else {
      return { hit: hitFromSub(ir, toEnv, port, type, subs[0]), errors };
    }
    return { hit: null, errors };
  }

  // 隐式：按已连接候选 Environment 查找实际 In 订阅。
  const subs = [];
  for (const envName of connectedEnvs(ir, fromEnv, port)) {
    for (const s of findInSubscriptions(ir, envName, port, type)) subs.push({ ...s, envName });
  }
  if (subs.length === 0) return { hit: null, errors }; // 合法 outbound-only，不创建 Call
  if (subs.length > 1) {
    errors.push("cross 接收端歧义：" + fromDomain + " → " + port + " " + type);
    return { hit: null, errors };
  }
  if (!interfaceExists(ir, subs[0].domain, subs[0].interface)) {
    errors.push("cross 接收订阅 Interface 无效：" + subs[0].domain + "." + subs[0].interface);
    return { hit: null, errors };
  }
  return { hit: hitFromSub(ir, subs[0].envName, port, type, subs[0]), errors };
}

/** 组装与既有 resolveCrossCall 相同形状的命中对象。 */
function hitFromSub(ir, envName, port, type, sub) {
  return {
    domain: sub.domain,
    interface: sub.interface,
    envName,
    event: port + ".In." + type,
  };
}

/** 遍历所有 Interface 体与 Stage 体的 cross 节点，收集 Bridge 策略诊断。 */
function collectCrossResolveErrors(ir, into) {
  const seen = new Set();
  const visit = (nodes, ownerDomain) => {
    for (const node of nodes || []) {
      if (!node || typeof node !== "object") continue;
      if (node.kind === "cross") {
        const key = ownerDomain + "|" + (node.portName || node.exportName) + "|" + typeKey(node.args) + "|" + (node.toEnv || "");
        if (!seen.has(key)) {
          seen.add(key);
          for (const e of resolveCrossTarget(ir, ownerDomain, node)) into.push(e);
        }
      }
      for (const arm of node.arms || []) visit(arm.children, ownerDomain);
      visit(node.children, ownerDomain);
    }
  };
  for (const [domain, bag] of Object.entries(ir.declaredInterfaceBodies || {})) {
    for (const kids of Object.values(bag || {})) visit(kids, domain);
  }
  for (const block of ir.blocks || []) visit(block.children, block.inputs?.[0]?.domain || "");
}

/**
 * @param {object} ir
 * @returns {string[]}
 */
function resolvePlan(ir) {
  const errors = [];
  const bodies = ir.declaredInterfaceBodies || {};
  for (const [domain, bag] of Object.entries(bodies)) {
    for (const [iface, kids] of Object.entries(bag || {})) {
      collectResolveErrors(ir, kids, domain, errors, new Set([domain + "." + iface]));
    }
  }
  collectCrossResolveErrors(ir, errors);
  return errors;
}

module.exports = {
  envOfDomain,
  resolveDirectCall,
  resolveCrossCall,
  resolveCrossTarget,
  resolveEventBind,
  resolvePlan,
  collectResolveErrors,
  collectCrossResolveErrors,
};
