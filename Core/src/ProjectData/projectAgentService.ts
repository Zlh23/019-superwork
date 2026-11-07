import { homedir } from "node:os";
import path from "node:path";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { listLocalProjects, resolveProjectDirectory } from "@/ProjectData/localWorkspaceData";
import { CodexAppServerClient, type CodexNotification } from "@/ProjectData/codexAppServer";
import { readProjectRoadmap } from "@/ProjectData/roadmapService";

const MAX_MESSAGE_LENGTH = 20_000;
const HISTORY_PAGE_SIZE = 40;
const REQUEST_TIMEOUT_MS = 20_000;
const MODEL_LIST_TIMEOUT_MS = 20_000;
const CONVERSATION_POLL_INTERVAL_MS = 1_000;
const STATE_SCHEMA_VERSION = 2;

export type ProjectAgentConfiguration = { model: string; reasoningEffort: string };
export type ProjectAgentModelOption = { model: string; displayName: string; description: string; reasoningEfforts: Array<{ effort: string; description: string }>; defaultReasoningEffort: string; isDefault: boolean };
export type ProjectTaskThread = { threadId: string; updatedAt: string };
export type ProjectThreads = { projectPath: string; tasks: Record<string, ProjectTaskThread> };
type ProjectAgentState = { schemaVersion: 2; projects: Record<string, ProjectThreads> };
type GlobalAgentConfigurationState = { schemaVersion: 1; configuration: ProjectAgentConfiguration };

export type ProjectAgentTurn = {
  id: string;
  timestamp: number | null;
  status: "completed" | "inProgress" | "failed";
  statusText?: string;
  userMessages: Array<{ id: string; text: string }>;
  workItems: Array<{ id: string; text: string; status: "running" | "completed" | "failed" }>;
  finalAnswer: string;
};
export type ProjectAgentEvent =
  | { type: "thread"; threadId: string }
  | { type: "status"; status: string }
  | { type: "turn"; turn: ProjectAgentTurn }
  | { type: "workItem"; item: ProjectAgentTurn["workItems"][number] }
  | { type: "workDelta"; itemId: string; text: string }
  | { type: "finalDelta"; itemId: string; text: string }
  | { type: "done"; threadId: string; turnId: string | null; status: "completed"; reply: string }
  | { type: "error"; message: string };

type AgentClient = Pick<CodexAppServerClient, "request" | "onNotification" | "close">;
type ProjectAgentServiceDependencies = {
  statePath?: () => string;
  configurationPath?: () => string;
  resolveProject?: typeof resolveProjectDirectory;
  listProjects?: typeof listLocalProjects;
  readPlanTasks?: (projectKey: string) => Promise<Array<{ id: string }>>;
  startClient?: (projectPath: string) => Promise<AgentClient>;
  now?: () => Date;
};

type ProjectAgentConversation = { projectKey: string; taskId: string; projectName: string; threadId: string | null; turns: ProjectAgentTurn[] };
type ProjectAgentWatchEvent = { type: "snapshot"; conversation: ProjectAgentConversation } | ProjectAgentEvent;
type ThreadConnection = {
  projectPath: string;
  projectName: string;
  threadId: string;
  client: AgentClient;
  activeTurn: ProjectAgentTurn | null;
  localTurnPending: boolean;
  localTurnIds: Set<string>;
  messagePhases: Map<string, string>;
  unsubscribeNotifications: () => void;
};

class ProjectAgentServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectAgentServiceError";
  }
}

function defaultStatePath(): string {
  const root = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "019 Superwork", "state")
    : process.env.XDG_STATE_HOME || path.join(homedir(), ".local", "state");
  return path.join(root, "019-superwork", "project-agent-task-threads.json");
}

function defaultGlobalConfigurationPath(): string {
  const root = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "019 Superwork", "state")
    : process.env.XDG_STATE_HOME || path.join(homedir(), ".local", "state");
  return path.join(root, "019-superwork", "project-agent-threads.json.agent-configuration.json");
}

