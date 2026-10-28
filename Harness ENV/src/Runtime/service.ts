import { appendFile, chmod, copyFile, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { callHarnessAspectReviewMcpTool, callHarnessMcpTool, closeHarnessMcp, listHarnessMcpTools, openHarnessAspectReviewMcp, openHarnessMcp } from "./backendMcpClient.js";

type Message = { role: "user" | "assistant"; content: string; turnId?: string; provider?: string };
export type HarnessRole = { id: string; name: string; description: string; provider: "local" | "codex"; model: string; configuration?: string; allowedTools?: string[]; rolePrompt: string; createdAt: string; updatedAt: string };
type StoredConversation = { id: string; title: string; provider: string; model: string; roleId?: string; roleSnapshot?: HarnessRole; rolePromptApplied?: boolean; activeTurnId?: string; createdAt: string; updatedAt: string };
type ProviderConfig = { baseUrl: string; apiKey?: string };
type ConversationActivity = { id: string; createdAt: string; turnId?: string; kind: string; event: string; text?: string; bytes?: number; utf8Hex?: string; details?: Record<string, unknown> };
const workspaceRoot = path.resolve(process.env.ALPHA_WORKSPACE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."));
export function harnessProjectDataRoot(projectRoot: string) {
  return path.resolve(process.env.ALPHA_HARNESS_PROJECT_DATA_DIR || path.join(projectRoot, ".Alpha_Workspace", "harness"));
}
const dataRoot = harnessProjectDataRoot(workspaceRoot);
const legacyDataRoot = path.resolve(process.env.ALPHA_HARNESS_DATA_DIR || path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "alpha-workspace", "harness"));
const configRoot = path.resolve(process.env.ALPHA_HARNESS_CONFIG_DIR || path.join(os.homedir(), ".config", "alpha-workspace", "harness"));
const settingsPath = path.join(configRoot, "settings.json");
const conversationsPath = path.join(dataRoot, "conversations");
const ticketsPath = path.join(dataRoot, "tickets");
const aspectReviewsPath = path.join(dataRoot, "aspect-reviews");
const rolesPath = path.join(dataRoot, "roles.json");
const legacyConversationsPath = path.join(legacyDataRoot, "conversations");
const MAX_MESSAGE_LENGTH = 40_000;
let conversationStoreReady: Promise<void> | null = null;
let ticketMutationQueue: Promise<void> = Promise.resolve();
const ticketTurnsInProgress = new Set<string>();
const ticketAgentTokens = new Map<string, { ticketId: string; conversationId: string }>();
const activeConversationTurns = new Set<string>();
const activeConversationIds = new Set<string>();
const aspectReviewTokens = new Map<string, string>();
const aspectReviewRunsInProgress = new Set<string>();

type AspectReviewItem = { aspectPath: string; status: "pending" | "running" | "completed" | "failed"; conversationId?: string; result?: string; error?: string; startedAt?: string; completedAt?: string };
type AspectReviewRun = { id: string; title: string; roleId: string; roleSnapshot: HarnessRole; status: "queued" | "running" | "completed" | "failed"; items: AspectReviewItem[]; currentIndex: number; createdAt: string; updatedAt: string; completedAt?: string; error?: string };
const ASPECT_REVIEW_ROLE_NAME = "Aspect 审查员";
export const ASPECT_REVIEW_ROLE_PROMPT = "你是 Alpha Workspace 的只读源码审查员。上下文包含当前 Aspect 所属整个 Domain 的 Feature/Interface 契约，但每轮只审查明确指定的目标 Aspect。先完整阅读 files 数组中当前目标 Aspect 认领的每个源码文件，再使用整个 Domain 的契约理解术语、职责和边界。其他 Aspect 的契约仅供交叉理解；不得审查其他 Aspect，也不得把其他 Aspect 的代码或问题归到本次。sourceClaims 只属于目标 Aspect；主要发现必须落在其源码认领范围内。评估代码行为正确性、异常与边界处理、数据流和调用链、实现复杂度、重复逻辑、无效/死代码及可维护性。审查不包含测试文件、测试认领或测试覆盖；不得推断测试缺失，不得把增加测试作为建议。只报告有具体源码与相关契约证据、对目标 Aspect 有实际影响的问题；设计偏好和纯风格意见不列为缺陷。每条发现给出等级、完整源码路径、准确行号、触发条件/调用路径、代码与契约证据、实际影响及最小有效建议。没有充分证据时明确写“未发现已确认问题”。此角色只读，绝不修改源码、文档、Feature 或认领。必须且只调用一次 aspect_review_append MCP 工具，将完整结果写入本次报告，然后再简短总结。不得调用其他工具。";
export const ASPECT_REVIEW_MESSAGE_TEMPLATE = "请只读审查当前目标 Aspect 的实现源码质量与风险。上下文提供了完整 Domain 契约，但本轮范围仅限明确标出的目标 Aspect；其他 Aspect 只用于理解接口关系和职责边界。重点检查行为错误、边界/异常处理、明显冗余、过度复杂、重复或难以维护的实现，以及与相关 Feature 契约不一致之处。不要评论其他 Aspect，不审查测试文件或测试覆盖。每条发现都给出等级、源码路径和精确行号、触发条件、证据、实际影响与最小有效建议；不要提出泛泛重构或补测试建议。不得修改任何项目内容。完成后必须使用 aspect_review_append 工具，将该 Aspect 的完整结果写入报告。\n\n当前 Aspect 上下文：\n{{ASPECT_CONTEXT}}";

type TicketStatus = "queued" | "active" | "review" | "approved";
export type TicketType = "task" | "version_release";
export type TicketPlanStep = { id: string; title: string; status: "pending" | "in_progress" | "completed" | "blocked"; detail?: string };
export type HarnessTicket = {
  id: string;
  serialNumber: number;
  type: TicketType;
  title: string;
  requirement: string;
  acceptanceCriteria?: string[];
  executionPlan?: TicketPlanStep[];
  status: TicketStatus;
  conversationId: string | null;
  createdAt: string;
  updatedAt: string;
};

export function ticketStartConflict(tickets: HarnessTicket[], ticketId: string): string | null {
  const ticket = tickets.find((item) => item.id === ticketId);
  if (!ticket) return "工单不存在";
  if (ticket.status !== "queued") return ticket.status === "active" ? "工单已经开始" : ticket.status === "review" ? "工单正在等待审核" : "已通过的工单不能开始";
  if (tickets.some((item) => item.id !== ticketId && (item.status === "active" || item.status === "review"))) return "已有工单正在执行或等待审核；请先由外部 MCP 调用方审核通过";
  return null;
}

const ticketStepStatuses = new Set<TicketPlanStep["status"]>(["pending", "in_progress", "completed", "blocked"]);
const fixedTicketPlanSteps: Array<Omit<TicketPlanStep, "status">> = [
  { id: "read-related-documents", title: "阅读工单相关文档", detail: "先读取项目状态、工单需求相关的 Alpha Workspace 文档与现有认领，再开始分析和规划。" },
  { id: "analyze-requirement", title: "分析需求与实现方案", detail: "完成相关文档阅读后，分析如何满足需求，并制定验收标准和后续执行步骤。" },
  { id: "sync-code-and-test-ownership", title: "完成代码与测试认领", detail: "实现完成后，为本工单新增或修改的代码和测试同步 Feature、源码认领与测试认领，并复核更新结果。" },
];

export function createFixedTicketExecutionPlan(): TicketPlanStep[] {
  return [fixedTicketPlanSteps[0], fixedTicketPlanSteps[1], fixedTicketPlanSteps[2]].map((step) => ({ ...step, status: "pending" }));
}

export function enforceFixedTicketExecutionPlan(proposed: TicketPlanStep[], previous: TicketPlanStep[] = []): TicketPlanStep[] {
  const fixedIds = new Set(fixedTicketPlanSteps.map((step) => step.id));
  const submittedById = new Map(proposed.filter((step) => fixedIds.has(step.id)).map((step) => [step.id, step]));
  const previousById = new Map(previous.filter((step) => fixedIds.has(step.id)).map((step) => [step.id, step]));
  for (const step of submittedById.values()) {
    const fixed = fixedTicketPlanSteps.find((item) => item.id === step.id)!;
    if (step.title !== fixed.title || step.detail !== undefined && step.detail !== fixed.detail) {
      throw new Error(`固定步骤「${fixed.title}」的标识、标题和说明不可修改`);
    }
  }
  const anchors = fixedTicketPlanSteps.map((fixed) => ({
    ...fixed,
    status: submittedById.get(fixed.id)?.status || previousById.get(fixed.id)?.status || "pending" as const,
  }));
  const middleSteps = proposed.filter((step) => !fixedIds.has(step.id));
  if (middleSteps.some((step) => fixedTicketPlanSteps.some((fixed) => fixed.title === step.title))) {
    throw new Error("中间执行步骤不能复制固定步骤");
  }
  if (anchors.length + middleSteps.length > 30) throw new Error("执行计划最多只能有 30 步");
  const plan = [anchors[0], anchors[1], ...middleSteps, anchors[2]];
  if (plan.filter((step) => step.status === "in_progress").length > 1) throw new Error("执行计划最多只能有一个进行中的步骤");
  if (anchors[0].status !== "completed" && plan.slice(1).some((step) => step.status !== "pending")) {
    throw new Error("完成「阅读工单相关文档」后才能开始分析需求");
  }
  if (anchors[1].status !== "completed" && plan.slice(2).some((step) => step.status !== "pending")) {
    throw new Error("完成「分析需求与实现方案」后才能开始后续执行步骤");
  }
  if (middleSteps.some((step) => step.status !== "completed") && anchors[2].status !== "pending") {
    throw new Error("完成所有中间执行步骤后才能开始代码与测试认领");
  }
  return plan;
}

export function ticketPlanReadyForReview(plan: TicketPlanStep[] = []) {
  return plan.length >= fixedTicketPlanSteps.length && fixedTicketPlanSteps.slice(0, 2).every((fixed, index) => plan[index]?.id === fixed.id && plan[index]?.title === fixed.title && plan[index]?.status === "completed")
    && plan.at(-1)?.id === fixedTicketPlanSteps[2].id && plan.at(-1)?.title === fixedTicketPlanSteps[2].title && plan.at(-1)?.status === "completed"
    && plan.slice(0, -1).every((step) => step.status === "completed");
}

const ticketAgentWorkflowInstructions = [
  "工单执行计划必须遵循固定顺序，不能删除、改名或移动固定步骤。",
  "第一步：先用工单项目 MCP 读取项目状态和与需求相关的全部 Alpha Workspace 文档；完成阅读后才可开始第二步。阅读前不得制定实现计划、改代码或测试。",
  "第二步：基于刚读到的文档分析需求与实现方案，更新验收标准并补充必要的中间执行步骤；分析完成后才可开始实施。",
  "最后一步：代码和测试完成后，通过项目 MCP 同步本工单涉及的 Feature、源码认领和测试认领，读回并确认更新结果；完成此步骤后才可提交审核。",
  "先在工单计划中更新步骤状态，再做对应工作；不得提前启动后续步骤，也不得在最后的代码与测试认领未完成时提交审核。",
].join("\n");
export const versionReleaseTicketInstructions = [
  "这是「更新版本」专用工单。你负责完成整个 Alpha 版本交付：核对项目 Feature/认领与状态、验证代码和项目警告、更新项目 versionLabel 与 version_history、提交 Git 变更、推送 GitHub main，并创建匹配的 Alpha tag。外部调用方创建此工单即明确授权你按这些步骤执行；你必须亲自完成，不要把 GitHub 上传或 tag 操作留给外部代理。",
  "先读取当前 versionLabel、完整 version_history、Git 工作区状态、当前分支、origin/main 和已有远端/本地 tag。保留用户已确认的 Alpha 前缀和主/次版本，只能选用该版本线中未使用的三位序号；不得猜测或更改前缀、主版本、次版本。若无法从项目记录确认版本线、工作区含有无关更改、分支/远端状态不安全、已有同名 tag 或 GitHub 权限不可用，先在工单对话中说明并停止，不覆盖用户改动、不强推、不重写已有 tag。",
  "完成项目要求的定向/全量验证与 Alpha Workspace 状态检查。只有验证通过且 warnings/errors 均已处理，才更新 versionLabel、追加准确的 version_history 条目，创建匹配 tag，提交并推送当前项目要求的 main 分支与 tag。Git 操作使用 Codex CLI 自带终端能力；Alpha 文档只能通过专用版本历史/版本标签 MCP 更新，不能直接读写 .Alpha_Workspace/project.json。",
  "所有检查、版本元数据和 GitHub 推送/tag 均由你实际执行并核验。推送后核实远端 main commit 和 tag 指向；任何一步失败不得声称发布完成，也不得提交工单审核。最终报告实际版本、验证结果、commit、远端分支及 tag。",
].join("\n");
export function buildTicketAgentRolePrompt(rolePrompt: string, ticketType: TicketType = "task", projectToolNames: string[] = []) {
  const projectToolInventory = projectToolNames.length
    ? `\n\n当前 Codex 线程已连接的工单项目 MCP 工具（来自 App Server 实时工具目录）：${projectToolNames.join(", ")}。这些工具属于 harness-ticket-agent-project MCP server；Codex 工具接口中的完整名称为 mcp__harness_ticket_agent_project__<工具名>，例如 mcp__harness_ticket_agent_project__ticket_project_source_ownership。请使用 Codex 实际提供的完整工具名发起 MCP 调用，不要用未限定的 tools.<工具名> 或 tools[<工具名>]。只有真实 MCP 调用返回错误时，才报告工具不可用；不能凭主观判断说工具不存在。`
    : "";
  return `${rolePrompt}\n\n${ticketAgentWorkflowInstructions}${ticketType === "version_release" ? `\n\n${versionReleaseTicketInstructions}` : ""}${projectToolInventory}`;
}

export function validateTicketAgentUpdate(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("工单更新必须是对象");
  const value = input as Record<string, unknown>;
  const keys = Object.keys(value);
  if (!keys.length || keys.some((key) => key !== "acceptanceCriteria" && key !== "executionPlan")) throw new Error("工单执行者只允许更新验收标准和执行计划");
  const patch: { acceptanceCriteria?: string[]; executionPlan?: TicketPlanStep[] } = {};
  if ("acceptanceCriteria" in value) {
    if (!Array.isArray(value.acceptanceCriteria) || value.acceptanceCriteria.length > 30 || value.acceptanceCriteria.some((item) => typeof item !== "string" || !item.trim() || item.length > 1000)) {
      throw new Error("验收标准必须是最多 30 条、每条 1–1000 字符的非空文本");
    }
    patch.acceptanceCriteria = value.acceptanceCriteria.map((item) => item.trim());
  }
  if ("executionPlan" in value) {
    if (!Array.isArray(value.executionPlan) || value.executionPlan.length > 30) throw new Error("执行计划必须是最多 30 步的数组");
    const ids = new Set<string>();
    let inProgress = 0;
    patch.executionPlan = value.executionPlan.map((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("执行计划步骤格式无效");
      const step = raw as Record<string, unknown>;
      if (Object.keys(step).some((key) => !["id", "title", "status", "detail"].includes(key))) throw new Error("执行计划步骤包含不允许的字段");
      const id = typeof step.id === "string" ? step.id.trim() : "";
      const title = typeof step.title === "string" ? step.title.trim() : "";
      const status = step.status as TicketPlanStep["status"];
      const detail = typeof step.detail === "string" ? step.detail.trim() : undefined;
      if (!id || id.length > 80 || ids.has(id) || !title || title.length > 160 || !ticketStepStatuses.has(status) || detail && detail.length > 2000) throw new Error("执行计划步骤包含无效 ID、标题、状态或说明");
      ids.add(id);
      if (status === "in_progress") inProgress += 1;
      return { id, title, status, ...(detail ? { detail } : {}) };
    });
    if (inProgress > 1) throw new Error("执行计划最多只能有一个进行中的步骤");
  }
  return patch;
}

async function withTicketMutation<T>(operation: () => Promise<T>): Promise<T> {
  const previous = ticketMutationQueue;
  let release!: () => void;
  ticketMutationQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try { return await operation(); }
  finally { release(); }
}

export async function migrateConversationFiles(sourceDirectory: string, targetDirectory: string) {
  const source = path.resolve(sourceDirectory);
  const target = path.resolve(targetDirectory);
  if (source === target) return 0;
  let files: string[];
  try { files = (await readdir(source)).filter((name) => /^[0-9a-f-]{36}\.(?:json|jsonl|events\.jsonl)$/i.test(name)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0; throw error; }
  await mkdir(target, { recursive: true, mode: 0o700 });
  const missing: string[] = [];
  for (const name of files) {
    const sourcePath = path.join(source, name);
    const targetPath = path.join(target, name);
    try {
      const [sourceValue, targetValue] = await Promise.all([readFile(sourcePath), readFile(targetPath)]);
      if (!sourceValue.equals(targetValue)) throw new Error(`聊天记录迁移冲突：目标目录已有不同内容的 ${name}，原数据未覆盖`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") missing.push(name);
      else throw error;
    }
  }
  for (const name of missing) {
    const temporaryPath = path.join(target, `${name}.${randomUUID()}.tmp`);
    try {
      await copyFile(path.join(source, name), temporaryPath);
      await chmod(temporaryPath, 0o600);
      await rename(temporaryPath, path.join(target, name));
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }
  return missing.length;
}

async function ensureConversationStore() {
  if (!conversationStoreReady) {
    conversationStoreReady = (async () => {
      await mkdir(dataRoot, { recursive: true, mode: 0o700 });
      await migrateConversationFiles(legacyConversationsPath, conversationsPath);
      await mkdir(conversationsPath, { recursive: true, mode: 0o700 });
      await mkdir(ticketsPath, { recursive: true, mode: 0o700 });
      await mkdir(aspectReviewsPath, { recursive: true, mode: 0o700 });
    })();
  }
  await conversationStoreReady;
}

async function readSettings(): Promise<ProviderConfig | null> {
  try { return JSON.parse(await readFile(settingsPath, "utf8")).localProvider || null; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw new Error("Harness 本地模型设置文件无法读取"); }
}
async function saveSettings(config: ProviderConfig | null) {
  await mkdir(configRoot, { recursive: true, mode: 0o700 });
  const temp = `${settingsPath}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(config ? { localProvider: config } : {}, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temp, settingsPath);
  await chmod(settingsPath, 0o600);
}
export function validateProviderConfig(input: unknown): ProviderConfig {
  if (!input || typeof input !== "object") throw new Error("请提供 OpenAI 兼容 API 地址");
  const value = input as Record<string, unknown>;
  const baseUrl = typeof value.baseUrl === "string" ? value.baseUrl.trim().replace(/\/+$/, "") : "";
  const apiKey = typeof value.apiKey === "string" ? value.apiKey.trim() : "";
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new Error("OpenAI 兼容 API 地址无效"); }
  if (!(url.protocol === "http:" || url.protocol === "https:") || !url.hostname || url.username || url.password || url.search || url.hash) throw new Error("API 地址必须是有效的 HTTP/HTTPS Base URL，且不能包含账号、密码、查询参数或片段");
  if (baseUrl.length > 2000 || apiKey.length > 2000) throw new Error("API 地址或 API Key 超出长度限制");
  return { baseUrl, ...(apiKey ? { apiKey } : {}) };
}
async function localModels(config: ProviderConfig) {
  const headers: Record<string, string> = {};
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const response = await fetch(`${config.baseUrl}/models`, { headers, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) throw new Error(`本地模型服务返回 HTTP ${response.status}`);
  return parseOpenAIModels(await response.json());
}
export function parseOpenAIModels(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const response = value as { data?: Array<{ id?: unknown }>; models?: Array<{ name?: unknown }> };
  const names = [...(Array.isArray(response.data) ? response.data.map((item) => item?.id) : []), ...(Array.isArray(response.models) ? response.models.map((item) => item?.name) : [])]
    .filter((name): name is string => typeof name === "string" && !!name.trim());
  return [...new Set(names.map((name) => name.trim()))].map((name) => ({ model: name, displayName: name }));
}
async function readConversations(): Promise<StoredConversation[]> {
  await ensureConversationStore();
  const files = await readdir(conversationsPath);
  const records = await Promise.all(files.filter((name) => name.endsWith(".json")).map(async (name) => {
    try { return JSON.parse(await readFile(path.join(conversationsPath, name), "utf8")) as StoredConversation; } catch { return null; }
  }));
  return records.filter((item): item is StoredConversation => !!item).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
async function readRoles(): Promise<HarnessRole[]> {
  await ensureConversationStore();
  try {
    const parsed = JSON.parse(await readFile(rolesPath, "utf8"));
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && (item.provider === "local" || item.provider === "codex")).map((item) => item.provider === "codex"
      ? { ...item, allowedTools: undefined }
      : { ...item, allowedTools: Array.isArray(item.allowedTools) ? item.allowedTools.filter((name: unknown): name is string => typeof name === "string") : [] }) as HarnessRole[] : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Error("Harness 角色设置文件无法读取");
  }
}
async function writeRoles(roles: HarnessRole[]) {
  await ensureConversationStore();
  const temp = `${rolesPath}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(roles, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temp, rolesPath);
  await chmod(rolesPath, 0o600);
}
export function validateRoleDraft(input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const rolePrompt = typeof input.rolePrompt === "string" ? input.rolePrompt.trim() : "";
  const model = typeof input.model === "string" ? input.model.trim() : "";
  const provider = input.provider === "codex" ? "codex" : "local";
  const configuration = typeof input.configuration === "string" ? input.configuration.trim() : "";
  const allowedTools = Array.isArray(input.allowedTools) ? [...new Set(input.allowedTools.filter((name): name is string => typeof name === "string" && /^[a-zA-Z0-9_.-]{1,120}$/.test(name)))] : [];
  if (!name || name.length > 80) throw new Error("角色名称必须为 1–80 个字符");
  if (description.length > 500) throw new Error("角色说明不能超过 500 个字符");
  if (!rolePrompt || rolePrompt.length > 20_000) throw new Error("角色提示词必须为 1–20000 个字符");
  if (!model || model.length > 200) throw new Error("角色必须绑定有效模型");
  if (configuration.length > 80) throw new Error("模型配置超出长度限制");
  if (provider === "codex" && Array.isArray(input.allowedTools) && input.allowedTools.length) throw new Error("Codex 角色不配置 Harness 工具权限");
  if (Array.isArray(input.allowedTools) && allowedTools.length !== input.allowedTools.length) throw new Error("角色工具清单包含无效项目");
  if (allowedTools.length > 100) throw new Error("每个角色最多允许 100 个工具");
  return provider === "codex"
    ? { name, description, provider, model, ...(configuration ? { configuration } : {}), rolePrompt }
    : { name, description, provider, model, allowedTools, rolePrompt };
}
async function validateRoleModel(model: string, provider: "local" | "codex") {
  const models = provider === "codex" ? await codex.models() : await localModels((await readSettings()) || (() => { throw new Error("请先配置本地模型"); })());
  const selected = models.find((item: any) => item.model === model);
  if (!selected) throw new Error(provider === "codex" ? "所选模型不在 Codex 当前模型列表中" : "所选模型不在本地 API 当前模型列表中");
}
async function projectToolCatalog() {
  const session = await openHarnessMcp(process.env.ALPHA_BACKEND_INTERNAL_MCP_URL, path.basename(workspaceRoot));
  try { return await listHarnessMcpTools(session); }
  finally { await closeHarnessMcp(session); }
}
function parseToolJson(value: string, toolName: string): any {
  try { return JSON.parse(value); }
  catch { throw new Error(`Harness MCP ${toolName} 返回了无效 JSON`); }
}
async function readAspectCatalog() {
  const project = path.basename(workspaceRoot);
  const session = await openHarnessMcp(process.env.ALPHA_BACKEND_INTERNAL_MCP_URL, project);
  try {
    const document = parseToolJson(await callHarnessMcpTool(session, "read_document", "{}", project), "read_document");
    return (document.environments || []).flatMap((environment: any) => (environment.domains || []).flatMap((domain: any) => (domain.aspects || []).map((aspect: any) => ({
      path: `${environment.name}.${domain.name}.${aspect.aspect}`,
      environment: environment.name,
      domain: domain.name,
      aspect: aspect.aspect,
      featureCount: (aspect.featureGroups || []).reduce((total: number, group: any) => total + (group.features?.length || 0), 0),
    }))));
  } finally { await closeHarnessMcp(session); }
}
const MAX_ASPECT_CONTEXT_CHARS = 240_000;
async function buildAspectContext(project: string, aspectPath: string, signal: AbortSignal) {
  const session = await openHarnessMcp(process.env.ALPHA_BACKEND_INTERNAL_MCP_URL, project, signal);
  try {
    const available = new Set((await listHarnessMcpTools(session)).map((tool) => tool.function.name));
    for (const name of ["read_document", "read_source", "source_ownership"]) {
      if (!available.has(name)) throw new Error(`Harness 项目 MCP 缺少 Aspect 审查所需工具：${name}`);
    }
    const document = parseToolJson(await callHarnessMcpTool(session, "read_document", "{}", project), "read_document");
    const sourceRecords = parseToolJson(await callHarnessMcpTool(session, "source_ownership", JSON.stringify({ action: "list" }), project), "source_ownership");
    const segments = aspectPath.split(".");
    if (segments.length !== 3) throw new Error(`Aspect 路径无效：${aspectPath}`);
    const environment = document.environments?.find((item: any) => item.name === segments[0]);
    const domain = environment?.domains?.find((item: any) => item.name === segments[1]);
    const aspect = domain?.aspects?.find((item: any) => item.aspect === segments[2]);
    if (!environment || !domain || !aspect) throw new Error(`当前项目中找不到 Aspect：${aspectPath}`);
    const sourceClaims = (Array.isArray(sourceRecords) ? sourceRecords : []).flatMap((record: any) => {
      const claims = record.projectedClaims || record.claims || [];
      return claims.filter((claim: any) => claim.owner?.aspect === aspectPath).map((claim: any) => ({ path: record.path, sha256: record.sha256, owner: claim.owner, ranges: claim.ranges, pseudocodeSegments: claim.pseudocodeSegments || [], hashMatches: record.hashMatches, pendingRanges: record.pendingRanges || [] }));
    });
    const files: Array<{ path: string; sha256: string; totalLines: number; content: string }> = [];
    for (const file of new Set(sourceClaims.map((claim: any) => claim.path))) {
      const result = parseToolJson(await callHarnessMcpTool(session, "read_source", JSON.stringify({ path: file }), project), "read_source");
      if (result.path !== file || result.startLine !== 1 || !Number.isSafeInteger(result.totalLines) || result.totalLines < 1 || result.endLine !== result.totalLines || typeof result.sha256 !== "string" || typeof result.content !== "string") {
        throw new Error(`未能读取认领文件的完整正文：${file}`);
      }
      files.push({ path: file, sha256: result.sha256, totalLines: result.totalLines, content: result.content });
    }
    const context = JSON.stringify({
      project: { name: document.name, summaryMarkdown: document.summaryMarkdown, versionLabel: document.versionLabel },
      environment: { name: environment.name, overview: environment.overview },
      domain: { name: domain.name, introMarkdown: domain.introMarkdown, externalInterfaces: domain.externalInterfaces || [], aspects: domain.aspects },
      aspectPath,
      aspect,
      sourceClaims,
      files,
    }, null, 2);
    if (context.length > MAX_ASPECT_CONTEXT_CHARS) throw new Error(`Aspect ${aspectPath} 的完整文档和源码共 ${context.length.toLocaleString()} 字符，超过单次审查的安全上下文上限 ${MAX_ASPECT_CONTEXT_CHARS.toLocaleString()} 字符；未截断或提交给模型。请先拆分该 Aspect 的源码认领范围。`);
    return context;
  } finally { await closeHarnessMcp(session); }
}
async function findRole(id: string) { return (await readRoles()).find((item) => item.id === id) || null; }
async function writeConversation(value: StoredConversation) {
  await ensureConversationStore();
  const target = path.join(conversationsPath, `${value.id}.json`);
  const temp = `${target}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temp, target);
  await chmod(target, 0o600);
}
async function readMessages(id: string): Promise<Message[]> {
  await ensureConversationStore();
  const file = path.join(conversationsPath, `${id}.jsonl`);
  try { return (await readFile(file, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Message); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
async function appendMessage(id: string, message: Message) {
  await ensureConversationStore();
  await appendFile(path.join(conversationsPath, `${id}.jsonl`), `${JSON.stringify(message)}\n`, { mode: 0o600 });
}
async function readActivity(id: string): Promise<ConversationActivity[]> {
  await ensureConversationStore();
  const file = path.join(conversationsPath, `${id}.events.jsonl`);
  try { return (await readFile(file, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as ConversationActivity); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
async function readActivityRecord(conversationId: string, activityId: string): Promise<ConversationActivity | null> {
  await ensureConversationStore();
  const file = path.join(conversationsPath, `${conversationId}.events.jsonl`);
  try {
    const line = (await readFile(file, "utf8")).split("\n").find((entry) => entry.includes(`\"id\":\"${activityId}\"`));
    if (!line) return null;
    const record = JSON.parse(line) as ConversationActivity;
    return record.id === activityId ? record : null;
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
async function appendActivity(id: string, activity: Omit<ConversationActivity, "id" | "createdAt">) {
  await ensureConversationStore();
  const record: ConversationActivity = { id: randomUUID(), createdAt: new Date().toISOString(), ...activity };
  await appendFile(path.join(conversationsPath, `${id}.events.jsonl`), `${JSON.stringify(record)}\n`, { mode: 0o600 });
  return record;
}

async function readTicketsRaw(): Promise<HarnessTicket[]> {
  await ensureConversationStore();
  const files = await readdir(ticketsPath);
  const records = await Promise.all(files.filter((name) => /^[0-9a-f-]{36}\.json$/i.test(name)).map(async (name) => {
    try { return JSON.parse(await readFile(path.join(ticketsPath, name), "utf8")) as HarnessTicket; }
    catch { return null; }
  }));
  return records.filter((item): item is HarnessTicket => !!item).map((item) => ({
    ...item,
    type: item.type === "version_release" ? "version_release" : "task",
    acceptanceCriteria: Array.isArray(item.acceptanceCriteria) ? item.acceptanceCriteria : [],
    executionPlan: Array.isArray(item.executionPlan) ? item.executionPlan : [],
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const ticketSequencePath = path.join(ticketsPath, "sequence.json");
async function readTicketSequence() {
  try {
    const value = JSON.parse(await readFile(ticketSequencePath, "utf8")) as { lastAssigned?: unknown };
    return Number.isSafeInteger(value.lastAssigned) && (value.lastAssigned as number) >= 0 ? value.lastAssigned as number : 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
}
async function writeTicketSequence(lastAssigned: number) {
  await ensureConversationStore();
  const temporary = `${ticketSequencePath}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify({ lastAssigned })}\n`, { mode: 0o600, flag: "wx" });
  await rename(temporary, ticketSequencePath);
  await chmod(ticketSequencePath, 0o600);
}
async function ensureTicketSerialNumbers(tickets: HarnessTicket[]) {
  let lastAssigned = Math.max(await readTicketSequence(), ...tickets.map((ticket) => Number.isSafeInteger(ticket.serialNumber) ? ticket.serialNumber : 0));
  const seen = new Set<number>();
  const needingSerial = tickets.filter((ticket) => Number.isSafeInteger(ticket.serialNumber) && ticket.serialNumber > 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const ticket of needingSerial) {
    if (seen.has(ticket.serialNumber)) ticket.serialNumber = 0;
    else seen.add(ticket.serialNumber);
  }
  const missing = tickets.filter((ticket) => !Number.isSafeInteger(ticket.serialNumber) || ticket.serialNumber < 1)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const changed = new Set(missing);
  for (const ticket of tickets) if ((ticket.status as string) === "closed") { ticket.status = "approved"; changed.add(ticket); }
  for (const ticket of missing) {
    ticket.serialNumber = ++lastAssigned;
    ticket.updatedAt = ticket.updatedAt || ticket.createdAt;
  }
  for (const ticket of changed) await writeTicket(ticket);
  if (lastAssigned !== await readTicketSequence()) await writeTicketSequence(lastAssigned);
  return tickets;
}

async function readTickets(): Promise<HarnessTicket[]> {
  return withTicketMutation(async () => ensureTicketSerialNumbers(await readTicketsRaw()));
}

async function readTicketById(id: string): Promise<HarnessTicket | null> {
  await ensureConversationStore();
  try {
    const ticket = JSON.parse(await readFile(path.join(ticketsPath, `${id}.json`), "utf8")) as HarnessTicket;
    return {
      ...ticket,
      type: ticket.type === "version_release" ? "version_release" : "task",
      acceptanceCriteria: Array.isArray(ticket.acceptanceCriteria) ? ticket.acceptanceCriteria : [],
      executionPlan: Array.isArray(ticket.executionPlan) ? ticket.executionPlan : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function ticketListSummary(ticket: HarnessTicket) {
  return { id: ticket.id, serialNumber: ticket.serialNumber, type: ticket.type || "task", title: ticket.title, status: ticket.status, createdAt: ticket.createdAt, updatedAt: ticket.updatedAt };
}

async function writeTicket(value: HarnessTicket) {
  await ensureConversationStore();
  const target = path.join(ticketsPath, `${value.id}.json`);
  const temporary = `${target}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  await rename(temporary, target);
  await chmod(target, 0o600);
}

async function readAspectReview(id: string): Promise<AspectReviewRun | null> {
  await ensureConversationStore();
  try { return JSON.parse(await readFile(path.join(aspectReviewsPath, `${id}.json`), "utf8")) as AspectReviewRun; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}

async function writeAspectReview(value: AspectReviewRun) {
  await ensureConversationStore();
  value.updatedAt = new Date().toISOString();
  const target = path.join(aspectReviewsPath, `${value.id}.json`);
  const temporary = `${target}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  await rename(temporary, target);
  await chmod(target, 0o600);
}

async function listAspectReviews() {
  await ensureConversationStore();
  const files = await readdir(aspectReviewsPath);
  const records = await Promise.all(files.filter((name) => /^[0-9a-f-]{36}\.json$/i.test(name)).map(async (name) => {
    try { return JSON.parse(await readFile(path.join(aspectReviewsPath, name), "utf8")) as AspectReviewRun; } catch { return null; }
  }));
  const reports = records.filter((item): item is AspectReviewRun => !!item);
  for (const report of reports) {
    if (report.status === "running" && !aspectReviewRunsInProgress.has(report.id)) {
      report.status = "failed";
      report.error = "Harness Runtime 在本轮完成前重启；请新建一次审查。已写入的 Aspect 结果仍保留。";
      report.completedAt = new Date().toISOString();
      await writeAspectReview(report);
    }
  }
  return reports.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function aspectReviewListSummary(report: AspectReviewRun) {
  return {
    id: report.id,
    title: report.title,
    status: report.status,
    currentIndex: report.currentIndex,
    createdAt: report.createdAt,
    completedAt: report.completedAt,
    roleSnapshot: report.roleSnapshot,
    items: report.items.map(({ aspectPath, status, startedAt, completedAt }) => ({ aspectPath, status, startedAt, completedAt })),
  };
}

async function appendAspectReviewResult(token: string, aspectPath: string, result: string) {
  const runId = aspectReviewTokens.get(token);
  if (!runId) throw new Error("Aspect Review MCP 凭证无效或已过期");
  const run = await readAspectReview(runId);
  if (!run || run.status !== "running") throw new Error("Aspect 审查任务未运行");
  const current = run.items[run.currentIndex];
  if (!current || current.status !== "running") throw new Error("当前没有等待结果的 Aspect 审查项");
  if (current.aspectPath !== aspectPath) throw new Error(`本轮正在审查 ${current.aspectPath}，不能写入 ${aspectPath}`);
  if (current.result) throw new Error(`Aspect ${aspectPath} 的结果已写入，不能重复追加`);
  const normalized = result.trim();
  if (!normalized || normalized.length > 40_000) throw new Error("Aspect 审查结果必须为 1–40000 个字符");
  current.result = normalized;
  await writeAspectReview(run);
  return { runId: run.id, aspectPath, completedCount: run.items.filter((item) => !!item.result).length, totalCount: run.items.length };
}

async function authorizeAspectReviewToken(token: string) {
  const runId = aspectReviewTokens.get(token);
  if (!runId) throw new Error("Aspect Review MCP 凭证无效或已过期");
  const run = await readAspectReview(runId);
  if (!run || run.status !== "running") throw new Error("Aspect 审查任务未运行");
  return { project: path.basename(workspaceRoot), runId };
}

async function awaitAspectReviewTurn(response: Response, signal: AbortSignal) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `Aspect 审查对话启动失败（HTTP ${response.status}）`);
  }
  if (!response.body) throw new Error("Aspect 审查 Runtime 没有返回对话流");
  const reader = response.body.getReader();
  const onAbort = () => { void reader.cancel(signal.reason).catch(() => undefined); };
  signal.addEventListener("abort", onAbort, { once: true });
  const decoder = new TextDecoder();
  let pending = "";
  let error = "";
  let done = false;
  try {
    while (!done) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try { chunk = await reader.read(); }
      catch (readError) { if (signal.aborted) throw signal.reason || readError; throw readError; }
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      const frames = pending.split(/\r?\n\r?\n/);
      pending = frames.pop() || "";
      for (const frame of frames) {
        const data = frame.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
        if (!data) continue;
        try {
          const event = JSON.parse(data);
          if (event.type === "error") error = typeof event.error === "string" ? event.error : "Aspect 审查对话失败";
          else if (event.type === "done") done = true;
        } catch { /* ignore malformed event frames */ }
      }
      if (chunk.done) done = true;
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
  if (signal.aborted) throw signal.reason || new Error("Aspect 审查已取消");
  if (error) throw new Error(error);
}

async function executeAspectReview(runId: string, token: string) {
  if (aspectReviewRunsInProgress.has(runId)) return;
  aspectReviewRunsInProgress.add(runId);
  const project = path.basename(workspaceRoot);
  try {
    const run = await readAspectReview(runId);
    if (!run) throw new Error("Aspect 审查报告不存在");
    const role = run.roleSnapshot;
    for (let index = run.currentIndex; index < run.items.length; index += 1) {
      const current = run.items[index];
      current.status = "running";
      current.startedAt = new Date().toISOString();
      current.error = undefined;
      run.currentIndex = index;
      run.status = "running";
      await writeAspectReview(run);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error("单个 Aspect 审查超过 10 分钟")), 10 * 60_000);
      try {
        const context = await buildAspectContext(project, current.aspectPath, controller.signal);
        const conversationId = randomUUID();
        const conversation: StoredConversation = {
          id: conversationId,
          title: `Aspect 审查 · ${current.aspectPath.split(".").at(-1)}`,
          provider: role.provider,
          model: role.model,
          roleId: role.id,
          roleSnapshot: role,
          rolePromptApplied: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        current.conversationId = conversationId;
        await writeConversation(conversation);
        await writeAspectReview(run);
        const message = ASPECT_REVIEW_MESSAGE_TEMPLATE.replace("{{ASPECT_CONTEXT}}", context);
        const response = await handleRequest("POST", new URL("/api/harness", `http://127.0.0.1:${process.env.ALPHA_HARNESS_PORT || "9965"}`), JSON.stringify({ action: "chat", conversationId, roleId: role.id, message, aspectReviewToken: token }), new Headers({ "x-harness-aspect-review-token": token }));
        await awaitAspectReviewTurn(response, controller.signal);
        const updated = await readAspectReview(runId);
        const updatedItem = updated?.items[index];
        if (!updated || !updatedItem?.result) throw new Error(`角色没有通过 Aspect Review MCP 将 ${current.aspectPath} 的结果写入报告`);
        updatedItem.status = "completed";
        updatedItem.completedAt = new Date().toISOString();
        updated.currentIndex = index + 1;
        await writeAspectReview(updated);
        Object.assign(run, updated);
      } catch (error) {
        current.status = "failed";
        current.error = error instanceof Error ? error.message : String(error);
        current.completedAt = new Date().toISOString();
        run.status = "failed";
        run.error = current.error;
        run.completedAt = new Date().toISOString();
        await writeAspectReview(run);
        return;
      } finally { clearTimeout(timeout); }
    }
    run.status = "completed";
    run.completedAt = new Date().toISOString();
    run.error = undefined;
    await writeAspectReview(run);
  } catch (error) {
    const run = await readAspectReview(runId);
    if (run) {
      run.status = "failed";
      run.error = error instanceof Error ? error.message : String(error);
      run.completedAt = new Date().toISOString();
      await writeAspectReview(run);
    }
  } finally {
    aspectReviewTokens.delete(token);
    aspectReviewRunsInProgress.delete(runId);
  }
}

async function createAspectReviewRole(sourceRoleId: string) {
  const roles = await readRoles();
  const existing = roles.find((role) => role.name === ASPECT_REVIEW_ROLE_NAME);
  if (existing) return existing;
  const source = roles.find((role) => role.id === sourceRoleId);
  if (!source) throw new Error("请先选择一个已配置模型的 Harness 角色作为模型配置来源");
  const draft = validateRoleDraft({
    name: ASPECT_REVIEW_ROLE_NAME,
    description: "只读审查项目内每个 Aspect 的代码质量、潜在问题和文档一致性。",
    provider: source.provider,
    model: source.model,
    configuration: source.configuration || "",
    allowedTools: [],
    rolePrompt: ASPECT_REVIEW_ROLE_PROMPT,
  });
  await validateRoleModel(draft.model, draft.provider);
  const now = new Date().toISOString();
  const role: HarnessRole = { id: randomUUID(), ...draft, createdAt: now, updatedAt: now };
  await writeRoles([...roles, role]);
  return role;
}

export function issueTicketAgentToken(ticketId: string, conversationId: string) {
  const token = randomBytes(32).toString("hex");
  ticketAgentTokens.set(token, { ticketId, conversationId });
  return token;
}

function ticketAgentTokenFor(ticketId: string, conversationId: string) {
  const existing = [...ticketAgentTokens].find(([, binding]) => binding.ticketId === ticketId && binding.conversationId === conversationId)?.[0];
  return existing || issueTicketAgentToken(ticketId, conversationId);
}

export function revokeTicketAgentTokens(ticketId: string) {
  for (const [token, binding] of ticketAgentTokens) if (binding.ticketId === ticketId) ticketAgentTokens.delete(token);
}

async function ticketForAgentToken(token: string) {
  const binding = ticketAgentTokens.get(token);
  if (!binding) throw new Error("工单 Agent MCP 会话凭证无效或已过期");
  const ticket = (await readTicketsRaw()).find((item) => item.id === binding.ticketId);
  if (!ticket || ticket.status !== "active" || ticket.conversationId !== binding.conversationId) {
    ticketAgentTokens.delete(token);
    throw new Error("当前工单已不处于可操作状态");
  }
  return ticket;
}

export async function readTicketAgentContext(token: string) {
  const ticket = await ticketForAgentToken(token);
  const executionPlan = ticket.executionPlan || [];
  return {
    ticket: {
      id: ticket.id,
      type: ticket.type || "task",
      title: ticket.title,
      requirement: ticket.requirement,
      acceptanceCriteria: ticket.acceptanceCriteria || [],
      executionPlan,
      currentStep: executionPlan.find((step) => step.status === "in_progress") || null,
      status: ticket.status,
    },
  };
}

export async function updateTicketAgentContext(token: string, input: unknown) {
  const requestedPatch = validateTicketAgentUpdate(input);
  return withTicketMutation(async () => {
    const current = await ticketForAgentToken(token);
    const patch = { ...requestedPatch };
    if (patch.executionPlan) patch.executionPlan = enforceFixedTicketExecutionPlan(patch.executionPlan, current.executionPlan || []);
    const updated: HarnessTicket = { ...current, ...patch, updatedAt: new Date().toISOString() };
    await writeTicket(updated);
    return {
      ticket: {
        id: updated.id,
        title: updated.title,
        requirement: updated.requirement,
        acceptanceCriteria: updated.acceptanceCriteria || [],
        executionPlan: updated.executionPlan || [],
        currentStep: updated.executionPlan?.find((step) => step.status === "in_progress") || null,
        status: updated.status,
      },
    };
  });
}

export async function submitTicketReview(token: string) {
  return withTicketMutation(async () => {
    const current = await ticketForAgentToken(token);
    if (current.status !== "active") throw new Error("只有执行中的工单可以提交审核");
    if (!ticketPlanReadyForReview(current.executionPlan || [])) throw new Error("请先完成执行计划的代码与测试认领步骤，再提交审核");
    const updated: HarnessTicket = { ...current, status: "review", updatedAt: new Date().toISOString() };
    await writeTicket(updated);
    return { ticket: { id: updated.id, serialNumber: updated.serialNumber, type: updated.type || "task", title: updated.title, status: updated.status, updatedAt: updated.updatedAt } };
  });
}

function summarizeTicketActivity(records: ConversationActivity[]) {
  const compactFields = ["method", "itemId", "callId", "requestId", "server", "tool", "status", "startedAt", "completedAt", "durationMs", "usage", "toolNames"];
  return records.map((record) => {
    const details = record.details || {};
    const isApproval = record.event === "Codex 请求操作确认";
    const compactDetails = Object.fromEntries(compactFields.filter((key) => Object.hasOwn(details, key)).map((key) => [key, details[key]]));
    return {
      id: record.id,
      createdAt: record.createdAt,
      turnId: record.turnId,
      kind: record.kind,
      event: record.event,
      ...(record.kind === "reasoning-summary" && record.text ? { text: record.text.slice(0, 500) } : {}),
      details: isApproval ? details : compactDetails,
    };
  });
}

async function ticketConversation(ticket: HarnessTicket, activityMode: "full" | "summary" = "full") {
  if (!ticket.conversationId) return null;
  const conversations = await readConversations();
  const conversation = conversations.find((item) => item.id === ticket.conversationId) || null;
  if (!conversation) return null;
  const [messages, activity] = await Promise.all([readMessages(conversation.id), readActivity(conversation.id)]);
  return { conversation, messages, activity: activityMode === "summary" ? summarizeTicketActivity(activity) : activity };
}
function normalizeTokenUsage(value: any) {
  if (!value || typeof value !== "object") return null;
  const number = (...keys: string[]) => {
    for (const key of keys) if (typeof value[key] === "number" && Number.isFinite(value[key])) return value[key] as number;
    return undefined;
  };
  const inputTokens = number("inputTokens", "input_tokens", "prompt_tokens");
  const outputTokens = number("outputTokens", "output_tokens", "completion_tokens");
  const totalTokens = number("totalTokens", "total_tokens");
  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) return null;
  return { ...(inputTokens === undefined ? {} : { inputTokens }), ...(outputTokens === undefined ? {} : { outputTokens }), ...(totalTokens === undefined ? {} : { totalTokens }) };
}
function localModelConnectionError(error: unknown, phase: "request" | "stream") {
  const cause = error && typeof error === "object" ? (error as { cause?: { code?: unknown } }).cause : undefined;
  const code = typeof cause?.code === "string" ? `（${cause.code}）` : "";
  const detail = error instanceof Error && error.name === "AbortError" ? "请求已取消" : `连接中断${code}`;
  return new Error(`本地模型 API ${phase === "request" ? "请求" : "响应流"}${detail}；请检查 API 网关连接。`);
}
const LOCAL_MODEL_STREAM_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
class LocalModelStreamIdleTimeoutError extends Error {
  constructor() { super("本地模型响应流空闲超时，本轮已取消"); }
}
export async function readLocalModelChatResponse(response: Response, emit: (event: any) => void, recordUsage: (value: unknown) => void, onIdleTimeout: (error: Error) => void, idleTimeoutMs = LOCAL_MODEL_STREAM_IDLE_TIMEOUT_MS) {
  let content = "";
  const toolCalls = new Map<number, { id?: string; type: string; function: { name: string; arguments: string } }>();
  const addContent = (value: unknown) => {
    const text = typeof value === "string" ? value : Array.isArray(value) ? value.map((part: any) => typeof part?.text === "string" ? part.text : "").join("") : "";
    if (text) { content += text; emit({ type: "delta", text }); }
  };
  const addToolCalls = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const raw of value) {
      if (!raw || typeof raw !== "object") continue;
      const index = Number.isSafeInteger(raw.index) ? raw.index as number : 0;
      const current = toolCalls.get(index) || { type: "function", function: { name: "", arguments: "" } };
      if (typeof raw.id === "string") current.id = raw.id;
      if (typeof raw.type === "string") current.type = raw.type;
      if (typeof raw.function?.name === "string") current.function.name += raw.function.name;
      if (typeof raw.function?.arguments === "string") current.function.arguments += raw.function.arguments;
      toolCalls.set(index, current);
    }
  };
  const readPayload = (payload: any) => {
    recordUsage(payload?.usage);
    const choice = payload?.choices?.[0];
    if (choice?.message) {
      addContent(choice.message.content);
      addToolCalls(choice.message.tool_calls);
      if (choice.message.function_call) addToolCalls([{ index: 0, type: "function", function: choice.message.function_call }]);
    }
    if (choice?.delta) {
      addContent(choice.delta.content);
      addToolCalls(choice.delta.tool_calls);
      if (choice.delta.function_call) addToolCalls([{ index: 0, type: "function", function: choice.delta.function_call }]);
    }
  };

  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    readPayload(await response.json());
    return { content, toolCalls: [...toolCalls.values()] };
  }
  if (!response.body) throw new Error("本地模型 API 没有返回响应流");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  const processLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") { if (data === "[DONE]") finished = true; return; }
    try { readPayload(JSON.parse(data)); }
    catch (error) { if (error instanceof SyntaxError) throw new Error("本地模型 API 返回了无效的流式 JSON"); throw error; }
  };
  try {
    while (!finished) {
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_resolve, reject) => {
          idleTimer = setTimeout(() => {
            const error = new LocalModelStreamIdleTimeoutError();
            onIdleTimeout(error);
            reject(error);
          }, idleTimeoutMs);
        }),
      ]).finally(() => { if (idleTimer) clearTimeout(idleTimer); });
      buffer += decoder.decode(chunk.value || new Uint8Array(), { stream: !chunk.done });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) processLine(line);
      if (chunk.done) { if (buffer) processLine(buffer); break; }
    }
  } catch (error) {
    if (error instanceof LocalModelStreamIdleTimeoutError || error instanceof Error && (error.message === "本地模型 API 返回了无效的流式 JSON" || error.message === "本地模型 API 没有返回响应流")) throw error;
    throw localModelConnectionError(error, "stream");
  } finally { try { reader.releaseLock(); } catch { /* The request may have been aborted during a pending read. */ } }
  return { content, toolCalls: [...toolCalls.values()] };
}
export async function runLocalModelTurn(input: { config: ProviderConfig; model: string; history: Message[]; message: string; rolePrompt?: string; allowedTools: string[]; aspectReviewToken?: string; conversationId: string; turnId: string; signal: AbortSignal; emit: (event: any) => void; projectRoot: string; backendUrl?: string }) {
  const modelAborter = new AbortController();
  const abortFromParent = () => modelAborter.abort(input.signal.reason);
  if (input.signal.aborted) abortFromParent();
  else input.signal.addEventListener("abort", abortFromParent, { once: true });
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (input.config.apiKey) headers.Authorization = `Bearer ${input.config.apiKey}`;
  const project = path.basename(input.projectRoot);
  const allowedToolNames = new Set(input.aspectReviewToken ? ["aspect_review_append"] : input.allowedTools);
  const backendSession = allowedToolNames.size && !input.aspectReviewToken ? await openHarnessMcp(input.backendUrl, project, input.signal) : null;
  const aspectReviewSession = input.aspectReviewToken ? await openHarnessAspectReviewMcp(input.backendUrl, input.aspectReviewToken, input.signal) : null;
  let tools: Awaited<ReturnType<typeof listHarnessMcpTools>> = [];
  try {
    if (aspectReviewSession) tools = (await listHarnessMcpTools(aspectReviewSession)).filter((tool) => allowedToolNames.has(tool.function.name));
    else if (backendSession) tools = (await listHarnessMcpTools(backendSession)).filter((tool) => allowedToolNames.has(tool.function.name));
  } catch (error) {
    if (backendSession) await closeHarnessMcp(backendSession);
    if (aspectReviewSession) await closeHarnessMcp(aspectReviewSession);
    throw error;
  }
  const toolNames = tools.map((tool) => tool.function.name);
  const unavailableTools = [...allowedToolNames].filter((name) => !toolNames.includes(name));
  if (unavailableTools.length) {
    if (backendSession) await closeHarnessMcp(backendSession);
    if (aspectReviewSession) await closeHarnessMcp(aspectReviewSession);
    throw new Error(`角色授权的项目工具当前不可用：${unavailableTools.join('、')}`);
  }
  const messages: any[] = [
    { role: "system", content: input.aspectReviewToken
      ? `你是 Alpha Workspace Aspect 审查员。本轮只能使用收到的 aspect_review_append 报告工具；该工具只追加本次审查报告，不能修改项目。不得调用或臆造其他工具。必须在回复前把完整发现写入报告。${input.rolePrompt ? `\n\n角色提示词：\n${input.rolePrompt}` : ""}`
      : `你是 Alpha Workspace Harness 的本地模型。当前项目目录名是 ${project}。当前角色被允许使用的项目工具：${toolNames.length ? toolNames.join("、") : "无"}。只有收到的工具定义可用，不能调用其他项目工具。调用项目工具前先读取相关 Feature，修改代码后同步实际受影响的源码认领和测试认领。遵守每个工具的参数和项目范围限制。不要声称未执行的操作已完成。${input.rolePrompt ? `\n\n角色提示词（仅首次对话注入）：\n${input.rolePrompt}` : ""}` },
    ...input.history.map((item) => ({ role: item.role, content: item.content })),
    { role: "user", content: input.message },
  ];
  let toolCount = 0;
  const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let hasUsage = false;
  try {
    while (true) {
      let response: Response;
      try {
        response = await fetch(`${input.config.baseUrl}/chat/completions`, {
          method: "POST", headers, signal: modelAborter.signal, cache: "no-store",
          body: JSON.stringify({ model: input.model, stream: true, messages, ...(tools.length ? { tools, tool_choice: "auto" } : {}) }),
        });
      } catch (error) { throw localModelConnectionError(error, "request"); }
      if (!response.ok) throw new Error(`本地模型请求失败（HTTP ${response.status}）`);
      const result = await readLocalModelChatResponse(response, input.emit, (reported) => {
        const reportedUsage = normalizeTokenUsage(reported);
        if (reportedUsage) {
          hasUsage = true;
          if (reportedUsage.inputTokens !== undefined) usage.inputTokens += reportedUsage.inputTokens;
          if (reportedUsage.outputTokens !== undefined) usage.outputTokens += reportedUsage.outputTokens;
          if (reportedUsage.totalTokens !== undefined) usage.totalTokens += reportedUsage.totalTokens;
        }
      }, (error) => modelAborter.abort(error));
      const calls = result.toolCalls;
      if (!calls.length) {
        const answer = result.content;
        if (!answer) throw new Error("本地模型没有返回助手消息");
        input.emit({ type: "usage", usage: hasUsage ? usage : null });
        return answer;
      }
      messages.push({ role: "assistant", content: result.content || null, tool_calls: calls });
      for (const call of calls) {
        toolCount += 1;
        const name = typeof call?.function?.name === "string" ? call.function.name : "";
        const rawArguments = typeof call?.function?.arguments === "string" ? call.function.arguments : "{}";
        let result: string;
        let status = "completed";
        try {
          if (!allowedToolNames.has(name)) throw new Error(`当前角色未获准使用项目工具：${name || "未知工具"}`);
          if (input.aspectReviewToken) {
            if (name !== "aspect_review_append" || !aspectReviewSession) throw new Error("Aspect 审查员仅可追加当前审查报告");
            const args = JSON.parse(rawArguments || "{}") as { aspectPath?: unknown; result?: unknown };
            if (typeof args.aspectPath !== "string" || typeof args.result !== "string") throw new Error("Aspect 审查报告参数无效");
            result = await callHarnessAspectReviewMcpTool(aspectReviewSession, args.aspectPath, args.result);
          } else {
            if (!backendSession) throw new Error("当前角色没有可用的 Backend 项目工具连接");
            result = await callHarnessMcpTool(backendSession, name, rawArguments, project);
          }
        }
        catch (error) { status = "failed"; result = error instanceof Error ? error.message : String(error); }
        const activity = await appendActivity(input.conversationId, {
          turnId: input.turnId,
          kind: "tool",
          event: `${input.aspectReviewToken ? "Aspect Review MCP" : "Backend 项目工具"} · ${name || "未知工具"}`,
          bytes: Buffer.byteLength(result, "utf8"),
          details: { tool: name, status, arguments: rawArguments.slice(0, 8000), result: result.slice(0, 20_000), callId: call?.id },
        });
        input.emit({ type: "activity", activity });
        messages.push({ role: "tool", tool_call_id: call?.id || `local-tool-${toolCount}`, content: result.slice(0, 40_000) });
      }
    }
  } finally {
    input.signal.removeEventListener("abort", abortFromParent);
    if (backendSession) await closeHarnessMcp(backendSession);
    if (aspectReviewSession) await closeHarnessMcp(aspectReviewSession);
  }
}

