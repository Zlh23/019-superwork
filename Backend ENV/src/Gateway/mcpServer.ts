import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { safeProjectDir } from "@backend/Workspace/projectPath";
import { searchProject } from "./searchProject";

type Feature = { summary: string; descriptionMarkdown: string };
type FeatureGroup = { title: string; features: Feature[] };
type InterfaceDoc = { sig: string; markdown: string };
type AspectDoc = {
  aspect: string;
  featureGroups: FeatureGroup[];
  implementedInterfaces: string[];
};
type DomainDoc = {
  name: string;
  introMarkdown: string;
  aspects: AspectDoc[];
  interfaces: InterfaceDoc[];
};
type EnvironmentOverview = { description: string; dependencies: string; communication: string; startup: string };
type EnvironmentDoc = { name: string; scope?: "main" | "demo"; overview: EnvironmentOverview; domains: DomainDoc[] };
type McpTarget = "main" | "demo";
type ProjectDoc = {
  schemaVersion: number;
  name: string;
  summaryMarkdown: string;
  demoSummaryMarkdown?: string;
  environments: EnvironmentDoc[];
  sourceOwnership: Record<string, string[]>;
  [key: string]: unknown;
};

const require = createRequire(import.meta.url);
const { validateDocumentRules } = require("../FileRules/public.cjs") as {
  validateDocumentRules(docsDir: string, options: { workspace: unknown }): { errors: string[]; warnings: string[] };
};
const { loadWorkspaceDocs } = require("../ProjectDocuments/loadWorkspaceDocs.cjs") as {
  loadWorkspaceDocs(docsDir: string, projectOverride?: unknown): unknown;
};

const featureGroupSchema = z.object({
  title: z.string().trim(),
  features: z.array(z.object({
    summary: z.string().trim(),
    descriptionMarkdown: z.string().trim(),
  }).strict()),
}).strict();
const interfaceSchema = z.object({ sig: z.string().trim().min(1), markdown: z.string() }).strict();
const environmentOverviewSchema = z.object({
  description: z.string().optional(),
  dependencies: z.string().optional(),
  communication: z.string().optional(),
  startup: z.string().optional(),
}).strict();
const searchTypeSchema = z.enum(["project", "environment", "domain", "aspect", "featureGroup", "feature", "interface", "source"]);

function environmentOverview(environment: EnvironmentDoc): EnvironmentOverview {
  return { description: environment.overview.description ?? "", dependencies: environment.overview.dependencies, communication: environment.overview.communication, startup: environment.overview.startup };
}

function projectPaths(projectName: string) {
  const projectDir = safeProjectDir(projectName);
  if (!projectDir || !fs.existsSync(projectDir) || fs.lstatSync(projectDir).isSymbolicLink()) {
    throw new Error(`项目不存在或项目名无效：${projectName}`);
  }
  const docsDir = path.join(projectDir, ".Alpha_Workspace");
  const filePath = path.join(docsDir, "project.json");
  if (fs.lstatSync(docsDir).isSymbolicLink() || !fs.statSync(docsDir).isDirectory()) {
    throw new Error("项目文档目录无效");
  }
  if (fs.lstatSync(filePath).isSymbolicLink() || !fs.statSync(filePath).isFile()) {
    throw new Error("project.json 路径无效");
  }
  const realDocs = fs.realpathSync(docsDir);
  if (!fs.realpathSync(filePath).startsWith(`${realDocs}${path.sep}`)) {
    throw new Error("project.json 路径越界");
  }
  return { projectDir, docsDir, filePath };
}

