import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { validateWorkspaceDocs } = require("../../../src/Workspace/validateWorkspaceDocs.cjs");

test("Stage 覆盖检测逐条 warning，但不伪造流程", () => {
  const { validateStageInterfaceCoverage } = require("../../../src/FileRules/validateDocumentRules.cjs");
  const environments = [{
    name: "UI ENV",
    parts: { domains: [{
      name: "Layout",
      interfaces: [{ sig: "startWorkspace()" }, { sig: "renderDocs()" }],
    }] },
  }];
  const blocks = [{
    label: "Start",
    children: [{ kind: "call", module: "Layout", interface: "startWorkspace", children: [] }],
  }];
  assert.deepEqual(validateStageInterfaceCoverage(environments, blocks), [
    "Stage 未覆盖 Interface：UI ENV/Layout.renderDocs()",
  ]);
});

test("Domain 名称在同一 Project 的所有 Environment 中全局唯一", () => {
  const { validateGlobalDomainNames } = require("../../../src/FileRules/validateDocumentRules.cjs");
  const domains = (names) => ({ parts: { domains: names.map((name) => ({ name })) } });
  assert.deepEqual(validateGlobalDomainNames([
    { name: "Backend ENV", ...domains(["Compiler", "ProjectDocuments"]) },
    { name: "UI ENV", ...domains(["Layout", "Documents"]) },
  ]), []);
  assert.deepEqual(validateGlobalDomainNames([
    { name: "Backend ENV", ...domains(["Documents"]) },
    { name: "UI ENV", ...domains(["Documents"]) },
  ]), ["Domain 名称必须在 Project 内全局唯一：「Documents」同时属于 Backend ENV 与 UI ENV"]);
});

const workspaceDocsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../_docs",
);
const sampleDocsDir = path.join(workspaceDocsDir, "test");

test("仓内独立样例文档 validateWorkspaceDocs：无硬错误", () => {
  const r = validateWorkspaceDocs(sampleDocsDir);
  assert.equal(r.ok, true, r.errors.join("\n"));
  assert.ok(Array.isArray(r.warnings));
});

test("工作台 docs：计划认领保留 pending 缺文件诊断，未编排 Interface 诚实告警", () => {
  const result = validateWorkspaceDocs(workspaceDocsDir);
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 14);
  assert.ok(result.errors.every(error => error.includes("实现文件不存在：")), result.errors.join("\n"));
  assert.ok(result.warnings.length > 0);
  assert.ok(result.warnings.every((warning) => warning.startsWith("Stage 未覆盖 Interface：")));
  assert.ok(result.warnings.includes("Stage 未覆盖 Interface：UI ENV/Context.showCatalog()"));
  assert.ok(!result.warnings.includes("Stage 未覆盖 Interface：UI ENV/Layout.renderDocs()"));
});

test("所有自动化测试都位于 Environment/test，不进入 src", () => {
  const projectDir = path.dirname(fs.realpathSync(workspaceDocsDir));
  for (const environment of ["Backend ENV", "UI ENV"]) {
    const sourceRoot = path.join(projectDir, environment, "src");
    const directories = [sourceRoot];
    while (directories.length) {
      const directory = directories.pop();
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) directories.push(file);
        else assert.doesNotMatch(entry.name, /\.(?:test|spec)\./, file);
      }
    }
  }
});

test("工作台每个公开 Interface 都对应一份内部设计文件", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const workspace = loadWorkspaceDocs(workspaceDocsDir);
  for (const env of workspace.environments) {
    for (const domain of env.parts.domains) {
      const claims = domain.documents.flatMap((document) => document.implementedInterfaces);
      assert.deepEqual(
        [...claims].sort(),
        domain.interfaces.map((iface) => iface.sig).sort(),
        `${env.name}/${domain.name}`,
      );
    }
  }
});

