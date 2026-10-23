import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { safeProjectDir } from "@backend/Workspace/projectPath";
import { initializeProject } from "@backend/Workspace/projectDiscovery";
import { searchProject } from "./searchProject";

type FeatureState = { name: string; type: string; initialValue: string; persistence: string; writers: string; readers: string; lifecycle: string };
type Feature = { summary: string; descriptionMarkdown: string; isFuture: boolean; title?: string; implementation?: { path: string; line: number } | null; state?: FeatureState };
type InterfaceFeature = Feature;
type FeatureGroup = { title: string; features: Feature[] };
type AspectDoc = {
  aspect: string;
  featureGroups: FeatureGroup[];
};
type DomainDoc = {
  name: string;
  introMarkdown: string;
  aspects: AspectDoc[];
};
type LegacyInterfaceDoc = { sig: string; markdown: string; implementation?: { path: string; line: number } | null };
type EnvironmentOverview = { description: string; dependencies: string; communication: string; startup: string };
type EnvironmentScript = { script: string; timeoutMs?: number; readinessUrl?: string };
type EnvironmentExecution = { build?: EnvironmentScript; install?: EnvironmentScript; start?: EnvironmentScript; versionCheck?: EnvironmentScript; devStart?: EnvironmentScript; installDirectory?: string };
type EnvironmentDoc = { name: string; scope?: "main" | "demo"; overview: EnvironmentOverview; execution?: EnvironmentExecution; domains: DomainDoc[] };
type VersionHistoryEntry = { version: string; tag?: string; title: string; changes: string[]; agentGuidance: string[] };
type VersionHistory = { agentRules: string[]; entries: VersionHistoryEntry[] };
type McpTarget = "main" | "demo";
type SourceOwner =
  | { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }
  | { kind: "interface"; aspect: string; signature: string };
type SourcePseudocodeSegment = { range: [number, number]; pseudocode: string };
type SourceClaim = { owner: SourceOwner; ranges: Array<[number, number]>; pseudocodeSegments?: SourcePseudocodeSegment[] };
type LegacyDemoSourceClaim = { aspect: string; ranges: Array<[number, number]> };
type StoredSourceClaim = SourceClaim | LegacyDemoSourceClaim;
type SourceOwnershipRecord = { sha256: string; claims: StoredSourceClaim[] };
type TestOwner = { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string };
type TestOwnershipClaim = { owner: TestOwner; tests: Array<{ name: string; ranges: Array<[number, number]>; title?: string; scenario?: string; input?: string; expectedOutput?: string; evidence?: string }> };
type TestOwnershipRecord = { sha256: string; claims: TestOwnershipClaim[] };
type ProjectDoc = {
  schemaVersion: number;
  name: string;
  summaryMarkdown: string;
  demoSummaryMarkdown?: string;
  versionHistory?: VersionHistory;
  environments: EnvironmentDoc[];
  sourceOwnership: Record<string, SourceOwnershipRecord | string[]>;
  testOwnership?: Record<string, TestOwnershipRecord>;
  [key: string]: unknown;
};

const require = createRequire(import.meta.url);
const { validateDocumentRules, validateDocumentRulesForTarget } = require("../FileRules/public.cjs") as {
  validateDocumentRules(docsDir: string, options: { workspace: unknown; testScope?: "main" | "demo" }): { errors: string[]; warnings: string[] };
  validateDocumentRulesForTarget(docsDir: string, options: { workspace: unknown; target: "main" | "demo" }): { errors: string[]; warnings: string[] };
};
const { testInventory } = require("../FileRules/testOwnership.cjs") as {
  testInventory(projectDir: string, environments: EnvironmentDoc[]): Map<string, { path: string; sha256: string; lineCount: number; tests: Array<{ name: string; ranges: Array<[number, number]>; sourceRanges: Array<[number, number]>; source: string }> }>;
};
const { loadWorkspaceDocs } = require("../ProjectDocuments/loadWorkspaceDocs.cjs") as {
  loadWorkspaceDocs(docsDir: string, projectOverride?: unknown): unknown;
};