function readProject(projectName: string): { data: ProjectDoc; filePath: string; docsDir: string } {
  const { filePath, docsDir } = projectPaths(projectName);
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(`project.json 无法读取：${error instanceof Error ? error.message : String(error)}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("project.json 顶层必须是对象");
  loadWorkspaceDocs(docsDir, data);
  return { data: data as ProjectDoc, filePath, docsDir };
}

function asWorkspace(data: ProjectDoc) {
  return {
    demoSummaryMarkdown: data.demoSummaryMarkdown || "",
    environments: data.environments.map((environment) => ({
      name: environment.name,
      scope: environment.scope || "main",
      parts: {
        overview: environmentOverview(environment),
        domains: environment.domains.map((domain) => ({
          name: domain.name,
          interfaces: domain.interfaces,
          documents: domain.aspects.map((aspect) => ({
            aspect: aspect.aspect,
            path: `${environment.name}.${domain.name}.${aspect.aspect}`,
            reading: { featureGroups: aspect.featureGroups },
            implementedInterfaces: aspect.implementedInterfaces,
          })),
        })),
      },
    })),
    sourceOwnership: data.sourceOwnership,
  };
}

function validateCandidate(data: ProjectDoc, docsDir: string) {
  // Schema/type failures prevent a safe write; semantic document diagnostics are warnings.
  loadWorkspaceDocs(docsDir, data);
  validateDocumentRules(docsDir, { workspace: asWorkspace(data) });
}

function writeAtomically(filePath: string, data: ProjectDoc) {
  const tempPath = path.join(path.dirname(filePath), `.project-${randomUUID()}.tmp`);
  let fd: number | undefined;
  try {
    fd = fs.openSync(tempPath, "wx", 0o600);
    fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd);
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

function mutate<T>(projectName: string, action: (data: ProjectDoc) => T): T {
  const { data, filePath, docsDir } = readProject(projectName);
  const next = structuredClone(data);
  const result = action(next);
  validateCandidate(next, docsDir);
  // Re-check the destination immediately before replacing it.
  const current = projectPaths(projectName);
  if (current.filePath !== filePath) throw new Error("项目路径在写入期间发生变化");
  writeAtomically(filePath, next);
  return result;
}

function targetEnvironment(environment: EnvironmentDoc, target: McpTarget) {
  return (environment.scope || "main") === target;
}

function findEnvironment(data: ProjectDoc, name: string, target: McpTarget = "main") {
  const environment = data.environments.find((item) => item.name === name);
  if (!environment) throw new Error(`Environment 不存在：${name}`);
  if (!targetEnvironment(environment, target)) throw new Error(`Environment 不属于当前 target=${target}：${name}`);
  return environment;
}

function splitPath(value: string, segments: number) {
  const parts = value.split(".");
  if (parts.length !== segments || parts.some((part) => !part.trim() || part !== part.trim())) {
    throw new Error(`path 必须由 ${segments} 段名称用 . 分隔：${value}`);
  }
  return parts;
}

function findDomain(data: ProjectDoc, environmentName: string, domainName: string, target: McpTarget = "main") {
  const domain = findEnvironment(data, environmentName, target).domains.find((item) => item.name === domainName);
  if (!domain) throw new Error(`Domain 不存在：${environmentName}.${domainName}`);
  return domain;
}

function findAspect(data: ProjectDoc, aspectPath: string, target: McpTarget = "main") {
  const [environmentName, domainName, aspectName] = splitPath(aspectPath, 3);
  const domain = findDomain(data, environmentName, domainName, target);
  const aspect = domain.aspects.find((item) => item.aspect === aspectName);
  if (!aspect) throw new Error(`Aspect 不存在：${aspectPath}`);
  return { domain, aspect };
}

type ProjectState = { project: string; target: McpTarget; warnings: string[] };

const stateSchema = z.object({ state: z.object({ project: z.string(), target: z.enum(["main", "demo"]), warnings: z.array(z.string()) }) });

function jsonResult(value: unknown, warnings: string[] = [], state: ProjectState) {
  return { structuredContent: { state }, content: [
    { type: "text" as const, text: JSON.stringify(value, null, 2) },
    ...(warnings.length ? [{ type: "text" as const, text: `文档警告：\n${warnings.map((warning) => `- ${warning}`).join("\n")}` }] : []),
  ] };
}

function aspectDescription(aspect: AspectDoc) {
  return aspect.featureGroups.map((group) => [
    `## ${group.title}`,
    ...group.features.map((feature) => `- ${feature.summary}`),
  ].join("\n")).join("\n\n");
}

