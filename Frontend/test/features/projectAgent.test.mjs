import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { CodexAppServerClient, PROJECT_AGENT_MCP_TOOLS } from "../../../Backend/src/ProjectData/codexAppServer.ts";
import { createProjectAgentService } from "../../../Backend/src/ProjectData/projectAgentService.ts";
import { superworkTest } from "../testKit.mjs";

function fakeAgentClientFactory({ holdTurn = false, paginateTurns = false } = {}) {
  const threads = new Map();
  const requests = [];
  let nextThread = 0;
  let nextClient = 0;
  let releaseTurn;
  let signalTurnStarted;
  const turnStarted = new Promise(resolve => { signalTurnStarted = resolve; });
  return {
    requests,
    turnStarted,
    finishTurn() { releaseTurn?.(); },
    startClient: async projectPath => {
      const clientId = ++nextClient;
      const listeners = new Set();
      return {
        onNotification(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        async close() {},
        async request(method, params) {
          requests.push({ method, params, clientId });
          if (method === "model/list") return { data: [
            { model: "codex-test", displayName: "Codex Test", description: "Test model description", defaultReasoningEffort: "medium", isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: "low", description: "Fast" }, { reasoningEffort: "medium", description: "Balanced" }] },
            { model: "codex-test-plus", displayName: "Codex Test Plus", description: "Second model", defaultReasoningEffort: "high", isDefault: false, supportedReasoningEfforts: [{ reasoningEffort: "medium", description: "Balanced" }, { reasoningEffort: "high", description: "Deep" }] },
          ], nextCursor: null };
          if (method === "thread/settings/update") return {};
          if (method === "thread/start") {
            const thread = { id: `thread-${++nextThread}`, cwd: projectPath };
            threads.set(thread.id, { thread, turns: [] });
            return { thread };
          }
          if (method === "thread/resume") {
            const stored = threads.get(params.threadId);
            if (!stored) throw new Error("thread not found");
            return { thread: stored.thread, initialTurnsPage: { data: [...stored.turns].reverse() } };
          }
          if (method === "thread/read") {
            const stored = threads.get(params.threadId);
            if (!stored) throw new Error("thread not found");
            return { thread: stored.thread };
          }
          if (method === "thread/turns/list") {
            const stored = threads.get(params.threadId);
            if (!stored) throw new Error("thread not found");
            const turns = [...stored.turns].reverse();
            if (paginateTurns && turns.length > 2) {
              return params.cursor
                ? { data: turns.slice(2), nextCursor: null, backwardsCursor: null }
                : { data: turns.slice(0, 2), nextCursor: "older-turns", backwardsCursor: null };
            }
            return { data: turns, nextCursor: null, backwardsCursor: null };
          }
          if (method === "turn/start") {
            const stored = threads.get(params.threadId);
            assert.ok(stored);
            const prompt = params.input[0].text;
            const reply = `Project answer: ${prompt}`;
            const turnId = `turn-${stored.turns.length + 1}`;
            setImmediate(async () => {
              for (const listener of listeners) listener({ method: "turn/started", params: { threadId: params.threadId, turnId } });
              for (const item of [
                { type: "agentMessage", id: `commentary-${turnId}`, text: "先读取当前项目计划", phase: "commentary" },
                { type: "commandExecution", id: `command-${turnId}`, command: ["npm", "test"] },
                { type: "mcpToolCall", id: `mcp-${turnId}`, server: "superwork_core", tool: "read_project_map" },
              ]) for (const listener of listeners) listener({ method: "item/started", params: { threadId: params.threadId, turnId, item } });
              for (const listener of listeners) listener({ method: "item/agentMessage/delta", params: { threadId: params.threadId, turnId, itemId: `commentary-${turnId}`, delta: "；正在读取" } });
              signalTurnStarted();
              if (holdTurn) await new Promise(resolve => { releaseTurn = resolve; });
              for (const item of [
                { type: "commandExecution", id: `command-${turnId}`, command: ["npm", "test"], status: "completed" },
                { type: "mcpToolCall", id: `mcp-${turnId}`, server: "superwork_core", tool: "read_project_map", status: "completed" },
              ]) for (const listener of listeners) listener({ method: "item/completed", params: { threadId: params.threadId, turnId, item } });
              for (const listener of listeners) listener({ method: "item/started", params: { threadId: params.threadId, turnId, item: { type: "agentMessage", id: `item-${turnId}`, phase: "final_answer" } } });
              for (const listener of listeners) listener({ method: "item/agentMessage/delta", params: { threadId: params.threadId, turnId, itemId: `item-${turnId}`, delta: reply } });
              const turn = {
                id: turnId,
                startedAt: 1_800_000_000,
                status: "completed",
                items: [
                  { type: "userMessage", id: `user-${turnId}`, content: [{ type: "text", text: prompt, text_elements: [] }] },
                  { type: "agentMessage", id: `commentary-${turnId}`, text: "先读取当前项目计划；正在读取", phase: "commentary" },
                  { type: "agentReasoning", id: `reasoning-${turnId}`, text: "私有思维内容不应展示" },
                  { type: "commandExecution", id: `command-${turnId}`, command: ["npm", "test"] },
                  { type: "mcpToolCall", id: `mcp-${turnId}`, server: "superwork_core", tool: "read_project_map" },
                  { type: "agentMessage", id: `item-${turnId}`, text: reply, phase: "final_answer" },
                ],
              };
              stored.turns.push(turn);
              for (const listener of listeners) listener({ method: "turn/completed", params: { threadId: params.threadId, turn } });
            });
            return { turn: { id: turnId, status: "inProgress" } };
          }
          throw new Error(`unexpected app-server method ${method}`);
        },
      };
    },
    threads,
  };
}