function emptyState(): ProjectAgentState {
  return { schemaVersion: STATE_SCHEMA_VERSION, projects: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function readState(file: string): Promise<ProjectAgentState> {
  let raw: string;
  try { raw = await readFile(file, "utf8"); }
  catch (error) {
    if (isRecord(error) && error.code === "ENOENT") return emptyState();
    throw error;
  }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { throw new ProjectAgentServiceError("项目 Agent 会话索引无法解析；请检查本机状态文件"); }
  if (!isRecord(parsed) || parsed.schemaVersion !== STATE_SCHEMA_VERSION || !isRecord(parsed.projects)) {
    throw new ProjectAgentServiceError("项目 Agent 会话索引版本无效；当前版本不支持此状态文件");
  }
  const projects: Record<string, ProjectThreads> = {};
  for (const [key, value] of Object.entries(parsed.projects)) {
    if (!isRecord(value) || typeof value.projectPath !== "string" || !isRecord(value.tasks)) {
      throw new ProjectAgentServiceError(`项目「${key}」的 Agent 会话索引无效`);
    }
    const tasks: Record<string, ProjectTaskThread> = {};
    for (const [taskId, task] of Object.entries(value.tasks)) {
      if (!isRecord(task) || typeof task.threadId !== "string" || typeof task.updatedAt !== "string") {
        throw new ProjectAgentServiceError(`项目「${key}」的 Plan 任务「${taskId}」Agent 索引无效`);
      }
      tasks[taskId] = { threadId: task.threadId, updatedAt: task.updatedAt };
    }
    projects[key] = { projectPath: value.projectPath, tasks };
  }
  return { schemaVersion: STATE_SCHEMA_VERSION, projects };
}

async function writeState(file: string, state: ProjectAgentState): Promise<void> {
  const directory = path.dirname(file);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await rename(temporary, file);
}

function projectText(item: unknown): string {
  if (!isRecord(item) || item.type !== "userMessage" || !Array.isArray(item.content)) return "";
  return item.content.flatMap(block => isRecord(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : []).join("");
}

function itemText(item: unknown, key: string): string {
  return isRecord(item) && typeof item[key] === "string" ? item[key].trim() : "";
}

function visibleWorkSummary(item: unknown): string {
  if (!isRecord(item)) return "";
  if (item.type === "agentMessage" && item.phase === "commentary" && typeof item.text === "string") return item.text.trim();
  if (item.type === "commandExecution") {
    const command = Array.isArray(item.command)
      ? item.command.filter((part): part is string => typeof part === "string").join(" ")
      : itemText(item, "command");
    return command ? `执行命令：${command.split(/\r?\n/u, 1)[0].slice(0, 180)}` : "执行项目命令";
  }
  if (item.type === "fileChange") {
    const paths = Array.isArray(item.changes)
      ? item.changes.flatMap(change => isRecord(change) && typeof change.path === "string" ? [change.path] : [])
      : [];
    return paths.length ? `修改文件：${paths.slice(0, 5).join("、")}` : "修改项目文件";
  }
  if (item.type === "mcpToolCall") {
    const server = itemText(item, "server") || itemText(item, "serverName");
    const tool = itemText(item, "tool") || itemText(item, "toolName");
    return server || tool ? `调用项目工具：${[server, tool].filter(Boolean).join(" / ")}` : "调用项目工具";
  }
  return "";
}

function workItemStatus(item: unknown, turnStatus: unknown): "running" | "completed" | "failed" {
  if (isRecord(item) && typeof item.status === "string" && ["failed", "cancelled", "interrupted"].includes(item.status)) return "failed";
  return turnStatus === "inProgress" ? "running" : "completed";
}

function conversationTurns(thread: unknown): ProjectAgentTurn[] {
  if (!isRecord(thread)) return [];
  const page = isRecord(thread.initialTurnsPage) && Array.isArray(thread.initialTurnsPage.data)
    ? thread.initialTurnsPage.data
    : Array.isArray(thread.turns) ? thread.turns : [];
  // History pages are newest-first and can overlap at a cursor boundary.
  // Keep the first occurrence so the most recent persisted revision wins.
  const uniqueTurns = new Map<string, unknown>();
  for (const [index, turn] of page.entries()) {
    if (!isRecord(turn)) continue;
    const id = typeof turn.id === "string" ? turn.id : `__missing-id-${index}`;
    if (!uniqueTurns.has(id)) uniqueTurns.set(id, turn);
  }
  const turns: ProjectAgentTurn[] = [];
  for (const [turnIndex, turn] of [...uniqueTurns.values()].reverse().entries()) {
    if (!isRecord(turn) || !Array.isArray(turn.items)) continue;
    const timestamp = typeof turn.startedAt === "number" ? turn.startedAt : null;
    const id = typeof turn.id === "string" ? turn.id : `turn-${turnIndex}`;
    const userMessages: ProjectAgentTurn["userMessages"] = [];
    const workItems: ProjectAgentTurn["workItems"] = [];
    const finalAnswers: string[] = [];
    for (const [itemIndex, item] of turn.items.entries()) {
      if (!isRecord(item)) continue;
      const itemId = typeof item.id === "string" ? item.id : `${id}-item-${itemIndex}`;
      if (item.type === "userMessage") {
        const text = projectText(item);
        if (text) userMessages.push({ id: itemId, text });
      } else if (item.type === "agentMessage" && item.phase === "final_answer" && typeof item.text === "string" && item.text.trim()) {
        finalAnswers.push(item.text.trim());
      } else {
        const summary = visibleWorkSummary(item);
        if (summary) workItems.push({ id: itemId, text: summary, status: workItemStatus(item, turn.status) });
      }
    }
    turns.push({
      id,
      timestamp,
      status: turn.status === "inProgress" ? "inProgress" : turn.status === "failed" || turn.status === "interrupted" ? "failed" : "completed",
      userMessages,
      workItems,
      finalAnswer: finalAnswers.join("\n\n"),
    });
  }
  return turns;
}

function finalReply(turn: unknown, deltas: string): string {
  if (!isRecord(turn) || !Array.isArray(turn.items)) return deltas.trim();
  const messages = turn.items.filter((item): item is Record<string, unknown> => isRecord(item) && item.type === "agentMessage" && typeof item.text === "string");
  const finalMessages = messages.filter(item => item.phase === "final_answer");
  const selected = finalMessages.length ? finalMessages : messages.filter(item => item.phase !== "commentary");
  const text = selected.map(item => String(item.text).trim()).filter(Boolean).join("\n\n");
  return text || deltas.trim();
}

function makeRoleInstructions(projectKey: string, projectName: string, taskId: string): string {
  return [
    `You are the dedicated project agent for the current Plan task ${taskId} in ${projectName} (project directory: ${projectKey}).`,
    "Keep this persistent conversation exclusively scoped to that Plan task.",
    "Keep this conversation scoped to that project. Before acting, read the repository instructions and the current Superwork Plan, then follow the project's own workflows and validation rules.",
    "Use the registered superwork_core MCP server for project maps, Plan/Roadmap reads and patches, and project test operations. Treat its tool results as the source of truth for Superwork documents.",
    "The coordinating conversation may delegate a task here. Complete the delegated project work, keep the user-facing progress concise, and return a clear result with changed files and verification evidence.",
  ].join("\n");
}

function statusForNotification(notification: CodexNotification): Extract<ProjectAgentEvent, { type: "status" }> | null {
  const params = notification.params ?? {};
  if (notification.method === "turn/started") return { type: "status", status: "正在处理" };
  if (notification.method === "item/started") {
    const item = params.item;
    if (isRecord(item) && item.type === "commandExecution") return { type: "status", status: "正在执行项目操作" };
    if (isRecord(item) && item.type === "fileChange") return { type: "status", status: "正在修改项目文件" };
    if (isRecord(item) && item.type === "mcpToolCall") return { type: "status", status: "正在调用项目工具" };
  }
  return null;
}

export function createProjectAgentService(dependencies: ProjectAgentServiceDependencies = {}) {
  const statePath = dependencies.statePath ?? defaultStatePath;
  const configurationPath = dependencies.configurationPath ?? (dependencies.statePath ? () => `${statePath()}.agent-configuration.json` : defaultGlobalConfigurationPath);
  const resolveProject = dependencies.resolveProject ?? resolveProjectDirectory;
  const listProjects = dependencies.listProjects ?? listLocalProjects;
  const startClient = dependencies.startClient ?? (projectPath => CodexAppServerClient.start({ cwd: projectPath }));
  const now = dependencies.now ?? (() => new Date());
  const projectQueues = new Map<string, Promise<unknown>>();
  const eventListeners = new Map<string, Set<(event: ProjectAgentEvent) => void>>();
  const threadConnections = new Map<string, ThreadConnection>();
  const connectionPromises = new Map<string, Promise<ThreadConnection>>();
  const readOnlyThreadConnections = new Map<string, ThreadConnection>();
  const readOnlyConnectionPromises = new Map<string, Promise<ThreadConnection | null>>();
  let stateQueue: Promise<unknown> = Promise.resolve();
  let configurationQueue: Promise<unknown> = Promise.resolve();

  function conversationKey(projectKey: string, taskId: string): string {
    return JSON.stringify([projectKey, taskId]);
  }

  function subscribe(projectKey: string, taskId: string, listener: (event: ProjectAgentEvent) => void): () => void {
    const key = conversationKey(projectKey, taskId);
    let listeners = eventListeners.get(key);
    if (!listeners) {
      listeners = new Set();
      eventListeners.set(key, listeners);
    }
    listeners.add(listener);
    return () => {
      listeners?.delete(listener);
      if (listeners?.size === 0) eventListeners.delete(key);
    };
  }

  function publish(projectKey: string, taskId: string, event: ProjectAgentEvent): void {
    for (const listener of eventListeners.get(conversationKey(projectKey, taskId)) ?? []) {
      try { listener(event); } catch { /* A closed SSE consumer cannot interrupt the Agent turn. */ }
    }
  }

  function copyTurn(turn: ProjectAgentTurn): ProjectAgentTurn {
    return { ...turn, userMessages: [...turn.userMessages], workItems: turn.workItems.map(item => ({ ...item })) };
  }

  function attachThreadNotifications(projectKey: string, taskId: string, connection: ThreadConnection): () => void {
    return connection.client.onNotification(notification => {
      const params = notification.params ?? {};
      if (params.threadId !== connection.threadId) return;
      const rawTurn = isRecord(params.turn) ? params.turn : null;
      const turnId = typeof params.turnId === "string"
        ? params.turnId
        : rawTurn && typeof rawTurn.id === "string" ? rawTurn.id : null;
      const getTurn = (create: boolean): ProjectAgentTurn | null => {
        if (connection.activeTurn && (!turnId || connection.activeTurn.id === turnId || connection.activeTurn.id.startsWith("active-"))) {
          return connection.activeTurn;
        }
        if (!create) return null;
        const turn: ProjectAgentTurn = {
          id: turnId ?? `active-${connection.threadId}`,
          timestamp: Math.floor(now().getTime() / 1000),
          status: "inProgress",
          statusText: "正在处理",
          userMessages: [],
          workItems: [],
          finalAnswer: "",
        };
        connection.activeTurn = turn;
        return turn;
      };
      const announceTurn = (turn: ProjectAgentTurn) => publish(projectKey, taskId, { type: "turn", turn: copyTurn(turn) });

      if (notification.method === "turn/started") {
        const turn = getTurn(true)!;
        if (turnId) {
          if (!turn.id.startsWith("active-")) turn.id = turnId;
          if (connection.localTurnPending) connection.localTurnIds.add(turnId);
        }
        turn.status = "inProgress";
        turn.statusText = "正在处理";
        announceTurn(turn);
        publish(projectKey, taskId, { type: "status", status: turn.statusText });
        return;
      }

      if (notification.method === "item/started" && isRecord(params.item)) {
        const item = params.item;
        const turn = getTurn(true)!;
        const itemId = typeof item.id === "string" ? item.id : randomUUID();
        if (item.type === "agentMessage" && typeof item.phase === "string") connection.messagePhases.set(itemId, item.phase);
        if (item.type === "userMessage") {
          const text = projectText(item);
          if (text && !connection.localTurnPending && !turn.userMessages.some(message => message.id === itemId)) {
            turn.userMessages.push({ id: itemId, text });
            announceTurn(turn);
          }
        }
        const summary = visibleWorkSummary(item);
        if (summary) {
          const workItem = { id: itemId, text: summary, status: "running" as const };
          const existingIndex = turn.workItems.findIndex(work => work.id === itemId);
          if (existingIndex < 0) turn.workItems.push(workItem);
          else turn.workItems[existingIndex] = workItem;
          publish(projectKey, taskId, { type: "workItem", item: { ...workItem } });
        }
        const status = statusForNotification(notification);
        if (status) {
          turn.statusText = status.status;
          publish(projectKey, taskId, status);
        }
        return;
      }

      if (notification.method === "item/agentMessage/delta" && typeof params.delta === "string") {
        const turn = getTurn(false);
        const itemId = typeof params.itemId === "string" ? params.itemId : "";
        const phase = connection.messagePhases.get(itemId);
        if (!turn || !itemId || !phase) return;
        if (phase === "commentary") {
          const existing = turn.workItems.find(item => item.id === itemId);
          if (existing) existing.text += params.delta;
          else turn.workItems.push({ id: itemId, text: params.delta, status: "running" });
          publish(projectKey, taskId, { type: "workDelta", itemId, text: params.delta });
        } else if (phase === "final_answer") {
          turn.finalAnswer += params.delta;
          publish(projectKey, taskId, { type: "finalDelta", itemId, text: params.delta });
        }
        return;
      }

      if (notification.method === "item/completed" && isRecord(params.item)) {
        const turn = getTurn(false);
        const item = params.item;
        const itemId = typeof item.id === "string" ? item.id : "";
        if (!turn || !itemId) return;
        const workItem = turn.workItems.find(work => work.id === itemId);
        if (workItem) {
          workItem.status = workItemStatus(item, "completed");
          publish(projectKey, taskId, { type: "workItem", item: { ...workItem } });
        }
        if (connection.messagePhases.get(itemId) === "final_answer" && typeof item.text === "string") {
          turn.finalAnswer = item.text;
          announceTurn(turn);
        }
        return;
      }

      if (notification.method === "turn/completed" && rawTurn) {
        const id = typeof rawTurn.id === "string" ? rawTurn.id : turnId;
        const current = getTurn(false);
        const completed = conversationTurns({ turns: [rawTurn] })[0];
        if (!id || !completed) return;
        const turn: ProjectAgentTurn = {
          ...(current ? copyTurn(current) : completed),
          ...completed,
          statusText: undefined,
          userMessages: completed.userMessages.length ? completed.userMessages : current?.userMessages ?? [],
          workItems: completed.workItems.length ? completed.workItems : current?.workItems ?? [],
          finalAnswer: completed.finalAnswer || current?.finalAnswer || "",
        };
        connection.activeTurn = turn;
        const local = connection.localTurnIds.delete(id) || connection.localTurnPending;
        connection.localTurnPending = false;
        if (!local) {
          announceTurn(turn);
          if (turn.status === "completed") {
            publish(projectKey, taskId, { type: "done", threadId: connection.threadId, turnId: id, status: "completed", reply: turn.finalAnswer });
          } else {
            const detail = isRecord(rawTurn.error) && typeof rawTurn.error.message === "string" ? rawTurn.error.message : "Codex Agent 未完成本轮处理";
            publish(projectKey, taskId, { type: "error", message: detail });
          }
        }
        connection.activeTurn = null;
        for (const item of Array.isArray(rawTurn.items) ? rawTurn.items : []) {
          if (isRecord(item) && typeof item.id === "string") connection.messagePhases.delete(item.id);
        }
      }
    });
  }

  function enqueue<T>(projectKey: string, task: () => Promise<T>, onEvent?: (event: ProjectAgentEvent) => void): Promise<T> {
    const previous = projectQueues.get(projectKey) ?? Promise.resolve();
    if (projectQueues.has(projectKey)) onEvent?.({ type: "status", status: "等待该项目的上一项 Agent 工作结束" });
    const next = previous.catch(() => undefined).then(task);
    const queued = next.then(() => undefined, () => undefined);
    projectQueues.set(projectKey, queued);
    return next.finally(() => {
      if (projectQueues.get(projectKey) === queued) projectQueues.delete(projectKey);
    });
  }

  async function readRegistry(): Promise<ProjectAgentState> {
    return readState(statePath());
  }

  async function readGlobalConfiguration(): Promise<ProjectAgentConfiguration | null> {
    let raw: string;
    try { raw = await readFile(configurationPath(), "utf8"); }
    catch (error) {
      if (isRecord(error) && error.code === "ENOENT") return null;
      throw error;
    }
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch { throw new ProjectAgentServiceError("全局 Agent 配置无法解析；请检查本机状态文件"); }
    if (!isRecord(parsed) || parsed.schemaVersion !== 1 || !isRecord(parsed.configuration)
      || typeof parsed.configuration.model !== "string" || typeof parsed.configuration.reasoningEffort !== "string") {
      throw new ProjectAgentServiceError("全局 Agent 配置格式无效");
    }
    return { model: parsed.configuration.model, reasoningEffort: parsed.configuration.reasoningEffort };
  }

  async function writeGlobalConfiguration(configuration: ProjectAgentConfiguration): Promise<void> {
    const file = configurationPath();
    const directory = path.dirname(file);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
    const state: GlobalAgentConfigurationState = { schemaVersion: 1, configuration };
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, file);
  }

  function enqueueConfigurationOperation<T>(operation: () => Promise<T>): Promise<T> {
    const previous = configurationQueue;
    let release!: () => void;
    configurationQueue = new Promise<void>(resolve => { release = resolve; });
    return previous.catch(() => undefined).then(operation).finally(release);
  }

  async function applyConfiguration(client: AgentClient, threadId: string, configuration: ProjectAgentConfiguration): Promise<void> {
    await client.request("thread/settings/update", { threadId, model: configuration.model, effort: configuration.reasoningEffort }, REQUEST_TIMEOUT_MS);
  }

  async function updateRegistry(projectKey: string, taskId: string, projectPath: string, threadId: string): Promise<void> {
    const previous = stateQueue;
    let release!: () => void;
    stateQueue = new Promise<void>(resolve => { release = resolve; });
    await previous.catch(() => undefined);
    try {
      const file = statePath();
      const state = await readState(file);
      const existing = state.projects[projectKey];
      if (existing && existing.projectPath !== projectPath) throw new ProjectAgentServiceError(`项目「${projectKey}」的路径已变化，不能混用其 Plan Agent 会话`);
      state.projects[projectKey] = {
        projectPath,
        tasks: { ...existing?.tasks, [taskId]: { threadId, updatedAt: now().toISOString() } },
      };
      await writeState(file, state);
    } finally {
      release();
    }
  }

  async function getProject(projectKey: string): Promise<{ projectPath: string; projectName: string }> {
    if (!projectKey.trim() || projectKey.length > 200 || projectKey === "." || projectKey === ".." || /[\\/\0]/u.test(projectKey)) {
      throw new ProjectAgentServiceError("项目标识无效");
    }
    const projects = await listProjects();
    const project = projects.find(item => item.id === projectKey);
    if (!project) throw new ProjectAgentServiceError(`项目「${projectKey}」不存在或没有有效的 Superwork 文档`);
    let projectPath: string;
    try { projectPath = await resolveProject(projectKey); }
    catch { throw new ProjectAgentServiceError(`项目「${projectKey}」不存在或没有可访问的项目目录`); }
    return { projectPath, projectName: project.name };
  }

  async function getAvailableModels(client: AgentClient): Promise<ProjectAgentModelOption[]> {
    const models: ProjectAgentModelOption[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page += 1) {
      const response: Record<string, unknown> = await client.request<Record<string, unknown>>("model/list", { includeHidden: false, limit: 100, ...(cursor ? { cursor } : {}) }, MODEL_LIST_TIMEOUT_MS);
      const entries = Array.isArray(response.data) ? response.data : [];
      for (const entry of entries) {
        if (!isRecord(entry) || typeof entry.model !== "string" || typeof entry.displayName !== "string") continue;
        const reasoningEfforts = Array.isArray(entry.supportedReasoningEfforts)
          ? entry.supportedReasoningEfforts.flatMap(option => isRecord(option) && typeof option.reasoningEffort === "string"
            ? [{ effort: option.reasoningEffort, description: typeof option.description === "string" ? option.description : "" }]
            : [])
          : [];
        const defaultReasoningEffort = typeof entry.defaultReasoningEffort === "string" ? entry.defaultReasoningEffort : "";
        if (!reasoningEfforts.some(option => option.effort === defaultReasoningEffort)) continue;
        models.push({
          model: entry.model,
          displayName: entry.displayName,
          description: typeof entry.description === "string" ? entry.description : "",
          reasoningEfforts,
          defaultReasoningEffort,
          isDefault: entry.isDefault === true,
        });
      }
      cursor = typeof response.nextCursor === "string" && response.nextCursor ? response.nextCursor : null;
      if (!cursor) break;
    }
    return models;
  }

  async function getAgentSettings() {
    const client = await startClient(process.cwd());
    try {
      const [models, stored] = await Promise.all([getAvailableModels(client), readGlobalConfiguration()]);
      const storedModel = stored && models.find(model => model.model === stored.model);
      const storedEffort = storedModel?.reasoningEfforts.find(option => option.effort === stored?.reasoningEffort);
      const recommendedModel = models.find(model => model.isDefault) ?? models[0];
      const configuration = storedModel && storedEffort
        ? stored
        : recommendedModel ? { model: recommendedModel.model, reasoningEffort: recommendedModel.defaultReasoningEffort } : null;
      return { models, configuration, isSaved: Boolean(storedModel && storedEffort), hasInvalidSavedConfiguration: Boolean(stored && !(storedModel && storedEffort)) };
    } finally {
      await client.close();
    }
  }

  async function saveAgentSettings(configuration: ProjectAgentConfiguration) {
    return enqueueConfigurationOperation(async () => {
      const validationClient = await startClient(process.cwd());
      try {
        const models = await getAvailableModels(validationClient);
        const selectedModel = models.find(model => model.model === configuration.model);
        if (!selectedModel) throw new ProjectAgentServiceError("所选模型不在当前 Codex app-server 的可用列表中");
        if (!selectedModel.reasoningEfforts.some(option => option.effort === configuration.reasoningEffort)) {
          throw new ProjectAgentServiceError("所选推理强度不受当前模型支持");
        }
      } finally {
        await validationClient.close();
      }
      await writeGlobalConfiguration(configuration);

      const state = await readRegistry();
      const failed: Array<{ projectKey: string; taskId: string; reason: string }> = [];
      const applied: Array<{ projectKey: string; taskId: string }> = [];
      for (const [projectKey, projectRecord] of Object.entries(state.projects)) {
        for (const [taskId, taskRecord] of Object.entries(projectRecord.tasks)) {
          const key = conversationKey(projectKey, taskId);
          const persistent = threadConnections.get(key);
          let client = persistent?.client ?? null;
          const ownsClient = !client;
          try {
            const project = await getProject(projectKey);
            if (project.projectPath !== projectRecord.projectPath) throw new ProjectAgentServiceError("项目目录已变化，与已保存的 Agent thread 不一致");
            client ??= await startClient(project.projectPath);
            await applyConfiguration(client, taskRecord.threadId, configuration);
            applied.push({ projectKey, taskId });
          } catch (error) {
            failed.push({ projectKey, taskId, reason: error instanceof Error ? error.message : String(error) });
          } finally {
            if (ownsClient) await client?.close().catch(() => undefined);
          }
        }
      }
      return { configuration, isSaved: true, applied, failed };
    });
  }

  async function currentPlanTask(projectKey: string, taskId: string) {
    if (!taskId.trim() || taskId.length > 200) throw new ProjectAgentServiceError("Plan 任务标识无效");
    await getProject(projectKey);
    const tasks = dependencies.readPlanTasks
      ? await dependencies.readPlanTasks(projectKey)
      : (await readProjectRoadmap(projectKey)).document.launchPlans.current.tasks;
    const task = tasks.find(item => item.id === taskId);
    if (!task) throw new ProjectAgentServiceError(`当前 Plan 中不存在任务「${taskId}」`);
    return task;
  }

  async function openThread(client: AgentClient, projectKey: string, taskId: string, projectPath: string, projectName: string): Promise<{ threadId: string; created: boolean; turns: ProjectAgentTurn[] }> {
    await currentPlanTask(projectKey, taskId);
    const projectRecord = (await readRegistry()).projects[projectKey];
    const existing = projectRecord?.tasks[taskId];
    const configuration = await readGlobalConfiguration();
    if (projectRecord && projectRecord.projectPath !== projectPath) {
      throw new ProjectAgentServiceError(`项目「${projectKey}」的路径已变化；为避免恢复到错误目录，Agent 会话已停止`);
    }
    if (existing?.threadId) {
      const response = await client.request<Record<string, unknown>>("thread/resume", {
        threadId: existing.threadId,
        cwd: projectPath,
        approvalPolicy: "never",
        sandbox: "workspace-write",
        developerInstructions: makeRoleInstructions(projectKey, projectName, taskId),
        initialTurnsPage: { limit: HISTORY_PAGE_SIZE, sortDirection: "desc", itemsView: "full" },
      }, REQUEST_TIMEOUT_MS);
      const thread = response.thread;
      if (!isRecord(thread) || thread.id !== existing.threadId || typeof thread.cwd !== "string" || path.resolve(thread.cwd) !== projectPath) {
        throw new ProjectAgentServiceError(`项目「${projectKey}」的 Codex 会话目录与项目路径不一致`);
      }
      if (configuration) await client.request("thread/settings/update", { threadId: existing.threadId, model: configuration.model, effort: configuration.reasoningEffort }, REQUEST_TIMEOUT_MS);
      return { threadId: existing.threadId, created: false, turns: conversationTurns(response) };
    }
    const response = await client.request<Record<string, unknown>>("thread/start", {
      cwd: projectPath,
      ...(configuration ? { model: configuration.model } : {}),
      approvalPolicy: "never",
      sandbox: "workspace-write",
      developerInstructions: makeRoleInstructions(projectKey, projectName, taskId),
    }, REQUEST_TIMEOUT_MS);
    const thread = response.thread;
    if (!isRecord(thread) || typeof thread.id !== "string" || typeof thread.cwd !== "string" || path.resolve(thread.cwd) !== projectPath) {
      throw new ProjectAgentServiceError("Codex CLI 未返回绑定到目标项目目录的会话");
    }
    await updateRegistry(projectKey, taskId, projectPath, thread.id);
    if (configuration) await client.request("thread/settings/update", { threadId: thread.id, model: configuration.model, effort: configuration.reasoningEffort }, REQUEST_TIMEOUT_MS);
    return { threadId: thread.id, created: true, turns: [] };
  }

  async function getThreadConnection(projectKey: string, taskId: string): Promise<ThreadConnection> {
    const key = conversationKey(projectKey, taskId);
    const existing = threadConnections.get(key);
    if (existing) return existing;
    const pending = connectionPromises.get(key);
    if (pending) return pending;
    const opening = (async () => {
      const { projectPath, projectName } = await getProject(projectKey);
      const projectRecord = (await readRegistry()).projects[projectKey];
      if (projectRecord && projectRecord.projectPath !== projectPath) throw new ProjectAgentServiceError(`项目「${projectKey}」的路径已变化；为避免恢复到错误目录，Agent 会话已停止`);
      const client = await startClient(projectPath);
      try {
        const opened = await openThread(client, projectKey, taskId, projectPath, projectName);
        const connection: ThreadConnection = {
          projectPath,
          projectName,
          threadId: opened.threadId,
          client,
          activeTurn: null,
          localTurnPending: false,
          localTurnIds: new Set(),
          messagePhases: new Map(),
          unsubscribeNotifications: () => {},
        };
        connection.unsubscribeNotifications = attachThreadNotifications(projectKey, taskId, connection);
        threadConnections.set(key, connection);
        return connection;
      } catch (error) {
        await client.close();
        throw error;
      }
    })();
    connectionPromises.set(key, opening);
    try { return await opening; }
    finally { if (connectionPromises.get(key) === opening) connectionPromises.delete(key); }
  }

  async function getReadOnlyThreadConnection(projectKey: string, taskId: string): Promise<ThreadConnection | null> {
    const key = conversationKey(projectKey, taskId);
    const existing = readOnlyThreadConnections.get(key);
    if (existing) return existing;
    const pending = readOnlyConnectionPromises.get(key);
    if (pending) return pending;
    const opening = (async () => {
      const { projectPath, projectName } = await getProject(projectKey);
      const projectRecord = (await readRegistry()).projects[projectKey];
      const assignment = projectRecord?.tasks[taskId];
      if (!assignment) return null;
      if (projectRecord?.projectPath !== projectPath) throw new ProjectAgentServiceError(`项目「${projectKey}」的路径已变化；为避免读取错误目录，Agent 对话已停止`);
      const client = await startClient(projectPath);
      try {
        // A viewer uses only the protocol's explicitly concurrent history reader.
        // The local task-thread registry already binds this ID to the validated project path.
        const connection: ThreadConnection = {
          projectPath, projectName, threadId: assignment.threadId, client,
          activeTurn: null, localTurnPending: false, localTurnIds: new Set(), messagePhases: new Map(),
          unsubscribeNotifications: () => {},
        };
        readOnlyThreadConnections.set(key, connection);
        return connection;
      } catch (error) {
        await client.close();
        throw error;
      }
    })();
    readOnlyConnectionPromises.set(key, opening);
    try { return await opening; }
    finally { if (readOnlyConnectionPromises.get(key) === opening) readOnlyConnectionPromises.delete(key); }
  }

  async function conversationSnapshot(projectKey: string, taskId: string, includeAllHistory = false): Promise<ProjectAgentConversation> {
    await currentPlanTask(projectKey, taskId);
    const project = await getProject(projectKey);
    const connection = await getReadOnlyThreadConnection(projectKey, taskId);
    if (!connection) return { projectKey, taskId, projectName: project.projectName, threadId: null, turns: [] };
    if (connection.projectPath !== project.projectPath) throw new ProjectAgentServiceError(`项目「${projectKey}」的 Agent 对话目录与项目路径不一致`);
    const response = await readThreadSnapshot(connection.client, connection.threadId, includeAllHistory);
    return { projectKey, taskId, projectName: project.projectName, threadId: connection.threadId, turns: conversationTurns(response) };
  }

  async function readConversation(projectKey: string, taskId: string): Promise<ProjectAgentConversation> {
    return conversationSnapshot(projectKey, taskId, true);
  }

  async function* watchConversation(projectKey: string, taskId: string, signal: AbortSignal): AsyncGenerator<ProjectAgentWatchEvent> {
    await currentPlanTask(projectKey, taskId);
    const queuedEvents: ProjectAgentEvent[] = [];
    let resolveNextEvent: ((event: ProjectAgentEvent) => void) | null = null;
    let pendingEvent: Promise<ProjectAgentEvent> | null = null;
    const nextEvent = () => {
      if (queuedEvents.length) return Promise.resolve(queuedEvents.shift()!);
      if (!pendingEvent) pendingEvent = new Promise(resolve => { resolveNextEvent = resolve; });
      return pendingEvent;
    };
    const unsubscribe = subscribe(projectKey, taskId, event => {
      if (resolveNextEvent) {
        const resolve = resolveNextEvent;
        resolveNextEvent = null;
        pendingEvent = null;
        resolve(event);
      } else queuedEvents.push(event);
    });
    let lastSnapshot = "";
    let resolveAbort!: () => void;
    const aborted = new Promise<void>(resolve => { resolveAbort = resolve; });
    const onAbort = () => resolveAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const initial = await conversationSnapshot(projectKey, taskId, true);
      lastSnapshot = JSON.stringify(initial);
      yield { type: "snapshot", conversation: initial };
      while (!signal.aborted) {
        let pollTimer: NodeJS.Timeout | undefined;
        const next = await Promise.race([
          nextEvent().then(event => ({ type: "event" as const, event })),
          new Promise<{ type: "poll" }>(resolve => { pollTimer = setTimeout(() => resolve({ type: "poll" }), CONVERSATION_POLL_INTERVAL_MS); }),
          aborted.then(() => ({ type: "abort" as const })),
        ]);
        if (pollTimer) clearTimeout(pollTimer);
        if (next.type === "abort") break;
        if (next.type === "event") {
          yield next.event;
          continue;
        }
        try {
          const current = await conversationSnapshot(projectKey, taskId);
          const previous = JSON.parse(lastSnapshot) as ProjectAgentConversation;
          const previousById = new Map(previous.turns.map(turn => [turn.id, JSON.stringify(turn)]));
          for (const turn of current.turns) {
            if (previousById.get(turn.id) !== JSON.stringify(turn)) yield { type: "turn", turn };
          }
          lastSnapshot = JSON.stringify(current);
        } catch {
          // A temporary read failure does not end the observer; the next poll retries.
        }
      }
    } finally {
      unsubscribe();
      signal.removeEventListener("abort", onAbort);
    }
  }

  async function sendMessage(projectKey: string, taskId: string, message: string, onEvent?: (event: ProjectAgentEvent) => void) {
    const prompt = message.trim();
    if (!prompt) throw new ProjectAgentServiceError("消息不能为空");
    if (prompt.length > MAX_MESSAGE_LENGTH) throw new ProjectAgentServiceError(`消息不能超过 ${MAX_MESSAGE_LENGTH.toLocaleString("zh-CN")} 个字符`);
    const emit = (event: ProjectAgentEvent) => {
      onEvent?.(event);
      publish(projectKey, taskId, event);
    };
    const queueKey = conversationKey(projectKey, taskId);
    return enqueue(queueKey, async () => {
      await currentPlanTask(projectKey, taskId);
      const connection = await getThreadConnection(projectKey, taskId);
      const { threadId, client } = connection;
      const configuration = await readGlobalConfiguration();
      if (configuration) await client.request("thread/settings/update", { threadId, model: configuration.model, effort: configuration.reasoningEffort }, REQUEST_TIMEOUT_MS);
      const activeTurn: ProjectAgentTurn = {
        id: `active-${threadId}`,
        timestamp: Math.floor(now().getTime() / 1000),
        status: "inProgress",
        statusText: "已连接项目 Agent",
        userMessages: [{ id: randomUUID(), text: prompt }],
        workItems: [],
        finalAnswer: "",
      };
      emit({ type: "thread", threadId });
      emit({ type: "turn", turn: { ...activeTurn, userMessages: [...activeTurn.userMessages], workItems: [] } });
      emit({ type: "status", status: activeTurn.statusText ?? "已连接项目 Agent" });
      connection.activeTurn = activeTurn;
      connection.localTurnPending = true;
      try {
        const result = await runTurn(client, threadId, prompt);
        activeTurn.id = result.turnId || activeTurn.id;
        activeTurn.status = "completed";
        activeTurn.statusText = undefined;
        activeTurn.finalAnswer = result.reply;
        for (const item of activeTurn.workItems) {
          if (item.status === "running") {
            item.status = "completed";
            emit({ type: "workItem", item: { ...item } });
          }
        }
        await updateRegistry(projectKey, taskId, connection.projectPath, threadId);
        connection.activeTurn = null;
        emit({ type: "done", threadId, turnId: result.turnId, status: "completed", reply: result.reply });
        return { projectKey, taskId, threadId, status: "completed" as const, reply: result.reply };
      } catch (error) {
        connection.activeTurn = null;
        connection.localTurnPending = false;
        activeTurn.status = "failed";
        activeTurn.statusText = undefined;
        for (const item of activeTurn.workItems) {
          if (item.status === "running") {
            item.status = "failed";
            emit({ type: "workItem", item: { ...item } });
          }
        }
        const failure = `项目 Agent 操作失败：${error instanceof Error ? error.message : String(error)}`;
        activeTurn.workItems.push({ id: randomUUID(), text: failure, status: "failed" });
        emit({ type: "error", message: failure });
        throw error;
      }
    }, emit);
  }

  return { readConversation, watchConversation, sendMessage, subscribe, getAgentSettings, saveAgentSettings };
}

async function readThreadSnapshot(client: AgentClient, threadId: string, includeAllHistory = false): Promise<Record<string, unknown>> {
  // thread/turns/list is explicitly concurrent in the app-server protocol and
  // reads persisted append-only history without resuming the writer-owned thread.
  const data: unknown[] = [];
  const cursors = new Set<string>();
  let cursor: string | null = null;
  let page: Record<string, unknown> = {};
  do {
    page = await client.request<Record<string, unknown>>("thread/turns/list", {
      threadId,
      limit: HISTORY_PAGE_SIZE,
      sortDirection: "desc",
      itemsView: "full",
      ...(cursor ? { cursor } : {}),
    }, REQUEST_TIMEOUT_MS);
    if (Array.isArray(page.data)) data.push(...page.data);
    const nextCursor = typeof page.nextCursor === "string" && page.nextCursor ? page.nextCursor : null;
    if (!includeAllHistory || !nextCursor || cursors.has(nextCursor) || cursors.size >= 1_000) break;
    cursors.add(nextCursor);
    cursor = nextCursor;
  } while (true);
  return { initialTurnsPage: { ...page, data } };
}

async function runTurn(client: AgentClient, threadId: string, message: string): Promise<{ reply: string; turnId: string | null }> {
  let deltas = "";
  const messagePhases = new Map<string, string>();
  let resolveTurn!: (params: Record<string, unknown>) => void;
  let rejectTurn!: (error: Error) => void;
  const completion = new Promise<Record<string, unknown>>((resolve, reject) => { resolveTurn = resolve; rejectTurn = reject; });
  const unsubscribe = client.onNotification(notification => {
    const params = notification.params ?? {};
    if (params.threadId !== threadId) return;
    if (notification.method === "item/started" && isRecord(params.item)) {
      const item = params.item;
      if (item.type === "agentMessage" && typeof item.id === "string" && typeof item.phase === "string") messagePhases.set(item.id, item.phase);
    }
    if (notification.method === "item/agentMessage/delta" && typeof params.delta === "string" && typeof params.itemId === "string" && messagePhases.get(params.itemId) === "final_answer") {
      deltas += params.delta;
    }
    if (notification.method === "turn/completed" && isRecord(params.turn)) resolveTurn(params);
  });
  try {
    await client.request("turn/start", {
      threadId,
      input: [{ type: "text", text: message, text_elements: [] }],
    }, REQUEST_TIMEOUT_MS);
    const result = await completion;
    const turn = result.turn;
    const status = isRecord(turn) ? turn.status : undefined;
    if (status !== "completed") {
      const error = isRecord(turn) && isRecord(turn.error) && typeof turn.error.message === "string" ? turn.error.message : "Codex Agent 未完成本轮处理";
      throw new ProjectAgentServiceError(error);
    }
    const reply = finalReply(turn, deltas);
    if (!reply) throw new ProjectAgentServiceError("Codex Agent 已结束，但没有返回可显示的答复");
    return { reply, turnId: isRecord(turn) && typeof turn.id === "string" ? turn.id : null };
  } catch (error) {
    rejectTurn(error instanceof Error ? error : new Error(String(error)));
    throw error;
  } finally {
    unsubscribe();
  }
}

export const projectAgentService = createProjectAgentService();
