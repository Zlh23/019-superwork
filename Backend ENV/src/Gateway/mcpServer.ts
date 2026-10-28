import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { safeProjectDir } from "@backend/Workspace/projectPath";
import { initializeProject } from "@backend/Workspace/projectDiscovery";
import { registerHarnessReadTools } from "@backend/Harness Tools/readTools";
import { searchProject } from "./searchProject";
import { ticketAgentProjectMcpTarget } from "@backend/Harness Ticket Agent/projectMcpPolicy";

type Feature = { id: string; summary: string; descriptionMarkdown: string; isFuture: boolean; title?: string; implementation?: { path: string; line: number } | null };
type FeatureGroup = { title: string; features: Feature[] };
type AspectDoc = {
  aspect: string;
  featureGroups: FeatureGroup[];
};
type DomainDoc = {
  name: string;
  introMarkdown: string;
  aspects: AspectDoc[];
  externalInterfaces: Feature[];
};
type EnvironmentOverview = { description: string; dependencies: string; communication: string; startup: string };
type EnvironmentScript = { script: string; timeoutMs?: number; readinessUrl?: string };
type EnvironmentExecution = { build?: EnvironmentScript; install?: EnvironmentScript; start?: EnvironmentScript; versionCheck?: EnvironmentScript; devStart?: EnvironmentScript; installDirectory?: string };
type EnvironmentDoc = { name: string; overview: EnvironmentOverview; execution?: EnvironmentExecution; domains: DomainDoc[] };
type VersionHistoryEntry = { version: string; tag?: string; title: string; changes: string[]; agentGuidance: string[] };
type VersionHistory = { agentRules: string[]; entries: VersionHistoryEntry[] };
type SourceOwner = { kind: "feature"; aspect: string; groupTitle: string; featureId: string };
type PublicSourceOwner = { kind: "feature"; aspect: string; groupTitle: string; title: string };
type SourcePseudocodeSegment = { range: [number, number]; pseudocode: string };
type SourceClaim = { owner: SourceOwner; ranges: Array<[number, number]>; segmentHashes?: string[]; pseudocodeSegments?: SourcePseudocodeSegment[] };
type SourceOwnershipRecord = { sha256: string; baselineBlob?: string; claims: SourceClaim[] };
type TestOwner = { kind: "feature"; aspect: string; groupTitle: string; featureId: string };
type PublicTestOwner = { kind: "feature"; aspect: string; groupTitle: string; title: string };
type TestOwnershipClaim = { owner: TestOwner; tests: Array<{ name: string; ranges: Array<[number, number]>; declarationHashes?: string[]; sourceRanges?: Array<[number, number]>; segmentHashes?: string[]; title?: string; scenario?: string; input?: string; expectedOutput?: string; evidence?: string }> };
type TestOwnershipRecord = { sha256: string; baselineBlob?: string; claims: TestOwnershipClaim[] };
type ProjectDoc = {
  schemaVersion: number;
  name: string;
  summaryMarkdown: string;
  versionHistory?: VersionHistory;
  environments: EnvironmentDoc[];
  sourceOwnership: Record<string, SourceOwnershipRecord | string[]>;
  testOwnership?: Record<string, TestOwnershipRecord>;
  [key: string]: unknown;
};
const EXTERNAL_INTERFACE_GROUP = "外部接口";

const require = createRequire(import.meta.url);
const { validateDocumentRules } = require("../FileRules/public.cjs") as {
  validateDocumentRules(docsDir: string, options: { workspace: unknown;  }): { errors: string[]; warnings: string[] };
};
const { testInventory, createTestOwnershipRecord, buildTestOwnershipIndex } = require("../FileRules/testOwnership.cjs") as {
  testInventory(projectDir: string, environments: EnvironmentDoc[]): Map<string, { path: string; sha256: string; lineCount: number; content: string; tests: Array<{ name: string; ranges: Array<[number, number]>; sourceRanges: Array<[number, number]>; source: string }> }>;
  createTestOwnershipRecord(projectDir: string, file: string, actual: any, claims: TestOwnershipClaim[]): TestOwnershipRecord;
  buildTestOwnershipIndex(projectDir: string, environments: EnvironmentDoc[], ownership: Record<string, TestOwnershipRecord>): { warnings: string[]; projectedClaims: TestOwnershipClaim[] };
};
const { loadWorkspaceDocs } = require("../ProjectDocuments/loadWorkspaceDocs.cjs") as {
  loadWorkspaceDocs(docsDir: string, projectOverride?: unknown): unknown;
};
const { captureSourceBaseline, projectSourceOwnership } = require("../FileRules/sourceGitBaseline.cjs") as {
  captureSourceBaseline(projectDir: string, sourcePath: string, raw: Buffer): string;
  projectSourceOwnership(projectDir: string, sourcePath: string, record: SourceOwnershipRecord, currentContent: string): {
    valid: boolean; reason?: string; projectedClaims?: SourceClaim[]; pendingRanges?: Array<[number, number]>;
    deletedClaimLines?: number; ambiguousClaimLines?: number; baselineHashesMatch?: boolean; hashesKnown?: boolean; segmentHashMatches?: boolean[];
  } | null;
};

const featureImplementationSchema = z.object({
  path: z.string().trim().min(1).refine(value => !value.startsWith("/") && !value.includes("\\") && !value.includes("\0") && value.split("/").every(segment => segment && segment !== "." && segment !== ".."), "必须是项目内 POSIX 源码路径"),
  line: z.number().int().positive(),
}).strict();
const featureGroupSchema = z.object({
  title: z.string().trim(),
  features: z.array(z.object({
    summary: z.string().trim(),
    descriptionMarkdown: z.string().trim(),
    isFuture: z.boolean().default(false),
    title: z.string().trim().min(1).optional().describe("Feature 对外标题；未提供时使用 summary 作为标题"),
    previousTitle: z.string().trim().min(1).optional().describe("仅重命名时填写：当前已存在 Feature 的旧公开标题，用于保留其内部身份；不写入文档"),
    implementation: featureImplementationSchema.nullable().optional(),
  }).strict()),
}).strict();
const domainExternalFeatureSchema = featureGroupSchema.shape.features.element.extend({
  previousAspect: z.string().trim().min(1).optional().describe("仅将当前 Aspect 内的 Feature 移入 Domain 外部接口时填写：原 Environment.Domain.Aspect 路径"),
  previousGroupTitle: z.string().trim().min(1).optional().describe("与 previousAspect 配套：原 Feature Group 名称"),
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
const searchTypeSchema = z.enum(["project", "environment", "domain", "aspect", "featureGroup", "feature", "interface", "externalInterface", "source"]);
const sourceOwnerSchema = z.object({ kind: z.literal("feature"), aspect: z.string().trim().min(1), groupTitle: z.string().trim().min(1), title: z.string().trim().min(1).describe("Feature 对外标题；在指定 Aspect 和 Feature Group 内唯一定位 Feature") }).strict();
const sourceClaimSchema = z.object({
  owner: sourceOwnerSchema,
  ranges: z.array(z.tuple([z.number().int().positive(), z.number().int().positive()])),
  segmentHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).optional().describe("读取回传的代码段摘要；写入时由服务端按当前源码重算"),
  pseudocodeSegments: z.array(z.object({
    range: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    pseudocode: z.string().trim().min(1),
  }).strict()).optional(),
}).strict();
const testOwnerSchema = z.object({ kind: z.literal("feature"), aspect: z.string().trim().min(1), groupTitle: z.string().trim().min(1), title: z.string().trim().min(1).describe("Feature 对外标题；在指定 Aspect 和 Feature Group 内唯一定位 Feature") }).strict();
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
// Codex App Server does not reliably bind MCP tools whose JSON Schema contains
// tuple/prefixItems. Keep the external MCP contract unchanged, but expose
// ordinary objects for line ranges to the isolated Ticket Agent profile.
const ticketLineRangeSchema = z.object({
  start: z.number().int().positive().describe("闭区间起始行"),
  end: z.number().int().positive().describe("闭区间结束行"),
}).strict();
const ticketSourceClaimSchema = z.object({
  owner: sourceOwnerSchema,
  ranges: z.array(ticketLineRangeSchema),
  segmentHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).optional(),
  pseudocodeSegments: z.array(z.object({ range: ticketLineRangeSchema, pseudocode: z.string().trim().min(1) }).strict()).optional(),
}).strict();
const ticketTestCaseSchema = z.object({
  name: z.string().trim().min(1),
  ranges: z.array(ticketLineRangeSchema).min(1),
  scenario: z.string().trim().min(1).max(2000),
  input: z.string().trim().min(1).max(4000),
  expectedOutput: z.string().trim().min(1).max(4000),
  evidence: z.string().trim().min(1).max(2000),
}).strict();
const ticketTestOwnershipClaimSchema = z.object({
  owner: testOwnerSchema,
  tests: z.array(ticketTestCaseSchema).min(1),
}).strict();

function ticketOwnershipClaimsToTuples(name: string, claims: any[] | undefined) {
  if (!claims) return claims;
  const rangesToTuples = (ranges: Array<{ start: number; end: number }>) => ranges.map(({ start, end }) => [start, end] as [number, number]);
  if (name === "source_ownership") return claims.map((claim) => ({
    ...claim,
    ranges: rangesToTuples(claim.ranges),
    pseudocodeSegments: claim.pseudocodeSegments?.map((segment: any) => ({ ...segment, range: [segment.range.start, segment.range.end] as [number, number] })),
  }));
  if (name === "test_ownership") return claims.map((claim) => ({
    ...claim,
    tests: claim.tests.map((item: any) => ({ ...item, ranges: rangesToTuples(item.ranges) })),
  }));
  return claims;
}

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

const harnessFileBlockedDirectories = new Set([".Alpha_Workspace", ".git", ".next", ".turbo", "build", "coverage", "dist", "node_modules"]);
const harnessFileBlockedNames = /^(?:\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|id_(?:rsa|ed25519)(?:\..*)?|.*(?:secret|credentials?|service[-_]?account).*$|.*\.(?:pem|key|p12|pfx|keystore))$/i;

