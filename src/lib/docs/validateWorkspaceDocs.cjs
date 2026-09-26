"use strict";

/**
 * T004 / ENV 文档验收：Type 闭环、字段有 Type、若分支出菱形。
 */

const fs = require("node:fs");
const path = require("node:path");
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
const { extractDomainDocs } = require("./extractMethodBodies.cjs");
const { TYPE_REF_RE } = (() => {
  // CJS 侧复用与前端相同的标记规则（内联，避免 .ts require）
  return {
    TYPE_REF_RE:
      /\{\{\s*([A-Za-z_][\w]*)\s*\}\}|«\s*([A-Za-z_][\w]*)\s*»/g,
  };
})();

function collectTypeNames(text) {
  const names = new Set();
  const re = new RegExp(TYPE_REF_RE.source, "g");
  let m;
  const src = String(text || "");
  while ((m = re.exec(src))) names.add(m[1] || m[2]);
  return names;
}

/**
 * @param {string} docsDir
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
function validateWorkspaceDocs(docsDir) {
  const errors = [];
  const warnings = [];
  const { environments } = loadWorkspaceDocs(docsDir);

  for (const env of environments) {
    if (env.error) {
      errors.push(`${env.name}: ${env.error}`);
      continue;
    }
    const typeNames = new Set(Object.keys(env.types || {}));
    if (!typeNames.size) {
      warnings.push(`${env.name}: 缺少 types.md 或无类型条目`);
    }

    const envPath = path.join(docsDir, env.file);
    const raw = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
    const used = collectTypeNames(raw);
    for (const name of used) {
      if (!typeNames.has(name)) {
        errors.push(`${env.name}: 引用 {{${name}}} 但 types.md 无定义`);
      }
    }

    const docs = extractDomainDocs(raw);
    for (const d of docs.domains || []) {
      if (!d.fields || !d.fields.length) {
        warnings.push(`${env.name}/${d.name}: 没有字段表`);
      }
      for (const f of d.fields || []) {
        if (!f.typeName) {
          errors.push(`${env.name}/${d.name}: 字段 ${f.name} 缺少 Type`);
        } else if (!typeNames.has(f.typeName)) {
          errors.push(
            `${env.name}/${d.name}: 字段 ${f.name} → {{${f.typeName}}} 未在 types.md`,
          );
        }
      }

      const panelDomain = (env.parts.domains || []).find((x) => x.name === d.name);
      for (const iface of d.interfaces || []) {
        const hasIf = (iface.steps || []).some(
          (s) =>
            s.kind === "pseudo" &&
            /^(?:若|if)\s+/i.test(String(s.text || "")),
        );
        const panelIface = panelDomain?.interfaces?.find(
          (i) => i.sig === iface.sig || i.sig.startsWith(iface.name + "("),
        );
        const mm = panelIface?.mermaidSource || "";
        if (hasIf && !/D\d+\{/.test(mm)) {
          errors.push(
            `${env.name}/${d.name}.${iface.name}: 有「若」分支但 Mermaid 无菱形`,
          );
        }
        // 散文味步骤：含「赋给」「打开到」等
        for (const s of iface.steps || []) {
          if (s.kind !== "pseudo") continue;
          const t = s.text || "";
          if (/赋给|打开到|写入本地|把当前/.test(t)) {
            warnings.push(
              `${env.name}/${d.name}.${iface.name}: 步骤偏散文「${t.slice(0, 40)}」`,
            );
          }
        }
      }
    }

    // 结构子类型（如 Cell/Direction）常只出现在其它 Type 的字段表里，不算错误
  }

  return { ok: errors.length === 0, errors, warnings };
}

module.exports = {
  validateWorkspaceDocs,
  collectTypeNames,
};