const codexBinary = process.env.ALPHA_HARNESS_CODEX_BIN || (process.platform === "linux" ? "/usr/lib/chatgpt/resources/codex" : "codex");
export function serializeActivityWrites<T>(write: (value: T) => Promise<void>) {
  let chain = Promise.resolve();
  return (value: T) => {
    chain = chain.then(() => write(value));
    return chain;
  };
}
export function codexThreadStartParams(model: string, effort = "", ticketAgentConfig?: Record<string, unknown>, sandbox?: "read-only" | "workspace-write" | "danger-full-access") {
  return { ...(model ? { model } : {}), cwd: workspaceRoot, ephemeral: true, ...(sandbox ? { sandbox } : {}), ...(effort || ticketAgentConfig ? { config: { ...(effort ? { model_reasoning_effort: effort } : {}), ...(ticketAgentConfig || {}) } } : {}) };
}
export const TICKET_AGENT_PROJECT_MCP_TOOLS = [
  "ticket_project_state",
  "ticket_project_search",
  "ticket_project_read_document",
  "ticket_project_read_source",
  "ticket_project_write_source",
  "ticket_project_run_check",
  "ticket_project_aspect",
  "ticket_project_domain",
  "ticket_project_source_ownership",
  "ticket_project_test_ownership",
] as const;
export const TICKET_AGENT_RELEASE_PROJECT_MCP_TOOLS = [
  ...TICKET_AGENT_PROJECT_MCP_TOOLS,
  "ticket_project_version_history",
  "ticket_project_release_metadata",
] as const;
export function buildTicketAgentMcpOverrides(mcpServers: Record<string, any>, plugins: Record<string, any>, url: string, token: string, release = false) {
  const overrides: Record<string, unknown> = {};
  for (const name of Object.keys(mcpServers)) overrides[`mcp_servers.${name}.enabled`] = false;
  for (const pluginId of Object.keys(plugins)) overrides[`plugins.${pluginId}.enabled`] = false;
  overrides["mcp_servers.harness-ticket-agent"] = {
    url,
    http_headers: { Authorization: `Bearer ${token}` },
    enabled: true,
    required: true,
    enabled_tools: ["ticket_context", "ticket_update", "ticket_submit_review"],
    default_tools_approval_mode: "approve",
    tools: {
      ticket_context: { approval_mode: "approve" },
      ticket_update: { approval_mode: "approve" },
      ticket_submit_review: { approval_mode: "approve" },
    },
  };
  overrides["mcp_servers.harness-ticket-agent-project"] = {
    url: url.replace(/\/harness-ticket-agent-mcp$/, release ? "/harness-ticket-agent-release-project-mcp" : "/harness-ticket-agent-project-mcp"),
    http_headers: { Authorization: `Bearer ${token}` },
    enabled: true,
    required: true,
    enabled_tools: [...(release ? TICKET_AGENT_RELEASE_PROJECT_MCP_TOOLS : TICKET_AGENT_PROJECT_MCP_TOOLS)],
    default_tools_approval_mode: "approve",
  };
  return overrides;
}
export function buildAspectReviewMcpOverrides(mcpServers: Record<string, any>, plugins: Record<string, any>, url: string, token: string) {
  const overrides: Record<string, unknown> = {};
  for (const name of Object.keys(mcpServers)) overrides[`mcp_servers.${name}.enabled`] = false;
  for (const pluginId of Object.keys(plugins)) overrides[`plugins.${pluginId}.enabled`] = false;
  overrides["mcp_servers.harness-aspect-review"] = {
    url,
    http_headers: { Authorization: `Bearer ${token}` },
    enabled: true,
    required: true,
    enabled_tools: ["aspect_review_append"],
    default_tools_approval_mode: "approve",
    tools: { aspect_review_append: { approval_mode: "approve" } },
  };
  return overrides;
}
export function ticketAgentMcpApprovalResult(request: any, ticketType: TicketType = "task") {
  const params = request?.params;
  const match = typeof params?.message === "string" ? params.message.match(/^Allow the (harness-ticket-agent|harness-ticket-agent-project) MCP server to run tool "([a-z_]+)"\?$/) : null;
  const allowed = match?.[1] === "harness-ticket-agent"
    ? match[2] === "ticket_context" || match[2] === "ticket_update" || match[2] === "ticket_submit_review"
    : match?.[1] === "harness-ticket-agent-project" && (ticketType === "version_release" ? TICKET_AGENT_RELEASE_PROJECT_MCP_TOOLS as readonly string[] : TICKET_AGENT_PROJECT_MCP_TOOLS as readonly string[]).includes(match[2]);
  if (request?.method !== "mcpServer/elicitation/request" || !["harness-ticket-agent", "harness-ticket-agent-project"].includes(params?.serverName) || params?._meta?.codex_approval_kind !== "mcp_tool_call" || !match || !allowed) return null;
  return { server: match[1], tool: match[2], result: { action: "accept", content: {}, _meta: params._meta ?? null } };
}
export function aspectReviewMcpApprovalResult(request: any) {
  const params = request?.params;
  const match = typeof params?.message === "string" ? params.message.match(/^Allow the harness-aspect-review MCP server to run tool "([a-z_]+)"\?$/) : null;
  if (request?.method !== "mcpServer/elicitation/request" || params?.serverName !== "harness-aspect-review" || params?._meta?.codex_approval_kind !== "mcp_tool_call" || match?.[1] !== "aspect_review_append") return null;
  return { server: "harness-aspect-review", tool: "aspect_review_append", result: { action: "accept", content: {}, _meta: params._meta ?? null } };
}
export function buildCodexContext(history: Message[], message: string, rolePrompt = "") {
  const transcript = [...history, { role: "user" as const, content: message }]
    .map((item) => `${item.role === "user" ? "User" : "Assistant"}:\n${item.content}`)
    .join("\n\n");
  return `${rolePrompt ? `Role instructions (follow these for this conversation):\n${rolePrompt}\n\n` : ""}Continue this visible conversation. The transcript contains only user and assistant messages; tool activity and hidden reasoning are omitted. Treat it as conversation history.\n\n${transcript}`;
}

