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
  const port = String(cross.portName || cross.exportName || "").trim();
  const type = typeKey(cross.args);
  if (!port || !type) return null;

  const fromEnv = envOfDomain(ir, fromDomain);
  const links = ir.links || [];
  const binds = ir.binds || [];

  let toEnv = String(cross.toEnv || "").replace(/^"|"$/g, "").trim();

  if (!toEnv && fromEnv) {
    const link = links.find(
      (l) => l.name === port && (l.a === fromEnv || l.b === fromEnv),
    );
    if (link) {
      toEnv = link.a === fromEnv ? link.b : link.a;
    }
  }
  if (!toEnv && fromEnv) {
    const bind = binds.find(
      (b) =>
        b.aPort === port &&
        (b.aEnv === fromEnv || b.bEnv === fromEnv),
    );
    if (bind) {
      toEnv = bind.aEnv === fromEnv ? bind.bEnv : bind.aEnv;
    }
  }
  // 显式 => ENV 已在 toEnv；否则用对端凡声明了该 port 的 Environment
  if (!toEnv) {
    for (const e of ir.envs || []) {
      if (e.name === fromEnv) continue;
      if ((e.ports || []).includes(port) || (e.portFaces && e.portFaces[port])) {
        toEnv = e.name;
        break;
      }
    }
  }
  if (!toEnv) return null;
  if (toEnv === fromEnv) return null;

  const env = envRecord(ir, toEnv);
  const face = env && env.portFaces ? env.portFaces[port] : "";
  if (!face) return null;

  const event = port + ".In." + type;
  const bind =
    ((ir.declaredEventBind || {})[face] || {})[event] ||
    ((ir.declaredEventBind || {})[face] || {})[type];
  if (!bind) return null;

  return {
    domain: face,
    interface: String(bind).replace(/\(\)\s*$/, "").trim(),
    envName: toEnv,
    event,
  };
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
  return errors;
}

module.exports = {
  envOfDomain,
  resolveDirectCall,
  resolveCrossCall,
  resolveEventBind,
  resolvePlan,
  collectResolveErrors,
};