superworkTest({
  testId: "test-interface-project-agent-conversation",
  targetIds: ["project-agent-conversation"],
  requiresReview: false,
  expectedOutput: "每个当前 Plan 任务有独立 Codex thread；对话历史和工作目录按项目与任务隔离，首次访问不创建 thread。",
}, import.meta.url, "项目 Agent 会话按当前 Plan 任务隔离并可恢复", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-agent-"));
  const stateFile = path.join(root, "state", "project-agent-threads.json");
  const projects = new Map(["one", "two"].map(key => [key, path.join(root, key)]));
  const fake = fakeAgentClientFactory();
  const service = createProjectAgentService({
    statePath: () => stateFile,
    resolveProject: async key => projects.get(key) || (() => { throw new Error("unknown project"); })(),
    listProjects: async () => [...projects.keys()].map(id => ({ id, name: id.toUpperCase() })),
    readPlanTasks: async () => [{ id: "task-one" }, { id: "task-two" }],
    startClient: fake.startClient,
    now: () => new Date("2026-11-05T00:00:00.000Z"),
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  const first = await service.sendMessage("one", "task-one", "inspect current task");
  const other = await service.sendMessage("two", "task-one", "inspect another task");
  const separateTask = await service.sendMessage("one", "task-two", "inspect separate Plan task");
  const resumed = await service.sendMessage("one", "task-one", "continue current task");
  assert.equal(first.threadId, resumed.threadId);
  assert.notEqual(first.threadId, other.threadId);
  assert.notEqual(first.threadId, separateTask.threadId);
  assert.equal(first.reply, "Project answer: inspect current task");
  assert.equal(resumed.reply, "Project answer: continue current task");

  const history = await service.readConversation("one", "task-one");
  assert.equal(history.projectName, "ONE");
  assert.equal(history.turns.length, 2);
  assert.equal(history.turns[0].userMessages[0].text, "inspect current task");
  assert.equal(history.turns[0].finalAnswer, "Project answer: inspect current task");
  assert.deepEqual(history.turns[0].workItems.map(item => item.text), [
    "先读取当前项目计划；正在读取",
    "执行命令：npm test",
    "调用项目工具：superwork_core / read_project_map",
  ]);
  assert.doesNotMatch(JSON.stringify(history.turns), /私有思维内容/u);
  assert.equal(history.turns[1].userMessages[0].text, "continue current task");
  const state = JSON.parse(await readFile(stateFile, "utf8"));
  assert.equal(state.projects.one.tasks["task-one"].threadId, first.threadId);
  assert.equal(state.projects.one.tasks["task-two"].threadId, separateTask.threadId);
  assert.equal(state.projects.two.tasks["task-one"].threadId, other.threadId);
  assert.equal(state.projects.one.projectPath, projects.get("one"));
  assert.ok(fake.requests.filter(request => ["thread/start", "thread/resume"].includes(request.method)).every(request => request.params.approvalPolicy === "never" && request.params.sandbox === "workspace-write"));

  const reader = createProjectAgentService({
    statePath: () => stateFile,
    resolveProject: async key => projects.get(key) || (() => { throw new Error("unknown project"); })(),
    listProjects: async () => [...projects.keys()].map(id => ({ id, name: id.toUpperCase() })),
    readPlanTasks: async () => [{ id: "task-one" }, { id: "task-two" }],
    startClient: fake.startClient,
  });
  const readOnlyHistory = await reader.readConversation("one", "task-one");
  assert.equal(readOnlyHistory.turns.length, 2);
  const readerRequests = fake.requests.filter(request => request.clientId === Math.max(...fake.requests.map(item => item.clientId)));
  assert.ok(!readerRequests.some(request => ["thread/read", "thread/resume", "thread/start", "thread/settings/update"].includes(request.method)));
  assert.ok(fake.requests.some(request => request.method === "thread/turns/list" && request.params.threadId === first.threadId && request.params.itemsView === "full"));
});

superworkTest({
  testId: "test-interface-project-agent-conversation",
  targetIds: ["project-agent-conversation"],
  requiresReview: false,
  expectedOutput: "只读恢复按 thread/turns/list 的 cursor 读取全部历史页并保持 turns 按时间顺序合并。",
}, import.meta.url, "项目 Agent 对话读取完整分页历史", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-agent-pages-"));
  const projectPath = path.join(root, "one");
  const fake = fakeAgentClientFactory({ paginateTurns: true });
  const dependencies = {
    statePath: () => path.join(root, "state.json"),
    resolveProject: async () => projectPath,
    listProjects: async () => [{ id: "one", name: "ONE" }],
    readPlanTasks: async () => [{ id: "task-one" }],
    startClient: fake.startClient,
  };
  const writer = createProjectAgentService(dependencies);
  t.after(() => rm(root, { recursive: true, force: true }));
  await writer.sendMessage("one", "task-one", "first historical turn");
  await writer.sendMessage("one", "task-one", "second historical turn");
  await writer.sendMessage("one", "task-one", "latest historical turn");
  const storedTurns = fake.threads.get("thread-1").turns;
  storedTurns.unshift({
    ...storedTurns[2],
    items: storedTurns[2].items.map(item => item.type === "agentMessage" && item.phase === "final_answer"
      ? { ...item, text: "stale duplicate answer" }
      : item),
  });
  const reader = createProjectAgentService(dependencies);
  const conversation = await reader.readConversation("one", "task-one");
  assert.deepEqual(conversation.turns.map(turn => turn.userMessages[0].text), [
    "first historical turn", "second historical turn", "latest historical turn",
  ]);
  assert.equal(conversation.turns.filter(turn => turn.id === "turn-3").length, 1, "重叠历史页按稳定 turn ID 去重");
  assert.equal(conversation.turns.at(-1).finalAnswer, "Project answer: latest historical turn", "降序历史页优先保留较新的同 ID 内容");
  const readerId = Math.max(...fake.requests.map(request => request.clientId));
  assert.equal(fake.requests.filter(request => request.clientId === readerId && request.method === "thread/turns/list").length, 2);
  assert.ok(!fake.requests.filter(request => request.clientId === readerId).some(request => ["thread/read", "thread/resume", "thread/start"].includes(request.method)));
});