function resolveHarnessProjectTextFile(projectName: string, relativePath: string) {
  if (!relativePath || relativePath.includes("\\") || relativePath.includes("\0") || relativePath.startsWith("/")) {
    throw new Error("path 必须是项目内 POSIX 文件路径");
  }
  const parts = relativePath.split("/");
  if (parts.some(part => !part || part === "." || part === ".." || harnessFileBlockedDirectories.has(part) || harnessFileBlockedNames.test(part))) {
    throw new Error("项目文件路径包含禁止访问的目录或凭证文件");
  }
  const projectDir = safeProjectDir(projectName);
  if (!projectDir || !fs.existsSync(projectDir) || fs.lstatSync(projectDir).isSymbolicLink()) {
    throw new Error(`项目不存在或项目名无效：${projectName}`);
  }
  const absolute = path.resolve(projectDir, ...parts);
  const resolvedRoot = path.resolve(projectDir);
  if (!absolute.startsWith(`${resolvedRoot}${path.sep}`)) throw new Error("path 越出项目目录");
  let cursor = resolvedRoot;
  for (const part of parts) {
    cursor = path.join(cursor, part);
    const info = fs.lstatSync(cursor);
    if (info.isSymbolicLink()) throw new Error("不允许通过符号链接读取项目文件");
    if (cursor !== absolute && !info.isDirectory()) throw new Error("项目文件路径的中间部分必须是目录");
  }
  const info = fs.statSync(absolute);
  if (!info.isFile() || info.size > 250_000) throw new Error("目标必须是小于 250 KB 的普通文本文件");
  const bytes = fs.readFileSync(absolute);
  if (bytes.includes(0)) throw new Error("不允许读取二进制文件");
  let content: string;
  try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new Error("文件不是有效的 UTF-8 文本"); }
  return { relativePath, content };
}

const ticketAgentWritableExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".scss", ".html", ".json"]);
const ticketAgentBlockedDirectories = new Set([".Alpha_Workspace", ".git", ".next", ".turbo", "build", "coverage", "dist", "node_modules"]);

function resolveTicketAgentWritableFile(projectName: string, relativePath: string, allowMissing = false) {
  if (!relativePath || relativePath.includes("\\") || relativePath.includes("\0") || relativePath.startsWith("/")) {
    throw new Error("path 必须是项目内 POSIX 源码或测试文件路径");
  }
  const parts = relativePath.split("/");
  if (parts.some(part => !part || part === "." || part === ".." || ticketAgentBlockedDirectories.has(part) || harnessFileBlockedNames.test(part))) {
    throw new Error("项目文件路径包含禁止访问的目录或凭证文件");
  }
  if (!ticketAgentWritableExtensions.has(path.extname(relativePath).toLowerCase())) throw new Error("只允许修改受支持的源码、样式、HTML 或测试配置文件");
  const projectDir = safeProjectDir(projectName);
  if (!projectDir || !fs.existsSync(projectDir) || fs.lstatSync(projectDir).isSymbolicLink()) throw new Error(`项目不存在或项目名无效：${projectName}`);
  const { data } = readProject(projectName);
  const allowed = data.environments.some(environment => relativePath.startsWith(`${environment.name}/src/`) || relativePath.startsWith(`${environment.name}/test/`));
  if (!allowed) throw new Error("工单 Agent 仅可写入 Environment 的 src/ 与 test/ 目录");
  const absolute = path.resolve(projectDir, ...parts);
  const root = path.resolve(projectDir);
  if (!absolute.startsWith(`${root}${path.sep}`)) throw new Error("path 越出项目目录");
  let cursor = root;
  for (const part of parts.slice(0, -1)) {
    cursor = path.join(cursor, part);
    let info: fs.Stats;
    try { info = fs.lstatSync(cursor); }
    catch { throw new Error("源码父目录必须已存在"); }
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("不允许通过符号链接或非目录访问项目文件");
  }
  let existing: fs.Stats | null = null;
  try { existing = fs.lstatSync(absolute); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT" || !allowMissing) throw new Error("目标文件不存在或无法安全访问"); }
  if (existing && (existing.isSymbolicLink() || !existing.isFile() || existing.size > 250_000)) throw new Error("目标必须是小于 250 KB 的普通文件，且不能是符号链接");
  return { absolute, existing };
}

function writeTicketAgentProjectFile(projectName: string, relativePath: string, content: string, expectedSha256?: string) {
  const target = resolveTicketAgentWritableFile(projectName, relativePath, true);
  if (Buffer.byteLength(content, "utf8") > 250_000 || content.includes("\0")) throw new Error("写入内容不能超过 250 KB 或包含 NUL 字符");
  const current = target.existing ? fs.readFileSync(target.absolute) : null;
  if (current?.includes(0)) throw new Error("不允许覆盖二进制文件");
  if (current) {
    if (!expectedSha256 || !/^[a-f0-9]{64}$/i.test(expectedSha256)) throw new Error("覆盖现有文件必须提供 read_source 返回的 expectedSha256");
    const actual = createHash("sha256").update(current).digest("hex");
    if (actual !== expectedSha256.toLowerCase()) throw new Error("文件在读取后已变化；请重新读取并基于最新内容修改");
  } else if (expectedSha256) throw new Error("新文件不得提供 expectedSha256");
  const tempPath = path.join(path.dirname(target.absolute), `.ticket-agent-${randomUUID()}.tmp`);
  let fd: number | undefined;
  try {
    fd = fs.openSync(tempPath, "wx", target.existing ? fs.statSync(target.absolute).mode & 0o777 : 0o644);
    fs.writeFileSync(fd, content, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    // Re-check the destination after creating the temporary file to avoid replacing a symlink.
    const latest = resolveTicketAgentWritableFile(projectName, relativePath, true);
    if (Boolean(latest.existing) !== Boolean(target.existing)) throw new Error("目标文件在写入期间发生变化；请重新读取后重试");
    if (latest.existing) {
      const latestHash = createHash("sha256").update(fs.readFileSync(latest.absolute)).digest("hex");
      if (latestHash !== expectedSha256?.toLowerCase()) throw new Error("文件在写入期间发生变化；请重新读取后重试");
    }
    fs.renameSync(tempPath, target.absolute);
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd);
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
  const bytes = fs.readFileSync(target.absolute);
  return { path: relativePath, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
}

async function runTicketAgentProjectCheck(projectName: string, environmentName: string, kind: "typecheck" | "test", testPath?: string) {
  const { data } = readProject(projectName);
  if (!data.environments.some(environment => environment.name === environmentName)) throw new Error(`Environment 不存在：${environmentName}`);
  const projectDir = safeProjectDir(projectName)!;
  const environmentDir = path.join(projectDir, environmentName);
  const packagePath = path.join(environmentDir, "package.json");
  if (!fs.existsSync(packagePath) || fs.lstatSync(packagePath).isSymbolicLink()) throw new Error("该 Environment 没有可用的本地 package.json 检查入口");
  let command: string;
  let args: string[];
  let timeoutMs: number;
  if (kind === "typecheck") {
    if (testPath) throw new Error("typecheck 不接受 testPath");
    const tsc = path.join(environmentDir, "node_modules", "typescript", "bin", "tsc");
    if (!fs.existsSync(tsc)) throw new Error("Environment 未安装本地 TypeScript，不能运行类型检查");
    command = `${process.execPath} --max-old-space-size=768 node_modules/typescript/bin/tsc --noEmit`;
    args = ["--max-old-space-size=768", tsc, "--noEmit"];
    timeoutMs = 90_000;
  } else {
    if (!testPath || !testPath.startsWith(`${environmentName}/test/`) || !/\.test\.(?:mjs|cjs|js|ts|tsx)$/.test(testPath)) throw new Error("test 必须指定 Environment/test/ 下的单个 *.test 文件");
    const resolved = resolveTicketAgentWritableFile(projectName, testPath, false);
    if (!resolved.existing) throw new Error("测试文件不存在");
    const relativeTestPath = path.posix.relative(environmentName, testPath);
    const needsTsx = /\.tsx?$/.test(testPath);
    command = `${process.execPath} --max-old-space-size=512 --test${needsTsx ? " --import tsx" : ""} ${relativeTestPath}`;
    args = ["--max-old-space-size=512", "--test", ...(needsTsx ? ["--import", "tsx"] : []), relativeTestPath];
    timeoutMs = 60_000;
  }
  return new Promise<{ command: string; cwd: string; exitCode: number | null; signal: string | null; timedOut: boolean; outputLimitExceeded: boolean; output: string }>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: environmentDir,
      env: { PATH: process.env.PATH || "", HOME: process.env.HOME || "", TMPDIR: process.env.TMPDIR || "/tmp", CI: "1" },
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let outputBytes = 0;
    let timedOut = false;
    let outputLimitExceeded = false;
    let settled = false;
    const terminate = () => {
      if (child.pid && process.platform !== "win32") { try { process.kill(-child.pid, "SIGTERM"); } catch { /* process exited */ } }
      else child.kill("SIGTERM");
      const forceKill = setTimeout(() => {
        if (child.pid && process.platform !== "win32") { try { process.kill(-child.pid, "SIGKILL"); } catch { /* process exited */ } }
        else child.kill("SIGKILL");
      }, 1500);
      forceKill.unref();
    };
    const append = (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > 200_000 && !outputLimitExceeded) { outputLimitExceeded = true; terminate(); }
      if (output.length < 50_000) output += chunk.toString("utf8").slice(0, 50_000 - output.length);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timeout = setTimeout(() => { timedOut = true; terminate(); }, timeoutMs);
    child.once("error", error => { if (!settled) { settled = true; clearTimeout(timeout); reject(error); } });
    child.once("close", (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve({ command, cwd: environmentName, exitCode, signal, timedOut, outputLimitExceeded, output });
    });
  });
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
            ...(feature.implementation !== undefined ? { implementation: feature.implementation } : {}),
          })),
        }));
      }
    }
  }
  return { data: data as ProjectDoc, filePath, docsDir };
}