function aspectListItem(environmentName: string, domainName: string, aspect: AspectDoc) {
  return {
    aspect: aspect.aspect,
    path: `${environmentName}.${domainName}.${aspect.aspect}`,
    descriptionMarkdown: aspectDescription(aspect),
    implementedInterfaces: aspect.implementedInterfaces,
  };
}

function errorResult(error: unknown, state: ProjectState | null = null) {
  return { isError: true, structuredContent: { state }, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
}

function readProjectState(projectName: string, target: McpTarget = "main"): ProjectState {
  const { data, docsDir } = readProject(projectName);
  const diagnostics = validateDocumentRules(docsDir, { workspace: asWorkspace(data) }).warnings;
  const inScope = data.environments.filter((environment) => targetEnvironment(environment, target)).map((environment) => environment.name);
  const outOfScope = data.environments.filter((environment) => !targetEnvironment(environment, target)).map((environment) => environment.name);
  const warnings = diagnostics.filter((warning) =>
    !outOfScope.some((name) => warning.includes(name)) && (inScope.length === 0 || inScope.some((name) => warning.includes(name)) || !data.environments.some((environment) => warning.includes(environment.name))));
  return { project: projectName, target, warnings };
}

function tryReadProjectState(projectName: string, target: McpTarget = "main"): ProjectState | null {
  try { return readProjectState(projectName, target); }
  catch { return null; }
}

function statusHandler(args: { project: string; target?: McpTarget }) {
  const target = args.target ?? "main";
  try {
    const state = readProjectState(args.project, target);
    return jsonResult(state, state.warnings, state);
  }
  catch (error) { return errorResult(error, tryReadProjectState(args.project, target)); }
}

async function run<T>(projectName: string, target: McpTarget, action: () => T | Promise<T>) {
  try {
    const value = await action();
    const state = readProjectState(projectName, target);
    return jsonResult(value, state.warnings, state);
  }
  catch (error) { return errorResult(error, tryReadProjectState(projectName, target)); }
}

const actionSchema = z.enum(["list", "read", "create", "update", "delete"]);
const aspectActionSchema = z.enum(["list", "read", "search", "create", "update", "delete"]);
const environmentActionSchema = z.enum(["list", "read", "create", "update", "delete", "configure"]);
const targetSchema = z.enum(["main", "demo"]).default("main").describe("本次 CRUD 的隔离目标；main 操作 scope=main，demo 操作 scope=demo，省略默认为 main");

function requiredText(value: string | undefined, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`缺少必填参数：${field}`);
  return value;
}

function requiredString(value: string | undefined, field: string) {
  if (typeof value !== "string") throw new Error(`缺少必填参数：${field}`);
  return value;
}

function assertOwnershipTarget(data: ProjectDoc, sourcePath: string, aspectPaths: string[], target: McpTarget) {
  if (aspectPaths.length === 0) throw new Error("源码认领至少需要一个当前 target 内的 Aspect");
  for (const aspectPath of aspectPaths) {
    const [environmentName] = splitPath(aspectPath, 3);
    const environment = findEnvironment(data, environmentName, target);
    findAspect(data, aspectPath, target);
    const sourceRoot = target === "demo"
      ? `.Demo/${environment.name}/src/`
      : `${environment.name}/src/`;
    if (!sourcePath.startsWith(sourceRoot)) {
      throw new Error(`源码路径不属于当前 target=${target}：${sourcePath}`);
    }
  }
}