superworkTest({
  testId: "test-interface-project-agent-conversation",
  targetIds: ["project-agent-conversation"],
  requiresReview: false,
  expectedOutput: "项目 Agent 的持久 app-server connection 将当前 Turn 输入和可见工作摘要实时推送给订阅者；私有推理不进入事件流。",
}, import.meta.url, "运行中的项目 Agent Turn 暴露可见工作过程", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-agent-live-"));
  const projectPath = path.join(root, "one");
  const fake = fakeAgentClientFactory({ holdTurn: true });
  const service = createProjectAgentService({
    statePath: () => path.join(root, "state.json"),
    resolveProject: async () => projectPath,
    listProjects: async () => [{ id: "one", name: "ONE" }],
    readPlanTasks: async () => [{ id: "task-one" }],
    startClient: fake.startClient,
    now: () => new Date("2026-11-05T00:00:00.000Z"),
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  const events = [];
  const unsubscribe = service.subscribe("one", "task-one", event => events.push(structuredClone(event)));
  t.after(unsubscribe);
  const pending = service.sendMessage("one", "task-one", "inspect current task");
  await fake.turnStarted;
  try {
    assert.ok(events.some(event => event.type === "turn" && event.turn.userMessages[0].text === "inspect current task"));
    assert.ok(events.some(event => event.type === "workItem" && event.item.text === "先读取当前项目计划"));
    assert.ok(events.some(event => event.type === "workItem" && event.item.text === "执行命令：npm test"));
    assert.ok(events.some(event => event.type === "workItem" && event.item.text === "调用项目工具：superwork_core / read_project_map"));
    assert.ok(events.some(event => event.type === "workDelta" && event.text === "；正在读取"));
    assert.ok(events.some(event => event.type === "workItem" && event.item.status === "running"));
    assert.ok(events.some(event => event.type === "status" && event.status === "正在调用项目工具"));
    assert.doesNotMatch(JSON.stringify(events), /私有思维内容/u);
  } finally {
    fake.finishTurn();
    await pending;
  }
  const completed = await service.readConversation("one", "task-one");
  assert.equal(completed.turns[0].status, "completed");
  assert.equal(completed.turns[0].finalAnswer, "Project answer: inspect current task");
  assert.ok(events.some(event => event.type === "finalDelta" && event.text === "Project answer: inspect current task"));
  assert.ok(events.some(event => event.type === "done" && event.reply === "Project answer: inspect current task"));
  assert.ok(events.some(event => event.type === "workItem" && event.item.status === "completed"));
});

superworkTest({
  testId: "test-interface-project-agent-conversation",
  targetIds: ["project-agent-conversation"],
  requiresReview: false,
  expectedOutput: "持久 Codex app-server connection 将对应 Plan 任务的可见 Turn/Item 通知直接推给 SSE；首次载入和 turn 完成时从 Codex 历史读取核对。",
}, import.meta.url, "项目 Agent SSE 实时转发任务 thread 通知并在完成时核对历史", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-agent-feed-"));
  const projectPath = path.join(root, "one");
  const statePath = () => path.join(root, "state", "project-agent-threads.json");
  const fake = fakeAgentClientFactory({ holdTurn: true });
  const dependencies = {
    statePath,
    resolveProject: async () => projectPath,
    listProjects: async () => [{ id: "one", name: "ONE" }],
    readPlanTasks: async () => [{ id: "task-one" }],
    startClient: fake.startClient,
    now: () => new Date("2026-11-05T00:00:00.000Z"),
  };
  const service = createProjectAgentService(dependencies);
  const controller = new AbortController();
  const feed = service.watchConversation("one", "task-one", controller.signal);
  t.after(async () => { controller.abort(); await feed.return(); await rm(root, { recursive: true, force: true }); });

  const initial = await feed.next();
  assert.equal(initial.value.type, "snapshot");
  assert.equal(initial.value.conversation.threadId, null, "the viewer does not start a thread without a registered assignment");
  assert.equal(fake.requests.length, 0, "an unregistered task does not open a Codex app-server for a viewer");
  assert.equal(initial.value.conversation.turns.length, 0);
  const pending = service.sendMessage("one", "task-one", "inspect current task");
  try {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("Timed out waiting for project Agent file event")), 2_000));
    let running;
    const events = [];
    do {
      running = await Promise.race([feed.next(), timeout]);
      if (!running.done) events.push(running.value);
    } while (!running.done && !(running.value.type === "workItem" && running.value.item.text.includes("npm test")));
    assert.ok(events.some(event => event.type === "turn" && event.turn.status === "inProgress" && event.turn.userMessages[0].text === "inspect current task"));
    assert.ok(events.some(event => event.type === "workItem" && event.item.text.includes("npm test")));
    fake.finishTurn();
    await pending;
    const completionEvents = [];
    let completed;
    do {
      completed = await Promise.race([feed.next(), timeout]);
      if (!completed.done) completionEvents.push(completed.value);
    } while (!completed.done && !(completed.value.type === "turn" && completed.value.turn.status === "completed"));
    assert.ok(completionEvents.some(event => event.type === "done" && event.reply === "Project answer: inspect current task"));
    assert.equal(completed.value.turn.finalAnswer, "Project answer: inspect current task");
  } finally {
    fake.finishTurn();
    await pending;
  }
});

