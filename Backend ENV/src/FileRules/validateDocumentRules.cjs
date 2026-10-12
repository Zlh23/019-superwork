"use strict";

/**
 * Environment 文档验收：Type 闭环、字段有 Type、若分支出菱形。
 */

const fs = require("node:fs");
const { readCompilationFile, withCompilationFiles } = require("../shared/compilationFiles.cjs");
const path = require("node:path");
const { stripPendingFragments } = require("../ProjectDocuments/structureMeta.cjs");
const { projectDesignReading } = require("../ProjectDocuments/loadWorkspaceDocs.cjs");
const { extractPseudoBody } = require("../ProjectDocuments/loadProjectSource.cjs");
const { extractDomainDocs } = require("../ProjectDocuments/extractInterfaceBodies.cjs");
const {
  buildSourceOwnershipIndex,
  canonicalPath: canonicalSourcePath,
  environmentName: sourceEnvironmentName,
} = require("./sourceOwnership.cjs");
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

function skillExists(projectDir, skillName) {
  const name = String(skillName || "").trim();
  if (!name) return false;
  const roots = [projectDir, path.dirname(projectDir)];
  const candidates = [
    ...roots.flatMap((root) => [
      path.join(root, "Agent", "skills", name, "SKILL.md"),
      path.join(root, ".cursor", "skills", name, "SKILL.md"),
      path.join(root, "skills", name, "SKILL.md"),
    ]),
  ];
  return candidates.some((file) => fs.existsSync(file));
}

/** 从项目入口出发，收集各 Environment 的静态 import/require 可达文件。 */
function reachableRuntimeSources(projectDir) {
  if (path.basename(projectDir) === "Backend ENV" || path.basename(projectDir) === "UI ENV") {
    projectDir = path.dirname(projectDir);
  }
  const srcRoot = path.join(projectDir, "UI ENV", "src");
  const backendRoot = path.join(projectDir, "Backend ENV", "src");
  const reachable = new Set();
  const queue = [];

  function walkApp(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkApp(full);
      else if (/\.(?:[cm]?[jt]sx?)$/.test(entry.name)) queue.push(full);
    }
  }
  walkApp(path.join(projectDir, "UI ENV", "app"));
  // Framework entries are declarative adapters; domain implementations live in src.


  const importRes = [
    /from\s*['"]([^'"]+)['"]/g,
    /import\s*['"]([^'"]+)['"]/g,
    /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  while (queue.length) {
    const file = queue.pop();
    const rel = path.relative(projectDir, file).replace(/\\/g, "/");
    if (reachable.has(rel)) continue;
    if (!/^(?:Backend ENV\/src|UI ENV\/src|UI ENV\/app)\//.test(rel) || !fs.existsSync(file)) continue;
    reachable.add(rel);
    let text = "";
    try {
      text = readCompilationFile(file, "utf8");
    } catch {
      continue;
    }
    const specs = new Set();
    for (const importRe of importRes) {
      for (const match of text.matchAll(importRe)) {
        if (match[1]) specs.add(match[1]);
      }
    }
    for (const spec of specs) {
      if (!spec || spec.startsWith("http") || spec.startsWith("node:")) continue;
      let resolved = "";
      if (spec.startsWith("@/")) {
        resolved = path.join(srcRoot, spec.slice(2));
      } else if (spec.startsWith("@backend/")) {
        resolved = path.join(backendRoot, spec.slice("@backend/".length));
      } else if (spec.startsWith("./") || spec.startsWith("../")) {
        resolved = path.resolve(path.dirname(file), spec);
      } else {
        continue;
      }
      const candidates = [
        resolved,
        `${resolved}.ts`,
        `${resolved}.tsx`,
        `${resolved}.js`,
        `${resolved}.jsx`,
        `${resolved}.cjs`,
        `${resolved}.mjs`,
        path.join(resolved, "index.ts"),
        path.join(resolved, "index.tsx"),
        path.join(resolved, "index.js"),
        path.join(resolved, "index.cjs"),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          queue.push(candidate);
          break;
        }
      }
    }
  }
  return reachable;
}

function claimedUiComponentFiles(environments) {
  const files = new Set();
  for (const env of environments) {
    for (const domain of env.parts?.domains || []) {
      for (const document of domain.documents || []) {
        for (const pattern of document.implementationFiles || []) {
          if (/^UI ENV\/src\/[A-Za-z_][A-Za-z0-9_]*\/(?:components\/)?[^*/]+\.tsx$/.test(pattern)) files.add(pattern);
        }
      }
      const overview = String(domain.implMarkdown || "");
      for (const match of overview.matchAll(/`?(UI ENV\/src\/[A-Za-z_][A-Za-z0-9_]*\/(?:components\/)?[A-Za-z0-9_.-]+\.tsx)`?/g)) {
        files.add(match[1]);
      }
    }
  }
  return [...files].sort();
}