export function createMcpHandler() {
  const server = new McpServer({ name: "alpha-workspace", version: "1.5.0-alpha" });
  const text = z.string();
  const project = { project: text.describe("项目目录名") };
  const targetedProject = { ...project, target: targetSchema };

  server.registerTool("status", { description: "读取项目状态；target 可选 main/demo，成功响应总是通过结构化字段一并返回当前目标的 state。", inputSchema: targetedProject, outputSchema: stateSchema }, statusHandler);

  server.registerTool("state", { description: "读取项目状态；target 可选 main/demo，成功响应总是通过结构化字段一并返回当前目标的 state。", inputSchema: targetedProject, outputSchema: stateSchema }, statusHandler);

  server.registerTool("search", { description: "在当前 Main/Demo target 的项目文档中混合搜索 Environment、Domain、Aspect、Feature Group、Feature、接口和源码路径。关键词检索支持精确名称、签名和路径；本地 Embedding API 可用时同时执行语义向量检索并融合排序。返回有限结果与命中片段；命中的 Feature 附带摘要和详情，不返回整份项目文档。Embedding API 不可用时回退到关键词结果并在结果中说明检索模式和诊断。", inputSchema: {
    ...targetedProject,
    query: z.string().trim().min(1).max(500).describe("关键词、完整短语或自然语言片段"),
    types: z.array(searchTypeSchema).min(1).optional().describe("可选实体类型过滤；省略时搜索全部类型"),
    limit: z.number().int().min(1).max(20).default(8).describe("最多返回多少条，默认 8，最大 20"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, async () => {
    const { data } = readProject(args.project);
    return searchProject(args.project, data, args.target, args.query, args.types, args.limit);
  }));

  server.registerTool("environment", { description: "按 action 管理 Environment 和项目展示配置。target 可选 main/demo，默认 main；list 和所有 CRUD 均限制在匹配 scope 的 Environment。overview 使用 description、dependencies、communication、startup 四个独立字段；description 用于概述 Environment 的用途，list 返回 scope、overview 及 Domain 子项简介；configure 的 summaryMarkdown 按 target 更新 Main 项目简介或 Demo 详情，projectName 与 versionLabel 仅允许 target=main。delete 会级联删除文档子项。成功响应均返回当前目标的 state。", inputSchema: {
    ...targetedProject,
    action: environmentActionSchema.describe("list、read、create、update、delete 或 configure"),
    path: text.optional().describe("Environment 名称；read/create/update/delete 必填"),
    overview: environmentOverviewSchema.optional().describe("Environment 简介及依赖、通信、启动说明分别写入对应字段；内容可使用 Markdown 排版"),
    scope: z.enum(["main", "demo"]).optional().describe("Environment 所属范围；create 默认为 main，update 可修改"),
    projectName: text.optional().describe("configure 可选：更新项目显示名，不改变 project 目录标识"),
    summaryMarkdown: text.optional().describe("configure 可选：更新当前 target 的项目级简介；main 写 summaryMarkdown，demo 写 demoSummaryMarkdown"),
    versionLabel: text.optional().describe("configure 可选：更新项目自己的工具栏版本标签，可传空字符串隐藏"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, () => {
    if (args.action === "list") return readProject(args.project).data.environments.filter((environment) => targetEnvironment(environment, args.target)).map((environment) => ({
      name: environment.name,
      scope: environment.scope || "main",
      path: environment.name,
      overview: environmentOverview(environment),
      domains: environment.domains.map((domain) => ({
        name: domain.name,
        path: `${environment.name}.${domain.name}`,
        introMarkdown: domain.introMarkdown,
      })),
    }));
    if (args.action === "configure") return mutate(args.project, (data) => {
      const updated: { name?: string; summaryMarkdown?: string; versionLabel?: string } = {};
      if (args.projectName !== undefined) {
        if (args.target !== "main") throw new Error("projectName 仅允许 target=main");
        data.name = requiredText(args.projectName, "projectName").trim();
        updated.name = data.name;
      }
      if (args.summaryMarkdown !== undefined) {
        const summary = requiredString(args.summaryMarkdown, "summaryMarkdown");
        if (args.target === "main") data.summaryMarkdown = summary;
        else data.demoSummaryMarkdown = summary;
        updated.summaryMarkdown = summary;
      }
      if (args.versionLabel !== undefined) {
        if (args.target !== "main") throw new Error("versionLabel 仅允许 target=main");
        const versionLabel = requiredString(args.versionLabel, "versionLabel").trim();
        data.versionLabel = versionLabel;
        updated.versionLabel = versionLabel;
      }
      if (Object.keys(updated).length === 0) throw new Error("configure 至少需要 projectName、summaryMarkdown 或 versionLabel");
      return { updated };
    });
    if (args.action === "read") {
      const environment = findEnvironment(readProject(args.project).data, requiredText(args.path, "path"), args.target);
      return { ...environment, overview: environmentOverview(environment), path: environment.name };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      const scope = args.scope ?? args.target;
      if (scope !== args.target) throw new Error(`target=${args.target} 不能创建 scope=${scope} 的 Environment`);
      data.environments.push({ name, scope, overview: { description: args.overview?.description ?? "", dependencies: args.overview?.dependencies ?? "", communication: args.overview?.communication ?? "", startup: args.overview?.startup ?? "" }, domains: [] });
      return { created: name, scope };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      const environment = findEnvironment(data, name, args.target);
      if (args.overview === undefined && args.scope === undefined) throw new Error("update 至少需要 overview 或 scope");
      if (args.scope !== undefined && args.scope !== args.target) throw new Error(`target=${args.target} 不能把 Environment 移到 scope=${args.scope}`);
      if (args.overview !== undefined) environment.overview = { ...environmentOverview(environment), ...args.overview };
      if (args.scope !== undefined) environment.scope = args.scope;
      return { updated: name, scope: environment.scope || "main" };
    });
    return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      const index = data.environments.findIndex((item) => item.name === name && targetEnvironment(item, args.target));
      if (index < 0) throw new Error(`Environment 不存在：${name}`);
      data.environments.splice(index, 1);
      return { deleted: name };
    });
  }));

  server.registerTool("domain", { description: "按 action 管理 Domain。target 可选 main/demo，默认 main；所有 list/read/create/update/delete 均限制在该 target 的 Environment。list 用 Environment 名称作为 path；其他操作用 Environment.Domain。update 必须传 introMarkdown；delete 会级联删除 Aspect 与接口文档。", inputSchema: {
    ...targetedProject,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("list 使用 Environment；其他操作使用 Environment.Domain"),
    introMarkdown: text.optional().describe("描述；create 可省略，update 必填"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, () => {
    if (args.action === "list") {
      const environment = findEnvironment(readProject(args.project).data, requiredText(args.path, "path"), args.target);
      return environment.domains.map((domain) => ({
        name: domain.name,
        path: `${environment.name}.${domain.name}`,
        introMarkdown: domain.introMarkdown,
        aspects: domain.aspects.map((aspect) => ({
          aspect: aspect.aspect,
          path: `${environment.name}.${domain.name}.${aspect.aspect}`,
          descriptionMarkdown: aspectDescription(aspect),
        })),
      }));
    }
    const targetPath = requiredText(args.path, "path");
    const [environmentName, name] = splitPath(targetPath, 2);
    if (args.action === "read") return { ...findDomain(readProject(args.project).data, environmentName, name, args.target), path: targetPath };
    if (args.action === "create") return mutate(args.project, (data) => {
      const environment = findEnvironment(data, environmentName, args.target);
      environment.domains.push({ name, introMarkdown: args.introMarkdown ?? "", aspects: [], interfaces: [] });
      return { created: targetPath };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      findDomain(data, environmentName, name, args.target).introMarkdown = requiredString(args.introMarkdown, "introMarkdown");
      return { updated: targetPath };
    });
    return mutate(args.project, (data) => {
      const environment = findEnvironment(data, environmentName, args.target);
      const index = environment.domains.findIndex((item) => item.name === name);
      if (index < 0) throw new Error(`Domain 不存在：${environmentName}.${name}`);
      environment.domains.splice(index, 1);
      return { deleted: targetPath };
    });
  }));

  server.registerTool("aspect", { description: "按 action 管理 Aspect、Feature Group、Feature 及接口 README。target 可选 main/demo，默认 main；所有 CRUD/search 均限制在匹配 scope 的 Environment。list 用 Environment.Domain；read/create/update/delete 用 Environment.Domain.Aspect。", inputSchema: {
    ...targetedProject,
    action: aspectActionSchema.describe("list、read、search、create、update 或 delete"),
    path: text.optional().describe("list 使用 Environment.Domain；read/create/update/delete 使用 Environment.Domain.Aspect"),
    implementedInterface: text.optional().describe("search 必填：完整接口签名"),
    featureGroups: z.array(featureGroupSchema).optional().describe("Feature Group 列表；create 可省略，update 可用于替换"),
    interfaces: z.array(interfaceSchema).optional().describe("接口 README 列表；create 可省略，update 可用于替换"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, () => {
    if (args.action === "list") {
      const [environmentName, domainName] = splitPath(requiredText(args.path, "path"), 2);
      return findDomain(readProject(args.project).data, environmentName, domainName, args.target).aspects.map((aspect) =>
        aspectListItem(environmentName, domainName, aspect));
    }
    if (args.action === "search") {
      const data = readProject(args.project).data;
      const requested = requiredText(args.implementedInterface, "implementedInterface");
      const matches = data.environments.filter((environment) => targetEnvironment(environment, args.target)).flatMap((environment) => environment.domains.flatMap((domain) => {
        const iface = domain.interfaces.find((item) => item.sig === requested);
        if (!iface) return [];
        return domain.aspects.filter((item) => item.implementedInterfaces.includes(iface.sig)).map((item) => {
          const path = `${environment.name}.${domain.name}.${item.aspect}`;
          const sourcePaths = Object.entries(data.sourceOwnership).filter(([, owners]) => owners.includes(path)).map(([sourcePath]) => sourcePath);
          return { path, aspect: item.aspect, featureGroups: item.featureGroups, interface: iface, sourcePaths };
        });
      }));
      return { implementedInterface: requested, matches };
    }
    const targetPath = requiredText(args.path, "path");
    if (args.action === "read") {
      const { domain, aspect } = findAspect(readProject(args.project).data, targetPath, args.target);
      return { ...aspect, path: targetPath, interfaces: domain.interfaces.filter((item) => aspect.implementedInterfaces.includes(item.sig)) };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const [environment, domainName, aspect] = splitPath(targetPath, 3);
      const domain = findDomain(data, environment, domainName, args.target);
      const interfaces = args.interfaces ?? [];
      const signatures = interfaces.map((item) => item.sig);
      domain.aspects.push({ aspect, featureGroups: args.featureGroups ?? [], implementedInterfaces: signatures });
      domain.interfaces.push(...interfaces);
      return { created: targetPath };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const { domain, aspect } = findAspect(data, targetPath, args.target);
      if (args.featureGroups === undefined && args.interfaces === undefined) throw new Error("至少提供 featureGroups 或 interfaces");
      if (args.featureGroups !== undefined) aspect.featureGroups = args.featureGroups;
      if (args.interfaces !== undefined) {
        const old = new Set(aspect.implementedInterfaces);
        const signatures = args.interfaces.map((item) => item.sig);
        domain.interfaces = domain.interfaces.filter((item) => !old.has(item.sig)).concat(args.interfaces);
        aspect.implementedInterfaces = signatures;
      }
      return { updated: targetPath };
    });
    if (args.action === "delete") return mutate(args.project, (data) => {
      const { domain, aspect } = findAspect(data, targetPath, args.target);
      const interfaces = new Set(aspect.implementedInterfaces);
      domain.aspects = domain.aspects.filter((item) => item !== aspect);
      const stillImplemented = new Set(domain.aspects.flatMap((item) => item.implementedInterfaces));
      domain.interfaces = domain.interfaces.filter((item) => !interfaces.has(item.sig) || stillImplemented.has(item.sig));
      return { deleted: targetPath };
    });
    throw new Error("Aspect 不支持该 action");
  }));

  server.registerTool("source_ownership", { description: "按 action 管理源码与 Aspect 的认领。target 可选 main/demo，默认 main；所有 list/read/create/update/delete 均限制在匹配 scope 的 Environment 和源码目录。", inputSchema: {
    ...targetedProject,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("项目内 POSIX 源码路径；read/create/update/delete 必填"),
    aspects: z.array(text).optional().describe("完整替换后的 Aspect path 列表；create/update 必填，可空但会产生文档警告"),
    aspect: text.optional().describe("要移除的 Aspect path；delete 必填"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, () => {
    if (args.action === "list") {
      const data = readProject(args.project).data;
      const aspectEntries = data.environments.flatMap((environment) => {
        if (!targetEnvironment(environment, args.target)) return [];
        return environment.domains.flatMap((domain) => domain.aspects.map((item) => [
          `${environment.name}.${domain.name}.${item.aspect}`,
          aspectListItem(environment.name, domain.name, item),
        ] as const));
      });
      const aspects = new Map<string, ReturnType<typeof aspectListItem>>(aspectEntries);
      return Object.entries(data.sourceOwnership).flatMap(([sourcePath, ownerPaths]) => {
        const inTarget = ownerPaths.filter((ownerPath) => aspects.has(ownerPath));
        if (inTarget.length === 0) return [];
        return [{
        path: sourcePath,
        aspects: inTarget.map((ownerPath) => aspects.get(ownerPath)!),
      }];
      });
    }
    if (args.action === "read") {
      const sourcePath = requiredText(args.path, "path");
      const data = readProject(args.project).data;
      const owners = data.sourceOwnership[sourcePath]?.filter((owner) => {
        try { findAspect(data, owner, args.target); return true; }
        catch { return false; }
      });
      if (!owners?.length) throw new Error(`当前 target 没有该源码认领记录：${sourcePath}`);
      return { path: sourcePath, aspects: owners };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const sourcePath = requiredText(args.path, "path");
      const aspects = args.aspects;
      if (aspects === undefined) throw new Error("缺少必填参数：aspects");
      assertOwnershipTarget(data, sourcePath, aspects, args.target);
      if (Object.hasOwn(data.sourceOwnership, sourcePath)) throw new Error(`源码认领已存在：${sourcePath}`);
      data.sourceOwnership[sourcePath] = aspects;
      return { created: { path: sourcePath, aspects } };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const sourcePath = requiredText(args.path, "path");
      const aspects = args.aspects;
      if (aspects === undefined) throw new Error("缺少必填参数：aspects");
      assertOwnershipTarget(data, sourcePath, aspects, args.target);
      if (!Object.hasOwn(data.sourceOwnership, sourcePath)) throw new Error(`源码认领不存在：${sourcePath}`);
      data.sourceOwnership[sourcePath] = aspects;
      return { updated: { path: sourcePath, aspects } };
    });
    return mutate(args.project, (data) => {
      const sourcePath = requiredText(args.path, "path");
      const aspect = requiredText(args.aspect, "aspect");
      const owners = data.sourceOwnership[sourcePath];
      findAspect(data, aspect, args.target);
      if (!owners?.includes(aspect)) throw new Error(`源码认领不存在：${sourcePath} → ${aspect}`);
      const remaining = owners.filter((owner) => owner !== aspect);
      if (remaining.length) data.sourceOwnership[sourcePath] = remaining;
      else delete data.sourceOwnership[sourcePath];
      return { deleted: { path: sourcePath, aspect } };
    });
  }));

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