superworkTest({
  testId: "test-interface-project-agent-conversation",
  targetIds: ["project-agent-conversation"],
  requiresReview: false,
  expectedOutput: "多个观察者只读轮询同一任务 thread，按稳定 turn/item 内容识别增量；一个观察者断开不影响另一个观察者。",
}, import.meta.url, "多个项目 Agent 观察者轮询同一 thread 且彼此隔离", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-agent-observers-"));
  const fake = fakeAgentClientFactory();
  const service = createProjectAgentService({
    statePath: () => path.join(root, "state.json"),
    resolveProject: async () => path.join(root, "one"),
    listProjects: async () => [{ id: "one", name: "ONE" }],
    readPlanTasks: async () => [{ id: "task-one" }],
    startClient: fake.startClient,
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const started = await service.sendMessage("one", "task-one", "create registered thread");
  const controllerA = new AbortController();
  const controllerB = new AbortController();
  const feedA = service.watchConversation("one", "task-one", controllerA.signal);
  const feedB = service.watchConversation("one", "task-one", controllerB.signal);
  t.after(async () => { controllerA.abort(); controllerB.abort(); await feedA.return(); await feedB.return(); });
  const [snapshotA, snapshotB] = await Promise.all([feedA.next(), feedB.next()]);
  assert.equal(snapshotA.value.conversation.threadId, started.threadId);
  assert.equal(snapshotB.value.conversation.threadId, started.threadId);
  const latestClientId = Math.max(...fake.requests.map(request => request.clientId));
  assert.ok(!fake.requests.filter(request => request.clientId === latestClientId).some(request => ["thread/read", "thread/resume", "thread/start", "thread/settings/update"].includes(request.method)));

  const stored = fake.threads.get(started.threadId);
  const active = {
    id: "desktop-turn", startedAt: 1_800_000_100, status: "inProgress",
    items: [
      { type: "userMessage", id: "desktop-user", content: [{ type: "text", text: "Desktop prompt", text_elements: [] }] },
      { type: "commandExecution", id: "desktop-command", command: ["npm", "run", "typecheck"], status: "inProgress" },
    ],
  };
  stored.turns.push(active);
  const [updateA, updateB] = await Promise.all([feedA.next(), feedB.next()]);
  assert.equal(updateA.value.type, "turn");
  assert.equal(updateB.value.type, "turn");
  assert.equal(updateA.value.turn.id, "desktop-turn");
  assert.equal(updateA.value.turn.userMessages[0].id, "desktop-user");
  assert.equal(updateA.value.turn.workItems[0].id, "desktop-command");

  controllerA.abort();
  await feedA.return();
  active.status = "completed";
  active.items.push({ type: "agentMessage", id: "desktop-final", phase: "final_answer", text: "Desktop final answer" });
  const completed = await feedB.next();
  assert.equal(completed.value.type, "turn");
  assert.equal(completed.value.turn.finalAnswer, "Desktop final answer");
  assert.equal(completed.value.turn.status, "completed");
});

superworkTest({
  testId: "test-interface-project-agent-conversation",
  targetIds: ["project-agent-conversation"],
  requiresReview: false,
  expectedOutput: "模型目录由当前 app-server 动态读取；保存的配置用于已有项目 Agent thread 和首次创建的 Plan 任务 thread。",
}, import.meta.url, "项目 Agent 模型和推理强度配置保存并应用", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-agent-settings-"));
  const projectPath = path.join(root, "one");
  const fake = fakeAgentClientFactory();
  const service = createProjectAgentService({
    statePath: () => path.join(root, "state.json"),
    resolveProject: async () => projectPath,
    listProjects: async () => [{ id: "one", name: "ONE" }],
    readPlanTasks: async () => [{ id: "task-one" }],
    startClient: fake.startClient,
    now: () => new Date("2026-11-06T00:00:00.000Z"),
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  const initial = await service.getAgentSettings();
  assert.equal(initial.isSaved, false);
  assert.equal(initial.configuration?.model, "codex-test");
  assert.equal(initial.configuration?.reasoningEffort, "medium");
  assert.equal(initial.models[1].description, "Second model");
  await assert.rejects(() => service.saveAgentSettings({ model: "unknown-model", reasoningEffort: "medium" }), /可用列表/u);
  await assert.rejects(() => service.saveAgentSettings({ model: "codex-test", reasoningEffort: "high" }), /不受当前模型支持/u);

  await service.saveAgentSettings({ model: "codex-test", reasoningEffort: "low" });
  const savedBeforeThread = JSON.parse(await readFile(path.join(root, "state.json.agent-configuration.json"), "utf8"));
  assert.deepEqual(savedBeforeThread.configuration, { model: "codex-test", reasoningEffort: "low" });

  await service.sendMessage("one", "task-one", "start with project configuration");
  const firstThreadStart = fake.requests.find(request => request.method === "thread/start");
  assert.equal(firstThreadStart.params.model, "codex-test");
  assert.ok(fake.requests.some(request => request.method === "thread/settings/update" && request.params.model === "codex-test" && request.params.effort === "low"));

  const resumesBeforeConfigurationUpdate = fake.requests.filter(request => request.method === "thread/resume").length;
  await service.saveAgentSettings({ model: "codex-test-plus", reasoningEffort: "high" });
  assert.equal(fake.requests.filter(request => request.method === "thread/resume").length, resumesBeforeConfigurationUpdate, "saving global settings updates registered threads without resuming them");
  assert.ok(fake.requests.some(request => request.method === "thread/settings/update" && request.params.model === "codex-test-plus" && request.params.effort === "high"));
  await service.sendMessage("one", "task-one", "continue with updated configuration");
  assert.ok(fake.requests.filter(request => request.method === "thread/settings/update").some(request => request.params.model === "codex-test-plus" && request.params.effort === "high"));
});

superworkTest({
  testId: "test-domain-project-data",
  targetIds: ["project-data"],
  requiresReview: false,
  expectedOutput: "Codex app-server 通过 JSON-RPC stdio 握手并声明读取历史所需能力；CLI 启动失败时请求以明确错误结束。",
}, import.meta.url, "Codex CLI app-server 使用 stdio JSON-RPC", async () => {
  const requests = [];
  let child;
  const spawnProcess = (_command, args) => {
    const fake = new EventEmitter();
    fake.killed = false;
    fake.exitCode = null;
    fake.stdout = new PassThrough();
    fake.stderr = new PassThrough();
    fake.stdin = {
      write(chunk) {
        for (const line of String(chunk).trim().split("\n")) {
          if (!line) continue;
          const request = JSON.parse(line);
          requests.push(request);
          if (request.id !== undefined) setImmediate(() => fake.stdout.write(`${JSON.stringify({ id: request.id, result: request.method === "initialize" ? { serverInfo: { name: "codex-test" } } : { thread: { id: "thread-1" } } })}\n`));
        }
        return true;
      },
      end() { fake.exitCode = 0; setImmediate(() => fake.emit("exit", 0, null)); },
    };
    fake.kill = () => { fake.killed = true; fake.exitCode = 0; setImmediate(() => fake.emit("exit", 0, "SIGTERM")); return true; };
    fake.spawnArgs = args;
    child = fake;
    return fake;
  };
  const client = await CodexAppServerClient.start({ cwd: "/tmp/project-one", spawnProcess });
  const response = await client.request("thread/start", { cwd: "/tmp/project-one", sandbox: "workspace-write" });
  await client.close();
  assert.equal(response.thread.id, "thread-1");
  assert.equal(requests[0].method, "initialize");
  assert.equal(requests[0].params.capabilities.experimentalApi, true);
  assert.ok(requests.some(request => request.method === "initialized"));
  const startArgs = child.spawnArgs;
  assert.equal(startArgs[0], "app-server");
  assert.equal(startArgs[1], "--stdio");
  assert.equal(startArgs[2], "-c");
  assert.match(startArgs[3], /mcp_servers\.superwork_core=/u);
  assert.match(startArgs[3], /required=true/u);
  assert.match(startArgs[3], /enabled_tools=\[/u);
  assert.match(startArgs[3], /default_tools_approval_mode="approve"/u);
  assert.doesNotMatch(startArgs[3], /send_project_agent_message|initialize_project/u);
  assert.ok(PROJECT_AGENT_MCP_TOOLS.every(tool => startArgs[3].includes(`"${tool}"`)));
  const threadStart = requests.find(request => request.method === "thread/start");
  assert.equal(threadStart.params.sandbox, "workspace-write");
  assert.ok(child.exitCode === 0);
});

superworkTest({
  testId: "test-project-agent-conversation-runtime",
  targetIds: ["project-agent-conversation", "workspace-layout"],
  requiresReview: false,
  expectedOutput: "每个当前 Plan 任务详情提供简介、Agent、关联三个互斥页签；Agent 仅在按需打开时惰性创建并订阅对应 taskId 的实时只读会话，关联文档与测试目标可直接打开。",
}, import.meta.url, "当前 Plan 的任务详情按 taskId 隔离 Agent 对话", async () => {
  const workbench = await readFile(new URL("../../../Frontend/src/WorkspaceLayout/components/DocumentWorkbench.tsx", import.meta.url), "utf8");
  const roadmap = await readFile(new URL("../../../Frontend/src/WorkspaceLayout/components/RoadmapPanel.tsx", import.meta.url), "utf8");
  const panel = await readFile(new URL("../../../Frontend/src/WorkspaceLayout/components/ProjectAgentPanel.tsx", import.meta.url), "utf8");
  const route = await readFile(new URL("../../../Backend/src/http/routes/project/agent/route.ts", import.meta.url), "utf8");
  const styles = await readFile(new URL("../../../Frontend/src/WorkspaceLayout/layout.css", import.meta.url), "utf8");
  const globalStyles = await readFile(new URL("../../../Frontend/app/globals.css", import.meta.url), "utf8");
  const hoverWindow = await readFile(new URL("../../../Frontend/src/WorkspaceLayout/components/GlobalHoverWindow.tsx", import.meta.url), "utf8");
  assert.match(workbench, /project-agent-trigger/);
  assert.match(roadmap, /ProjectAgentPanel key=\{`\$\{projectKey\}:\$\{task\.id\}`\}/);
  assert.match(roadmap, /aria-label=\{`\$\{task\.title\} 任务详情`\}/);
  assert.match(roadmap, /\[\["summary", "简介"\], \["agent", "Agent"\], \["related", "关联"\]\]/);
  assert.match(roadmap, /taskId=\{task\.id\}/);
  assert.match(roadmap, /currentPlan=\{selected === "current"\}/);
  assert.match(roadmap, /onOpenTests=\{target => \{ setSelectedTestTarget\(target \?\? null\); setIsTestOpen\(true\); \}\}/);
  assert.match(roadmap, /initialTarget=\{selectedTestTarget \?\? undefined\}/);
  assert.doesNotMatch(roadmap, /selectedAgentTask|选择 Plan 任务 Agent 对话|当前项目任务与 Agent/);
  assert.match(panel, /new EventSource\(`\/api\/project\/agent\?/);
  assert.match(panel, /events:\s*"1"/);
  assert.doesNotMatch(panel, /setInterval|fetch\(`\/api\/project\/agent/u);
  assert.match(panel, /const \[expandedCardId, setExpandedCardId\] = useState<string \| null>\(null\)/);
  assert.match(panel, /aria-expanded=\{expanded\} aria-controls=\{bodyId\}/);
  assert.match(panel, /expanded \? "收起内容" : "展开内容"/);
  assert.match(panel, /expandedCardRef/);
  assert.match(panel, /ResizeObserver\(measureRemainingHeight\)/, "展开卡片随 Agent 面板可用高度调整，并贴合可见区域顶部");
  assert.match(panel, /event\.target !== event\.currentTarget/, "内层卡片滚动不能误改外层对话滚动状态");
  const agentCardClassIndex = panel.indexOf('className="project-agent-agent-message"');
  const agentCardStart = panel.lastIndexOf("<AgentMessageCard", agentCardClassIndex);
  const agentCardEnd = panel.indexOf("</AgentMessageCard>", agentCardClassIndex);
  assert.ok(agentCardStart >= 0 && agentCardEnd > agentCardStart, "项目 Agent 回复卡片应包含该轮内容");
  const agentCard = panel.slice(agentCardStart, agentCardEnd);
  assert.match(agentCard, /<AgentWorkProcess id=\{workBodyId\} items=\{turn\.workItems\} expanded=\{workProcessExpanded\}/);
  const workProcessStart = panel.indexOf("function AgentWorkProcess");
  const workProcessEnd = panel.indexOf("function AgentMessageCard", workProcessStart);
  const workProcessComponent = panel.slice(workProcessStart, workProcessEnd);
  assert.match(workProcessComponent, /className="project-agent-work__toggle"[^>]*aria-expanded=\{expanded\}[^>]*aria-controls=\{id\}/);
  assert.match(workProcessComponent, /hidden=\{!expanded\}/, "每轮工作过程默认折叠，并通过独立控件展开");
  assert.match(agentCard, /turn\.finalAnswer/);
  assert.match(agentCard, /turn\.statusText/);
  assert.doesNotMatch(panel, /<details|<summary/u, "展开操作应由可访问的明确按钮控制");
  assert.match(panel, /scrollConversationToBottom\(list\)/);
  assert.match(panel, /isConversationAtBottom\(event\.currentTarget\)/);
  assert.match(panel, /else if \(stickToBottom\.current\)\s*\{\s*scrollConversationToBottom\(list\);\s*\}/);
  assert.doesNotMatch(panel, /项目专属对话|只读|project-agent-page__header/u);
  assert.doesNotMatch(panel, /<form|<textarea|<dialog|createPortal/);
  assert.match(route, /export async function GET/);
  assert.match(route, /export async function PUT/);
  assert.match(route, /params\.get\("settings"\)/);
  assert.equal((route.match(/assertLocalhostMcpRequest\(request\)/gu) || []).length, 2);
  assert.doesNotMatch(route, /export async function POST/);
  assert.match(workbench, /ProjectAgentSettingsWindow/);
  assert.match(workbench, /className="project-agent-trigger" onClick=\{\(\)=>setAgentSettingsOpen\(true\)\}/);
  assert.match(styles, /\.project-plan-task-detail-tabs/);
  assert.match(styles, /\.project-plan-task-detail-content\[role="tabpanel"\]\s*\{[^}]*flex:\s*1 1 auto[^}]*overflow:\s*hidden/s);
  assert.match(styles, /\.project-agent-card__body\s*\{[^}]*max-height:\s*7\.425em[^}]*overflow:\s*hidden/s);
  assert.match(styles, /\.project-agent-card__body\.is-expanded\s*\{[^}]*overflow-y:\s*auto[^}]*overscroll-behavior:\s*contain/s);
  assert.match(styles, /\.project-agent-message--expanded\s*\{[^}]*flex-direction:\s*column[^}]*overflow:\s*hidden/s);
  assert.match(panel, /style=\{expanded && expandedHeight \? \{ maxHeight: `\$\{expandedHeight\}px` \} : undefined\}/);
  assert.match(styles, /\.project-agent-message--expanded\s*>\s*\.project-agent-card__body-region\s*\{[^}]*flex:\s*1 1 auto/s);
  assert.match(styles, /\.project-agent-conversation:has\(\.project-agent-message--expanded\)\s*\{[^}]*overflow-y:\s*hidden/s);
  assert.match(styles, /\.project-plan-task-detail-panel\s*\{[^}]*border:\s*0[^}]*background:\s*transparent/s);
  assert.match(styles, /\.project-plan-pane__body:has\(\.project-plan-launch\)\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(styles, /\.project-plan-task-browser__list\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(styles, /\.project-plan-task-detail-panel\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(roadmap, /data-hover-window=\{\[option\.summary, option\.overview\]/, "版本简介使用统一 Hover Window");
  assert.match(hoverWindow, /const SHOW_DELAY_MS = 450/);
  assert.match(hoverWindow, /const PIN_DELAY_MS = 450/);
  assert.match(globalStyles, /\.global-hover-window\s*\{[^}]*pointer-events:\s*auto/s);
  assert.match(styles, /\.project-agent-work/);
  assert.match(styles, /\.project-agent-settings-window\s*\{[^}]*backdrop-filter:\s*blur/s);
  assert.match(styles, /\.project-agent-settings-window\s*\{[^}]*rgba\(17,23,31,\.94\)/);
  assert.match(styles, /\.project-agent-message\s*\{[^}]*width:\s*100%/s);
  assert.doesNotMatch(styles, /\.project-agent-user-message\s*\{[^}]*align-self:\s*flex-end/s);
  assert.doesNotMatch(styles, /workbench-root--project-agent-open|workbench-split--project-agent-open/u);
  assert.doesNotMatch(styles, /\.project-agent-page\s*\{/u);
});