const interfaceImplementationSchema = z.object({
  path: z.string().trim().min(1).refine(value => !value.startsWith("/") && !value.includes("\\") && !value.includes("\0") && value.split("/").every(segment => segment && segment !== "." && segment !== ".."), "必须是项目内 POSIX 源码路径"),
  line: z.number().int().positive(),
}).strict();
const featureStateSchema = z.object({
  name: z.string().trim().min(1).describe("状态名"),
  type: z.string().trim().min(1).describe("状态类型"),
  initialValue: z.string().trim().min(1).describe("初始值"),
  persistence: z.string().trim().min(1).describe("持久化方式"),
  writers: z.string().trim().min(1).describe("写入方"),
  readers: z.string().trim().min(1).describe("读取方"),
  lifecycle: z.string().trim().min(1).describe("生命周期"),
}).strict();
const featureGroupSchema = z.object({
  title: z.string().trim(),
  features: z.array(z.object({
    summary: z.string().trim(),
    descriptionMarkdown: z.string().trim(),
    isFuture: z.boolean().default(false),
    title: z.string().trim().min(1).optional(),
    implementation: interfaceImplementationSchema.nullable().optional(),
    state: featureStateSchema.optional(),
  }).strict().superRefine((feature, context) => {
    if (feature.state && /^\s{0,3}#{1,6}\s+状态定义\s*$/mu.test(feature.descriptionMarkdown)) {
      context.addIssue({ code: "custom", path: ["descriptionMarkdown"], message: "状态字段必须保存在 state 对象中，不得重复写入详情 Markdown" });
    }
  })),
}).strict().superRefine((group, context) => {
  group.features.forEach((feature, index) => {
    if (group.title === "State" && !feature.state) {
      context.addIssue({ code: "custom", path: ["features", index, "state"], message: "State Feature 必须完整提供 name、type、initialValue、persistence、writers、readers、lifecycle" });
    }
    if (group.title !== "State" && feature.state) {
      context.addIssue({ code: "custom", path: ["features", index, "state"], message: "state 字段只允许出现在 State Feature Group" });
    }
  });
});
const environmentOverviewSchema = z.object({
  description: z.string().optional(),
  dependencies: z.string().optional(),
  communication: z.string().optional(),
  startup: z.string().optional(),
}).strict();
const environmentScriptSchema = z.object({
  script: z.string().min(1).max(64_000).refine(value => !value.includes("\0") && value.trim().length > 0, "脚本不能为空或包含 NUL 字符"),
  timeoutMs: z.number().int().min(1000).max(3_600_000).optional(),
  readinessUrl: z.string().url().optional().refine(value => {
    if (value === undefined) return true;
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase());
    } catch { return false; }
  }, "启动就绪 URL 必须使用 loopback HTTP(S) 地址"),
}).strict();
const environmentExecutionSchema = z.object({
  build: environmentScriptSchema.optional(),
  install: environmentScriptSchema.optional(),
  start: environmentScriptSchema.optional(),
  versionCheck: environmentScriptSchema.optional(),
  devStart: environmentScriptSchema.optional(),
  installDirectory: z.string().trim().min(1).refine(value => value === "." || (!value.startsWith("/") && !value.includes("\\") && !value.includes("\0") && value.split("/").every(part => part && part !== "." && part !== "..")), "必须是 Environment 内的相对安装目录").optional(),
}).strict().refine(value => Object.keys(value).length > 0, "至少登记一个可执行阶段");
const versionHistoryEntrySchema = z.object({
  version: z.string().trim().min(1),
  tag: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1),
  changes: z.array(z.string()),
  agentGuidance: z.array(z.string()),
}).strict();
const versionHistorySchema = z.object({
  agentRules: z.array(z.string()),
  entries: z.array(versionHistoryEntrySchema),
}).strict();
const searchTypeSchema = z.enum(["project", "environment", "domain", "aspect", "featureGroup", "feature", "interface", "source"]);
const sourceOwnerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("feature"), aspect: z.string().trim().min(1), groupTitle: z.string().trim().min(1), featureSummary: z.string().trim().min(1) }).strict(),
  z.object({ kind: z.literal("interface"), aspect: z.string().trim().min(1), signature: z.string().trim().min(1) }).strict(),
]);
const sourceClaimSchema = z.object({
  owner: sourceOwnerSchema,
  ranges: z.array(z.tuple([z.number().int().positive(), z.number().int().positive()])),
  pseudocodeSegments: z.array(z.object({
    range: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    pseudocode: z.string().trim().min(1),
  }).strict()).optional(),
}).strict();
const testOwnerSchema = z.object({ kind: z.literal("feature"), aspect: z.string().trim().min(1), groupTitle: z.string().trim().min(1), featureSummary: z.string().trim().min(1) }).strict();
const testCaseSchema = z.object({
  name: z.string().trim().min(1),
  ranges: z.array(z.tuple([z.number().int().positive(), z.number().int().positive()])).min(1),
  scenario: z.string().trim().min(1).max(2000),
  input: z.string().trim().min(1).max(4000),
  expectedOutput: z.string().trim().min(1).max(4000),
  evidence: z.string().trim().min(1).max(2000),
}).strict();
const testOwnershipClaimSchema = z.object({
  owner: testOwnerSchema,
  tests: z.array(testCaseSchema).min(1),
}).strict();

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
  for (const environment of (data as ProjectDoc).environments) {
    for (const domain of environment.domains) {
      for (const aspect of domain.aspects) {
        aspect.featureGroups = aspect.featureGroups.map((group) => ({
          ...group,
          features: group.features.map((feature) => ({
            ...feature,
            isFuture: feature.isFuture ?? false,
            ...(group.title === "Interface" ? { implementation: feature.implementation ?? null } : {}),
          })),
        }));
      }
    }
  }
  return { data: data as ProjectDoc, filePath, docsDir };
}

function migrateLegacyInterfaces(projectName: string) {
  const { filePath, docsDir } = projectPaths(projectName);
  let source: unknown;
  try { source = JSON.parse(fs.readFileSync(filePath, "utf8")); }
  catch (error) { throw new Error(`project.json 无法读取：${error instanceof Error ? error.message : String(error)}`); }
  if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("project.json 顶层必须是对象");
  const data = structuredClone(source) as ProjectDoc;
  if (data.schemaVersion !== 4) throw new Error(`仅支持把当前 schemaVersion 4 一次迁移到 5；实际为 ${data.schemaVersion}`);
  let moved = 0;
  for (const environment of data.environments) for (const domain of environment.domains) {
    const legacyDomain = domain as DomainDoc & { interfaces?: LegacyInterfaceDoc[] };
    const legacyInterfaces = legacyDomain.interfaces;
    if (!Array.isArray(legacyInterfaces)) throw new Error(`旧版 domains[].interfaces 缺失或无效：${environment.name}.${domain.name}`);
    const interfaceSignatures = new Set(legacyInterfaces.map((iface) => iface?.sig));
    const aspectBySignature = new Map<string, AspectDoc[]>();
    for (const aspect of domain.aspects) for (const signature of (aspect as AspectDoc & { implementedInterfaces?: string[] }).implementedInterfaces || []) {
      const matches = aspectBySignature.get(signature) || [];
      matches.push(aspect);
      aspectBySignature.set(signature, matches);
    }
    for (const signature of aspectBySignature.keys()) {
      if (!interfaceSignatures.has(signature)) throw new Error(`Aspect 认领了不存在的旧版接口，迁移已取消：${environment.name}.${domain.name}.${signature}`);
    }
    if (interfaceSignatures.size !== legacyInterfaces.length) throw new Error(`旧版接口签名重复，迁移已取消：${environment.name}.${domain.name}`);
    for (const iface of legacyInterfaces) {
      if (!iface || typeof iface.sig !== "string" || !iface.sig.trim() || typeof iface.markdown !== "string") {
        throw new Error(`旧版接口字段无效：${environment.name}.${domain.name}`);
      }
      const owners = aspectBySignature.get(iface.sig) || [];
      if (owners.length !== 1) throw new Error(`接口必须恰由一个 Aspect 认领，无法迁移：${environment.name}.${domain.name}.${iface.sig}（${owners.length} 个）`);
      const owner = owners[0];
      let group = owner.featureGroups.find((item) => item.title === "Interface");
      if (!group) {
        group = { title: "Interface", features: [] };
        owner.featureGroups.push(group);
      }
      if (group.features.some((feature) => feature.summary === iface.sig)) throw new Error(`Interface Feature 已存在，拒绝重复迁移：${environment.name}.${domain.name}.${iface.sig}`);
      group.features.push({
        summary: iface.sig,
        descriptionMarkdown: iface.markdown,
        isFuture: false,
        implementation: iface.implementation ?? null,
      });
      moved += 1;
    }
    delete legacyDomain.interfaces;
    for (const aspect of domain.aspects) delete (aspect as AspectDoc & { implementedInterfaces?: unknown }).implementedInterfaces;
  }
  data.schemaVersion = 5;
  validateCandidate(data, docsDir);
  const current = projectPaths(projectName);
  if (current.filePath !== filePath) throw new Error("项目路径在迁移期间发生变化");
  writeAtomically(filePath, data);
  return { migratedToSchemaVersion: 5, interfaceFeatures: moved };
}