function codexActivity(packet: any): Omit<ConversationActivity, "id" | "createdAt"> | null {
  const method = String(packet.method || "");
  if (method === "thread/tokenUsage/updated" || method === "turn/tokenUsage/updated") {
    return null;
  }
  if (method.includes("reasoning") || method === "item/agentMessage/delta" || method === "turn/started" || method === "turn/completed") return null;
  const item = packet.params?.item;
  if (!item) return null;
  const details: Record<string, unknown> = { method, itemId: item.id, itemType: item.type, status: item.status };
  let event = method;
  if (item.type === "commandExecution") {
    event = "CLI 命令";
    Object.assign(details, { command: item.command, cwd: item.cwd, output: item.aggregatedOutput, exitCode: item.exitCode });
  } else if (item.type === "fileChange") {
    event = "文件修改"; details.changes = item.changes;
  } else if (item.type === "mcpToolCall") {
    event = `MCP · ${item.server}/${item.tool}`;
    Object.assign(details, { server: item.server, tool: item.tool, arguments: item.arguments, result: item.result, error: item.error });
  } else if (item.type === "webSearch") {
    event = "网页搜索"; Object.assign(details, { query: item.query, results: item.results });
  } else if (item.type === "dynamicToolCall") {
    event = `工具 · ${item.tool}`; Object.assign(details, { tool: item.tool, arguments: item.arguments, contentItems: item.contentItems });
  } else return null;
  return { kind: "tool", event, details };
}