function interfaceNameFromSignature(signature) {
  return String(signature || "").trim().match(/^([A-Za-z_][\w]*)\s*\(/)?.[1] || "";
}

/** 收集真正位于 Stage 可达树中的公开 Interface；全局孤立 root 不算覆盖。 */
function collectStageInterfaceCoverage(blocks) {
  const covered = new Set();
  function visit(nodes) {
    for (const node of nodes || []) {
      if (node?.kind === "call" && node.module && node.interface) {
        covered.add(`${node.module}.${node.interface}`);
      }
      visit(node?.children);
      for (const arm of node?.arms || []) visit(arm.children);
    }
  }
  for (const block of blocks || []) visit(block.children);
  return covered;
}

function validateStageInterfaceCoverage(environments, blocks) {
  const covered = collectStageInterfaceCoverage(blocks);
  const warnings = [];
  for (const environment of environments || []) {
    for (const domain of environment.parts?.domains || []) {
      for (const iface of domain.interfaces || []) {
        const name = interfaceNameFromSignature(iface.sig);
        if (name && !covered.has(`${domain.name}.${name}`)) {
          warnings.push(`Stage 未覆盖 Interface：${environment.name}/${domain.name}.${iface.sig}`);
        }
      }
    }
  }
  return warnings;
}

function validateGlobalDomainNames(environments) {
  const owners = new Map();
  const errors = [];
  for (const environment of environments || []) {
    for (const domain of environment.parts?.domains || []) {
      const previous = owners.get(domain.name);
      if (previous) {
        errors.push(`Domain 名称必须在 Project 内全局唯一：「${domain.name}」同时属于 ${previous} 与 ${environment.name}`);
      } else {
        owners.set(domain.name, environment.name);
      }
    }
  }
  return errors;
}

/**
 * @param {string} docsDir
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
function validateDocumentRules(docsDir, compiled) {
  return withCompilationFiles(() => validateDocumentRulesFromFiles(docsDir, compiled));
}

/** Build the source-ownership contract used by Workspace without exposing FileRules internals. */
function prepareSourceOwnership(projectDir, environments, options = {}) {
  return buildSourceOwnershipIndex(projectDir, environments, options);
}

function validateDocumentRulesFromFiles(docsDir, compiled) {
  const errors = [];
  const warnings = [];
  const { environments } = compiled.workspace;
  errors.push(...validateGlobalDomainNames(environments));
  const projectDir = path.dirname(fs.realpathSync(path.resolve(docsDir)));
  const ownership = compiled.ownership || buildSourceOwnershipIndex(projectDir, environments, { enforceDomainLayout: true });
  const runtimeSources = ownership.sourceFiles;
  const coveredSources = ownership.coveredCanonicalPaths;
  const reachableSources = reachableRuntimeSources(projectDir);
  const sourceMappingEnabled = environments.some((environment) =>
    (environment.parts?.domains || []).some((domain) =>
      (domain.documents || []).some((document) => document.implementationFiles?.length),
    ),
  );
  errors.push(...ownership.errors);

  for (const env of environments) {
    if (env.error) {
      errors.push(`${env.name}: ${env.error}`);
      continue;
    }
    const typeNames = new Set(Object.keys(env.types || {}));
    const envPath = path.join(docsDir, env.file);
    const raw = fs.existsSync(envPath) ? readCompilationFile(envPath, "utf8") : "";
    const pendingDomains = new Set((env.parts?.domains || []).filter(domain => domain.pending).map(domain => domain.name));
    let pendingDepth = null;
    const typeSource = stripPendingFragments(raw).split("\n").filter(line => {
      const depth = line.length - line.trimStart().length;
      if (!line.trim()) return true;
      if (pendingDepth !== null && depth > pendingDepth) return false;
      pendingDepth = null;
      const domain = line.trim().match(/^domain\s+(\w+)$/);
      if (domain && pendingDomains.has(domain[1])) pendingDepth = depth;
      return true;
    }).join("\n");
    const used = env.pending ? new Set() : collectTypeNames(typeSource);
    if (!typeNames.size && used.size) {
      warnings.push(`${env.name}: 使用了 Type，但缺少 types.md 或无类型条目`);
    }
    for (const name of used) {
      if (!typeNames.has(name)) {
        errors.push(`${env.name}: 引用 {{${name}}} 但 types.md 无定义`);
      }
    }

    // Count explicit document references and declared field dependencies, never declaration headings.
    const referenced=new Set();
    const scan=(file)=>{
      const rawContent=readCompilationFile(file,"utf8");
      if(/^\s*<!--\s*pending\s*-->/i.test(rawContent))return;
      const content=stripPendingFragments(rawContent);
      const pieces=path.basename(file)==="types.md" ? content.split(/^##\s+([A-Za-z_]\w*)\s*$/m) : ["", "", content];
      for(const name of typeNames)if(new RegExp("\\b"+name+"\\b").test(pieces[0]))referenced.add(name);
      for(let i=2;i<pieces.length;i+=2){
        const own=pieces[i-1];const body=pieces[i];
        for(const name of typeNames)if(name!==own && new RegExp("\\b"+name+"\\b").test(body))referenced.add(name);
        for(const line of body.split("\n"))if(/^\s*\|/.test(line)) {
          const cells=line.replace(/\\\|/g," ").split("|");
          for(const token of (cells[2] || "").match(/[A-Za-z_]\w*/g) || [])if(token!==own && typeNames.has(token))referenced.add(token);
        }
      }
    };
    const walk=(dir)=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())walk(file);else if(entry.name.endsWith(".md"))scan(file);}};
    walk(path.dirname(envPath));
    for(const entry of fs.readdirSync(docsDir,{withFileTypes:true}))if(entry.isFile() && /^__.*\.md$/.test(entry.name) && !/Progress|Problem|handover/i.test(entry.name))scan(path.join(docsDir,entry.name));
    if(!env.pending)for(const name of typeNames)if(!referenced.has(name))errors.push(`${env.name}: Type {{${name}}} 未被任何文档引用`);
    const knownNames=new Set(environments.flatMap(item=>Object.keys(item.types || {})));
    walk(path.dirname(envPath));
    const unknown=new Set();
    const checkRefs=(dir)=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())checkRefs(file);else if(entry.name.endsWith(".md")){const content=readCompilationFile(file,"utf8");if(/^\s*<!--\s*pending\s*-->/i.test(content))continue;for(const name of collectTypeNames(stripPendingFragments(content)))if(!knownNames.has(name) && !["Type","TypeName","Question","Answer"].includes(name))unknown.add(name);}}};
    checkRefs(path.dirname(envPath));
    for(const name of unknown)errors.push(`${env.name}: 文档引用 {{${name}}}，项目没有对应类型定义`);

    const docs = extractDomainDocs(raw);
    for (const d of docs.domains || []) {
      if (env.pending || pendingDomains.has(d.name)) continue;
      // 字段表可选：Agent 类 Domain 可以无字段，不告警。
      for (const f of d.fields || []) {
        if (!f.typeName) {
          errors.push(`${env.name}/${d.name}: 字段 ${f.name} 缺少 Type`);
        } else if (!typeNames.has(f.typeName)) {
          errors.push(
            `${env.name}/${d.name}: 字段 ${f.name} → {{${f.typeName}}} 未在 types.md`,
          );
        }
      }

      for (const iface of d.interfaces || []) {
        if (sourceMappingEnabled && (iface.steps || []).length) {
          errors.push(`${env.name}/${d.name}.${iface.name}: Environment 只能声明 Interface，不能包含实现体`);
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

    for (const domain of env.parts?.domains || []) {
      if (env.pending || domain.pending) continue;
      if (!String(domain.implMarkdown || "").trim()) {
        errors.push(`${env.name}/${domain.name}: 缺少独立 Domain 主文件`);
        continue;
      }
      if (/```(?:controlled-flow|pseudo(?:code)?)\b/i.test(String(domain.implMarkdown || ""))) {
        errors.push(`${env.name}/${domain.name}: Domain 主文件只能描述整体，不能包含 Interface 体或伪代码`);
      }
      const publicSigs = new Set((domain.interfaces || []).map((iface) => iface.sig));
      const owners = new Map();
      for (const document of domain.documents || []) {
        if (document.pending) {
          for (const claim of document.implementedInterfaces || []) {
            if (owners.has(claim)) errors.push(`${env.name}/${domain.name}: Pending 不能重复认领 Interface「${claim}」`);
            else owners.set(claim, document.id);
          }
          continue;
        }
        const designMarkdown = String(document.markdown || "");
        if (!/^#\s+\S.+$/m.test(designMarkdown)) {
          errors.push(`${env.name}/${domain.name}/${document.id}: 内部设计缺少一级标题`);
        }
        if (!projectDesignReading(designMarkdown).intro.replace(/<!--[\s\S]*?-->/g, "").trim()) {
          errors.push(`${env.name}/${domain.name}/${document.id}: 内部设计缺少无标题的开头简述`);
        }
        if (
          sourceMappingEnabled &&
          (document.implementedInterfaces || []).length > 0 &&
          !(document.implementationFiles || []).length &&
          !(document.implementationSkills || []).length
        ) {
          errors.push(`${env.name}/${domain.name}/${document.id}: 内部设计缺少「实现文件」或「实现 Skill」`);
        }
        if ((document.implementedInterfaces || []).length) {
          const pseudo = extractPseudoBody(designMarkdown);
          if (!pseudo) {
            errors.push(`${env.name}/${domain.name}/${document.id}: 实现 Interface 的内部设计缺少「## 伪代码」代码块`);
          } else {
            const parsed = extractDomainDocs(
              "```controlled-flow\n" +
              `declare environment ${env.name}\n  domain ${domain.name}\n` +
              pseudo.split("\n").map((line) => `    ${line}`).join("\n") +
              "\n```",
            );
            const bodies = new Set(
              (parsed.domains?.[0]?.interfaces || []).map((iface) => iface.sig),
            );
            for (const claim of document.implementedInterfaces || []) {
              if (!bodies.has(claim)) {
                errors.push(`${env.name}/${domain.name}/${document.id}: 伪代码缺少 Interface 体「${claim}」`);
              }
            }
            for (const body of bodies) {
              if (!(document.implementedInterfaces || []).includes(body)) {
                errors.push(`${env.name}/${domain.name}/${document.id}: 伪代码实现了未认领 Interface「${body}」`);
              }
            }
          }
        }
        for (const skill of document.implementationSkills || []) {
          if (!skillExists(projectDir, skill)) {
            errors.push(
              `${env.name}/${domain.name}/${document.id}: 实现 Skill 不存在：${skill}（期望 Agent/skills/${skill}/SKILL.md）`,
            );
          }
        }
        for (const claim of document.implementedInterfaces || []) {
          if (!publicSigs.has(claim)) {
            errors.push(`${env.name}/${domain.name}/${document.id}: 对应了不存在的 Interface「${claim}」`);
            continue;
          }
          if (owners.has(claim)) {
            errors.push(`${env.name}/${domain.name}: Interface「${claim}」被 ${owners.get(claim)} 与 ${document.id} 重复实现`);
          } else {
            owners.set(claim, document.id);
          }
        }
      }
      for (const sig of publicSigs) {
        if (!owners.has(sig)) errors.push(`${env.name}/${domain.name}: Interface「${sig}」没有对应的实现设计`);
      }

      if (sourceMappingEnabled) {
        for (const iface of domain.interfaces || []) {
          const ownerId = owners.get(iface.sig);
          if (!ownerId) continue;
          const owner = (domain.documents || []).find((document) => document.id === ownerId);
          // Skill 实现没有仓内源码文件，不套用逐行文件归属。
          if (!owner || !(owner.implementationFiles || []).length) continue;
          const files = owner.resolvedImplementationFiles || owner.implementationFiles || [];
          const counts = new Map();
          for (const file of files) {
            const name = path.basename(String(file || ""));
            counts.set(name, (counts.get(name) || 0) + 1);
          }
          for (const [name, count] of counts) {
            if (count > 1) {
              errors.push(`${env.name}/${domain.name}/${owner.id}: 文件名「${name}」不唯一，逐行伪代码无法消歧`);
            }
          }
          for (const [index, step] of (iface.steps || []).entries()) {
            const sourceFile = String(step.sourceFile || "").trim();
            if (!sourceFile) {
              errors.push(`${env.name}/${domain.name}.${iface.sig}: 第 ${index + 1} 行缺少实现文件名`);
            } else if (!counts.has(sourceFile)) {
              errors.push(`${env.name}/${domain.name}.${iface.sig}: 第 ${index + 1} 行引用未认领文件「${sourceFile}」`);
            }
          }
        }
      }
    }

    // 结构子类型（如 Cell/Direction）常只出现在其它 Type 的字段表里，不算错误
  }

  if (sourceMappingEnabled) {
    for (const file of runtimeSources) {
      if (!coveredSources.has(canonicalSourcePath(projectDir, file))) {
        errors.push(`源码缺少内部设计归属：${file}`);
      }
    }
    for (const file of claimedUiComponentFiles(environments)) {
      if (!runtimeSources.includes(file)) {
        errors.push(`UI 组件实现文件不存在：${file}`);
        continue;
      }
      if (!reachableSources.has(file)) {
        errors.push(`UI 组件不可达（未被 UI ENV/app 入口引用）：${file}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

module.exports = {
  validateDocumentRules,
  prepareSourceOwnership,
  collectTypeNames,
  skillExists,
  reachableRuntimeSources,
  claimedUiComponentFiles,
  sourceEnvironmentName,
  interfaceNameFromSignature,
  collectStageInterfaceCoverage,
  validateStageInterfaceCoverage,
  validateGlobalDomainNames,
};