test("Domain 主文件只描述；Interface 体来自内部设计", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const workspace = loadWorkspaceDocs(workspaceDocsDir);
  for (const env of workspace.environments) {
    for (const domain of env.parts.domains || []) {
      assert.doesNotMatch(
        String(domain.implMarkdown || ""),
        /```(?:controlled-flow|pseudo(?:code)?)\b/i,
        `${env.name}/${domain.name} 主文件不应包含伪代码`,
      );
      for (const document of domain.documents || []) {
        if (!(document.implementedInterfaces || []).length) continue;
        assert.match(document.markdown, /^##\s+伪代码\s*$/m, document.path);
      }
      for (const iface of domain.interfaces || []) {
        assert.ok((iface.steps || []).length > 0, `${env.name}/${domain.name}.${iface.sig}`);
      }
    }
  }
});

test("工作台内部设计遵守统一文件格式", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const workspace = loadWorkspaceDocs(workspaceDocsDir);
  for (const environment of workspace.environments) {
    for (const domain of environment.parts.domains || []) {
      for (const document of domain.documents || []) {
        assert.match(document.markdown, /^#\s+\S.+$/m, document.path);
        assert.ok(document.reading.intro.trim(), document.path);
        if (document.implementedInterfaces.length > 0) {
          assert.ok(
            document.implementationFiles.length > 0 || document.implementationSkills.length > 0,
            document.path,
          );
        }
        assert.equal("claimedInterfaces" in document, false, document.path);
      }
    }
  }
});

test("前端源码归属投影只包含唯一的真实文件，不暴露 glob", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const workspace = loadWorkspaceDocs(workspaceDocsDir);
  const owners = new Map();
  for (const environment of workspace.environments) {
    for (const domain of environment.parts.domains || []) {
      for (const document of [
        { path: `${domain.name}.md`, resolvedImplementationFiles: domain.resolvedImplementationFiles || [] },
        ...(domain.documents || []),
      ]) {
        for (const file of document.resolvedImplementationFiles || []) {
          assert.doesNotMatch(file, /\*/, `${document.path}: ${file}`);
          const previous = owners.get(file);
          assert.equal(
            previous,
            undefined,
            `${file} 同时出现在 ${previous} 与 ${document.path}`,
          );
          owners.set(file, document.path);
        }
      }
    }
  }
});

test("源码归属携带真实行数并按行数降序稳定排列", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const { prepareWorkspaceModel } = require("../../../src/Workspace/prepareWorkspaceModel.cjs");
  const { parseFlow } = require("../../../src/Compiler/flow/internal/parse.cjs");
  const { loadProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
  const workspace = loadWorkspaceDocs(workspaceDocsDir);
  // 归属事实只有经生产 preparation 流程填充后才代表磁盘归属；空循环不得冒充通过。
  prepareWorkspaceModel(workspaceDocsDir, workspace, parseFlow(loadProjectSource(workspaceDocsDir)));
  let ownersWithStats = 0;
  for (const environment of workspace.environments) {
    for (const domain of environment.parts.domains || []) {
      for (const owner of [domain, ...(domain.documents || [])]) {
        const files = owner.resolvedImplementationFiles || [];
        if (files.length) ownersWithStats += 1;
        const stats = owner.resolvedImplementationFileStats || [];
        assert.deepEqual(stats.map((entry) => entry.path), files);
        for (let index = 0; index < stats.length; index += 1) {
          const entry = stats[index];
          const raw = fs.readFileSync(path.join(path.dirname(fs.realpathSync(workspaceDocsDir)), entry.path), "utf8");
          const normalized = raw.replace(/\r\n?/g, "\n");
          const expected = normalized.length
            ? normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0)
            : 0;
          assert.equal(entry.lineCount, expected, entry.path);
          if (index > 0) {
            const previous = stats[index - 1];
            assert.ok(
              previous.lineCount > entry.lineCount ||
                (previous.lineCount === entry.lineCount && previous.path.localeCompare(entry.path) <= 0),
              `${previous.path} 应排在 ${entry.path} 前`,
            );
          }
        }
      }
    }
  }
  assert.ok(ownersWithStats > 0, "准备后应存在带真实行数归属的 owner，空循环不得通过");
});

test("Domain 主文件不持有源码，公共入口归内部设计", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const { prepareWorkspaceModel } = require("../../../src/Workspace/prepareWorkspaceModel.cjs");
  const { parseFlow } = require("../../../src/Compiler/flow/internal/parse.cjs");
  const { loadProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
  const workspace = loadWorkspaceDocs(workspaceDocsDir);
  const ir = parseFlow(loadProjectSource(workspaceDocsDir));
  prepareWorkspaceModel(workspaceDocsDir, workspace, ir);
  const compiler = workspace.environments
    .find((environment) => environment.name === "Backend ENV")
    ?.parts.domains.find((domain) => domain.name === "Compiler");
  const diagram = workspace.environments
    .find((environment) => environment.name === "UI ENV")
    ?.parts.domains.find((domain) => domain.name === "Diagram");
  assert.deepEqual(compiler?.resolvedImplementationFiles, []);
  assert.ok(compiler?.documents.some(doc => doc.resolvedImplementationFiles.includes("Backend ENV/src/Compiler/flow.cjs")));
  assert.deepEqual(diagram?.resolvedImplementationFiles, []);
  assert.ok(diagram?.documents.some(doc => doc.resolvedImplementationFiles.includes("UI ENV/src/shared/palette.ts")));
});

test("HTTP 项目入口属于 Gateway，业务编译仍归 Compiler", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const docs = fs.realpathSync(workspaceDocsDir);
  const projectDir = path.dirname(docs);
  const workspace = loadWorkspaceDocs(docs);
  const ownership = buildSourceOwnershipIndex(projectDir, workspace.environments);
  const ownerOf = (file) => {
    const canonical = fs.realpathSync(path.join(projectDir, file));
    return (ownership.claimsByCanonicalPath.get(canonical) || []).map((claim) => claim.owner);
  };
  assert.deepEqual(ownerOf("Backend ENV/src/Gateway/projectRoute.ts"), [
    "Backend ENV/Gateway/app-bridge.md",
  ]);
  assert.deepEqual(ownerOf("UI ENV/src/Layout/framework/page.tsx"), [
    "UI ENV/Layout/framework-entry.md",
  ]);
  assert.deepEqual(ownerOf("Backend ENV/src/Workspace/compileProject.ts"), [
    "Backend ENV/Workspace/project-workflows.md",
  ]);
  assert.deepEqual(ownerOf("Backend ENV/src/Workspace/projectPath.ts"), [
    "Backend ENV/Workspace/project-workflows.md",
  ]);
});

test("实现 Skill 必须落在 Agent/skills/<name>/SKILL.md", () => {
  const { skillExists } = require("../../../src/FileRules/validateDocumentRules.cjs");
  const projectDir = path.dirname(fs.realpathSync(workspaceDocsDir));
  assert.equal(skillExists(projectDir, "document-first-change"), true);
  assert.equal(skillExists(projectDir, "missing-skill-xyz"), false);
});

test("Domain 主文件与内部设计认领同一路径时必须报错", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = path.dirname(fs.realpathSync(workspaceDocsDir));
  const environments = [{
    name: "Backend ENV",
    parts: { domains: [{
      name: "Compiler",
      implementationFiles: ["Backend ENV/src/Compiler/flow.cjs"],
      documents: [{
        id: "compile-pipeline.md",
        implementationFiles: ["Backend ENV/src/Compiler/flow.cjs"],
      }],
    }] },
  }];
  const ownership = buildSourceOwnershipIndex(projectDir, environments);
  assert.deepEqual(ownership.errors, [
    "Domain 主文件不得认领源码：Backend ENV/Compiler/Compiler.md；请移入内部设计",
  ]);
  assert.deepEqual(environments[0].parts.domains[0].resolvedImplementationFiles, []);
});

test("同一 owner 的精确路径与 glob 重叠也必须报错", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = path.dirname(fs.realpathSync(workspaceDocsDir));
  const environments = [{
    name: "UI ENV",
    parts: { domains: [{
      name: "Diagram",
      implementationFiles: [],
      documents: [{
        id: "viewport.md",
        implementationFiles: [
          "UI ENV/src/shared/palette.ts",
          "UI ENV/src/shared/*.ts",
        ],
      }],
    }] },
  }];
  const ownership = buildSourceOwnershipIndex(projectDir, environments);
  assert.ok(
    ownership.errors.some((error) =>
      error.includes("源码重复认领：UI ENV/src/shared/palette.ts") &&
      error.includes("viewport.md（UI ENV/src/shared/palette.ts）") &&
      error.includes("viewport.md（UI ENV/src/shared/*.ts）"),
    ),
    ownership.errors.join("\n"),
  );
});

test("Environment 源码只能由同名 Environment 的内部设计认领", () => {
  const { sourceEnvironmentName } = require("../../../src/FileRules/validateDocumentRules.cjs");
  assert.equal(sourceEnvironmentName("Backend ENV/src/PresentStore/store.ts"), "Backend ENV");
  assert.equal(sourceEnvironmentName("UI ENV/src/Present/components/PresentWorkspace.tsx"), "UI ENV");
  assert.equal(sourceEnvironmentName("src/app/page.tsx"), "");
});

test("根 src 源码必须作为无 Environment 归属硬错误", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = fs.mkdtempSync(path.join(process.cwd(), ".ownership-root-src-"));
  try {
    fs.mkdirSync(path.join(projectDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(projectDir, "src", "orphan.ts"), "export const orphan = true;\n");
    const ownership = buildSourceOwnershipIndex(projectDir, []);
    assert.ok(
      ownership.errors.includes("源码缺少 Environment 归属：src/orphan.ts；必须迁入 <Environment>/src/"),
      ownership.errors.join("\n"),
    );
  } finally {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }
});

test("内部设计不得认领其他 Environment 的源码", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = fs.mkdtempSync(path.join(process.cwd(), ".ownership-cross-env-"));
  try {
    const source = "UI ENV/src/shared.ts";
    fs.mkdirSync(path.dirname(path.join(projectDir, source)), { recursive: true });
    fs.writeFileSync(path.join(projectDir, source), "export const shared = true;\n");
    const environments = [{
      name: "Backend ENV",
      parts: { domains: [{
        name: "Compiler",
        implementationFiles: [],
        documents: [{ id: "wrong.md", implementationFiles: [source] }],
      }] },
    }];
    const ownership = buildSourceOwnershipIndex(projectDir, environments);
    assert.ok(
      ownership.errors.some((error) => error.includes("源码跨 Environment 认领：UI ENV/src/shared.ts 属于 UI ENV")),
      ownership.errors.join("\n"),
    );
  } finally {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }
});

test("内部设计只能认领自己的 Domain 目录", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = fs.mkdtempSync(path.join(process.cwd(), ".ownership-cross-domain-"));
  try {
    const source = "Backend ENV/src/Workspace/foreign.ts";
    fs.mkdirSync(path.dirname(path.join(projectDir, source)), { recursive: true });
    fs.writeFileSync(path.join(projectDir, source), "export const foreign = true;\n");
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler",
      implementationFiles: [],
      documents: [{ id: "wrong.md", implementationFiles: [source] }],
    }] } }];
    const ownership = buildSourceOwnershipIndex(projectDir, environments);
    assert.ok(
      ownership.errors.includes("源码跨 Domain 认领：Backend ENV/src/Workspace/foreign.ts 属于 Workspace，不能由 Backend ENV/Compiler/wrong.md 认领"),
      ownership.errors.join("\n"),
    );
  } finally {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }
});

test("内部设计也不得认领 src 根部源码", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = fs.mkdtempSync(path.join(process.cwd(), ".ownership-public-source-"));
  try {
    const source = "Backend ENV/src/public.ts";
    fs.mkdirSync(path.dirname(path.join(projectDir, source)), { recursive: true });
    fs.writeFileSync(path.join(projectDir, source), "export const publicEntry = true;\n");
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler",
      implementationFiles: [],
      documents: [{ id: "wrong.md", implementationFiles: [source] }],
    }] } }];
    const ownership = buildSourceOwnershipIndex(projectDir, environments);
    assert.ok(ownership.errors.some(error => error.includes("源码不得位于 src 根部")));
  } finally {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }
});

test("源码首级目录必须是已声明 Domain", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = fs.mkdtempSync(path.join(process.cwd(), ".ownership-unknown-domain-"));
  try {
    const source = "Backend ENV/src/helpers/orphan.ts";
    fs.mkdirSync(path.dirname(path.join(projectDir, source)), { recursive: true });
    fs.writeFileSync(path.join(projectDir, source), "export const orphan = true;\n");
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler", implementationFiles: [], documents: [],
    }] } }];
    const ownership = buildSourceOwnershipIndex(projectDir, environments, { enforceDomainLayout: true });
    assert.ok(
      ownership.errors.includes("源码不属于已声明 Domain：Backend ENV/src/helpers/orphan.ts（首级目录 helpers）"),
      ownership.errors.join("\n"),
    );
  } finally {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }
});

test("Context、Documents、Diagram、Annotations 与 ProjectInspector 从 app 入口可达；Review 与 Present 已退役", () => {
  const { reachableRuntimeSources } = require("../../../src/FileRules/validateDocumentRules.cjs");
  const projectDir = path.dirname(fs.realpathSync(workspaceDocsDir));
  const reachable = reachableRuntimeSources(projectDir);
  for (const source of [
    "Context/useContextController.ts",
    "Context/useContextFocus.ts",
    "Documents/components/EnvironmentPanel.tsx",
    "Diagram/StageMapPanel.tsx",
    "Diagram/ControlFlowPanel.tsx",
    "Annotations/components/AnnotationWorkspace.tsx",
    "ProjectInspector/components/InspectionSurface.tsx",
  ]) assert.equal(reachable.has(`UI ENV/src/${source}`), true, source);
  assert.equal([...reachable].some(source => source.startsWith("UI ENV/src/Review/")), false);
  assert.equal([...reachable].some(source => source.startsWith("UI ENV/src/Present/")), false);
  assert.equal(reachable.has("UI ENV/src/Layout/components/FlowWorkbench.tsx"), true);
});

test("无内部设计时 Domain 主文件仍不能持有源码", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const projectDir = fs.mkdtempSync(path.join(process.cwd(), ".ownership-main-"));
  try {
    for (const source of ["Backend ENV/src/public.ts", "Backend ENV/src/Compiler/private.ts", "UI ENV/app/page.tsx"]) {
      fs.mkdirSync(path.dirname(path.join(projectDir, source)), { recursive: true });
      fs.writeFileSync(path.join(projectDir, source), "export {};\n");
      const name = source.startsWith("UI") ? "UI ENV" : "Backend ENV";
      const domain = { name: name === "UI ENV" ? "Layout" : "Compiler", implementationFiles: [source], documents: [] };
      const ownership = buildSourceOwnershipIndex(projectDir, [{name, parts:{domains:[domain]}}]);
      assert.ok(ownership.errors.some(error => error.includes("Domain 主文件不得认领源码")));
      assert.equal(ownership.coveredCanonicalPaths.size, 0);
      assert.deepEqual(domain.resolvedImplementationFileStats, []);
    }
  } finally { fs.rmSync(projectDir, { recursive: true, force: true }); }
});

test("shared 可以由内部设计唯一认领，不能重复认领或逃逸到其他 Domain", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const root = fs.mkdtempSync(path.join(process.cwd(), ".shared-ownership-"));
  try {
    const source = "Backend ENV/src/shared/value.ts";
    fs.mkdirSync(path.dirname(path.join(root, source)), {recursive:true});
    fs.writeFileSync(path.join(root,source), "export const value = 1;\n");
    const a = {name:"A", documents:[{id:"value.md", implementationFiles:[source]}]};
    const b = {name:"B", documents:[]};
    const envs = [{name:"Backend ENV",parts:{domains:[a,b]}}];
    assert.deepEqual(buildSourceOwnershipIndex(root,envs,{enforceDomainLayout:true}).errors,[]);
    b.documents.push({id:"duplicate.md",implementationFiles:[source]});
    assert.ok(buildSourceOwnershipIndex(root,envs,{enforceDomainLayout:true}).errors.some(e=>e.includes("源码重复认领")));
    b.documents=[];
    const foreign="Backend ENV/src/B/private.ts";
    fs.mkdirSync(path.dirname(path.join(root,foreign)),{recursive:true});
    fs.writeFileSync(path.join(root,foreign),"export {};\n");
    a.documents[0].implementationFiles=[foreign];
    assert.ok(buildSourceOwnershipIndex(root,envs,{enforceDomainLayout:true}).errors.some(e=>e.includes("源码跨 Domain")));
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});

test("src 不允许未知空目录，框架清单不允许函数实现", () => {
  const { buildSourceOwnershipIndex } = require("../../../src/FileRules/sourceOwnership.cjs");
  const root=fs.mkdtempSync(path.join(process.cwd(),".domain-dir-"));
  try {
    fs.mkdirSync(path.join(root,"UI ENV/src/misc"),{recursive:true});
    fs.mkdirSync(path.join(root,"UI ENV/app"),{recursive:true});
    const file=path.join(root,"UI ENV/app/page.tsx");
    fs.writeFileSync(file,'export { default } from "@/Layout/framework/page";\n');
    const envs=[{name:"UI ENV",parts:{domains:[{name:"Layout",documents:[]}]}}];
    const options={enforceDomainLayout:true};
    assert.ok(buildSourceOwnershipIndex(root,envs,options).errors.some(e=>e.includes("src 一级目录必须")));
    fs.rmSync(path.join(root,"UI ENV/src/misc"),{recursive:true});
    assert.deepEqual(buildSourceOwnershipIndex(root,envs,options).errors,[]);
    fs.writeFileSync(file,'export default function Page(){ return null; }\n');
    assert.ok(buildSourceOwnershipIndex(root,envs,options).errors.some(e=>e.includes("框架入口必须是薄转发清单")));
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});

test("文档说明与 Interface 展开使用同一后端分组契约", () => {
  const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");
  const { loadProjectSource } = require("../../../src/ProjectDocuments/loadProjectSource.cjs");
  const Flow = require("../../../src/Compiler/flow.cjs");
  const docs=loadWorkspaceDocs(workspaceDocsDir);
  const ir=Flow.parseFlow(loadProjectSource(workspaceDocsDir));
  require("../../../src/Workspace/prepareWorkspaceModel.cjs").prepareWorkspaceModel(workspaceDocsDir,docs,ir);
  const iface=docs.environments.find(e=>e.name==="UI ENV").parts.domains.find(d=>d.name==="Context").interfaces.find(i=>i.sig==="startWorkspace()");
  assert.ok(iface.segmentation.ok);
  const out=Flow.emitGraph(Flow.parseFlow(loadProjectSource(workspaceDocsDir)),new Set(["Start"]),null,new Set(),{envName:"UI ENV",domain:"Context",interface:"startWorkspace",steps:iface.steps});
  assert.ok(out.interfaceExpansion?.segmentation.ok);
  assert.deepEqual(out.interfaceExpansion.segmentation.groups.map(g=>g.stepIndexes),iface.segmentation.groups.map(g=>g.stepIndexes));
  assert.deepEqual(out.interfaceExpansion.segmentation.separators.map(s=>s.stepIndex),iface.segmentation.separators.map(s=>s.stepIndex));
});

// BND-03-FR: FileRules 消费 ProjectDocuments 传入的 documentFacts，而非回读或自解析。
const { readProject } = require("../../../src/ProjectDocuments/readProject.cjs");
const { validateDocumentRules } = require("../../../src/FileRules/validateDocumentRules.cjs");
const cloneModel = (model) => JSON.parse(JSON.stringify(model));

test("FileRules 消费传入的原始 Environment 声明事实", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  const ws = model.documentFacts.environmentDeclarations
    .find((item) => item.environment === "Backend ENV")
    .domains.find((domain) => domain.name === "Workspace");
  ws.fields.push({ name: "probeField", typeName: "", typeRef: "", meaning: "" });
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes("Backend ENV/Workspace: 字段 probeField 缺少 Type"),
    result.errors.join("\n"),
  );
});

test("FileRules 消费 designPseudoInterfaces 事实做认领对账", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  const fact = model.documentFacts.designPseudoInterfaces.find(
    (item) =>
      item.environment === "Backend ENV" &&
      item.domain === "Workspace" &&
      item.documentId === "project-workflows.md",
  );
  fact.signatures = [];
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes(
      "Backend ENV/Workspace/project-workflows.md: 伪代码缺少 Interface 体「listProjects() → {{ProjectCatalog}}」",
    ),
    result.errors.join("\n"),
  );
});

test("伪代码块缺失与缺 Interface 体是两种不同诊断", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  const doc = model.environments
    .find((environment) => environment.name === "Backend ENV")
    .parts.domains.find((domain) => domain.name === "Workspace")
    .documents.find((document) => document.id === "project-workflows.md");
  doc.markdown = doc.markdown.replace(/```pseudo(?:code)?[\s\S]*?```/i, "无围栏");
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes(
      "Backend ENV/Workspace/project-workflows.md: 实现 Interface 的内部设计缺少「## 伪代码」代码块",
    ),
    result.errors.join("\n"),
  );
});

test("内部设计开头简述使用 document.reading.intro", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  const doc = model.environments
    .find((environment) => environment.name === "Backend ENV")
    .parts.domains.find((domain) => domain.name === "Workspace")
    .documents.find((document) => document.id === "project-workflows.md");
  doc.reading.intro = "";
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes(
      "Backend ENV/Workspace/project-workflows.md: 内部设计缺少无标题的开头简述",
    ),
    result.errors.join("\n"),
  );
});

test("UI 合并投影不能替代原始声明：FileRules 只读原始事实", () => {
  // 真实模型中 Workspace 的 UI 投影接口含合并步骤，原始事实步骤为空。
  // sourceMappingEnabled 为真；若 FileRules 误读投影，会因投影步骤报「Environment 只能声明 Interface」。
  const model = cloneModel(readProject(workspaceDocsDir));
  const projectionIface = model.environments
    .find((environment) => environment.name === "Backend ENV")
    .parts.domains.find((domain) => domain.name === "Workspace")
    .interfaces.find((iface) => iface.sig === "listProjects() → {{ProjectCatalog}}");
  const rawIface = model.documentFacts.environmentDeclarations
    .find((item) => item.environment === "Backend ENV")
    .domains.find((domain) => domain.name === "Workspace")
    .interfaces.find((iface) => iface.sig === "listProjects() → {{ProjectCatalog}}");
  assert.ok(projectionIface.steps.length > 0);
  assert.equal(rawIface.steps.length, 0);
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    !result.errors.some((error) => error.includes("Environment 只能声明 Interface")),
    result.errors.join("\n"),
  );
});

// BND-03-FR: 内部模型不完整必须 fail-closed，不得静默跳过必需检查。
test("缺少 documentFacts 数组必须 fail-closed 抛错", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  delete model.documentFacts;
  assert.throws(
    () => validateDocumentRules(workspaceDocsDir, { workspace: model }),
    /内部模型不变量/,
  );
});

test("缺少 environmentDeclarations 数组必须 fail-closed 抛错", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  model.documentFacts.environmentDeclarations = undefined;
  assert.throws(
    () => validateDocumentRules(workspaceDocsDir, { workspace: model }),
    /内部模型不变量/,
  );
});

test("缺少某 Environment 的 environmentDeclarations 记录必须 fail-closed 抛错", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  model.documentFacts.environmentDeclarations = model.documentFacts.environmentDeclarations.filter(
    (item) => item.environment !== "Backend ENV",
  );
  assert.throws(
    () => validateDocumentRules(workspaceDocsDir, { workspace: model }),
    /缺少 Backend ENV 的 environmentDeclarations 记录/,
  );
});

test("缺少已认领内部设计的 designPseudoInterfaces 记录必须 fail-closed 抛错", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  model.documentFacts.designPseudoInterfaces = model.documentFacts.designPseudoInterfaces.filter(
    (item) =>
      !(item.environment === "Backend ENV" && item.domain === "Workspace" && item.documentId === "project-workflows.md"),
  );
  assert.throws(
    () => validateDocumentRules(workspaceDocsDir, { workspace: model }),
    /缺少 Backend ENV\/Workspace\/project-workflows\.md 的 designPseudoInterfaces 记录/,
  );
});

test("已存在记录的 signatures 为空数组仍合法，不抛错并保留缺 Interface 体诊断", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  model.documentFacts.designPseudoInterfaces.find(
    (item) => item.environment === "Backend ENV" && item.domain === "Workspace" && item.documentId === "project-workflows.md",
  ).signatures = [];
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes(
      "Backend ENV/Workspace/project-workflows.md: 伪代码缺少 Interface 体「listProjects() → {{ProjectCatalog}}」",
    ),
    result.errors.join("\n"),
  );
});

test("environmentDeclarations 记录格式非法必须 fail-closed 抛错", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  model.documentFacts.environmentDeclarations[0].domains = "not-an-array";
  assert.throws(
    () => validateDocumentRules(workspaceDocsDir, { workspace: model }),
    /environmentDeclarations 记录格式非法/,
  );
});

test("designPseudoInterfaces 记录格式非法必须 fail-closed 抛错", () => {
  const model = cloneModel(readProject(workspaceDocsDir));
  model.documentFacts.designPseudoInterfaces[0].signatures = "not-an-array";
  assert.throws(
    () => validateDocumentRules(workspaceDocsDir, { workspace: model }),
    /designPseudoInterfaces 记录格式非法/,
  );
});

// F-04 document-format：一级标题、逐行伪代码 filename claim 与同 basename 歧义的直接可定位场景。
// 采用已有 production parser/preparation/validator fixture（readProject + validateDocumentRules），
// 基线对以下四类诊断均为 0，因此每个断言都由单一 mutation 触发，证明因果关系。
const f04PickDoc = (model) => model.environments
  .find((environment) => environment.name === "Backend ENV")
  .parts.domains.find((domain) => domain.name === "FileRules")
  .documents.find((document) => document.id === "documentation-contract.md");
const f04PickIface = (model, sig) => model.environments
  .find((environment) => environment.name === "Backend ENV")
  .parts.domains.find((domain) => domain.name === "FileRules")
  .interfaces.find((iface) => iface.sig === sig);
const F04_SIG = "validateDocumentRules() → {{FileRuleReport}}";

test("F-04 内部设计一级标题：合法 fixture 通过，删除一级标题后直接报缺一级标题", () => {
  const baseline = validateDocumentRules(workspaceDocsDir, { workspace: cloneModel(readProject(workspaceDocsDir)) });
  assert.equal(baseline.errors.filter((error) => error.includes("一级标题")).length, 0, baseline.errors.join("\n"));
  const model = cloneModel(readProject(workspaceDocsDir));
  const doc = f04PickDoc(model);
  assert.match(doc.markdown, /^#\s+\S.+$/m, "fixture 必须真实含一级标题，非空断言");
  doc.markdown = doc.markdown.replace(/^#\s+.+$/m, "无标题");
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes("Backend ENV/FileRules/documentation-contract.md: 内部设计缺少一级标题"),
    result.errors.join("\n"),
  );
});

test("F-04 逐行伪代码 filename claim：合法 basename 引用通过，引用未认领文件名直接报错", () => {
  const baseline = validateDocumentRules(workspaceDocsDir, { workspace: cloneModel(readProject(workspaceDocsDir)) });
  assert.equal(baseline.errors.filter((error) => error.includes("引用未认领文件")).length, 0, baseline.errors.join("\n"));
  const model = cloneModel(readProject(workspaceDocsDir));
  const iface = f04PickIface(model, F04_SIG);
  assert.ok(iface.steps.length > 0, "fixture 接口必须真实含逐行步骤，非空断言");
  assert.equal(iface.steps[0].sourceFile, "validateDocumentRules.cjs", "fixture 首行必须引用已认领 basename");
  iface.steps[0].sourceFile = "ghost.ts";
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes("Backend ENV/FileRules.validateDocumentRules() → {{FileRuleReport}}: 第 1 行引用未认领文件「ghost.ts」"),
    result.errors.join("\n"),
  );
});

test("F-04 逐行伪代码 filename claim：行尾缺 basename 直接报缺实现文件名", () => {
  const baseline = validateDocumentRules(workspaceDocsDir, { workspace: cloneModel(readProject(workspaceDocsDir)) });
  assert.equal(baseline.errors.filter((error) => error.includes("缺少实现文件名")).length, 0, baseline.errors.join("\n"));
  const model = cloneModel(readProject(workspaceDocsDir));
  const iface = f04PickIface(model, F04_SIG);
  assert.ok(iface.steps.length > 0, "fixture 接口必须真实含逐行步骤，非空断言");
  iface.steps[0].sourceFile = "";
  const result = validateDocumentRules(workspaceDocsDir, { workspace: model });
  assert.ok(
    result.errors.includes("Backend ENV/FileRules.validateDocumentRules() → {{FileRuleReport}}: 第 1 行缺少实现文件名"),
    result.errors.join("\n"),
  );
});

test("F-04 同一 owner 认领两个同 basename 文件时逐行映射歧义必须报错", () => {
  const baseline = validateDocumentRules(workspaceDocsDir, { workspace: cloneModel(readProject(workspaceDocsDir)) });
  assert.equal(baseline.errors.filter((error) => error.includes("不唯一")).length, 0, baseline.errors.join("\n"));
  // 同 basename 歧义要求两个真实磁盘文件（resolvedImplementationFiles 由 ownership 索引按磁盘填充），
  // 现仓内无自然同名对，故用临时项目构造两个同 basename 的真实源码文件。
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f04-dup-basename-"));
  try {
    const docs = path.join(root, "_docs");
    fs.mkdirSync(docs, { recursive: true });
    const a = path.join(root, "Backend ENV/src/Compiler/a");
    const b = path.join(root, "Backend ENV/src/Compiler/b");
    fs.mkdirSync(a, { recursive: true });
    fs.mkdirSync(b, { recursive: true });
    fs.writeFileSync(path.join(a, "x.cjs"), "export {};\n");
    fs.writeFileSync(path.join(b, "x.cjs"), "export {};\n");
    const model = {
      environments: [{
        name: "Backend ENV",
        file: "_Backend-ENV.md",
        parts: { intro: "x", composition: "", preTests: "", phases: [], domains: [{
          name: "Compiler",
          implMarkdown: "主文件正文",
          implementationFiles: [],
          documents: [{
            id: "d.md",
            path: "_Backend-ENV/Compiler/d.md",
            markdown: "# 标题\n\n简述",
            reading: { intro: "简述", sections: [] },
            implementationFiles: ["Backend ENV/src/Compiler/a/x.cjs", "Backend ENV/src/Compiler/b/x.cjs"],
            implementationSkills: [],
            implementedInterfaces: ["sig()"],
          }],
          interfaces: [{ name: "sig", sig: "sig()", steps: [{ kind: "pseudo", text: "do", sourceFile: "x.cjs", depth: 0 }], phases: [] }],
        }] } }],
      documentFacts: {
        environmentDeclarations: [{ environment: "Backend ENV", domains: [{ name: "Compiler", fields: [], interfaces: [{ name: "sig", sig: "sig()", steps: [{ kind: "pseudo", text: "do", sourceFile: "x.cjs", depth: 0 }] }] }] }],
        designPseudoInterfaces: [{ environment: "Backend ENV", domain: "Compiler", documentId: "d.md", signatures: ["sig()"] }],
      },
    };
    const result = validateDocumentRules(docs, { workspace: model });
    assert.ok(
      result.errors.includes("Backend ENV/Compiler/d.md: 文件名「x.cjs」不唯一，逐行伪代码无法消歧"),
      result.errors.join("\n"),
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// F-03 source-layout：symlink 禁止、glob-glob 重叠、已声明 Environment/Domain 内无 owner 运行时文件的直接可定位场景。
const f03Index = require("../../../src/FileRules/sourceOwnership.cjs").buildSourceOwnershipIndex;

test("F-03 源码树内文件 symlink 是硬诊断且不计数其目标", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f03-file-symlink-"));
  try {
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    fs.mkdirSync(domainDir, { recursive: true });
    fs.writeFileSync(path.join(domainDir, "real.cjs"), "export {};\n");
    fs.symlinkSync(path.join(domainDir, "real.cjs"), path.join(domainDir, "link.cjs"));
    const environments = [{ name: "Backend ENV", parts: { domains: [{ name: "Compiler", implementationFiles: [], documents: [] }] } }];
    const ownership = f03Index(root, environments, { enforceDomainLayout: true });
    assert.ok(ownership.errors.includes("源码树禁止符号链接：Backend ENV/src/Compiler/link.cjs"), ownership.errors.join("\n"));
    assert.ok(!ownership.sourceFiles.includes("Backend ENV/src/Compiler/link.cjs"), "symlink 目标不得被计数");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("F-03 源码树内目录 symlink 是硬诊断且不遍历其目标", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f03-dir-symlink-"));
  try {
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    const realDir = path.join(domainDir, "realdir");
    fs.mkdirSync(realDir, { recursive: true });
    fs.writeFileSync(path.join(realDir, "inner.cjs"), "export {};\n");
    fs.symlinkSync(realDir, path.join(domainDir, "linkdir"), "dir");
    const environments = [{ name: "Backend ENV", parts: { domains: [{ name: "Compiler", implementationFiles: [], documents: [] }] } }];
    const ownership = f03Index(root, environments, { enforceDomainLayout: true });
    assert.ok(ownership.errors.includes("源码树禁止符号链接：Backend ENV/src/Compiler/linkdir"), ownership.errors.join("\n"));
    assert.ok(ownership.sourceFiles.includes("Backend ENV/src/Compiler/realdir/inner.cjs"), "真实目录内文件应计数");
    assert.ok(!ownership.sourceFiles.some((file) => file.startsWith("Backend ENV/src/Compiler/linkdir/")), "symlink 目录目标不得被遍历");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("F-03 源码树内断链 symlink 是硬诊断", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f03-broken-symlink-"));
  try {
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    fs.mkdirSync(domainDir, { recursive: true });
    fs.symlinkSync(path.join(domainDir, "does-not-exist.cjs"), path.join(domainDir, "broken.cjs"));
    const environments = [{ name: "Backend ENV", parts: { domains: [{ name: "Compiler", implementationFiles: [], documents: [] }] } }];
    const ownership = f03Index(root, environments, { enforceDomainLayout: true });
    assert.ok(ownership.errors.includes("源码树禁止符号链接：Backend ENV/src/Compiler/broken.cjs"), ownership.errors.join("\n"));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("F-03 精确认领目标为 symlink 时 fail-closed，不跟随目标", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f03-claim-symlink-"));
  try {
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    fs.mkdirSync(domainDir, { recursive: true });
    fs.writeFileSync(path.join(domainDir, "real.cjs"), "export {};\n");
    fs.symlinkSync(path.join(domainDir, "real.cjs"), path.join(domainDir, "link.cjs"));
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler", implementationFiles: [],
      documents: [{ id: "d.md", implementationFiles: ["Backend ENV/src/Compiler/link.cjs"] }],
    }] } }];
    const ownership = f03Index(root, environments, { enforceDomainLayout: true });
    assert.ok(
      ownership.errors.some((error) => error.includes("精确认领目标为符号链接，fail-closed：Backend ENV/src/Compiler/link.cjs")),
      ownership.errors.join("\n"),
    );
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("F-03 两个 glob 认领同一真实源码必须报重复认领", () => {
  const projectDir = path.dirname(fs.realpathSync(workspaceDocsDir));
  const environments = [{
    name: "UI ENV",
    parts: { domains: [{
      name: "Diagram",
      implementationFiles: [],
      documents: [{
        id: "viewport.md",
        implementationFiles: ["UI ENV/src/shared/*.ts", "UI ENV/src/shared/pa*.ts"],
      }],
    }] },
  }];
  const ownership = f03Index(projectDir, environments);
  assert.ok(
    ownership.errors.some((error) =>
      error.includes("源码重复认领：UI ENV/src/shared/palette.ts") &&
      error.includes("viewport.md（UI ENV/src/shared/*.ts）") &&
      error.includes("viewport.md（UI ENV/src/shared/pa*.ts）"),
    ),
    ownership.errors.join("\n"),
  );
});

test("F-03 已声明 Environment/Domain 内的无 owner 运行时源码必须报缺归属", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f03-no-owner-"));
  try {
    const docs = path.join(root, "_docs");
    fs.mkdirSync(docs, { recursive: true });
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    fs.mkdirSync(domainDir, { recursive: true });
    fs.writeFileSync(path.join(domainDir, "claimed.cjs"), "export {};\n");
    fs.writeFileSync(path.join(domainDir, "unowned.cjs"), "export {};\n");
    const model = {
      environments: [{
        name: "Backend ENV",
        file: "_Backend-ENV.md",
        parts: { intro: "x", composition: "", preTests: "", phases: [], domains: [{
          name: "Compiler",
          implMarkdown: "主文件正文",
          implementationFiles: [],
          documents: [{
            id: "d.md",
            path: "_Backend-ENV/Compiler/d.md",
            markdown: "# 标题\n\n简述",
            reading: { intro: "简述", sections: [] },
            implementationFiles: ["Backend ENV/src/Compiler/claimed.cjs"],
            implementationSkills: [],
            implementedInterfaces: [],
          }],
          interfaces: [],
        }] } }],
      documentFacts: {
        environmentDeclarations: [{ environment: "Backend ENV", domains: [{ name: "Compiler", fields: [], interfaces: [] }] }],
        designPseudoInterfaces: [],
      },
    };
    const result = validateDocumentRules(docs, { workspace: model });
    assert.ok(
      result.errors.includes("源码缺少内部设计归属：Backend ENV/src/Compiler/unowned.cjs"),
      result.errors.join("\n"),
    );
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// F-01 source-ownership：非法实现路径、缺失精确认领文件（pending/null 行数）、src 下测试文件
// 三个硬错误分支的直接可定位负例。每个用例单独触发相应规则，均直接调用 buildSourceOwnershipIndex。
const f01Index = require("../../../src/FileRules/sourceOwnership.cjs").buildSourceOwnershipIndex;

test("F-01 非法实现路径直接报非法实现路径", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f01-illegal-path-"));
  try {
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler", implementationFiles: [],
      documents: [{ id: "d.md", implementationFiles: ["Backend ENV/src/Compiler/./x.cjs"] }],
    }] } }];
    const ownership = f01Index(root, environments, { enforceDomainLayout: true });
    assert.ok(
      ownership.errors.includes("非法实现路径：Backend ENV/src/Compiler/./x.cjs"),
      ownership.errors.join("\n"),
    );
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("F-01 缺失的精确认领文件保留 pending 认领且行数为 null", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f01-missing-claim-"));
  try {
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    fs.mkdirSync(domainDir, { recursive: true });
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler", implementationFiles: [],
      documents: [{ id: "d.md", implementationFiles: ["Backend ENV/src/Compiler/missing.cjs"] }],
    }] } }];
    const ownership = f01Index(root, environments, { enforceDomainLayout: true });
    assert.ok(
      ownership.errors.includes("Backend ENV/Compiler/d.md: 实现文件不存在：Backend ENV/src/Compiler/missing.cjs"),
      ownership.errors.join("\n"),
    );
    const claims = environments[0].parts.domains[0].documents[0].sourceClaims;
    const pending = claims.find((claim) => claim.path === "Backend ENV/src/Compiler/missing.cjs");
    assert.ok(pending, "缺文件认领必须保留在 sourceClaims");
    assert.equal(pending.status, "pending");
    assert.equal(pending.kind, "file");
    assert.equal(pending.lineCount, null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("F-01 src 下的测试文件直接报测试文件不得位于 src", () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".f01-src-test-file-"));
  try {
    const domainDir = path.join(root, "Backend ENV/src/Compiler");
    fs.mkdirSync(domainDir, { recursive: true });
    fs.writeFileSync(path.join(domainDir, "x.test.cjs"), "export {};\n");
    const environments = [{ name: "Backend ENV", parts: { domains: [{
      name: "Compiler", implementationFiles: [], documents: [],
    }] } }];
    const ownership = f01Index(root, environments, { enforceDomainLayout: true });
    assert.ok(
      ownership.errors.includes("测试文件不得位于 src/：Backend ENV/src/Compiler/x.test.cjs"),
      ownership.errors.join("\n"),
    );
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