function asWorkspace(data: ProjectDoc) {
  return {
    projectVersionLabel: data.versionLabel || "",
    versionHistory: data.versionHistory,
    environments: data.environments.map((environment) => ({
      name: environment.name,
      overview: environmentOverview(environment),
      parts: {
        domains: environment.domains.map((domain) => ({
          name: domain.name,
          externalInterfaces: domain.externalInterfaces ?? [],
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
  const featureIds = new Set<string>();
  for (const environment of data.environments) for (const domain of environment.domains) {
    const features = [...domain.aspects.flatMap((aspect) => aspect.featureGroups.flatMap((group) => group.features)), ...(domain.externalInterfaces ?? [])];
    for (const feature of features) {
      if (!z.string().uuid().safeParse(feature.id).success) throw new Error(`Feature 缺少有效的独立 UUID：${feature.summary}`);
      if (featureIds.has(feature.id)) throw new Error(`Feature ID 重复：${feature.id}`);
      featureIds.add(feature.id);
    }
  }
  loadWorkspaceDocs(docsDir, data);
  validateDocumentRules(docsDir, { workspace: asWorkspace(data) });
}

function addFeatureIds(groups: Array<{ title: string; features: FeatureInput[] }>): FeatureGroup[] {
  return groups.map((group) => ({ ...group, features: group.features.map((input) => {
    const { previousTitle: _previousTitle, ...feature } = input;
    return { ...feature, id: randomUUID() };
  }) }));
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

function findEnvironment(data: ProjectDoc, name: string) {
  const environment = data.environments.find((item) => item.name === name);
  if (!environment) throw new Error(`Environment 不存在：${name}`);
  return environment;
}

function splitPath(value: string, segments: number) {
  const parts = value.split(".");
  if (parts.length !== segments || parts.some((part) => !part.trim() || part !== part.trim())) {
    throw new Error(`path 必须由 ${segments} 段名称用 . 分隔：${value}`);
  }
  return parts;
}

function findDomain(data: ProjectDoc, environmentName: string, domainName: string) {
  const domain = findEnvironment(data, environmentName).domains.find((item) => item.name === domainName);
  if (!domain) throw new Error(`Domain 不存在：${environmentName}.${domainName}`);
  return domain;
}

function findAspect(data: ProjectDoc, aspectPath: string) {
  const [environmentName, domainName, aspectName] = splitPath(aspectPath, 3);
  const domain = findDomain(data, environmentName, domainName);
  const aspect = domain.aspects.find((item) => item.aspect === aspectName);
  if (!aspect) throw new Error(`Aspect 不存在：${aspectPath}`);
  return { domain, aspect };
}

function findFeatureOwner(data: ProjectDoc, owner: Pick<SourceOwner, "featureId">) {
  for (const environment of data.environments) for (const domain of environment.domains) {
    for (const aspect of domain.aspects) for (const group of aspect.featureGroups) {
      const feature = group.features.find((item) => item.id === owner.featureId);
      if (feature) return { environment, domain, feature, aspect: `${environment.name}.${domain.name}.${aspect.aspect}`, groupTitle: group.title };
    }
    const external = (domain.externalInterfaces ?? []).find((item) => item.id === owner.featureId);
    if (external) return { environment, domain, feature: external, aspect: `${environment.name}.${domain.name}`, groupTitle: EXTERNAL_INTERFACE_GROUP };
  }
  throw new Error(`Feature ID 不存在：${owner.featureId}`);
}

function publicFeatureTitle(feature: Pick<Feature, "title" | "summary">) {
  return feature.title?.trim() || feature.summary.trim();
}

type FeatureInput = Omit<Feature, "id"> & { previousTitle?: string };

function preserveFeatureIdsByTitle(groups: Array<{ title: string; features: FeatureInput[] }>, previousGroups: FeatureGroup[]) {
  const previous = previousGroups.flatMap((group) => group.features.map((feature) => ({ groupTitle: group.title, feature, used: false })));
  return groups.map((group) => ({
    ...group,
    features: group.features.map((input) => {
      const { previousTitle, ...feature } = input;
      const selector = previousTitle?.trim() || publicFeatureTitle(feature);
      const sameGroup = previous.filter((item) => !item.used && item.groupTitle === group.title && publicFeatureTitle(item.feature) === selector);
      const matches = sameGroup.length ? sameGroup : previous.filter((item) => !item.used && publicFeatureTitle(item.feature) === selector);
      if (matches.length > 1) throw new Error(`Feature 标题不唯一，无法保留内部身份：${selector}`);
      const existing = matches[0];
      if (existing) existing.used = true;
      return { ...feature, id: existing?.feature.id || randomUUID() };
    }),
  }));
}

function findFeatureByPublicTitle(data: ProjectDoc, owner: PublicSourceOwner | PublicTestOwner) {
  const candidates: Array<{ feature: Feature; aspect: string; groupTitle: string }> = [];
  for (const environment of data.environments) for (const domain of environment.domains) {
    for (const aspect of domain.aspects) {
      const aspectPath = `${environment.name}.${domain.name}.${aspect.aspect}`;
      if (aspectPath !== owner.aspect) continue;
      for (const group of aspect.featureGroups) if (group.title === owner.groupTitle) {
        for (const feature of group.features) if (publicFeatureTitle(feature) === owner.title) candidates.push({ feature, aspect: aspectPath, groupTitle: group.title });
      }
    }
    const domainPath = `${environment.name}.${domain.name}`;
    if (domainPath === owner.aspect && owner.groupTitle === EXTERNAL_INTERFACE_GROUP) {
      for (const feature of domain.externalInterfaces ?? []) if (publicFeatureTitle(feature) === owner.title) candidates.push({ feature, aspect: domainPath, groupTitle: EXTERNAL_INTERFACE_GROUP });
    }
  }
  if (candidates.length === 0) throw new Error(`找不到 Feature：${owner.aspect} / ${owner.groupTitle} / ${owner.title}`);
  if (candidates.length > 1) throw new Error(`Feature 标题在指定范围内不唯一：${owner.aspect} / ${owner.groupTitle} / ${owner.title}`);
  const match = candidates[0];
  return { kind: "feature" as const, aspect: match.aspect, groupTitle: match.groupTitle, featureId: match.feature.id };
}

function resolvePublicClaimOwners(data: ProjectDoc, claims: any[] | undefined) {
  return claims?.map((claim) => ({
    ...claim,
    owner: findFeatureByPublicTitle(data, claim.owner as PublicSourceOwner | PublicTestOwner),
  }));
}

function publicizeMcpValue(value: unknown, data?: ProjectDoc): unknown {
  if (Array.isArray(value)) return value.map((item) => publicizeMcpValue(item, data));
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    if ((key === "id" && typeof record.summary === "string" && typeof record.descriptionMarkdown === "string") || key === "previousTitle") continue;
    if (key === "featureId" && record.kind === "feature") continue;
    result[key] = publicizeMcpValue(item, data);
  }
  if (record.kind === "feature" && typeof record.featureId === "string") {
    let title = "（Feature 已不存在）";
    try { if (data) title = publicFeatureTitle(findFeatureOwner(data, { featureId: record.featureId }).feature); } catch { /* redact the internal ID even for stale claims */ }
    result.title = title;
  }
  if (typeof record.id === "string" && typeof record.summary === "string" && typeof record.descriptionMarkdown === "string") {
    result.title = typeof record.title === "string" && record.title.trim() ? record.title : record.summary;
  }
  return result;
}

async function publicizeMcpResult(result: any, projectName?: string) {
  let data: ProjectDoc | undefined;
  try { if (projectName) data = readProject(projectName).data; } catch { /* redact UUIDs even if project lookup fails */ }
  const updated = { ...result };
  if (Array.isArray(result?.content)) updated.content = result.content.map((block: any) => {
    if (block?.type !== "text" || typeof block.text !== "string") return block;
    try { return { ...block, text: JSON.stringify(publicizeMcpValue(JSON.parse(block.text), data), null, 2) }; }
    catch {
      if (!result.isError || !data) return block;
      let text = block.text;
      for (const environment of data.environments) for (const domain of environment.domains) {
        const features = [...domain.aspects.flatMap((aspect) => aspect.featureGroups.flatMap((group) => group.features)), ...(domain.externalInterfaces ?? [])];
        for (const feature of features) text = text.replaceAll(feature.id, publicFeatureTitle(feature));
      }
      return { ...block, text };
    }
  });
  if (result?.structuredContent !== undefined) updated.structuredContent = publicizeMcpValue(result.structuredContent, data);
  return updated;
}

type ProjectState = { project: string; warnings: string[] };

const stateSchema = z.object({ state: z.object({ project: z.string(), warnings: z.array(z.string()) }) });

function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function stateResult(state: ProjectState) {
  return { structuredContent: { state }, content: [{ type: "text" as const, text: JSON.stringify(state, null, 2) }] };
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

function errorResult(error: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
}

function readProjectState(projectName: string): ProjectState {
  const { data, docsDir } = readProject(projectName);
  const diagnostics = validateDocumentRules(docsDir, { workspace: asWorkspace(data) });
  return { project: projectName, warnings: diagnostics.warnings };
}

function statusHandler(args: { project: string }) {
  try {
    const state = readProjectState(args.project);
    return stateResult(state);
  }
  catch (error) { return errorResult(error); }
}

function versionHistoryResult(value: { versionHistory: VersionHistory } | { entry: VersionHistoryEntry }) {
  return jsonResult("versionHistory" in value ? value.versionHistory : value.entry);
}

function versionHistoryHandler(args: { project: string; action: "read" | "search" | "replace"; version?: string; versionHistory?: VersionHistory }) {
  try {
    if (args.action === "search") {
      const version = requiredText(args.version, "version").trim();
      const history = readProject(args.project).data.versionHistory ?? { agentRules: [], entries: [] };
      const matches = history.entries.filter((entry) => entry.version === version);
      if (matches.length === 0) throw new Error(`版本历史不存在：${version}`);
      if (matches.length > 1) throw new Error(`版本名不唯一，无法精确检索：${version}`);
      return versionHistoryResult({ entry: matches[0] });
    }
    const versionHistory = args.action === "read"
      ? readProject(args.project).data.versionHistory ?? { agentRules: [], entries: [] }
      : mutate(args.project, (data) => {
        data.versionHistory = versionHistorySchema.parse(args.versionHistory);
        return data.versionHistory;
      });
    return versionHistoryResult({ versionHistory });
  } catch (error) {
    return errorResult(error);
  }
}

async function run<T>(action: () => T | Promise<T>) {
  try {
    const value = await action();
    return jsonResult(value);
  }
  catch (error) { return errorResult(error); }
}

const actionSchema = z.enum(["list", "read", "create", "update", "delete"]);
const aspectActionSchema = z.enum(["list", "read", "search", "create", "update", "delete"]);
const environmentActionSchema = z.enum(["list", "read", "create", "update", "delete", "configure"]);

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

function sourceRangeHashes(content: string, ranges: Array<[number, number]>) {
  const lines = content.split("\n");
  return ranges.map(([start, end]) => createHash("sha256").update(lines.slice(start - 1, end).join("\n"), "utf8").digest("hex"));
}

function sourceClaimHashStatus(record: SourceOwnershipRecord | string[] | undefined, source: ReturnType<typeof currentSourceInfo>) {
  if (!record || Array.isArray(record)) return { changedRanges: [] as Array<[number, number]>, segmentHashMatches: [] as boolean[], hashesKnown: false, legacyFileChanged: false, hashMatches: false, projectedClaims: undefined as SourceClaim[] | undefined, pendingRanges: [] as Array<[number, number]>, deletedClaimLines: 0, ambiguousClaimLines: 0, baselineError: undefined as string | undefined };
  const changedRanges: Array<[number, number]> = [];
  const segmentHashMatches: boolean[] = [];
  let hashesKnown = true;
  for (const claim of record.claims) {
    const currentHashes = sourceRangeHashes(source.content, claim.ranges);
    if (!claim.segmentHashes || claim.segmentHashes.length !== claim.ranges.length) {
      hashesKnown = false;
      continue;
    }
    claim.ranges.forEach((range, index) => {
      const matches = claim.segmentHashes![index] === currentHashes[index];
      segmentHashMatches.push(matches);
      if (!matches) changedRanges.push(range);
    });
  }
  return { changedRanges, segmentHashMatches, hashesKnown, legacyFileChanged: !hashesKnown && record.sha256 !== source.sha256, hashMatches: changedRanges.length === 0 && (hashesKnown || record.sha256 === source.sha256), projectedClaims: undefined as SourceClaim[] | undefined, pendingRanges: [] as Array<[number, number]>, deletedClaimLines: 0, ambiguousClaimLines: 0, baselineError: undefined as string | undefined };
}

function sourceBaselineStatus(projectName: string, sourcePath: string, record: SourceOwnershipRecord | string[] | undefined, source: ReturnType<typeof currentSourceInfo>) {
  const fallback = sourceClaimHashStatus(record, source);
  if (!record || Array.isArray(record) || !record.baselineBlob) return fallback;
  const projectDir = safeProjectDir(projectName);
  if (!projectDir) return { ...fallback, hashMatches: false, baselineError: "项目目录不存在" };
  const projection = projectSourceOwnership(projectDir, sourcePath, record, source.content);
  if (!projection?.valid) return { ...fallback, hashMatches: false, baselineError: projection?.reason || "Git 基线不可用" };
  return {
    ...fallback,
    changedRanges: projection.pendingRanges || [],
    segmentHashMatches: projection.segmentHashMatches || [],
    hashesKnown: projection.hashesKnown === true,
    legacyFileChanged: false,
    hashMatches: (projection.pendingRanges?.length || 0) === 0 && projection.deletedClaimLines === 0 && projection.ambiguousClaimLines === 0 && projection.baselineHashesMatch === true,
    projectedClaims: projection.projectedClaims?.map(({ segmentHashes: _segmentHashes, ...claim }) => claim),
    pendingRanges: projection.pendingRanges || [],
    deletedClaimLines: projection.deletedClaimLines || 0,
    ambiguousClaimLines: projection.ambiguousClaimLines || 0,
    baselineError: undefined,
  };
}

function withSourceSegmentHashes(claims: SourceClaim[], content: string): SourceClaim[] {
  return claims.map((claim) => ({
    ...claim,
    segmentHashes: sourceRangeHashes(content, claim.ranges),
  }));
}

function createConfirmedSourceRecord(projectName: string, sourcePath: string, sourceInfo: Pick<ReturnType<typeof currentSourceInfo>, "sha256" | "content" | "raw">, claims: SourceClaim[]): SourceOwnershipRecord {
  const projectDir = safeProjectDir(projectName);
  if (!projectDir) throw new Error(`项目目录不存在：${projectName}`);
  const latest = currentSourceInfo(projectName, sourcePath);
  if (latest.sha256 !== sourceInfo.sha256) throw new Error(`源码在认领计算期间发生变化，请重新读取后再提交：${sourcePath}`);
  const baselineBlob = captureSourceBaseline(projectDir, sourcePath, sourceInfo.raw);
  return { sha256: sourceInfo.sha256, baselineBlob, claims: withSourceSegmentHashes(claims, sourceInfo.content) };
}

function verifyConfirmedSourceRecord(projectName: string, sourcePath: string) {
  try {
    const { data } = readProject(projectName);
    const record = data.sourceOwnership[sourcePath];
    const source = currentSourceInfo(projectName, sourcePath);
    const status = sourceBaselineStatus(projectName, sourcePath, Array.isArray(record) ? undefined : record, source);
    const coverage = ownershipSource(projectName, data, sourcePath, Array.isArray(record) ? [] : record.claims);
    const verified = !Array.isArray(record) && Boolean(record.baselineBlob) && record.sha256 === source.sha256 &&
      status.hashMatches && status.pendingRanges.length === 0 && status.deletedClaimLines === 0 && status.ambiguousClaimLines === 0 && coverage.sha256 === source.sha256;
    return { verified, sha256: source.sha256, baselineBlob: Array.isArray(record) ? null : record.baselineBlob || null, changedRanges: status.changedRanges, pendingRanges: status.pendingRanges, deletedClaimLines: status.deletedClaimLines, ambiguousClaimLines: status.ambiguousClaimLines };
  } catch (error) {
    return { verified: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function interfaceFeatures(aspect: AspectDoc): Feature[] {
  return aspect.featureGroups.find((group) => group.title === "Interface")?.features ?? [];
}
function contractFeatures(aspect: AspectDoc): Array<{ feature: Feature; groupTitle: string }> {
  return interfaceFeatures(aspect).map((feature) => ({ feature, groupTitle: "Interface" }));
}
function domainContracts(domain: DomainDoc): Array<{ feature: Feature; groupTitle: string }> {
  return (domain.externalInterfaces ?? []).map((feature) => ({ feature, groupTitle: EXTERNAL_INTERFACE_GROUP }));
}
function validateAspectFeatureGroups(_aspectName: string, featureGroups: FeatureGroup[]) {
  const externalGroups = featureGroups.filter((group) => group.title === EXTERNAL_INTERFACE_GROUP);
  if (externalGroups.length) throw new Error("「外部接口」Feature Group 是 Domain 直属条目，不能放在 Aspect 中");
}
function assertUniqueInterfaceSignatures(domain: DomainDoc, currentAspectPath: string, featureGroups: FeatureGroup[]) {
  const candidate = featureGroups.filter((group) => group.title === "Interface" || group.title === EXTERNAL_INTERFACE_GROUP).flatMap((group) => group.features);
  const signatures = new Set<string>();
  for (const feature of candidate) {
    const signature = feature.summary.trim();
    if (signatures.has(signature)) throw new Error(`Interface Feature 签名重复：${signature}`);
    signatures.add(signature);
  }
  for (const aspect of domain.aspects) {
    if (`${currentAspectPath.split(".").slice(0, 2).join(".")}.${aspect.aspect}` === currentAspectPath) continue;
    for (const { feature } of contractFeatures(aspect)) {
      if (signatures.has(feature.summary.trim())) throw new Error(`接口签名必须在同一 Domain 内唯一：${feature.summary}`);
    }
  }
  if (currentAspectPath.split(".").length === 3) for (const { feature } of domainContracts(domain)) {
    if (signatures.has(feature.summary.trim())) throw new Error(`接口签名必须在同一 Domain 内唯一：${feature.summary}`);
  }
}

function assertUniqueFeatureTitles(data: ProjectDoc, currentAspectPath: string, featureGroups: FeatureGroup[]) {
  const candidate = featureGroups.flatMap((group) => group.features);
  const titles = new Set<string>();
  for (const feature of candidate) {
    const title = feature.title?.trim();
    if (!title) continue;
    if (titles.has(title)) throw new Error(`Interface 标题在项目内重复：${title}`);
    titles.add(title);
  }
  for (const environment of data.environments) {
    for (const domain of environment.domains) {
      for (const aspect of domain.aspects) {
        const aspectPath = `${environment.name}.${domain.name}.${aspect.aspect}`;
        if (aspectPath === currentAspectPath) continue;
        for (const feature of aspect.featureGroups.flatMap((group) => group.features)) {
          const title = feature.title?.trim();
          if (title && titles.has(title)) throw new Error(`Interface 标题在项目内重复：${title}`);
        }
      }
      if (`${environment.name}.${domain.name}` !== currentAspectPath) for (const feature of domain.externalInterfaces ?? []) {
        const title = feature.title?.trim();
        if (title && titles.has(title)) throw new Error(`Interface 标题在项目内重复：${title}`);
      }
    }
  }
}

function validateFeatureImplementations(projectName: string, data: ProjectDoc, featureGroups: FeatureGroup[], aspectPath: string, previousGroups: FeatureGroup[] = []) {
  for (const group of featureGroups) for (const feature of group.features) {
    if (!feature.implementation) continue;
    const previous = previousGroups.find(item => item.title === group.title)?.features.find(item => item.id === feature.id);
    if (previous && JSON.stringify(previous.implementation ?? null) === JSON.stringify(feature.implementation)) continue;
    const { lineCount } = currentSourceInfo(projectName, feature.implementation.path);
    if (feature.implementation.line > lineCount) throw new Error(`Feature 实现行号超出源码范围：${feature.summary} → ${feature.implementation.path}:${feature.implementation.line}（文件共 ${lineCount} 行）`);
    const ownsLine = claimsForFeature(data.sourceOwnership[feature.implementation.path], feature.id)
      .some(claim => claim.ranges.some(([start, end]) => feature.implementation!.line >= start && feature.implementation!.line <= end));
    if (!ownsLine) throw new Error(`Feature 实现位置必须位于该 Feature 直接认领的源码行内：${feature.summary} → ${aspectPath} / ${feature.implementation.path}:${feature.implementation.line}`);
  }
}

function ownershipSource(projectName: string, data: ProjectDoc, sourcePath: string, claims: SourceClaim[]) {
  if (!sourcePath || sourcePath.includes("\\") || sourcePath.includes("\0") || path.posix.isAbsolute(sourcePath) ||
      path.posix.normalize(sourcePath) !== sourcePath || sourcePath.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error(`源码路径无效：${sourcePath}`);
  }
  if (!claims.length) throw new Error("源码认领至少需要一个 Feature");
  let source: ReturnType<typeof currentSourceInfo>;
  try { source = currentSourceInfo(projectName, sourcePath); }
  catch { throw new Error(`源码文件不存在、无法安全读取或路径越界：${sourcePath}`); }
  const sourceRoot = path.relative(fs.realpathSync(safeProjectDir(projectName)!), source.absolute).replace(/\\/g, "/");
  const lineCount = source.lineCount;
  const sorted = [] as Array<{ start: number; end: number; aspect: string }>;
  const sortedPseudocodeRanges = [] as Array<{ start: number; end: number }>;
  const owners = new Set<string>();
  for (const claim of claims) {
    const ownerKey = claim.owner.featureId;
    if (owners.has(ownerKey)) throw new Error(`源码认领中的直接归属重复：${sourcePath} → ${ownerKey}`);
    owners.add(ownerKey);
    const resolvedOwner = findFeatureOwner(data, claim.owner);
    const { domain, environment, feature } = resolvedOwner;
    claim.owner.aspect = resolvedOwner.aspect;
    claim.owner.groupTitle = resolvedOwner.groupTitle;
    const [environmentName, domainName] = resolvedOwner.aspect.split(".");
    const sourcePrefix = `${environment.name}/src/`;
    const rootPythonSource = data.environments.length === 1 && /(?:\.py|\.i3\.conf\.example|\.service)$/i.test(sourcePath) && !sourcePath.startsWith("tests/");
    if (!sourceRoot.startsWith(sourcePrefix) && !rootPythonSource) throw new Error(`源码路径不属于项目 Environment：${sourcePath}`);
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
        throw new Error(`伪代码子段必须是文件范围内的闭区间，并完整位于同一 Feature认领段内：${sourcePath} 第 ${start}-${end} 行`);
      }
      sortedPseudocodeRanges.push({ start, end });
    }
    for (const [start, end] of claim.ranges) sorted.push({ start, end, aspect: claim.owner.aspect });
  }
  sorted.sort((left, right) => left.start - right.start || left.end - right.end);
  let expected = 1;
  for (const range of sorted) {
    if (range.start < expected) throw new Error(`源码认领行区间重叠：${sourcePath} 第 ${range.start} 行`);
    if (range.start > expected) throw new Error(`源码存在未被 Feature认领的行：${sourcePath} 第 ${expected}-${range.start - 1} 行`);
    expected = range.end + 1;
  }
  if (expected <= lineCount) throw new Error(`源码存在未被 Feature认领的行：${sourcePath} 第 ${expected}-${lineCount} 行`);
  if (lineCount === 0 && sorted.length !== 0) throw new Error(`零行源码不能声明行区间：${sourcePath}`);
  sortedPseudocodeRanges.sort((left, right) => left.start - right.start || left.end - right.end);
  for (let index = 1; index < sortedPseudocodeRanges.length; index += 1) {
    if (sortedPseudocodeRanges[index].start <= sortedPseudocodeRanges[index - 1].end) {
      throw new Error(`伪代码子段不能重叠：${sourcePath} 第 ${sortedPseudocodeRanges[index].start} 行`);
    }
  }
  return { sha256: source.sha256, lineCount, content: source.content, raw: source.raw };
}

function claimsForAspect(record: SourceOwnershipRecord | string[] | undefined, aspectPath: string) {
  if (Array.isArray(record)) return record.includes(aspectPath) ? [{ aspect: aspectPath, ranges: [] as Array<[number, number]> }] : [];
  return record?.claims.filter((claim) => claim.owner.aspect === aspectPath) || [];
}

function claimsForFeature(record: SourceOwnershipRecord | string[] | undefined, featureId: string) {
  if (Array.isArray(record)) return [];
  return record?.claims.filter((claim) => claim.owner.featureId === featureId) || [];
}

function storedClaimAspect(claim: SourceClaim) {
  return claim.owner.aspect;
}

type McpProfile = "external" | "harness" | "ticket-agent-project" | "ticket-agent-release-project";
function createMcpServer(profile: McpProfile = "external", projectScope?: string) {
  const isTicketAgentProject = profile === "ticket-agent-project" || profile === "ticket-agent-release-project";
  const isTicketAgentRelease = profile === "ticket-agent-release-project";
  const serverName = profile === "harness" ? "alpha-workspace-harness" : isTicketAgentProject ? `alpha-workspace-harness-${profile}` : "alpha-workspace";
  const server = new McpServer({ name: serverName, version: "1.24.0-alpha" });
  const text = z.string();
  const project = { project: text.describe("项目目录名") };
  const registrationServer = new Proxy(server, {
    get(target, property) {
      if (property === "registerTool") return (name: string, ...args: unknown[]) => {
        const ticketAlias = isTicketAgentProject ? ticketAgentProjectMcpTarget(name, isTicketAgentRelease) : undefined;
        if (profile === "external" || profile === "harness" || ticketAlias) {
          if (typeof args.at(-1) === "function") {
            const metadata = args[0] as { description?: string; inputSchema?: Record<string, unknown> };
            if ((profile === "harness" || isTicketAgentProject) && projectScope && isTicketAgentProject && metadata?.inputSchema) {
              const { project: _project, ...scopedSchema } = metadata.inputSchema;
              if (name === "aspect" && scopedSchema.action) scopedSchema.action = z.enum(["read", "update"]).describe("只允许读取或更新现有 Aspect Feature");
              if (name === "domain") {
                args[0] = {
                  ...metadata,
                  description: "工单执行者专用项目 MCP。读取或更新现有 Domain 直属的外部接口 Feature；不允许创建/删除 Domain，也不修改 Domain 描述或普通 Aspect。更新时完整替换 externalInterfaces。",
                  inputSchema: {
                    action: z.enum(["read", "update"]).describe("读取 Domain，或更新其外部接口列表"),
                    path: text.describe("Environment.Domain 路径"),
                    externalInterfaces: z.array(featureGroupSchema.shape.features.element).optional().describe("update 必填：完整的 Domain 外部接口 Feature 列表"),
                  },
                };
              }
              const ticketOwnershipSchema = name === "source_ownership"
                ? { action: actionSchema.describe("list、read、create、update 或 delete"), path: text.optional(), claims: z.array(ticketSourceClaimSchema).optional() }
                : name === "test_ownership"
                  ? { action: actionSchema.describe("list、read、create、update 或 delete"), path: text.optional(), claims: z.array(ticketTestOwnershipClaimSchema).optional() }
                  : null;
              if (name === "domain") {
                // Keep the Domain MCP's deliberately narrow read/update schema above.
              } else if (ticketOwnershipSchema) {
                const kind = name === "source_ownership" ? "源码" : "测试";
                args[0] = {
                  ...metadata,
                  description: `工单执行者专用项目 MCP。管理${kind}认领；所有闭区间行段参数均使用 {start,end} 对象，服务端会转换为项目认领格式。`,
                  inputSchema: ticketOwnershipSchema,
                };
              } else {
                args[0] = { ...metadata, description: `工单执行者专用项目 MCP。${metadata.description || ""}`, inputSchema: scopedSchema };
              }
            }
            const handler = args.at(-1) as (toolArgs: { project?: string; action?: string; path?: string; externalInterfaces?: FeatureInput[]; claims?: any[]; [key: string]: any }, ...rest: unknown[]) => unknown;
            args[args.length - 1] = async (toolArgs: { project?: string; action?: string; path?: string; externalInterfaces?: FeatureInput[]; claims?: any[]; [key: string]: any }, ...rest: unknown[]) => {
              const targetProject = isTicketAgentProject || profile === "harness" ? projectScope : toolArgs?.project;
              const invoke = async (nextArgs: typeof toolArgs) => {
                const result = await handler(nextArgs, ...rest);
                return profile === "external" ? publicizeMcpResult(result, targetProject) : result;
              };
              if (profile === "harness" && toolArgs?.project !== projectScope) return errorResult(new Error(`Harness MCP 会话只允许访问项目：${projectScope}`));
              if (isTicketAgentProject && name === "aspect" && toolArgs?.action !== "read" && toolArgs?.action !== "update") return errorResult(new Error("Harness Ticket Agent MCP 的 Aspect 工具只允许 read 或 update"));
              if (isTicketAgentProject && name === "domain") {
                if (toolArgs?.action !== "read" && toolArgs?.action !== "update") return errorResult(new Error("Harness Ticket Agent MCP 的 Domain 工具只允许 read 或 update"));
                if (toolArgs.action === "update") {
                  if (!Array.isArray(toolArgs.externalInterfaces)) return errorResult(new Error("更新 Domain 外部接口时必须提供完整的 externalInterfaces 列表"));
                  try {
                    const [environmentName, domainName] = splitPath(requiredText(toolArgs.path, "path"), 2);
                    const currentDomain = findDomain(readProject(projectScope!).data, environmentName, domainName);
                    return invoke({ ...toolArgs, introMarkdown: currentDomain.introMarkdown, project: projectScope });
                  } catch (error) {
                    return errorResult(error);
                  }
                }
              }
              let claims = toolArgs.claims;
              if ((name === "source_ownership" || name === "test_ownership") && claims) {
                try {
                  claims = resolvePublicClaimOwners(readProject(targetProject!).data, claims);
                  if (isTicketAgentProject) claims = ticketOwnershipClaimsToTuples(name, claims);
                } catch (error) { return errorResult(error); }
              }
              return invoke({ ...toolArgs, ...(claims ? { claims } : {}), project: targetProject });
            };
          }
          return (target.registerTool as (...toolArgs: unknown[]) => unknown)(ticketAlias || name, ...args);
        }
        return undefined;
      };
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as typeof server;

  registrationServer.registerTool("state", { description: "读取项目状态；成功响应总是通过结构化字段一并返回当前 state。", inputSchema: project, outputSchema: stateSchema }, statusHandler);

  if (profile === "harness" || isTicketAgentProject) {
    registerHarnessReadTools(registrationServer, {
      projectSchema: project,
      run,
      readProject,
      requiredText,
      resolveHarnessProjectTextFile,
    });
  }

  if (isTicketAgentProject) {
    registrationServer.registerTool("write_source", { description: "工单执行者专用源码写入工具。仅允许已登记 Environment 下的 src/ 与 test/ 目录，覆盖前必须先完整 read_source 并传回其 sha256；新建文件无需 sha256。限制单文件 250 KB，拒绝元数据、依赖目录、凭证和符号链接。", inputSchema: {
      ...project,
      path: z.string().min(1).describe("项目根目录下 Environment/src/ 或 Environment/test/ 中的 POSIX 路径"),
      content: z.string().max(250_000).describe("完整文件内容，最多 250 KB"),
      expectedSha256: z.string().regex(/^[a-f0-9]{64}$/i).optional().describe("覆盖现有文件时必填：最近一次 read_source 返回的完整文件 sha256；新建文件省略"),
    } }, (args) => run(() => writeTicketAgentProjectFile(args.project, args.path, args.content, args.expectedSha256)));
    registrationServer.registerTool("run_check", { description: "工单执行者专用验证工具。只运行固定的本地 TypeScript 类型检查，或一个 Environment/test/ 下的单个 *.test 文件。类型检查内存上限 768 MB、超时 90 秒；单测内存上限 512 MB、超时 60 秒；输出上限 200 KB。不会执行 package scripts 或任意命令。", inputSchema: {
      ...project,
      environment: z.string().min(1).describe("已登记 Environment 名称"),
      kind: z.enum(["typecheck", "test"]).describe("运行本地 TypeScript tsc --noEmit，或单个指定测试文件"),
      testPath: z.string().optional().describe("kind=test 时必填：Environment/test/ 下的单个 *.test 文件路径；typecheck 时省略"),
    } }, (args) => run(() => runTicketAgentProjectCheck(args.project, args.environment, args.kind, args.testPath)));
  }

  registrationServer.registerTool("project", { description: "为 projects 根目录下已存在且尚未登记的项目初始化 Alpha Workspace 文档入口。仅 action=initialize；拒绝路径穿越、符号链接、已有注册或非空冲突文档目录，不扫描源码、不生成 Environment/Feature。成功响应仅返回初始化结果。", inputSchema: {
    ...project,
    action: z.literal("initialize"),
    summaryMarkdown: z.string().trim().min(1).describe("用户确认的项目对外简介；初始化不会替用户推断"),
  } }, (args) => run(() => initializeProject(args.project, args.summaryMarkdown)));

  registrationServer.registerTool("version_history", { description: "读取、按完整版本名精确检索或人工替换项目保存在 Alpha Workspace 中的结构化版本历史。search 只返回一个匹配版本条目，无匹配时返回 MCP 错误；read/replace 返回完整历史。响应仅返回版本历史结果。不会自动迁移或生成历史内容。", inputSchema: {
    ...project,
    action: z.enum(["read", "search", "replace"]).describe("read 读取完整历史；search 按完整版本名精确检索一个条目；replace 完整替换历史值"),
    version: z.string().optional().describe("search 必填：完整版本名，例如 Alpha 1.5；首尾空格会被忽略"),
    versionHistory: versionHistorySchema.optional().describe("replace 必填的完整版本历史对象"),
  } }, versionHistoryHandler);

  if (isTicketAgentRelease) {
    registrationServer.registerTool("release_metadata", { description: "仅用于版本更新工单：读取或更新项目工具栏中的 Alpha versionLabel。不得通过此工具修改 Alpha 主/次版本线；版本号和 tag 必须与 version_history 及 Git tag 相符。", inputSchema: {
      ...project,
      action: z.enum(["read", "update"]),
      versionLabel: z.string().trim().min(1).max(80).optional(),
    } }, (args) => run(() => {
      if (args.action === "read") return { versionLabel: readProject(args.project).data.versionLabel || "" };
      const versionLabel = requiredText(args.versionLabel, "versionLabel").trim();
      return mutate(args.project, (data) => {
        data.versionLabel = versionLabel;
        return { versionLabel };
      });
    }));
  }

  registrationServer.registerTool("search", { description: "在项目文档中混合搜索 Environment、Domain、普通 Aspect、Feature Group、Feature、内部 Interface、Domain 直属外部接口和源码路径。外部接口与普通 Aspect 分开返回，不创建特殊 Domain Aspect。关键词检索支持精确名称、签名和路径；本地 Embedding API 可用时同时执行语义向量检索并融合排序。返回有限结果与命中片段；命中的 Feature 附带摘要和详情，不返回整份项目文档。Embedding API 不可用时回退到关键词结果并在结果中说明检索模式和诊断。", inputSchema: {
    ...project,
    query: z.string().trim().min(1).max(500).describe("关键词、完整短语或自然语言片段"),
    types: z.array(searchTypeSchema).min(1).optional().describe("可选实体类型过滤；省略时搜索全部类型"),
    limit: z.number().int().min(1).max(20).default(8).describe("最多返回多少条，默认 8，最大 20"),
  } }, (args) => run(async () => {
    const { data } = readProject(args.project);
    return searchProject(args.project, data, args.query, args.types, args.limit);
  }));

  registrationServer.registerTool("environment", { description: "按 action 管理 Environment、项目展示配置和受控 Bash 脚本。list 和所有 CRUD 操作全部 Environment。overview 使用 description、dependencies、communication、startup 四个独立字段；execution 可分别登记 build/install/start、版本检测 versionCheck、DEV 开发启动 devStart 的完整脚本文本及安装目录。脚本由 Backend 保存并执行；UI 只读展示，阶段请求只传固定 stage/mode，不得传脚本、参数或工作目录。版本检查可由 Backend 静默执行；普通安装/启动要求版本匹配。configure 可更新项目简介与 versionLabel；项目 name 固定为项目目录名，不接受独立展示名。delete 会级联删除文档子项。响应仅返回 Environment 操作结果。", inputSchema: {
    ...project,
    action: environmentActionSchema.describe("list、read、create、update、delete 或 configure"),
    path: text.optional().describe("Environment 名称；read/create/update/delete 必填"),
    overview: environmentOverviewSchema.optional().describe("Environment 简介及依赖、通信、启动说明分别写入对应字段；内容可使用 Markdown 排版"),
    execution: environmentExecutionSchema.nullable().optional().describe("可选：分别登记 build/install/start/versionCheck/devStart 的完整 Bash 脚本文本及 installDirectory。脚本原文从 MCP 写入 Backend 并由 Backend 执行，前端只展示原文和触发固定阶段；versionCheck 可静默执行，普通 install/start 由服务端强制要求版本最新。脚本从固定中性目录启动，应自行定位项目；installDirectory 是 Environment 内相对目录，. 表示 Environment 根目录。传 null 清除配置。"),
    summaryMarkdown: text.optional().describe("configure 可选：更新项目级简介 summaryMarkdown"),
    versionLabel: text.optional().describe("configure 可选：更新项目自己的工具栏版本标签，可传空字符串隐藏"),
  } }, (args) => run(() => {
    if (args.action === "list") return readProject(args.project).data.environments.map((environment) => ({
      name: environment.name,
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
      const updated: { summaryMarkdown?: string; versionLabel?: string } = {};
      if (args.summaryMarkdown !== undefined) {
        const summary = requiredString(args.summaryMarkdown, "summaryMarkdown");
        data.summaryMarkdown = summary;
        updated.summaryMarkdown = summary;
      }
      if (args.versionLabel !== undefined) {
        const versionLabel = requiredString(args.versionLabel, "versionLabel").trim();
        data.versionLabel = versionLabel;
        updated.versionLabel = versionLabel;
      }
      if (Object.keys(updated).length === 0) throw new Error("configure 至少需要 summaryMarkdown 或 versionLabel");
      return { updated };
    });
    if (args.action === "read") {
      const environment = findEnvironment(readProject(args.project).data, requiredText(args.path, "path"));
      return { ...environment, overview: environmentOverview(environment), path: environment.name };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      data.environments.push({ name, overview: { description: args.overview?.description ?? "", dependencies: args.overview?.dependencies ?? "", communication: args.overview?.communication ?? "", startup: args.overview?.startup ?? "" }, ...(args.execution ? { execution: args.execution } : {}), domains: [] });
      return { created: name };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      const environment = findEnvironment(data, name);
      if (args.overview === undefined && args.execution === undefined) throw new Error("update 至少需要 overview 或 execution");
      if (args.overview !== undefined) environment.overview = { ...environmentOverview(environment), ...args.overview };
      if (args.execution !== undefined) {
        if (args.execution === null) delete environment.execution;
        else environment.execution = args.execution;
      }
      return { updated: name };
    });
    return mutate(args.project, (data) => {
      const name = requiredText(args.path, "path");
      const index = data.environments.findIndex((item) => item.name === name);
      if (index < 0) throw new Error(`Environment 不存在：${name}`);
      data.environments.splice(index, 1);
      return { deleted: name };
    });
  }));

  registrationServer.registerTool("domain", { description: "按 action 管理 Domain。外部接口作为 Domain 直属的 externalInterfaces Feature 数组存储，与普通 Aspect 分开；其契约和源码认领规则与 Interface Feature 一致。MCP 不公开内部 Feature ID；读取以 title 展示，更新列表按 title 保留内部身份，重命名时用 previousTitle 指明旧标题。", inputSchema: {
    ...project,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("list 使用 Environment；其他操作使用 Environment.Domain"),
    introMarkdown: text.optional().describe("描述；create 可省略，update 必填"),
    externalInterfaces: z.array(domainExternalFeatureSchema).optional().describe("Domain 直属的外部接口 Feature 列表；update 提供时完整替换。previousAspect 与 previousGroupTitle 可用于从当前 Domain 的 Aspect 中迁移既有 Feature 并保留其内部 ID 和源码/测试认领"),
  } }, (args) => run(() => {
    if (args.action === "list") {
      const environment = findEnvironment(readProject(args.project).data, requiredText(args.path, "path"));
      return environment.domains.map((domain) => ({
        name: domain.name,
        path: `${environment.name}.${domain.name}`,
        introMarkdown: domain.introMarkdown,
        aspects: domain.aspects.map((aspect) => ({
          aspect: aspect.aspect,
          path: `${environment.name}.${domain.name}.${aspect.aspect}`,
          descriptionMarkdown: aspectDescription(aspect),
        })),
        externalInterfaces: domain.externalInterfaces ?? [],
      }));
    }
    const targetPath = requiredText(args.path, "path");
    const [environmentName, name] = splitPath(targetPath, 2);
    if (args.action === "read") {
      const domain = findDomain(readProject(args.project).data, environmentName, name);
      return { ...domain, externalInterfaces: domain.externalInterfaces ?? [], path: targetPath };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const environment = findEnvironment(data, environmentName);
      const domain: DomainDoc = { name, introMarkdown: args.introMarkdown ?? "", aspects: [], externalInterfaces: [] };
      environment.domains.push(domain);
      return { created: targetPath };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const domain = findDomain(data, environmentName, name);
      domain.introMarkdown = requiredString(args.introMarkdown, "introMarkdown");
      if (args.externalInterfaces !== undefined) {
        const previous = domain.externalInterfaces ?? [];
        const moves: Array<{ index: number; aspectPath: string; groupTitle: string; feature: Feature }> = [];
        const inputs = (args.externalInterfaces as Array<FeatureInput & { previousAspect?: string; previousGroupTitle?: string }>).map((input, index) => {
          const { previousAspect, previousGroupTitle, ...feature } = input;
          if (previousAspect === undefined && previousGroupTitle === undefined) return feature;
          if (!previousAspect || !previousGroupTitle) throw new Error("Feature 跨 Aspect 迁移必须同时提供 previousAspect 和 previousGroupTitle");
          const [sourceEnvironment, sourceDomainName, sourceAspectName] = splitPath(previousAspect, 3);
          if (sourceEnvironment !== environmentName || sourceDomainName !== name) throw new Error("Domain 外部接口只能从同一 Domain 的 Aspect 迁移");
          const sourceDomain = findDomain(data, sourceEnvironment, sourceDomainName);
          const sourceAspect = sourceDomain.aspects.find((item) => item.aspect === sourceAspectName);
          const sourceGroup = sourceAspect?.featureGroups.find((item) => item.title === previousGroupTitle);
          const selector = input.previousTitle?.trim() || publicFeatureTitle(input);
          const matches = sourceGroup?.features.filter((item) => publicFeatureTitle(item) === selector) ?? [];
          if (matches.length !== 1) throw new Error(`无法唯一定位待迁移 Feature：${previousAspect} / ${previousGroupTitle} / ${selector}`);
          moves.push({ index, aspectPath: previousAspect, groupTitle: previousGroupTitle, feature: matches[0] });
          return feature;
        });
        const next = previous.length
          ? preserveFeatureIdsByTitle([{ title: EXTERNAL_INTERFACE_GROUP, features: inputs }], [{ title: EXTERNAL_INTERFACE_GROUP, features: previous }])[0].features
          : addFeatureIds([{ title: EXTERNAL_INTERFACE_GROUP, features: inputs }])[0].features;
        for (const move of moves) {
          next[move.index].id = move.feature.id;
          const sourceAspect = findAspect(data, move.aspectPath).aspect;
          sourceAspect.featureGroups = sourceAspect.featureGroups
            .map((group) => group.title === move.groupTitle ? { ...group, features: group.features.filter((feature) => feature.id !== move.feature.id) } : group)
            .filter((group) => group.features.length > 0);
          for (const record of Object.values(data.sourceOwnership)) if (!Array.isArray(record)) for (const claim of record.claims) {
            if (claim.owner.featureId === move.feature.id) {
              claim.owner.aspect = targetPath;
              claim.owner.groupTitle = EXTERNAL_INTERFACE_GROUP;
            }
          }
          for (const record of Object.values(data.testOwnership ?? {})) for (const claim of record.claims) {
            if (claim.owner.featureId === move.feature.id) {
              claim.owner.aspect = targetPath;
              claim.owner.groupTitle = EXTERNAL_INTERFACE_GROUP;
            }
          }
        }
        validateFeatureImplementations(args.project, data, [{ title: EXTERNAL_INTERFACE_GROUP, features: next }], `${environmentName}.${name}`, [{ title: EXTERNAL_INTERFACE_GROUP, features: previous }]);
        assertUniqueInterfaceSignatures(domain, `${environmentName}.${name}`, [{ title: EXTERNAL_INTERFACE_GROUP, features: next }]);
        assertUniqueFeatureTitles(data, `${environmentName}.${name}`, [{ title: EXTERNAL_INTERFACE_GROUP, features: next }]);
        domain.externalInterfaces = next;
      }
      return { updated: targetPath };
    });
    return mutate(args.project, (data) => {
      const environment = findEnvironment(data, environmentName);
      const index = environment.domains.findIndex((item) => item.name === name);
      if (index < 0) throw new Error(`Domain 不存在：${environmentName}.${name}`);
      environment.domains.splice(index, 1);
      return { deleted: targetPath };
    });
  }));

  registrationServer.registerTool("aspect", { description: "按 action 管理普通 Aspect 及其 Feature Group/Feature。State 与 Interface 只是固定 Feature Group 名称；外部接口是 Domain 直属 Feature 列表，由 domain 工具管理。MCP 不公开内部 Feature ID；读取以 title 展示，更新列表按 title 保留内部身份，重命名时用 previousTitle 指明旧标题。", inputSchema: {
    ...project,
    action: aspectActionSchema.describe("list、read、search、create、update 或 delete"),
    path: text.optional().describe("list 使用 Environment.Domain；read/create/update/delete 使用 Environment.Domain.Aspect"),
    signature: text.optional().describe("search 必填：Interface 或外部接口 Feature 的完整 summary"),
    featureGroups: z.array(featureGroupSchema).optional().describe("Feature Group 列表；create 可省略，update 可用于替换"),
  } }, (args) => run(() => {
    if (args.action === "list") {
      const [environmentName, domainName] = splitPath(requiredText(args.path, "path"), 2);
      return findDomain(readProject(args.project).data, environmentName, domainName).aspects.map((aspect) =>
        aspectListItem(environmentName, domainName, aspect));
    }
    if (args.action === "search") {
      const data = readProject(args.project).data;
      const requested = requiredText(args.signature, "signature");
      const matches = data.environments.flatMap((environment) => environment.domains.flatMap((domain) => {
        const aspectMatches = domain.aspects.flatMap((item) => {
          const contract = contractFeatures(item).find(({ feature }) => feature.summary === requested);
          if (!contract) return [];
          const path = `${environment.name}.${domain.name}.${item.aspect}`;
          const sourcePaths = Object.entries(data.sourceOwnership).filter(([, record]) =>
            !Array.isArray(record) && record.claims.some((claim) => claim.owner.kind === "feature" && claim.owner.aspect === path && claim.owner.groupTitle === contract.groupTitle && claim.owner.featureId === contract.feature.id),
          ).map(([sourcePath]) => sourcePath);
          return [{ path, aspect: item.aspect, featureGroups: item.featureGroups, feature: contract.feature, sourcePaths }];
        });
        const externalMatches = (domain.externalInterfaces ?? []).filter((feature) => feature.summary === requested).map((feature) => {
          const path = `${environment.name}.${domain.name}`;
          const sourcePaths = Object.entries(data.sourceOwnership).filter(([, record]) => !Array.isArray(record) && record.claims.some((claim) => claim.owner.aspect === path && claim.owner.groupTitle === EXTERNAL_INTERFACE_GROUP && claim.owner.featureId === feature.id)).map(([sourcePath]) => sourcePath);
          return { path, scope: "external", featureGroups: [{ title: EXTERNAL_INTERFACE_GROUP, features: domain.externalInterfaces }], feature, sourcePaths };
        });
        return [...aspectMatches, ...externalMatches];
      }));
      return { signature: requested, matches };
    }
    const targetPath = requiredText(args.path, "path");
    if (args.action === "read") {
      const { aspect } = findAspect(readProject(args.project).data, targetPath);
      return { ...aspect, path: targetPath };
    }
    if (args.action === "create") return mutate(args.project, (data) => {
      const [environment, domainName, aspect] = splitPath(targetPath, 3);
      const domain = findDomain(data, environment, domainName);
      if (aspect === "Domain") throw new Error("Domain 是直属 Feature 容器，不是普通 Aspect");
      const featureGroups = addFeatureIds((args.featureGroups ?? []) as Array<{ title: string; features: FeatureInput[] }>);
      validateAspectFeatureGroups(aspect, featureGroups);
      const interfaceGroups = featureGroups.filter((group) => group.title === "Interface");
      if (interfaceGroups.length > 1) throw new Error("每个 Aspect 只能有一个固定的 Interface Feature Group");
      assertUniqueInterfaceSignatures(domain, targetPath, featureGroups);
      assertUniqueFeatureTitles(data, targetPath, featureGroups);
      validateFeatureImplementations(args.project, data, featureGroups, targetPath);
      domain.aspects.push({ aspect, featureGroups });
      return { created: targetPath };
    });
    if (args.action === "update") return mutate(args.project, (data) => {
      const { domain, aspect } = findAspect(data, targetPath);
      if (args.featureGroups === undefined) throw new Error("至少提供 featureGroups");
      const featureGroups = preserveFeatureIdsByTitle(
        args.featureGroups as Array<{ title: string; features: FeatureInput[] }>,
        aspect.featureGroups,
      );
      validateAspectFeatureGroups(aspect.aspect, featureGroups);
      const interfaceGroups = featureGroups.filter((group) => group.title === "Interface");
      if (interfaceGroups.length > 1) throw new Error("每个 Aspect 只能有一个固定的 Interface Feature Group");
      assertUniqueInterfaceSignatures(domain, targetPath, featureGroups);
      assertUniqueFeatureTitles(data, targetPath, featureGroups);
      validateFeatureImplementations(args.project, data, featureGroups, targetPath, aspect.featureGroups);
      aspect.featureGroups = featureGroups;
      return { updated: targetPath };
    });
    if (args.action === "delete") return mutate(args.project, (data) => {
      const { domain, aspect } = findAspect(data, targetPath);
      if (aspect.aspect === "Domain") throw new Error("Domain 是直属 Feature 容器，不是普通 Aspect");
      domain.aspects = domain.aspects.filter((item) => item !== aspect);
      return { deleted: targetPath };
    });
    throw new Error("Aspect 不支持该 action");
  }));

  registrationServer.registerTool("source_ownership", { description: "按 action 管理源码认领。MCP 使用 Aspect、Feature Group 和 Feature title 指定归属，内部持久 ID 不会暴露。create/update 提交当前工作区完整 claims 后，Backend 计算 SHA-256、保存 Git blob 基线并在写入后复读核验。read/list 返回原 claims、按 Git diff 映射到当前行号的 projectedClaims、pendingRanges、deletedClaimLines、ambiguousClaimLines 与哈希状态；行号位移不单独使未变代码变脏，新增/修改/删除或无法唯一映射的行仍需复核。旧记录没有 Git 基线时沿用现有分段哈希检查。每个区间必须直接认领给现存 Feature，完整覆盖文件且不重叠；Aspect 仅作分组和统计。delete 只清理磁盘上已不存在文件的陈旧记录。", inputSchema: {
    ...project,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("项目内 POSIX 源码路径；read/create/update/delete 必填"),
    claims: z.array(sourceClaimSchema).optional().describe("create/update 必填：完整替换后的 Feature直接归属与闭区间列表；owner 必须是现存 Feature，ranges 为 [startLine,endLine] 数组且不重叠并覆盖文件全部行；读取返回的 segmentHashes 会被忽略并由服务端按当前代码段重算；pseudocodeSegments 可选，格式为 [{range:[startLine,endLine],pseudocode}]，子段必须完全包含在本 claim 的一个 range 内且全文件不重叠"),
  } }, (args) => run(() => {
    if (args.action === "list") {
      const data = readProject(args.project).data;
      const aspectEntries = data.environments.flatMap((environment) => {
        return environment.domains.flatMap((domain) => [
          ...domain.aspects.map((item) => [`${environment.name}.${domain.name}.${item.aspect}`, aspectListItem(environment.name, domain.name, item)] as const),
          ...(domain.externalInterfaces?.length ? [[`${environment.name}.${domain.name}`, { aspect: EXTERNAL_INTERFACE_GROUP, path: `${environment.name}.${domain.name}`, descriptionMarkdown: domain.externalInterfaces.map((feature) => feature.descriptionMarkdown).join("\n\n") }] as const] : []),
        ]);
      });
      const aspects = new Map<string, ReturnType<typeof aspectListItem>>(aspectEntries);
      return Object.entries(data.sourceOwnership).flatMap(([sourcePath, record]) => {
          const ownerPaths = Array.isArray(record) ? record : record.claims.map(storedClaimAspect);
        const owners = [...new Set(ownerPaths)].filter((ownerPath) => aspects.has(ownerPath));
        if (owners.length === 0) return [];
        let currentSha256: string | null = null;
        let lineCount: number | null = null;
        let segmentStatus = { changedRanges: [] as Array<[number, number]>, segmentHashMatches: [] as boolean[], hashesKnown: false, legacyFileChanged: false, hashMatches: false, projectedClaims: undefined as SourceClaim[] | undefined, pendingRanges: [] as Array<[number, number]>, deletedClaimLines: 0, ambiguousClaimLines: 0, baselineError: undefined as string | undefined };
        try {
          const current = currentSourceInfo(args.project, sourcePath);
          currentSha256 = current.sha256;
          lineCount = current.lineCount;
          segmentStatus = sourceBaselineStatus(args.project, sourcePath, Array.isArray(record) ? undefined : record, current);
        } catch { /* validator reports absent or unreadable files in state */ }
        return [{
        path: sourcePath,
        aspects: owners.map((ownerPath) => aspects.get(ownerPath)!),
        claims: Array.isArray(record) ? [] : record.claims.filter((claim) => aspects.has(storedClaimAspect(claim))),
        projectedClaims: segmentStatus.projectedClaims?.filter((claim) => aspects.has(storedClaimAspect(claim))),
        sha256: Array.isArray(record) ? null : record.sha256,
        baselineBlob: Array.isArray(record) ? null : record.baselineBlob || null,
        currentSha256,
        hashMatches: currentSha256 !== null ? segmentStatus.hashMatches : null,
        segmentHashesKnown: segmentStatus.hashesKnown,
        changedRanges: segmentStatus.changedRanges,
        pendingRanges: segmentStatus.pendingRanges,
        deletedClaimLines: segmentStatus.deletedClaimLines,
        ambiguousClaimLines: segmentStatus.ambiguousClaimLines,
        baselineError: segmentStatus.baselineError,
        segmentHashMatches: segmentStatus.segmentHashMatches,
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
        try { if (owner.split(".").length === 2) return data.environments.some((environment) => environment.domains.some((domain) => `${environment.name}.${domain.name}` === owner && (domain.externalInterfaces?.length ?? 0) > 0)); findAspect(data, owner); return true; }
        catch { return false; }
      });
      if (!owners?.length) throw new Error(`没有该源码认领记录：${sourcePath}`);
      let currentSha256: string | null = null, lineCount: number | null = null;
      let segmentStatus = { changedRanges: [] as Array<[number, number]>, segmentHashMatches: [] as boolean[], hashesKnown: false, legacyFileChanged: false, hashMatches: false, projectedClaims: undefined as SourceClaim[] | undefined, pendingRanges: [] as Array<[number, number]>, deletedClaimLines: 0, ambiguousClaimLines: 0, baselineError: undefined as string | undefined };
      try {
        const current = currentSourceInfo(args.project, sourcePath);
        currentSha256 = current.sha256;
        lineCount = current.lineCount;
        segmentStatus = sourceBaselineStatus(args.project, sourcePath, Array.isArray(record) ? undefined : record, current);
      } catch { /* state contains a warning for missing source files */ }
      return { path: sourcePath, aspects: owners, claims: Array.isArray(record) ? [] : record?.claims || [], projectedClaims: segmentStatus.projectedClaims, sha256: Array.isArray(record) ? null : record?.sha256, baselineBlob: Array.isArray(record) ? null : record?.baselineBlob || null, currentSha256, hashMatches: currentSha256 !== null ? segmentStatus.hashMatches : null, segmentHashesKnown: segmentStatus.hashesKnown, changedRanges: segmentStatus.changedRanges, pendingRanges: segmentStatus.pendingRanges, deletedClaimLines: segmentStatus.deletedClaimLines, ambiguousClaimLines: segmentStatus.ambiguousClaimLines, baselineError: segmentStatus.baselineError, segmentHashMatches: segmentStatus.segmentHashMatches, lineCount };
    }
    if (args.action === "create") {
      const sourcePath = requiredText(args.path, "path");
      const claims = args.claims as unknown as SourceClaim[] | undefined;
      if (claims === undefined) throw new Error("缺少必填参数：claims");
      const created = mutate(args.project, (data) => {
        const sourceInfo = ownershipSource(args.project, data, sourcePath, claims);
        if (Object.hasOwn(data.sourceOwnership, sourcePath)) throw new Error(`源码认领已存在：${sourcePath}`);
        const record = createConfirmedSourceRecord(args.project, sourcePath, sourceInfo, claims);
        data.sourceOwnership[sourcePath] = record;
        data.schemaVersion = 6;
        return { path: sourcePath, ...record, lineCount: sourceInfo.lineCount };
      });
      const verification = verifyConfirmedSourceRecord(args.project, sourcePath);
      return { created, verification };
    }
    if (args.action === "update") {
      const sourcePath = requiredText(args.path, "path");
      const claims = args.claims as unknown as SourceClaim[] | undefined;
      if (claims === undefined) throw new Error("缺少必填参数：claims");
      const updated = mutate(args.project, (data) => {
        if (!Object.hasOwn(data.sourceOwnership, sourcePath)) throw new Error(`源码认领不存在：${sourcePath}`);
        const sourceInfo = ownershipSource(args.project, data, sourcePath, claims);
        const record = createConfirmedSourceRecord(args.project, sourcePath, sourceInfo, claims);
        data.sourceOwnership[sourcePath] = record;
        data.schemaVersion = 6;
        return { path: sourcePath, ...record, lineCount: sourceInfo.lineCount };
      });
      const verification = verifyConfirmedSourceRecord(args.project, sourcePath);
      return { updated, verification };
    }
    return (() => {
      const sourcePath = requiredText(args.path, "path");
      if (sourcePath.includes("\\") || sourcePath.includes("\0") || sourcePath.startsWith("/")) throw new Error("path 必须是项目内 POSIX 路径");
      const parts = sourcePath.split("/");
      if (parts.some((part) => !part || part === "." || part === "..")) throw new Error("path 必须是项目内 POSIX 路径");
      const { projectDir, docsDir, filePath } = projectPaths(args.project);
      const absolute = path.resolve(projectDir, ...parts);
      if (absolute !== projectDir && !absolute.startsWith(`${projectDir}${path.sep}`)) throw new Error("path 越出项目目录");
      let cursor = projectDir;
      for (const part of parts.slice(0, -1)) {
        cursor = path.join(cursor, part);
        try { if (fs.lstatSync(cursor).isSymbolicLink()) throw new Error("不允许通过符号链接删除源码认领"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      }
      if (fs.existsSync(absolute)) throw new Error("源码文件仍存在，不能删除认领；请通过 update 重新分配全部行区间");
      let data: unknown;
      try { data = JSON.parse(fs.readFileSync(filePath, "utf8")); }
      catch (error) { throw new Error(`project.json 无法读取：${error instanceof Error ? error.message : String(error)}`); }
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("project.json 顶层必须是对象");
      const mutable = data as ProjectDoc;
      const record = mutable.sourceOwnership?.[sourcePath];
      if (!record) throw new Error(`源码认领不存在：${sourcePath}`);
      delete mutable.sourceOwnership[sourcePath];
      validateCandidate(mutable, docsDir);
      writeAtomically(filePath, mutable);
      return { deleted: { path: sourcePath } };
    })();
  }));

  registrationServer.registerTool("test_ownership", { description: "按 action 管理测试用例到 Feature 的直接认领和阅读卡片说明。MCP 使用 Aspect、Feature Group 和 Feature title 指定归属，内部持久 ID 不会暴露。每次 create/update 以当前工作区测试文件保存 Git blob 基线，并为每个测试正文保存行段和 SHA-256；read/list 按 Git diff 投影未变测试行号，其他测试或文件前置行位移不会误标未改用例。被修改、删除、歧义映射或正文新增代码的具体用例需要复核；旧无基线记录仍按整文件摘要提示，显式更新后转为逐测试基线。只扫描每个 Environment 中与 src/ 并列的 test/ 目录。所有组使用相同 Feature owner；Interface 组以 groupTitle='Interface' 标记。scenario、input、expectedOutput、evidence 必须完整填写。当前 Feature 必须至少有一个可定位的测试，未来 Feature 可暂缺。list 会同时列出未认领用例。", inputSchema: {
    ...project,
    action: actionSchema.describe("list、read、create、update 或 delete"),
    path: text.optional().describe("项目内 POSIX 测试文件路径；read/create/update/delete 必填"),
    claims: z.array(testOwnershipClaimSchema).optional().describe("create/update 必填：该文件全部测试用例各自关联到一个现存 Feature；每个用例含 name、声明行 ranges、真实场景标题 scenario、示例输入 input、预期输出 expectedOutput、验证依据 evidence；四项文字均必填"),
  } }, (args) => run(() => {
    const { data } = readProject(args.project);
    const projectDir = safeProjectDir(args.project)!;
    data.testOwnership ??= {};
    const inventory = testInventory(projectDir, data.environments);
    const inProject = (file: string) => data.environments.some(environment => (
      file.startsWith(`${environment.name}/test/`) ||
      (file.startsWith("tests/") && data.environments.length === 1)
    ));
    const validOwnerKeys = new Set(data.environments.flatMap(environment => environment.domains.flatMap(domain => [
      ...domain.aspects.flatMap(aspect => aspect.featureGroups.flatMap(group => group.features.map(feature => feature.id))),
      ...(domain.externalInterfaces ?? []).map(feature => feature.id),
    ])));
    const entry = (file: string) => {
      const actual = inventory.get(file);
      if (!actual || !inProject(file)) throw new Error(`不存在该测试文件：${file}`);
      const record = data.testOwnership?.[file];
      const projectionState = buildTestOwnershipIndex(projectDir, data.environments, record ? { [file]: record } : {});
      const projected = projectionState.projectedClaims;
      const claimed = new Map<string, TestOwner>();
      for (const claim of projected) {
        const ownerKey = claim.owner.featureId;
        if (!validOwnerKeys.has(ownerKey)) continue;
        for (const test of claim.tests) claimed.set(`${test.name}\0${JSON.stringify(test.ranges)}`, claim.owner);
      }
      const hashMatches = record ? (record.baselineBlob
        ? !projectionState.warnings.some((warning: string) => warning.includes(file) && /Git 基线|用例源码/.test(warning))
        : record.sha256 === actual.sha256) : null;
      const { content: _content, ...publicInventory } = actual;
      return { ...publicInventory, tests: actual.tests.map(({ source: _source, sourceRanges: _sourceRanges, ...test }) => ({ ...test, owner: claimed.get(`${test.name}\0${JSON.stringify(test.ranges)}`) || null })) , sha256: record?.sha256 || null, currentSha256: actual.sha256, hashMatches, claims: record?.baselineBlob ? projected : projected.length ? projected : record?.claims || [] };
    };
    if (args.action === "list") return [...inventory.keys()].filter(inProject).sort().map(entry);
    const testPath = requiredText(args.path, "path");
    const existing = data.testOwnership[testPath];
    if (args.action === "read") return entry(testPath);
    if (args.action === "delete") return mutate(args.project, (next) => {
      if (!inProject(testPath)) throw new Error(`不存在该测试文件：${testPath}`);
      if (!next.testOwnership?.[testPath]) throw new Error(`测试认领不存在：${testPath}`);
      const removed = next.testOwnership[testPath];
      delete next.testOwnership[testPath];
      return { deleted: { path: testPath, claims: removed.claims } };
    });
      const claims = args.claims as unknown as TestOwnershipClaim[] | undefined;
    if (!claims) throw new Error("create/update 必须提供完整 claims");
    if (args.action === "create" && existing) throw new Error(`测试认领已存在：${testPath}`);
    if (args.action === "update" && !existing) throw new Error(`测试认领不存在：${testPath}`);
    const actual = inventory.get(testPath);
    if (!actual || !inProject(testPath)) throw new Error(`不存在该测试文件：${testPath}`);
    if (actual.tests.length === 0) throw new Error(`测试文件中没有可识别的 test/it/specify 声明：${testPath}`);
    const claimedNames = new Set<string>();
    const allFeatures = new Map(data.environments.flatMap(environment => environment.domains.flatMap(domain => [
      ...domain.aspects.flatMap(aspect => aspect.featureGroups.flatMap(group => group.features.map(feature => [feature.id, feature.isFuture === true] as const))),
      ...(domain.externalInterfaces ?? []).map(feature => [feature.id, feature.isFuture === true] as const),
    ])));
    for (const claim of claims) {
      if (!allFeatures.has(claim.owner.featureId)) throw new Error(`测试归属必须指向现存 Feature：${claim.owner.featureId}`);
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
      const record = createTestOwnershipRecord(projectDir, testPath, actual, claims);
      next.testOwnership[testPath] = record;
      return { [args.action === "create" ? "created" : "updated"]: { path: testPath, ...record, lineCount: actual.lineCount } };
    });
  }));

  return server;
}

export function createMcpHandler(profile: McpProfile = "external", projectScope?: string) {
  const server = createMcpServer(profile, projectScope);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