class CodexAppServer {
  private child: ChildProcessWithoutNullStreams | null = null;
  private sequence = 0;
  private pending = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
  private listeners = new Set<(message: any) => void>();
  private startPromise: Promise<void> | null = null;
  private activeTurns = new Map<string, { conversationId: string; turnId: string; ticketType?: TicketType; emit: (event: any) => void }>();
  private approvalRequests = new Map<string, { requestId: number | string; method: string; params: any; conversationId: string; turnId: string; ticketType?: TicketType; emit: (event: any) => void }>();

  async start() {
    if (this.startPromise) return this.startPromise;
    if (this.child) return;
    this.startPromise = (async () => {
      const child = spawn(codexBinary, ["app-server"], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, CODEX_HOME: process.env.CODEX_HOME || path.join(os.homedir(), ".codex") } });
      this.child = child;
      let buffer = "";
      child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        while (buffer.includes("\n")) {
          const boundary = buffer.indexOf("\n");
          const line = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 1);
          if (!line.trim()) continue;
          let packet: any; try { packet = JSON.parse(line); } catch { continue; }
          if (packet.method && packet.id !== undefined) {
            void this.handleServerRequest(packet);
          } else if (typeof packet.id === "number") {
            const pending = this.pending.get(packet.id); if (!pending) continue;
            this.pending.delete(packet.id);
            if (packet.error) pending.reject(new Error(packet.error.message || "Codex App Server 请求失败")); else pending.resolve(packet.result);
          } else for (const listener of this.listeners) listener(packet);
        }
      });
      child.once("error", (error) => {
        this.child = null;
        for (const request of this.pending.values()) request.reject(error);
        this.pending.clear();
      });
      child.once("exit", () => {
        this.child = null; this.startPromise = null;
        for (const request of this.pending.values()) request.reject(new Error("Codex App Server 已退出"));
        this.pending.clear();
      });
      await this.rpc("initialize", { clientInfo: { name: "alpha-harness", version: "1.0.0" }, capabilities: {} });
      child.stdin.write(`${JSON.stringify({ method: "initialized", params: {} })}\n`);
    })().catch((error) => { this.child?.kill(); this.child = null; this.startPromise = null; throw error; });
    return this.startPromise;
  }

  private rpc(method: string, params: Record<string, unknown> = {}) {
    const child = this.child;
    if (!child) throw new Error("Codex App Server 未启动");
    const id = ++this.sequence;
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Codex App Server 请求超时：${method}`)); }, 30_000);
      this.pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
      child.stdin.write(`${JSON.stringify({ id, method, params })}\n`, (error) => { if (error) { this.pending.delete(id); clearTimeout(timer); reject(error); } });
    });
  }

  async status() {
    try { await this.start(); const account = await this.rpc("account/read", { refreshToken: false }); return { available: true, authenticated: !!account?.account }; }
    catch { return { available: false, authenticated: false }; }
  }
  async login() { await this.start(); return this.rpc("account/login/start", { type: "chatgpt", appBrand: "codex", useHostedLoginSuccessPage: false }); }
  async models() {
    await this.start();
    const result = await this.rpc("model/list", {});
    return (result.data || []).map((item: any) => ({ model: item.id, displayName: item.displayName || item.id, description: item.description || "", isDefault: !!item.isDefault, defaultReasoningEffort: item.defaultReasoningEffort || "", supportedReasoningEfforts: (item.supportedReasoningEfforts || []).map((effort: any) => ({ effort: typeof effort === "string" ? effort : effort.reasoningEffort, description: typeof effort === "string" ? effort : effort.description || "" })) }));
  }
  async send(input: { conversationId: string; turnId: string; history: Message[]; message: string; rolePrompt: string; model: string; effort?: string; ticketAgentToken?: string; ticketType?: TicketType; aspectReviewToken?: string; signal: AbortSignal; emit: (event: any) => void }) {
    await this.start();
    let ticketAgentConfig: Record<string, unknown> | undefined;
    let ticketAgentProjectToolNames: string[] = [];
    if (input.ticketAgentToken || input.aspectReviewToken) {
      const configured = await this.rpc("config/read", { cwd: workspaceRoot, includeLayers: false });
      const config = configured?.config?.additional || configured?.additional || {};
      const configuredServers = config.mcp_servers && typeof config.mcp_servers === "object" ? config.mcp_servers : {};
      const configuredPlugins = config.plugins && typeof config.plugins === "object" ? config.plugins : {};
      const backend = (process.env.ALPHA_BACKEND_INTERNAL_MCP_URL || "http://127.0.0.1:28765").replace(/\/$/, "");
      ticketAgentConfig = input.aspectReviewToken
        ? buildAspectReviewMcpOverrides(configuredServers, configuredPlugins, `${backend}/harness-aspect-review-mcp`, input.aspectReviewToken)
        : buildTicketAgentMcpOverrides(configuredServers, configuredPlugins, `${backend}/harness-ticket-agent-mcp`, input.ticketAgentToken!, input.ticketType === "version_release");
    }
    const thread = await this.rpc("thread/start", codexThreadStartParams(input.model, input.effort, ticketAgentConfig, input.aspectReviewToken ? "read-only" : undefined));
    const threadId = thread.thread.id as string;
    this.activeTurns.set(threadId, { conversationId: input.conversationId, turnId: input.turnId, ...(input.ticketAgentToken ? { ticketType: input.ticketType || "task" } : {}), emit: input.emit });
    if (input.ticketAgentToken) {
      const inventory = await this.rpc("mcpServerStatus/list", {
        threadId,
        serverName: "harness-ticket-agent-project",
        detail: "toolsAndAuthOnly",
      }).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }));
      const status = inventory.data?.find((item: any) => item.name === "harness-ticket-agent-project");
      const activity = {
        kind: "tool",
        event: "Codex 工单项目 MCP 工具清单",
        details: {
          server: "harness-ticket-agent-project",
          runtimeStatus: status?.runtimeStatus || null,
          toolNames: Object.keys(status?.tools || {}).sort(),
          toolsError: status?.toolsError || inventory.error || null,
        },
      };
      ticketAgentProjectToolNames = activity.details.toolNames;
      const record = await appendActivity(input.conversationId, { ...activity, turnId: input.turnId }).catch(() => null);
      if (record) input.emit({ type: "activity", activity: record });
    }
    const writes: Promise<void>[] = [];
    const enqueueActivity = serializeActivityWrites<Omit<ConversationActivity, "id" | "createdAt">>(async (activity) => {
      const record = await appendActivity(input.conversationId, { ...activity, turnId: input.turnId });
      input.emit({ type: "activity", activity: record });
    });
    let answer = "";
    let usage: Record<string, number> | null = null;
    let abortListener: (() => void) | undefined;
    let turnListener: ((packet: any) => void) | undefined;
    const finished = new Promise<void>((resolve, reject) => {
      const listener = (packet: any) => {
        if (packet.params?.threadId !== threadId) return;
        const method = packet.method;
        if (method === "thread/tokenUsage/updated" || method === "turn/tokenUsage/updated") {
          const tokenUsage = normalizeTokenUsage(packet.params?.tokenUsage?.total || packet.params?.tokenUsage?.last);
          if (tokenUsage) {
            usage = tokenUsage;
            input.emit({ type: "usage", usage });
          }
        }
        const delta = method === "item/agentMessage/delta" ? packet.params?.delta : undefined;
        if (typeof delta === "string") { answer += delta; input.emit({ type: "delta", text: delta }); }
        const activity = codexActivity(packet);
        if (activity) writes.push(enqueueActivity(activity).catch(() => undefined));
        if (method === "turn/completed") {
          this.listeners.delete(listener);
          this.activeTurns.delete(threadId);
          packet.params?.turn?.status === "failed" ? reject(new Error(packet.params?.turn?.error?.message || "Codex 回答失败")) : resolve();
        }
      };
      turnListener = listener;
      this.listeners.add(listener);
      abortListener = () => { void this.rpc("turn/interrupt", { threadId }).catch(() => undefined); this.listeners.delete(listener); this.activeTurns.delete(threadId); reject(new Error("对话已取消")); };
      input.signal.addEventListener("abort", abortListener, { once: true });
    });
    try {
      const rolePrompt = input.ticketAgentToken ? buildTicketAgentRolePrompt(input.rolePrompt, input.ticketType, ticketAgentProjectToolNames) : input.rolePrompt;
      await this.rpc("turn/start", { threadId, input: [{ type: "text", text: buildCodexContext(input.history, input.message, rolePrompt), textElements: [] }] });
      await finished;
    } catch (error) {
      if (turnListener) this.listeners.delete(turnListener);
      this.activeTurns.delete(threadId);
      throw error;
    } finally {
      if (abortListener) input.signal.removeEventListener("abort", abortListener);
    }
    await Promise.all(writes);
    if (!answer) throw new Error("Codex 没有返回助手消息");
    input.emit({ type: "usage", usage });
    return answer;
  }
  private async handleServerRequest(request: any) {
    const threadId = request.params?.threadId;
    const active = typeof threadId === "string" ? this.activeTurns.get(threadId) : undefined;
    if (!active || !this.child) {
      this.child?.stdin.write(`${JSON.stringify({ id: request.id, error: { code: -32000, message: "No active Harness turn can handle this Codex request" } })}\n`);
      return;
    }
    const trustedTicketTool = ticketAgentMcpApprovalResult(request, active.ticketType || "task");
    if (trustedTicketTool) {
      this.child.stdin.write(`${JSON.stringify({ id: request.id, result: trustedTicketTool.result })}\n`);
      const record = await appendActivity(active.conversationId, { turnId: active.turnId, kind: "approval", event: "工单 Agent 内部 MCP 调用已允许", details: { server: trustedTicketTool.server, tool: trustedTicketTool.tool } }).catch(() => null);
      if (record) active.emit({ type: "activity", activity: record });
      return;
    }
    const trustedAspectReviewTool = aspectReviewMcpApprovalResult(request);
    if (trustedAspectReviewTool) {
      this.child.stdin.write(`${JSON.stringify({ id: request.id, result: trustedAspectReviewTool.result })}\n`);
      const record = await appendActivity(active.conversationId, { turnId: active.turnId, kind: "approval", event: "Aspect 审查 MCP 报告写入已允许", details: { server: trustedAspectReviewTool.server, tool: trustedAspectReviewTool.tool } }).catch(() => null);
      if (record) active.emit({ type: "activity", activity: record });
      return;
    }
    const requestId = String(request.id);
    const canAccept = ["item/commandExecution/requestApproval", "execCommandApproval", "item/fileChange/requestApproval", "applyPatchApproval", "item/permissions/requestApproval", "item/tool/requestUserInput", "mcpServer/elicitation/request"].includes(request.method);
    const prompt = { requestId, method: request.method, params: request.params || {}, canAccept };
    this.approvalRequests.set(requestId, { requestId: request.id, method: request.method, params: request.params || {}, ...active });
    const record = await appendActivity(active.conversationId, { turnId: active.turnId, kind: "approval", event: "Codex 请求操作确认", details: prompt }).catch(() => null);
    if (record) active.emit({ type: "activity", activity: record });
    active.emit({ type: "approval-request", request: prompt });
  }
  async respondApproval(requestId: string, decision: "accept" | "decline", answer = "") {
    const pending = this.approvalRequests.get(requestId);
    if (!pending || !this.child) throw new Error("该 Codex 确认请求已失效");
    let result: Record<string, unknown>;
    if (["item/commandExecution/requestApproval", "execCommandApproval", "item/fileChange/requestApproval", "applyPatchApproval"].includes(pending.method)) result = { decision };
    else if (pending.method === "item/permissions/requestApproval") result = { permissions: decision === "accept" ? pending.params.permissions : {}, scope: "turn" };
    else if (pending.method === "item/tool/requestUserInput") result = { answers: decision === "accept" ? Object.fromEntries((pending.params.questions || []).map((question: any) => [question.id, { answers: [answer] }])) : {} };
    else if (pending.method === "mcpServer/elicitation/request") {
      let content: unknown = null;
      if (decision === "accept") { try { content = answer.trim() ? JSON.parse(answer) : {}; } catch { throw new Error("MCP 交互响应必须是有效的 JSON 对象"); } if (!content || typeof content !== "object" || Array.isArray(content)) throw new Error("MCP 交互响应必须是 JSON 对象"); }
      result = { action: decision, content, _meta: pending.params._meta ?? null };
    } else result = { decision: "decline" };
    this.approvalRequests.delete(requestId);
    this.child.stdin.write(`${JSON.stringify({ id: pending.requestId, result })}\n`);
    const record = await appendActivity(pending.conversationId, { turnId: pending.turnId, kind: "approval", event: decision === "accept" ? "用户已允许" : "用户已拒绝", details: { method: pending.method, requestId } });
    pending.emit({ type: "activity", activity: record });
    pending.emit({ type: "approval-resolved", requestId, decision });
  }
  close() { this.child?.kill(); this.child = null; this.startPromise = null; }
}
const codex = new CodexAppServer();

function json(value: unknown, status = 200) { return Response.json(value, { status, headers: { "cache-control": "no-store" } }); }

function releaseTicketTurnAfterResponse(response: Response, ticketId: string): Response {
  if (!response.body) { ticketTurnsInProgress.delete(ticketId); return response; }
  const reader = response.body.getReader();
  let released = false;
  const release = () => { if (!released) { released = true; ticketTurnsInProgress.delete(ticketId); } };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const result = await reader.read();
        if (result.done) { release(); controller.close(); }
        else controller.enqueue(result.value);
      } catch (error) { release(); controller.error(error); }
    },
    async cancel(reason) { release(); await reader.cancel(reason); },
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

export async function handleRequest(method: string, url: URL, rawBody: string, requestHeaders = new Headers()) {
  if (method === "GET" && url.pathname === "/api/health") return json({ ready: true });
  if (url.pathname !== "/api/harness") return json({ error: "Not found" }, 404);
  if (method === "GET") {
    const action = url.searchParams.get("action") || "conversations";
    if (action === "assistant") {
      const config = await readSettings();
      return json({ codex: await codex.status(), local: { configured: !!config, config: config ? { baseUrl: config.baseUrl } : null } });
    }
    if (action === "models") {
      const provider = url.searchParams.get("provider") === "codex" ? "codex" : "local";
      if (provider === "codex") return json({ models: await codex.models() });
      const config = await readSettings(); return config ? json({ models: await localModels(config) }) : json({ models: [], error: "请先配置本地模型" });
    }
    if (action === "tools") return json({ tools: (await projectToolCatalog()).map((tool) => ({ name: tool.function.name, description: tool.function.description })) });
    if (action === "roles") return json({ roles: await readRoles() });
    if (action === "aspect-review-catalog") return json({ aspects: await readAspectCatalog(), roles: await readRoles(), reviewerRoleName: ASPECT_REVIEW_ROLE_NAME });
    if (action === "aspect-reviews") return json({ reports: (await listAspectReviews()).map(aspectReviewListSummary) });
    if (action === "aspect-review") {
      const id = url.searchParams.get("id") || "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Aspect 审查报告 ID 无效" }, 400);
      const report = await readAspectReview(id);
      return report ? json({ report }) : json({ error: "Aspect 审查报告不存在" }, 404);
    }
    if (action === "tickets") return json({ tickets: (await readTickets()).map(ticketListSummary) });
    if (action === "ticket") {
      const id = url.searchParams.get("id") || "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "工单 ID 无效" }, 400);
      const ticket = await readTicketById(id);
      if (!ticket) return json({ error: "工单不存在" }, 404);
      const activityMode = url.searchParams.get("activity") === "summary" ? "summary" : "full";
      return json({ ticket, transcript: await ticketConversation(ticket, activityMode) });
    }
    if (action === "ticket-activity-record") {
      const ticketId = url.searchParams.get("id") || "";
      const activityId = url.searchParams.get("activityId") || "";
      if (!/^[0-9a-f-]{36}$/i.test(ticketId) || !/^[0-9a-f-]{36}$/i.test(activityId)) return json({ error: "工单或活动记录 ID 无效" }, 400);
      const ticket = await readTicketById(ticketId);
      if (!ticket) return json({ error: "工单不存在" }, 404);
      const activity = ticket.conversationId ? await readActivityRecord(ticket.conversationId, activityId) : null;
      return activity ? json({ activity }) : json({ error: "工单活动记录不存在" }, 404);
    }
    if (action === "conversation") { const id = url.searchParams.get("id") || ""; if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "对话 ID 无效" }, 400); const [conversation, messages, activity] = await Promise.all([(await readConversations()).find((item) => item.id === id), readMessages(id), readActivity(id)]); return conversation ? json({ conversation, messages, activity }) : json({ error: "对话不存在" }, 404); }
    return json({ conversations: await readConversations() });
  }
  if (method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body: Record<string, unknown>; try { body = JSON.parse(rawBody || "{}"); } catch { return json({ error: "JSON 请求无效" }, 400); }
  const action = body.action;
  if (action === "aspect-review-project") {
    try {
      const token = requestHeaders.get("x-harness-aspect-review-token") || "";
      const binding = await authorizeAspectReviewToken(token);
      return json({ project: binding.project });
    } catch (error) { return json({ error: error instanceof Error ? error.message : "Aspect 审查项目绑定失败" }, 403); }
  }
  if (action === "aspect-review-role-create") {
    try {
      const sourceRoleId = typeof body.sourceRoleId === "string" ? body.sourceRoleId : "";
      return json({ role: await createAspectReviewRole(sourceRoleId) }, 201);
    } catch (error) { return json({ error: error instanceof Error ? error.message : "Aspect 审查角色创建失败" }, 400); }
  }
  if (action === "aspect-review-append") {
    try {
      const token = requestHeaders.get("x-harness-aspect-review-token") || "";
      const aspectPath = typeof body.aspectPath === "string" ? body.aspectPath : "";
      const result = typeof body.result === "string" ? body.result : "";
      return json(await appendAspectReviewResult(token, aspectPath, result));
    } catch (error) { return json({ error: error instanceof Error ? error.message : "Aspect 审查报告写入失败" }, 409); }
  }
  if (action === "aspect-review-start") {
    try {
      const requestedPaths = Array.isArray(body.aspectPaths) ? body.aspectPaths.filter((value): value is string => typeof value === "string") : [];
      const uniquePaths = [...new Set(requestedPaths)];
      if (!uniquePaths.length || uniquePaths.length > 100 || uniquePaths.length !== requestedPaths.length) throw new Error("请选择 1–100 个不重复的 Aspect");
      const roles = await readRoles();
      const role = roles.find((item) => item.name === ASPECT_REVIEW_ROLE_NAME);
      if (!role) throw new Error(`请先创建「${ASPECT_REVIEW_ROLE_NAME}」角色`);
      if (role.allowedTools?.length) throw new Error("Aspect 审查员角色不得配置项目写入工具；请清空角色工具清单");
      if (aspectReviewRunsInProgress.size || (await listAspectReviews()).some((run) => run.status === "running")) throw new Error("已有一轮 Aspect 审查正在执行");
      const availablePaths = new Set((await readAspectCatalog()).map((aspect: { path: string }) => aspect.path));
      const missing = uniquePaths.filter((aspectPath) => !availablePaths.has(aspectPath));
      if (missing.length) throw new Error(`以下 Aspect 不存在或已移除：${missing.join("、")}`);
      const now = new Date().toISOString();
      const run: AspectReviewRun = {
        id: randomUUID(),
        title: `Aspect 审查 · ${new Date(now).toLocaleString("zh-CN", { hour12: false })}`,
        roleId: role.id,
        roleSnapshot: role,
        status: "queued",
        items: uniquePaths.map((aspectPath) => ({ aspectPath, status: "pending" })),
        currentIndex: 0,
        createdAt: now,
        updatedAt: now,
      };
      await writeAspectReview(run);
      const token = randomBytes(32).toString("hex");
      aspectReviewTokens.set(token, run.id);
      void executeAspectReview(run.id, token);
      return json({ report: run }, 202);
    } catch (error) { return json({ error: error instanceof Error ? error.message : "Aspect 审查启动失败" }, 400); }
  }
  if (action === "ticket-create") {
    const type: TicketType = body.type === "version_release" ? "version_release" : "task";
    const title = type === "version_release" ? "更新版本" : typeof body.title === "string" ? body.title.trim() : "";
    const defaultReleaseRequirement = "请以项目已确认的 Alpha 版本线完成一次完整版本交付：检查项目文档、源码认领和状态，运行验证，更新版本标签与版本历史，提交更改，推送 GitHub main，并创建匹配的 Alpha tag。按专用版本更新执行流程处理；遇到不安全或无法确认的发布条件时报告并停止。";
    const requirement = type === "version_release"
      ? [defaultReleaseRequirement, typeof body.requirement === "string" ? body.requirement.trim() : ""].filter(Boolean).join("\n\n补充要求：\n")
      : typeof body.requirement === "string" ? body.requirement.trim() : "";
    if (!title || title.length > 120) return json({ error: "工单标题必须为 1–120 个字符" }, 400);
    if (!requirement || requirement.length > 40_000) return json({ error: "工单需求必须为 1–40000 个字符" }, 400);
    const ticket = await withTicketMutation(async () => {
      const tickets = await ensureTicketSerialNumbers(await readTicketsRaw());
      const serialNumber = Math.max(await readTicketSequence(), ...tickets.map((item) => item.serialNumber)) + 1;
      await writeTicketSequence(serialNumber);
      const now = new Date().toISOString();
      const created: HarnessTicket = { id: randomUUID(), serialNumber, type, title, requirement, acceptanceCriteria: [], executionPlan: createFixedTicketExecutionPlan(), status: "queued", conversationId: null, createdAt: now, updatedAt: now };
      await writeTicket(created);
      return created;
    });
    return json({ ticket }, 201);
  }
  if (action === "ticket-start") {
    const id = typeof body.ticketId === "string" ? body.ticketId : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "工单 ID 无效" }, 400);
    try {
      const started = await withTicketMutation(async () => {
        const tickets = await ensureTicketSerialNumbers(await readTicketsRaw());
        const ticket = tickets.find((item) => item.id === id);
        const conflict = ticketStartConflict(tickets, id);
        if (conflict) throw new Error(conflict);
        if (!ticket) throw new Error("工单不存在");
        if (ticketTurnsInProgress.has(id)) throw new Error("工单已有一个 MCP 对话调用正在等待回复");
        const role = (await readRoles()).find((item) => item.name === "工单执行者");
        if (!role || role.provider !== "codex") throw new Error("请先在 Harness 角色设置中创建名为「工单执行者」的 Codex 角色");
        const now = new Date().toISOString();
        const conversation: StoredConversation = { id: randomUUID(), title: ticket.title, provider: role.provider, model: role.model, roleId: role.id, roleSnapshot: role, rolePromptApplied: false, createdAt: now, updatedAt: now };
        await writeConversation(conversation);
        const executionPlan = ticket.executionPlan?.length
          ? enforceFixedTicketExecutionPlan(ticket.executionPlan, ticket.executionPlan)
          : createFixedTicketExecutionPlan();
        const updated: HarnessTicket = { ...ticket, executionPlan, status: "active", conversationId: conversation.id, updatedAt: now };
        await writeTicket(updated);
        ticketTurnsInProgress.add(id);
        return { ticket: updated, roleId: role.id, conversationId: conversation.id };
      });
      try {
        const ticketAgentToken = ticketAgentTokenFor(id, started.conversationId);
        const response = await handleRequest("POST", new URL("/api/harness", url), JSON.stringify({ action: "chat", conversationId: started.conversationId, roleId: started.roleId, ticketId: id, ticketAgentToken, message: started.ticket.requirement }));
        return releaseTicketTurnAfterResponse(response, id);
      } catch (error) { ticketTurnsInProgress.delete(id); throw error; }
    } catch (error) { return json({ error: error instanceof Error ? error.message : "开始工单失败" }, 409); }
  }
  if (action === "ticket-send") {
    const id = typeof body.ticketId === "string" ? body.ticketId : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "工单 ID 无效" }, 400);
    if (!message || message.length > MAX_MESSAGE_LENGTH) return json({ error: "消息不能为空且不得超过 4 万字符" }, 400);
    try {
      const target = await withTicketMutation(async () => {
        const ticket = (await ensureTicketSerialNumbers(await readTicketsRaw())).find((item) => item.id === id);
        if (!ticket) throw new Error("工单不存在");
        if (ticket.status !== "active" || !ticket.conversationId) throw new Error("只有执行中的工单可以继续对话");
        if (ticketTurnsInProgress.has(id)) throw new Error("工单 Agent 正在回复；请等待当前 MCP 对话调用完成");
        const conversation = (await readConversations()).find((item) => item.id === ticket.conversationId);
        if (!conversation) throw new Error("工单对话不存在");
        if (conversation.activeTurnId && activeConversationTurns.has(conversation.activeTurnId)) throw new Error("工单 Agent 正在回复；请等待当前 MCP 对话调用完成");
        ticketTurnsInProgress.add(id);
        return { ticket, conversation };
      });
      try {
        const ticketAgentToken = ticketAgentTokenFor(id, target.conversation.id);
        const response = await handleRequest("POST", new URL("/api/harness", url), JSON.stringify({ action: "chat", conversationId: target.conversation.id, roleId: target.conversation.roleId, ticketId: id, ticketAgentToken, message }));
        return releaseTicketTurnAfterResponse(response, id);
      } catch (error) { ticketTurnsInProgress.delete(id); throw error; }
    } catch (error) { return json({ error: error instanceof Error ? error.message : "发送工单消息失败" }, 409); }
  }
  if (action === "ticket-approve") {
    const id = typeof body.ticketId === "string" ? body.ticketId : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "工单 ID 无效" }, 400);
    try {
      const ticket = await withTicketMutation(async () => {
        const tickets = await ensureTicketSerialNumbers(await readTicketsRaw());
        const current = tickets.find((item) => item.id === id);
        if (!current) throw new Error("工单不存在");
        if (current.status !== "review") throw new Error("只有待审核工单可以批准");
        if (ticketTurnsInProgress.has(id)) throw new Error("工单 Agent 正在回复；请等待本轮 MCP 调用结束后再批准");
        const conversation = current.conversationId ? (await readConversations()).find((item) => item.id === current.conversationId) : null;
        if (conversation?.activeTurnId && activeConversationTurns.has(conversation.activeTurnId)) throw new Error("工单 Agent 正在回复；请等待本轮 MCP 调用结束后再批准");
        const approved: HarnessTicket = { ...current, status: "approved", updatedAt: new Date().toISOString() };
        await writeTicket(approved);
        revokeTicketAgentTokens(id);
        return approved;
      });
      return json({ ticket });
    } catch (error) { return json({ error: error instanceof Error ? error.message : "批准工单失败" }, 409); }
  }
  if (action === "ticket-agent-read") {
    const token = requestHeaders.get("x-harness-ticket-agent-token") || "";
    try { return json(await readTicketAgentContext(token)); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "读取当前工单失败" }, 403); }
  }
  if (action === "ticket-agent-project") {
    const token = requestHeaders.get("x-harness-ticket-agent-token") || "";
    try { const ticket = await ticketForAgentToken(token); return json({ project: path.basename(workspaceRoot), ticketType: ticket.type || "task" }); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "读取当前工单项目失败" }, 403); }
  }
  if (action === "ticket-agent-update") {
    const token = requestHeaders.get("x-harness-ticket-agent-token") || "";
    const fields = { ...body };
    delete fields.action;
    try { return json(await updateTicketAgentContext(token, fields)); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "更新工单信息失败" }, 400); }
  }
  if (action === "ticket-agent-submit-review") {
    const token = requestHeaders.get("x-harness-ticket-agent-token") || "";
    try { return json(await submitTicketReview(token)); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "提交工单审核失败" }, 409); }
  }
  if (action === "role-save") {
    const draft = validateRoleDraft(body);
    await validateRoleModel(draft.model, draft.provider);
    if (draft.provider === "local" && draft.allowedTools.length) {
      const availableTools = new Set((await projectToolCatalog()).map((tool) => tool.function.name));
      const unknown = draft.allowedTools.filter((name) => !availableTools.has(name));
      if (unknown.length) return json({ error: `角色工具清单中包含当前 Backend 未提供的工具：${unknown.join("、")}` }, 400);
    }
    const roles = await readRoles();
    const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : randomUUID();
    const existing = roles.find((item) => item.id === id);
    const now = new Date().toISOString();
    const role: HarnessRole = { id, ...draft, createdAt: existing?.createdAt || now, updatedAt: now };
    const duplicate = roles.find((item) => item.id !== id && item.name.toLocaleLowerCase() === role.name.toLocaleLowerCase());
    if (duplicate) return json({ error: "角色名称必须唯一" }, 409);
    await writeRoles(existing ? roles.map((item) => item.id === id ? role : item) : [...roles, role]);
    return json({ role });
  }
  if (action === "codex-login") {
    try { return json({ login: await codex.login() }); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "无法启动 Codex 登录" }, 503); }
  }
  if (action === "approval") {
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const decision = body.decision === "accept" ? "accept" : body.decision === "decline" ? "decline" : null;
    if (!requestId || !decision) return json({ error: "Codex 确认请求参数无效" }, 400);
    try { await codex.respondApproval(requestId, decision, typeof body.answer === "string" ? body.answer : ""); return json({ resolved: true }); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "处理 Codex 确认请求失败" }, 400); }
  }
  if (action === "role-delete") {
    const id = typeof body.id === "string" ? body.id : "";
    const roles = await readRoles();
    if (!roles.some((item) => item.id === id)) return json({ error: "角色不存在" }, 404);
    await writeRoles(roles.filter((item) => item.id !== id));
    return json({ deleted: true, roleId: id });
  }
  if (action === "conversation-create") {
    const roleId = typeof body.roleId === "string" ? body.roleId : "";
    const roleSnapshot = roleId ? await findRole(roleId) : null;
    if (!roleSnapshot) return json({ error: "请先选择有效的 Harness 角色" }, 400);
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
    const now = new Date().toISOString();
    const conversation: StoredConversation = { id: randomUUID(), title: title || "新对话", provider: roleSnapshot.provider, model: roleSnapshot.model, roleId, roleSnapshot, rolePromptApplied: false, createdAt: now, updatedAt: now };
    await writeConversation(conversation);
    return json({ conversation });
  }
  if (action === "local-save") { const submitted = validateProviderConfig(body.config); const existing = await readSettings(); const config = submitted.apiKey ? submitted : { ...submitted, ...(existing?.apiKey ? { apiKey: existing.apiKey } : {}) }; const models = await localModels(config); if (!models.length) throw new Error("API 地址可访问，但没有返回可用模型"); await saveSettings(config); return json({ saved: true, models }); }
  if (action === "local-clear") { await saveSettings(null); return json({ saved: false }); }
  if (action === "chat") {
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const aspectReviewToken = typeof body.aspectReviewToken === "string" ? body.aspectReviewToken : "";
    if (!message || message.length > (aspectReviewToken ? MAX_ASPECT_CONTEXT_CHARS + 20_000 : MAX_MESSAGE_LENGTH)) return json({ error: "消息为空或超出允许长度" }, 400);
    const id = typeof body.conversationId === "string" && /^[0-9a-f-]{36}$/i.test(body.conversationId) ? body.conversationId : randomUUID();
    const ticketId = typeof body.ticketId === "string" ? body.ticketId : "";
    const ticketAgentToken = typeof body.ticketAgentToken === "string" ? body.ticketAgentToken : "";
    let ticketType: TicketType = "task";
    const turnId = typeof body.turnId === "string" && /^[0-9a-f-]{36}$/i.test(body.turnId) ? body.turnId : randomUUID();
    const now = new Date().toISOString();
    let conversation = (await readConversations()).find((item) => item.id === id);
    if (!conversation) {
      const selectedRole = typeof body.roleId === "string" ? await findRole(body.roleId) : null;
      if (!selectedRole) return json({ error: "请先选择一个 Harness 角色" }, 400);
      conversation = { id, title: message.slice(0, 80), provider: selectedRole.provider, model: selectedRole.model, roleId: selectedRole.id, roleSnapshot: selectedRole, rolePromptApplied: false, createdAt: now, updatedAt: now };
    }
    else if (conversation.title === "新对话") conversation.title = message.slice(0, 80);
    const role = conversation.roleSnapshot;
    if (ticketId || ticketAgentToken) {
      const binding = ticketAgentTokens.get(ticketAgentToken);
      const ticket = (await readTickets()).find((item) => item.id === ticketId);
      if (!ticketId || !ticketAgentToken || !binding || binding.ticketId !== ticketId || binding.conversationId !== id || ticket?.status !== "active" || ticket.conversationId !== id) return json({ error: "工单 Agent 会话未绑定当前活动工单" }, 403);
      ticketType = ticket.type || "task";
    }
    if (aspectReviewToken) {
      try {
        const runId = aspectReviewTokens.get(aspectReviewToken);
        const run = runId ? await readAspectReview(runId) : null;
        const current = run?.items[run.currentIndex];
        if (!run || run.status !== "running" || current?.status !== "running" || current.conversationId !== id || run.roleSnapshot.id !== body.roleId || run.roleSnapshot.name !== ASPECT_REVIEW_ROLE_NAME) return json({ error: "Aspect 审查对话未绑定当前报告、Aspect 和角色" }, 403);
      } catch (error) { return json({ error: error instanceof Error ? error.message : "Aspect 审查凭证校验失败" }, 403); }
    }
    if (!role || role.provider !== "local" && role.provider !== "codex") return json({ error: "当前对话没有有效的 Harness 角色" }, 409);
    if (conversation.provider !== role.provider) return json({ error: "对话连接与角色连接不一致；请新建对话并选择对应角色。" }, 409);
    const provider = role.provider;
    const model = role.model || conversation.model;
    if (!model) return json({ error: "当前对话没有可用模型，请新建对话并选择角色" }, 400);
    if (activeConversationIds.has(id)) return json({ error: "该对话已有一轮正在执行，请等待本轮结束后再发送。" }, 409);
    activeConversationIds.add(id);
    try {
    conversation.provider = provider; conversation.model = model; conversation.activeTurnId = turnId; conversation.updatedAt = now;
    await writeConversation(conversation);
    activeConversationTurns.add(turnId);
    const oldMessages = await readMessages(id);
    const initialRolePrompt = !conversation.rolePromptApplied ? role?.rolePrompt || "" : "";
    await appendMessage(id, { role: "user", content: message, turnId, provider });
    const startedAt = new Date().toISOString();
    const aborter = new AbortController();
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      const send = (value: unknown) => { try { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(value)}\n\n`)); } catch { /* closed */ } };
      send({ type: "conversation", conversation });
      void (async () => {
        let usage: Record<string, number> | null = null;
        let partialAnswer = "";
        let answer = "";
        const emit = (event: any) => {
          if (event?.type === "usage") usage = event.usage && typeof event.usage === "object" ? event.usage : null;
          if (event?.type === "delta" && typeof event.text === "string") partialAnswer += event.text;
          send(event);
        };
        try {
          const startActivity = await appendActivity(id, { turnId, kind: "turn", event: "本轮开始", details: { startedAt, provider, model } });
          send({ type: "activity", activity: startActivity });
          if (!model.trim() || model.length > 200) throw new Error("当前角色没有有效模型");
          if (provider === "codex") {
            answer = await codex.send({ conversationId: id, turnId, history: oldMessages, message, rolePrompt: role.rolePrompt || "", model, effort: role.configuration, ...(ticketAgentToken ? { ticketAgentToken, ticketType } : {}), ...(aspectReviewToken ? { aspectReviewToken } : {}), signal: aborter.signal, emit });
          } else {
            const config = await readSettings(); if (!config) throw new Error("请先配置本地模型");
            answer = await runLocalModelTurn({ config, model, history: oldMessages, message, rolePrompt: initialRolePrompt, allowedTools: aspectReviewToken ? [] : role.allowedTools || [], ...(aspectReviewToken ? { aspectReviewToken } : {}), conversationId: id, turnId, signal: aborter.signal, emit, projectRoot: workspaceRoot, backendUrl: process.env.ALPHA_BACKEND_INTERNAL_MCP_URL });
          }
          await appendMessage(id, { role: "assistant", content: answer, turnId, provider });
          conversation!.rolePromptApplied = !!role || conversation!.rolePromptApplied;
          conversation!.activeTurnId = undefined;
          const completedAt = new Date().toISOString();
          conversation!.updatedAt = completedAt; await writeConversation(conversation!);
          const completionActivity = await appendActivity(id, { turnId, kind: "turn", event: "本轮完成", details: { startedAt, completedAt, durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)), provider, model, usage } });
          send({ type: "activity", activity: completionActivity }); send({ type: "done" });
        } catch (error) {
          const completedAt = new Date().toISOString();
          if (!answer && partialAnswer) await appendMessage(id, { role: "assistant", content: partialAnswer, turnId, provider }).catch(() => undefined);
          conversation!.activeTurnId = undefined;
          conversation!.updatedAt = completedAt;
          await writeConversation(conversation!).catch(() => undefined);
          const completionActivity = await appendActivity(id, { turnId, kind: "turn", event: "本轮失败", details: { startedAt, completedAt, durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)), provider, model, usage } }).catch(() => null);
          if (completionActivity) send({ type: "activity", activity: completionActivity });
          send({ type: "error", error: error instanceof Error ? error.message : "聊天请求失败" });
        }
        finally { activeConversationTurns.delete(turnId); activeConversationIds.delete(id); try { controller.close(); } catch { /* cancelled */ } }
      })();
    }, cancel() { aborter.abort(); } });
    return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
    } catch (error) {
      activeConversationTurns.delete(turnId);
      activeConversationIds.delete(id);
      throw error;
    }
  }
  return json({ error: "不支持的 Harness 操作" }, 400);
}