function asWorkspace(data: ProjectDoc) {
  return {
    projectVersionLabel: data.versionLabel || "",
    versionHistory: data.versionHistory,
    demoSummaryMarkdown: data.demoSummaryMarkdown || "",
    environments: data.environments.map((environment) => ({
      name: environment.name,
      scope: environment.scope || "main",
      parts: {
        overview: environmentOverview(environment),
        domains: environment.domains.map((domain) => ({
          name: domain.name,
          documents: domain.aspects.map((aspect) => ({
            aspect: aspect.aspect,
            path: `${environment.name}.${domain.name}.${aspect.aspect}`,
            reading: { featureGroups: aspect.featureGroups },
          })),
        })),
      },
    })),
    sourceOwnership: data.sourceOwnership,
    testOwnership: data.testOwnership ?? {},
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
const versionHistoryOutputSchema = z.object({
  state: stateSchema.shape.state,
  versionHistory: versionHistorySchema.optional(),
  entry: versionHistoryEntrySchema.optional(),
}).strict();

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
  };
}

function errorResult(error: unknown, state: ProjectState | null = null) {
  return { isError: true, structuredContent: { state }, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
}

function readProjectState(projectName: string, target: McpTarget = "main"): ProjectState {
  const { data, docsDir } = readProject(projectName);
  const diagnostics = validateDocumentRulesForTarget(docsDir, { workspace: asWorkspace(data), target });
  return { project: projectName, target, warnings: diagnostics.warnings };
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

function versionHistoryResult(value: { versionHistory: VersionHistory } | { entry: VersionHistoryEntry }, state: ProjectState) {
  return {
    structuredContent: { state, ...value },
    content: [{ type: "text" as const, text: JSON.stringify("versionHistory" in value ? value.versionHistory : value.entry, null, 2) }],
  };
}

function versionHistoryHandler(args: { project: string; target?: McpTarget; action: "read" | "search" | "replace"; version?: string; versionHistory?: VersionHistory }) {
  const target = args.target ?? "main";
  try {
    if (target !== "main") throw new Error("项目 versionHistory 仅允许 target=main");
    if (args.action === "search") {
      const version = requiredText(args.version, "version").trim();
      const history = readProject(args.project).data.versionHistory ?? { agentRules: [], entries: [] };
      const matches = history.entries.filter((entry) => entry.version === version);
      if (matches.length === 0) throw new Error(`版本历史不存在：${version}`);
      if (matches.length > 1) throw new Error(`版本名不唯一，无法精确检索：${version}`);
      return versionHistoryResult({ entry: matches[0] }, readProjectState(args.project, target));
    }
    const versionHistory = args.action === "read"
      ? readProject(args.project).data.versionHistory ?? { agentRules: [], entries: [] }
      : mutate(args.project, (data) => {
        data.versionHistory = versionHistorySchema.parse(args.versionHistory);
        return data.versionHistory;
      });
    return versionHistoryResult({ versionHistory }, readProjectState(args.project, target));
  } catch (error) {
    return errorResult(error, tryReadProjectState(args.project, target));
  }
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
const aspectActionSchema = z.enum(["list", "read", "search", "create", "update", "delete", "migrateInterfaces"]);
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

function currentSourceInfo(projectName: string, sourcePath: string) {
  const projectDir = safeProjectDir(projectName);
  if (!projectDir) throw new Error(`项目不存在或项目名无效：${projectName}`);
  const absolute = path.resolve(projectDir, ...sourcePath.split("/"));
  const root = fs.realpathSync(projectDir);
  const realFile = fs.realpathSync(absolute);
  if (!realFile.startsWith(`${root}${path.sep}`) || !fs.statSync(realFile).isFile()) throw new Error(`源码路径越界或不是普通文件：${sourcePath}`);
  const raw = fs.readFileSync(realFile);
  const content = raw.toString("utf8").replace(/\r\n?/g, "\n");
  return { absolute: realFile, raw, content, lineCount: content.length ? content.split("\n").length - (content.endsWith("\n") ? 1 : 0) : 0, sha256: createHash("sha256").update(raw).digest("hex") };
}

function interfaceFeatures(aspect: AspectDoc): InterfaceFeature[] {
  return aspect.featureGroups.find((group) => group.title === "Interface")?.features as InterfaceFeature[] | undefined ?? [];
}

function assertUniqueInterfaceSignatures(domain: DomainDoc, currentAspectPath: string, featureGroups: FeatureGroup[]) {
  const candidate = featureGroups.find((group) => group.title === "Interface")?.features || [];
  const signatures = new Set<string>();
  for (const feature of candidate) {
    const signature = feature.summary.trim();
    if (signatures.has(signature)) throw new Error(`Interface Feature 签名重复：${signature}`);
    signatures.add(signature);
  }
  for (const aspect of domain.aspects) {
    if (`${currentAspectPath.split(".").slice(0, 2).join(".")}.${aspect.aspect}` === currentAspectPath) continue;
    for (const feature of interfaceFeatures(aspect)) {
      if (signatures.has(feature.summary.trim())) throw new Error(`接口签名必须在同一 Domain 内唯一：${feature.summary}`);
    }
  }
}

function assertUniqueInterfaceTitles(data: ProjectDoc, target: McpTarget, currentAspectPath: string, featureGroups: FeatureGroup[]) {
  const candidate = featureGroups.find((group) => group.title === "Interface")?.features || [];
  const titles = new Set<string>();
  for (const feature of candidate) {
    const title = feature.title?.trim();
    if (!title) {
      if (/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s/i.test(feature.summary)) {
        throw new Error(`HTTP Interface 必须提供提炼后的 title：${feature.summary}`);
      }
      continue;
    }
    if (titles.has(title)) throw new Error(`Interface 标题在项目内重复：${title}`);
    titles.add(title);
  }
  for (const environment of data.environments.filter((item) => targetEnvironment(item, target))) {
    for (const domain of environment.domains) {
      for (const aspect of domain.aspects) {
        const aspectPath = `${environment.name}.${domain.name}.${aspect.aspect}`;
        if (aspectPath === currentAspectPath) continue;
        for (const feature of interfaceFeatures(aspect)) {
          const title = feature.title?.trim();
          if (title && titles.has(title)) throw new Error(`Interface 标题在项目内重复：${title}`);
        }
      }
    }
  }
}

function validateInterfaceImplementations(projectName: string, data: ProjectDoc, features: InterfaceFeature[], aspectPath: string) {
  for (const feature of features) {
    if (!feature.implementation) continue;
    const { lineCount } = currentSourceInfo(projectName, feature.implementation.path);
    if (feature.implementation.line > lineCount) throw new Error(`接口实现行号超出源码范围：${feature.summary} → ${feature.implementation.path}:${feature.implementation.line}（文件共 ${lineCount} 行）`);
    const ownsLine = claimsForInterface(data.sourceOwnership[feature.implementation.path], aspectPath, feature.summary)
      .some(claim => claim.ranges.some(([start, end]) => feature.implementation!.line >= start && feature.implementation!.line <= end));
    if (!ownsLine) throw new Error(`接口实现位置必须位于该接口直接认领的源码行内：${feature.summary} → ${aspectPath} / ${feature.implementation.path}:${feature.implementation.line}`);
  }
}

function ownershipSource(projectName: string, data: ProjectDoc, sourcePath: string, claims: SourceClaim[], target: McpTarget) {
  if (!sourcePath || sourcePath.includes("\\") || sourcePath.includes("\0") || path.posix.isAbsolute(sourcePath) ||
      path.posix.normalize(sourcePath) !== sourcePath || sourcePath.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error(`源码路径无效：${sourcePath}`);
  }
  if (!claims.length) throw new Error("源码认领至少需要一个 Feature 或接口");
  let source: ReturnType<typeof currentSourceInfo>;
  try { source = currentSourceInfo(projectName, sourcePath); }
  catch { throw new Error(`源码文件不存在、无法安全读取或路径越界：${sourcePath}`); }
  const sourceRoot = path.relative(fs.realpathSync(safeProjectDir(projectName)!), source.absolute).replace(/\\/g, "/");
  const lineCount = source.lineCount;
  const sorted = [] as Array<{ start: number; end: number; aspect: string }>;
  const sortedPseudocodeRanges = [] as Array<{ start: number; end: number }>;
  const owners = new Set<string>();
  for (const claim of claims) {
    const ownerKey = JSON.stringify(claim.owner);
    if (owners.has(ownerKey)) throw new Error(`源码认领中的直接归属重复：${sourcePath} → ${ownerKey}`);
    owners.add(ownerKey);
    const [environmentName, domainName] = splitPath(claim.owner.aspect, 3);
    const environment = findEnvironment(data, environmentName, target);
    const { domain, aspect } = findAspect(data, claim.owner.aspect, target);
    if (claim.owner.kind === "feature") {
      const featureOwner=claim.owner;
      const exists = aspect.featureGroups.some((group) => group.title === featureOwner.groupTitle && group.features.some((feature) => feature.summary === featureOwner.featureSummary));
      if (!exists) throw new Error(`源码认领的 Feature 不存在：${featureOwner.aspect} / ${featureOwner.groupTitle} / ${featureOwner.featureSummary}`);
    } else {
      const interfaceOwner=claim.owner;
      if (!interfaceFeatures(aspect).some((feature) => feature.summary === interfaceOwner.signature)) {
        throw new Error(`源码认领的接口不属于该 Aspect：${interfaceOwner.aspect} / ${interfaceOwner.signature}`);
      }
    }
    const sourcePrefix = target === "demo" ? `.Demo/${environment.name}/src/` : `${environment.name}/src/`;
    const rootPythonSource = target === "main" && data.environments.filter((item) => (item.scope || "main") === "main").length === 1 && /(?:\.py|\.i3\.conf\.example|\.service)$/i.test(sourcePath) && !sourcePath.startsWith("tests/");
    if (!sourceRoot.startsWith(sourcePrefix) && !rootPythonSource) throw new Error(`源码路径不属于当前 target=${target}：${sourcePath}`);
    const sourceDomain = rootPythonSource ? "shared" : sourceRoot.slice(sourcePrefix.length).split("/")[0] || "";
    if (!sourceDomain || (sourceDomain !== "shared" && sourceDomain !== domainName)) {
      throw new Error(`源码必须位于对应 Domain 或 shared 目录：${sourcePath} → ${claim.owner.aspect}`);
    }
    if (claim.ranges.some(([start, end]) => !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > lineCount)) {
      throw new Error(`源码认领行区间超出文件范围（1-${lineCount}）：${sourcePath} → ${claim.owner.aspect}`);
    }
    for (const segment of claim.pseudocodeSegments || []) {
      const [start, end] = segment.range;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > lineCount ||
          !claim.ranges.some(([claimStart, claimEnd]) => start >= claimStart && end <= claimEnd)) {
        throw new Error(`伪代码子段必须是文件范围内的闭区间，并完整位于同一 Feature/接口认领段内：${sourcePath} 第 ${start}-${end} 行`);
      }
      sortedPseudocodeRanges.push({ start, end });
    }
    for (const [start, end] of claim.ranges) sorted.push({ start, end, aspect: claim.owner.aspect });
  }
  sorted.sort((left, right) => left.start - right.start || left.end - right.end);
  let expected = 1;
  for (const range of sorted) {
    if (range.start < expected) throw new Error(`源码认领行区间重叠：${sourcePath} 第 ${range.start} 行`);
    if (range.start > expected) throw new Error(`源码存在未被 Feature 或接口认领的行：${sourcePath} 第 ${expected}-${range.start - 1} 行`);
    expected = range.end + 1;
  }
  if (expected <= lineCount) throw new Error(`源码存在未被 Feature 或接口认领的行：${sourcePath} 第 ${expected}-${lineCount} 行`);
  if (lineCount === 0 && sorted.length !== 0) throw new Error(`零行源码不能声明行区间：${sourcePath}`);
  sortedPseudocodeRanges.sort((left, right) => left.start - right.start || left.end - right.end);
  for (let index = 1; index < sortedPseudocodeRanges.length; index += 1) {
    if (sortedPseudocodeRanges[index].start <= sortedPseudocodeRanges[index - 1].end) {
      throw new Error(`伪代码子段不能重叠：${sourcePath} 第 ${sortedPseudocodeRanges[index].start} 行`);
    }
  }
  return { sha256: source.sha256, lineCount };
}

function claimsForAspect(record: SourceOwnershipRecord | string[] | undefined, aspectPath: string) {
  if (Array.isArray(record)) return record.includes(aspectPath) ? [{ aspect: aspectPath, ranges: [] as Array<[number, number]> }] : [];
  return record?.claims.filter((claim) => ("owner" in claim ? claim.owner.aspect : claim.aspect) === aspectPath) || [];
}

function claimsForInterface(record: SourceOwnershipRecord | string[] | undefined, aspectPath: string, signature: string) {
  if (Array.isArray(record)) return [];
  return record?.claims.filter((claim) => "owner" in claim && claim.owner.aspect === aspectPath && (claim.owner.kind === "interface" ? claim.owner.signature === signature : claim.owner.groupTitle === "Interface" && claim.owner.featureSummary === signature)) || [];
}

function storedClaimAspect(claim: StoredSourceClaim) {
  return "owner" in claim ? claim.owner.aspect : claim.aspect;
}

function createMcpServer() {
  const server = new McpServer({ name: "alpha-workspace", version: "1.9.0-alpha" });
  const text = z.string();
  const project = { project: text.describe("项目目录名") };
  const targetedProject = { ...project, target: targetSchema };

  server.registerTool("status", { description: "读取项目状态；target 可选 main/demo，成功响应总是通过结构化字段一并返回当前目标的 state。", inputSchema: targetedProject, outputSchema: stateSchema }, statusHandler);

  server.registerTool("state", { description: "读取项目状态；target 可选 main/demo，成功响应总是通过结构化字段一并返回当前目标的 state。", inputSchema: targetedProject, outputSchema: stateSchema }, statusHandler);

  server.registerTool("project", { description: "为 projects 根目录下已存在且尚未登记的项目初始化 Alpha Workspace 文档入口。仅 action=initialize；拒绝路径穿越、符号链接、已有注册或非空冲突文档目录，不扫描源码、不生成 Environment/Feature。成功响应附带当前 state。", inputSchema: {
    ...project,
    action: z.literal("initialize"),
    name: z.string().trim().min(1).max(160).describe("用户确认的 Project 展示名"),
    summaryMarkdown: z.string().trim().min(1).describe("用户确认的项目对外简介；初始化不会替用户推断"),
  }, outputSchema: stateSchema }, (args) => run(args.project, "main", () => initializeProject(args.project, args.name, args.summaryMarkdown)));

  server.registerTool("version_history", { description: "读取、按完整版本名精确检索或人工替换 Main 项目保存在 Alpha Workspace 中的结构化版本历史；target 仅支持 main。search 只返回一个匹配版本条目，无匹配时返回 MCP 错误；read/replace 返回完整历史。成功响应均附带最新 state。不会自动迁移或生成历史内容。", inputSchema: {
    ...targetedProject,
    action: z.enum(["read", "search", "replace"]).describe("read 读取完整历史；search 按完整版本名精确检索一个条目；replace 完整替换历史值"),
    version: z.string().optional().describe("search 必填：完整版本名，例如 Alpha 1.5；首尾空格会被忽略"),
    versionHistory: versionHistorySchema.optional().describe("replace 必填的完整版本历史对象"),
  }, outputSchema: versionHistoryOutputSchema }, versionHistoryHandler);

  server.registerTool("search", { description: "在当前 Main/Demo target 的项目文档中混合搜索 Environment、Domain、Aspect、Feature Group、Feature、接口和源码路径。关键词检索支持精确名称、签名和路径；本地 Embedding API 可用时同时执行语义向量检索并融合排序。返回有限结果与命中片段；命中的 Feature 附带摘要和详情，不返回整份项目文档。Embedding API 不可用时回退到关键词结果并在结果中说明检索模式和诊断。", inputSchema: {
    ...targetedProject,
    query: z.string().trim().min(1).max(500).describe("关键词、完整短语或自然语言片段"),
    types: z.array(searchTypeSchema).min(1).optional().describe("可选实体类型过滤；省略时搜索全部类型"),
    limit: z.number().int().min(1).max(20).default(8).describe("最多返回多少条，默认 8，最大 20"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, async () => {
    const { data } = readProject(args.project);
    return searchProject(args.project, data, args.target, args.query, args.types, args.limit);
  }));

  server.registerTool("environment", { description: "按 action 管理 Environment、项目展示配置和受控 Bash 脚本。target 可选 main/demo，默认 main；list 和所有 CRUD 均限制在匹配 scope 的 Environment。overview 使用 description、dependencies、communication、startup 四个独立字段；execution 可分别登记 build/install/start、版本检测 versionCheck、DEV 开发启动 devStart 的完整脚本文本及安装目录。脚本由 Backend 保存并执行；UI 只读展示，阶段请求只传固定 stage/mode，不得传脚本、参数或工作目录。版本检查可由 Backend 静默执行；普通安装/启动要求版本匹配。configure 的 summaryMarkdown 按 target 更新 Main 项目简介或 Demo 详情，projectName 与 versionLabel 仅允许 target=main。delete 会级联删除文档子项。成功响应均返回当前目标的 state。", inputSchema: {
    ...targetedProject,
    action: environmentActionSchema.describe("list、read、create、update、delete 或 configure"),
    path: text.optional().describe("Environment 名称；read/create/update/delete 必填"),
    overview: environmentOverviewSchema.optional().describe("Environment 简介及依赖、通信、启动说明分别写入对应字段；内容可使用 Markdown 排版"),
    execution: environmentExecutionSchema.nullable().optional().describe("可选：分别登记 build/install/start/versionCheck/devStart 的完整 Bash 脚本文本及 installDirectory。脚本原文从 MCP 写入 Backend 并由 Backend 执行，前端只展示原文和触发固定阶段；versionCheck 可静默执行，普通 install/start 由服务端强制要求版本最新。脚本从固定中性目录启动，应自行定位项目；installDirectory 是 Environment 内相对目录，. 表示 Environment 根目录。传 null 清除配置。"),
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
      execution: environment.execution,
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
      data.environments.push({ name, scope, overview: { description: args.overview?.description ?? "", dependencies: args.overview?.dependencies ?? "", communication: args.overview?.communication ?? "", startup: args.overview?.startup ?? "" }, ...(args.execution ? { execution: args.execution } : {}), domains: [] });
      return { created: name, scope };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      const environment = findEnvironment(data, name, args.target);
      if (args.overview === undefined && args.scope === undefined && args.execution === undefined) throw new Error("update 至少需要 overview、execution 或 scope");
      if (args.scope !== undefined && args.scope !== args.target) throw new Error(`target=${args.target} 不能把 Environment 移到 scope=${args.scope}`);
      if (args.overview !== undefined) environment.overview = { ...environmentOverview(environment), ...args.overview };
      if (args.scope !== undefined) environment.scope = args.scope;
      if (args.execution !== undefined) {
        if (args.execution === null) delete environment.execution;
        else environment.execution = args.execution;
      }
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
      environment.domains.push({ name, introMarkdown: args.introMarkdown ?? "", aspects: [] });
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

  server.registerTool("aspect", { description: "按 action 管理 Aspect 及其 Feature Group/Feature。State Feature 必须通过 state 对象提供完整的 name、type、initialValue、persistence、writers、readers、lifecycle；这些数据不写在 descriptionMarkdown。其他 Feature Group 禁止 state 字段。接口是固定 Interface Feature Group 中的 Feature 特化；summary 保存完整接口签名，title 保存项目内唯一的用户可读标题，descriptionMarkdown 保存完整说明与输入输出，implementation 可选 {path,line}。HTTP Interface 必须提供 title。search 用完整接口签名查找 Interface Feature 及其源码。migrateInterfaces 仅用于把当前全局 schemaVersion 4 一次迁移到 5，会把现存接口及其源码归属转为 Interface Feature Group，并移除旧的独立字段。target 可选 main/demo，默认 main；CRUD/search 限制在匹配 scope 的 Environment。", inputSchema: {
    ...targetedProject,
    action: aspectActionSchema.describe("list、read、search、create、update、delete，或一次性 migrateInterfaces"),
    path: text.optional().describe("list 使用 Environment.Domain；read/create/update/delete 使用 Environment.Domain.Aspect"),
    signature: text.optional().describe("search 必填：Interface Feature 的完整 summary/签名"),
    featureGroups: z.array(featureGroupSchema).optional().describe("Feature Group 列表；create 可省略，update 可用于替换"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, () => {
    if (args.action === "migrateInterfaces") {
      if (args.target !== "main") throw new Error("schemaVersion 是项目级字段；只能从 target=main 执行一次性接口迁移");
      return migrateLegacyInterfaces(args.project);
    }
    if (args.action === "list") {
      const [environmentName, domainName] = splitPath(requiredText(args.path, "path"), 2);
      return findDomain(readProject(args.project).data, environmentName, domainName, args.target).aspects.map((aspect) =>
        aspectListItem(environmentName, domainName, aspect));
    }
    if (args.action === "search") {
      const data = readProject(args.project).data;
      const requested = requiredText(args.signature, "signature");
      const matches = data.environments.filter((environment) => targetEnvironment(environment, args.target)).flatMap((environment) => environment.domains.flatMap((domain) => {
        return domain.aspects.flatMap((item) => {
          const feature = interfaceFeatures(item).find((candidate) => candidate.summary === requested);
          if (!feature) return [];
          const path = `${environment.name}.${domain.name}.${item.aspect}`;
          const sourcePaths = Object.entries(data.sourceOwnership).filter(([, record]) =>
            !Array.isArray(record) && record.claims.some((claim) => "owner" in claim && claim.owner.kind === "interface" && claim.owner.aspect === path && claim.owner.signature === requested),
          ).map(([sourcePath]) => sourcePath);
          return [{ path, aspect: item.aspect, featureGroups: item.featureGroups, interface: feature, sourcePaths }];
        });
      }));
      return { signature: requested, matches };
    }
    const targetPath = requiredText(args.path, "path");
    if (args.action === "read") {
      const { aspect } = findAspect(readProject(args.project).data, targetPath, args.target);
      return { ...aspect, path: targetPath };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const [environment, domainName, aspect] = splitPath(targetPath, 3);
      const domain = findDomain(data, environment, domainName, args.target);
      const featureGroups = args.featureGroups ?? [];
      const interfaceGroups = featureGroups.filter((group) => group.title === "Interface");
      if (interfaceGroups.length > 1) throw new Error("每个 Aspect 只能有一个固定的 Interface Feature Group");
      assertUniqueInterfaceSignatures(domain, targetPath, featureGroups);
      assertUniqueInterfaceTitles(data, args.target, targetPath, featureGroups);
      validateInterfaceImplementations(args.project, data, (interfaceGroups[0]?.features || []) as InterfaceFeature[], targetPath);
      domain.aspects.push({ aspect, featureGroups });
      return { created: targetPath };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const { domain, aspect } = findAspect(data, targetPath, args.target);
      if (args.featureGroups === undefined) throw new Error("至少提供 featureGroups");
      const interfaceGroups = args.featureGroups.filter((group) => group.title === "Interface");
      if (interfaceGroups.length > 1) throw new Error("每个 Aspect 只能有一个固定的 Interface Feature Group");
      assertUniqueInterfaceSignatures(domain, targetPath, args.featureGroups);
      assertUniqueInterfaceTitles(data, args.target, targetPath, args.featureGroups);
      validateInterfaceImplementations(args.project, data, (interfaceGroups[0]?.features || []) as InterfaceFeature[], targetPath);
      aspect.featureGroups = args.featureGroups;
      return { updated: targetPath };
    });
    if (args.action === "delete") return mutate(args.project, (data) => {
      const { domain, aspect } = findAspect(data, targetPath, args.target);
      domain.aspects = domain.aspects.filter((item) => item !== aspect);
      return { deleted: targetPath };
    });
    throw new Error("Aspect 不支持该 action");
  }));

  server.registerTool("source_ownership", { description: "按 action 管理带 SHA-256 和行区间的源码认领。每个区间必须直接认领给现存 Feature（owner:{kind:'feature',aspect,groupTitle,featureSummary}）或接口（owner:{kind:'interface',aspect,signature}）；Aspect 仅作为归属分组与统计维度，不是直接认领者。claim 可选用 pseudocodeSegments 在所属 Feature 行段内继续绑定伪代码片段；该字段不影响完整行覆盖。create/update 必须提交文件完整的 claims；区间不重叠且覆盖所有行。读取返回哈希漂移状态，只有显式 update 才确认新哈希。delete 只清理磁盘上已不存在文件的陈旧记录。", inputSchema: {
    ...targetedProject,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("项目内 POSIX 源码路径；read/create/update/delete 必填"),
    claims: z.array(sourceClaimSchema).optional().describe("create/update 必填：完整替换后的 Feature/接口直接归属与闭区间列表；owner 必须是现存 Feature 或接口，ranges 为 [startLine,endLine] 数组且不重叠并覆盖文件全部行；pseudocodeSegments 可选，格式为 [{range:[startLine,endLine],pseudocode}]，子段必须完全包含在本 claim 的一个 range 内且全文件不重叠"),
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
      return Object.entries(data.sourceOwnership).flatMap(([sourcePath, record]) => {
          const ownerPaths = Array.isArray(record) ? record : record.claims.map(storedClaimAspect);
        const inTarget = [...new Set(ownerPaths)].filter((ownerPath) => aspects.has(ownerPath));
        if (inTarget.length === 0) return [];
        let currentSha256: string | null = null;
        let lineCount: number | null = null;
        try {
          const current = currentSourceInfo(args.project, sourcePath);
          currentSha256 = current.sha256;
          lineCount = current.lineCount;
        } catch { /* validator reports absent or unreadable files in state */ }
        return [{
        path: sourcePath,
        aspects: inTarget.map((ownerPath) => aspects.get(ownerPath)!),
        claims: Array.isArray(record) ? [] : record.claims.filter((claim) => aspects.has(storedClaimAspect(claim))),
        sha256: Array.isArray(record) ? null : record.sha256,
        currentSha256,
        hashMatches: !Array.isArray(record) && currentSha256 !== null ? record.sha256 === currentSha256 : null,
        lineCount,
      }];
      });
    }
    if (args.action === "read") {
      const sourcePath = requiredText(args.path, "path");
      const data = readProject(args.project).data;
      const record = data.sourceOwnership[sourcePath];
      const ownerPaths = Array.isArray(record) ? record : record?.claims.map(storedClaimAspect) || [];
      const owners = [...new Set(ownerPaths)].filter((owner) => {
        try { findAspect(data, owner, args.target); return true; }
        catch { return false; }
      });
      if (!owners?.length) throw new Error(`当前 target 没有该源码认领记录：${sourcePath}`);
      let currentSha256: string | null = null, lineCount: number | null = null;
      try {
        const current = currentSourceInfo(args.project, sourcePath);
        currentSha256 = current.sha256;
        lineCount = current.lineCount;
      } catch { /* state contains a warning for missing source files */ }
      return { path: sourcePath, aspects: owners, claims: Array.isArray(record) ? [] : record?.claims || [], sha256: Array.isArray(record) ? null : record?.sha256, currentSha256, hashMatches: !Array.isArray(record) && currentSha256 !== null ? record?.sha256 === currentSha256 : null, lineCount };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const sourcePath = requiredText(args.path, "path");
      const claims = args.claims;
      if (claims === undefined) throw new Error("缺少必填参数：claims");
      const sourceInfo = ownershipSource(args.project, data, sourcePath, claims, args.target);
      if (Object.hasOwn(data.sourceOwnership, sourcePath)) throw new Error(`源码认领已存在：${sourcePath}`);
      const record = { sha256: sourceInfo.sha256, claims };
      data.sourceOwnership[sourcePath] = record;
      if (args.target === "main") data.schemaVersion = 5;
      return { created: { path: sourcePath, ...record, lineCount: sourceInfo.lineCount } };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const sourcePath = requiredText(args.path, "path");
      const claims = args.claims;
      if (claims === undefined) throw new Error("缺少必填参数：claims");
      if (!Object.hasOwn(data.sourceOwnership, sourcePath)) throw new Error(`源码认领不存在：${sourcePath}`);
      const sourceInfo = ownershipSource(args.project, data, sourcePath, claims, args.target);
      const record = { sha256: sourceInfo.sha256, claims };
      data.sourceOwnership[sourcePath] = record;
      if (args.target === "main") data.schemaVersion = 5;
      return { updated: { path: sourcePath, ...record, lineCount: sourceInfo.lineCount } };
    });
    return mutate(args.project, (data) => {
      const sourcePath = requiredText(args.path, "path");
      const record = data.sourceOwnership[sourcePath];
      if (!record) throw new Error(`源码认领不存在：${sourcePath}`);
      const projectDir = safeProjectDir(args.project)!;
      const absolute = path.resolve(projectDir, ...sourcePath.split("/"));
      if (fs.existsSync(absolute)) throw new Error("源码文件仍存在，不能删除认领；请通过 update 重新分配全部行区间");
      const ownerPaths = Array.isArray(record) ? record : record.claims.map(storedClaimAspect);
      if (!ownerPaths.some((owner) => { try { findAspect(data, owner, args.target); return true; } catch { return false; } })) throw new Error(`当前 target 没有该源码认领记录：${sourcePath}`);
      delete data.sourceOwnership[sourcePath];
      return { deleted: { path: sourcePath } };
    });
  }));

  server.registerTool("test_ownership", { description: "按 action 管理测试用例到 Feature 的直接认领和阅读卡片说明。只扫描每个 Environment 中与 src/ 并列的 test/ 目录。Interface 是 Feature 特化，owner 使用 kind='feature'、groupTitle='Interface' 和完整接口签名作为 featureSummary。测试文件使用 SHA-256；每个用例以名称和声明行段定位，scenario、input、expectedOutput、evidence 必须完整填写，卡片按示例输入、预期输出、实际测试代码、验证依据固定展示；scenario 同时作为卡片标题。当前 Feature 必须至少有一个可定位的测试，未来 Feature 可暂缺。list 会同时列出未认领用例，读取或修改都返回状态。", inputSchema: {
    ...targetedProject,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("项目内 POSIX 测试文件路径；read/create/update/delete 必填"),
    claims: z.array(testOwnershipClaimSchema).optional().describe("create/update 必填：该文件全部测试用例各自关联到一个现存 Feature；每个用例含 name、声明行 ranges、真实场景标题 scenario、示例输入 input、预期输出 expectedOutput、验证依据 evidence；四项文字均必填"),
  }, outputSchema: stateSchema }, (args) => run(args.project, args.target, () => {
    const { data } = readProject(args.project);
    const projectDir = safeProjectDir(args.project)!;
    data.testOwnership ??= {};
    const inventory = testInventory(projectDir, data.environments);
    const inTarget = (file: string) => data.environments.some(environment => targetEnvironment(environment, args.target) && (
      file.startsWith(`${environment.scope === "demo" ? `.Demo/${environment.name}` : environment.name}/test/`) ||
      (args.target === "main" && file.startsWith("tests/") && data.environments.filter(item => (item.scope || "main") === "main").length === 1)
    ));
    const validOwnerKeys = new Set(data.environments.filter(environment => targetEnvironment(environment, args.target)).flatMap(environment => environment.domains.flatMap(domain => domain.aspects.flatMap(aspect => aspect.featureGroups.flatMap(group => group.features.map(feature => JSON.stringify([`${environment.name}.${domain.name}.${aspect.aspect}`, group.title, feature.summary])))))));
    const entry = (file: string) => {
      const actual = inventory.get(file);
      if (!actual || !inTarget(file)) throw new Error(`当前 target 下不存在该测试文件：${file}`);
      const record = data.testOwnership?.[file];
      const claimed = new Map<string, TestOwner>();
      for (const claim of record?.claims || []) {
        const ownerKey = JSON.stringify([claim.owner.aspect, claim.owner.groupTitle, claim.owner.featureSummary]);
        if (!validOwnerKeys.has(ownerKey)) continue;
        for (const test of claim.tests) claimed.set(`${test.name}\0${JSON.stringify(test.ranges)}`, claim.owner);
      }
      return { ...actual, tests: actual.tests.map(({ source: _source, sourceRanges: _sourceRanges, ...test }) => ({ ...test, owner: claimed.get(`${test.name}\0${JSON.stringify(test.ranges)}`) || null })) , sha256: record?.sha256 || null, currentSha256: actual.sha256, hashMatches: record ? record.sha256 === actual.sha256 : null, claims: record?.claims || [] };
    };
    if (args.action === "list") return [...inventory.keys()].filter(inTarget).sort().map(entry);
    const testPath = requiredText(args.path, "path");
    const existing = data.testOwnership[testPath];
    if (args.action === "read") return entry(testPath);
    if (args.action === "delete") return mutate(args.project, (next) => {
      if (!inTarget(testPath)) throw new Error(`当前 target 下不存在该测试文件：${testPath}`);
      if (!next.testOwnership?.[testPath]) throw new Error(`测试认领不存在：${testPath}`);
      const nextInventory = testInventory(projectDir, next.environments);
      const removed = next.testOwnership[testPath];
      delete next.testOwnership[testPath];
      return { deleted: { path: testPath, claims: removed.claims } };
    });
    const claims = args.claims;
    if (!claims) throw new Error("create/update 必须提供完整 claims");
    if (args.action === "create" && existing) throw new Error(`测试认领已存在：${testPath}`);
    if (args.action === "update" && !existing) throw new Error(`测试认领不存在：${testPath}`);
    const actual = inventory.get(testPath);
    if (!actual || !inTarget(testPath)) throw new Error(`当前 target 下不存在该测试文件：${testPath}`);
    if (actual.tests.length === 0) throw new Error(`测试文件中没有可识别的 test/it/specify 声明：${testPath}`);
    const claimedNames = new Set<string>();
    const allFeatures = new Set(data.environments.filter(environment => targetEnvironment(environment, args.target)).flatMap(environment => environment.domains.flatMap(domain => domain.aspects.flatMap(aspect => aspect.featureGroups.flatMap(group => group.features.map(feature => JSON.stringify([{ aspect: `${environment.name}.${domain.name}.${aspect.aspect}`, groupTitle: group.title, featureSummary: feature.summary }, feature.isFuture === true])))))));
    for (const claim of claims) {
      if (!allFeatures.has(JSON.stringify([{ aspect: claim.owner.aspect, groupTitle: claim.owner.groupTitle, featureSummary: claim.owner.featureSummary }, false])) &&
          !allFeatures.has(JSON.stringify([{ aspect: claim.owner.aspect, groupTitle: claim.owner.groupTitle, featureSummary: claim.owner.featureSummary }, true]))) throw new Error(`测试归属必须指向当前 target 下现存 Feature：${claim.owner.featureSummary}`);
      for (const test of claim.tests) {
        const discovered = actual.tests.find(item => item.name === test.name && JSON.stringify(item.ranges) === JSON.stringify(test.ranges));
        if (!discovered) throw new Error(`测试用例不存在：${test.name}`);
        if (JSON.stringify(test.ranges) !== JSON.stringify(discovered.ranges)) throw new Error(`测试用例行号不匹配：${test.name}，实际声明行是 ${discovered.ranges.map(range => range.join("-")).join(", ")}`);
        const identity = `${test.name}\0${JSON.stringify(test.ranges)}`;
        if (claimedNames.has(identity)) throw new Error(`同一测试文件中的用例只能由一个 Feature 认领：${test.name}`);
        claimedNames.add(identity);
      }
    }
    if (actual.tests.some(test => !claimedNames.has(`${test.name}\0${JSON.stringify(test.ranges)}`))) throw new Error(`必须为该文件的所有测试用例建立 Feature 认领；尚缺：${actual.tests.filter(test => !claimedNames.has(`${test.name}\0${JSON.stringify(test.ranges)}`)).map(test => test.name).join("、")}`);
    return mutate(args.project, (next) => {
      next.testOwnership ??= {};
      const record = { sha256: actual.sha256, claims };
      next.testOwnership[testPath] = record;
      return { [args.action === "create" ? "created" : "updated"]: { path: testPath, ...record, lineCount: actual.lineCount } };
    });
  }));

  return server;
}

export function createMcpHandler() {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
