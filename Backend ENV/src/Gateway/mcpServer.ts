import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { safeProjectDir } from "@backend/Workspace/projectPath";
import { searchProject } from "./searchProject";

type Feature = { summary: string; descriptionMarkdown: string; isFuture: boolean; title?: string; implementation?: { path: string; line: number } | null };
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
type EnvironmentDoc = { name: string; scope?: "main" | "demo"; overview: EnvironmentOverview; domains: DomainDoc[] };
type VersionHistoryEntry = { version: string; tag?: string; title: string; changes: string[]; agentGuidance: string[] };
type VersionHistory = { agentRules: string[]; entries: VersionHistoryEntry[] };
type McpTarget = "main" | "demo";
type SourceOwner =
  | { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }
  | { kind: "interface"; aspect: string; signature: string };
type SourceClaim = { owner: SourceOwner; ranges: Array<[number, number]> };
type LegacyDemoSourceClaim = { aspect: string; ranges: Array<[number, number]> };
type StoredSourceClaim = SourceClaim | LegacyDemoSourceClaim;
type SourceOwnershipRecord = { sha256: string; claims: StoredSourceClaim[] };
type ProjectDoc = {
  schemaVersion: number;
  name: string;
  summaryMarkdown: string;
  demoSummaryMarkdown?: string;
  versionHistory?: VersionHistory;
  environments: EnvironmentDoc[];
  sourceOwnership: Record<string, SourceOwnershipRecord | string[]>;
  [key: string]: unknown;
};

const require = createRequire(import.meta.url);
const { validateDocumentRules } = require("../FileRules/public.cjs") as {
  validateDocumentRules(docsDir: string, options: { workspace: unknown }): { errors: string[]; warnings: string[] };
};
const { loadWorkspaceDocs } = require("../ProjectDocuments/loadWorkspaceDocs.cjs") as {
  loadWorkspaceDocs(docsDir: string, projectOverride?: unknown): unknown;
};

const interfaceImplementationSchema = z.object({
  path: z.string().trim().min(1).refine(value => !value.startsWith("/") && !value.includes("\\") && !value.includes("\0") && value.split("/").every(segment => segment && segment !== "." && segment !== ".."), "必须是项目内 POSIX 源码路径"),
  line: z.number().int().positive(),
}).strict();
const featureGroupSchema = z.object({
  title: z.string().trim(),
  features: z.array(z.object({
    summary: z.string().trim(),
    descriptionMarkdown: z.string().trim(),
    isFuture: z.boolean().default(false),
    title: z.string().trim().min(1).optional(),
    implementation: interfaceImplementationSchema.nullable().optional(),
  }).strict()),
}).strict();
const environmentOverviewSchema = z.object({
  description: z.string().optional(),
  dependencies: z.string().optional(),
  communication: z.string().optional(),
  startup: z.string().optional(),
}).strict();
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
    if (!sourceRoot.startsWith(sourcePrefix)) throw new Error(`源码路径不属于当前 target=${target}：${sourcePath}`);
    const sourceDomain = sourceRoot.slice(sourcePrefix.length).split("/")[0] || "";
    if (!sourceDomain || (sourceDomain !== "shared" && sourceDomain !== domainName)) {
      throw new Error(`源码必须位于对应 Domain 或 shared 目录：${sourcePath} → ${claim.owner.aspect}`);
    }
    if (claim.ranges.some(([start, end]) => !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > lineCount)) {
      throw new Error(`源码认领行区间超出文件范围（1-${lineCount}）：${sourcePath} → ${claim.owner.aspect}`);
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
  return { sha256: source.sha256, lineCount };
}

function claimsForAspect(record: SourceOwnershipRecord | string[] | undefined, aspectPath: string) {
  if (Array.isArray(record)) return record.includes(aspectPath) ? [{ aspect: aspectPath, ranges: [] as Array<[number, number]> }] : [];
  return record?.claims.filter((claim) => ("owner" in claim ? claim.owner.aspect : claim.aspect) === aspectPath) || [];
}

function claimsForInterface(record: SourceOwnershipRecord | string[] | undefined, aspectPath: string, signature: string) {
  if (Array.isArray(record)) return [];
  return record?.claims.filter((claim) => "owner" in claim && claim.owner.kind === "interface" && claim.owner.aspect === aspectPath && claim.owner.signature === signature) || [];
}

function storedClaimAspect(claim: StoredSourceClaim) {
  return "owner" in claim ? claim.owner.aspect : claim.aspect;
}

export function createMcpHandler() {
  const server = new McpServer({ name: "alpha-workspace", version: "1.8.0-alpha" });
  const text = z.string();
  const project = { project: text.describe("项目目录名") };
  const targetedProject = { ...project, target: targetSchema };

  server.registerTool("status", { description: "读取项目状态；target 可选 main/demo，成功响应总是通过结构化字段一并返回当前目标的 state。", inputSchema: targetedProject, outputSchema: stateSchema }, statusHandler);

  server.registerTool("state", { description: "读取项目状态；target 可选 main/demo，成功响应总是通过结构化字段一并返回当前目标的 state。", inputSchema: targetedProject, outputSchema: stateSchema }, statusHandler);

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

  server.registerTool("aspect", { description: "按 action 管理 Aspect 及其 Feature Group/Feature。接口是固定 Interface Feature Group 中的 Feature 特化；summary 保存完整接口签名，title 保存项目内唯一的用户可读标题，descriptionMarkdown 保存完整说明与输入输出，implementation 可选 {path,line}。HTTP Interface 必须提供 title。search 用完整接口签名查找 Interface Feature 及其源码。migrateInterfaces 仅用于把当前全局 schemaVersion 4 一次迁移到 5，会把现存接口及其源码归属转为 Interface Feature Group，并移除旧的独立字段。target 可选 main/demo，默认 main；CRUD/search 限制在匹配 scope 的 Environment。", inputSchema: {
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

  server.registerTool("source_ownership", { description: "按 action 管理带 SHA-256 和行区间的源码认领。每个区间必须直接认领给现存 Feature（owner:{kind:'feature',aspect,groupTitle,featureSummary}）或接口（owner:{kind:'interface',aspect,signature}）；Aspect 仅作为归属分组与统计维度，不是直接认领者。create/update 必须提交文件完整的 claims；区间不重叠且覆盖所有行。读取返回哈希漂移状态，只有显式 update 才确认新哈希。delete 只清理磁盘上已不存在文件的陈旧记录。", inputSchema: {
    ...targetedProject,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("项目内 POSIX 源码路径；read/create/update/delete 必填"),
    claims: z.array(sourceClaimSchema).optional().describe("create/update 必填：完整替换后的 Feature/接口直接归属与闭区间列表；owner 必须是现存 Feature 或接口，ranges 为 [startLine,endLine] 数组，所有区间须不重叠并覆盖文件全部行"),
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

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
