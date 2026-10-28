import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('Harness Runtime requires a configured role before creating a conversation', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-runtime-control-'));
  const dataRoot = path.join(root, '.Alpha_Workspace', 'harness');
  process.env.ALPHA_WORKSPACE_ROOT = root;
  process.env.ALPHA_HARNESS_PROJECT_DATA_DIR = dataRoot;
  process.env.ALPHA_HARNESS_DATA_DIR = path.join(root, 'empty-legacy');
  const { handleRequest } = await import(pathToFileURL(path.resolve('Harness ENV/src/Runtime/service.ts')).href);
  t.after(async () => {
    delete process.env.ALPHA_WORKSPACE_ROOT;
    delete process.env.ALPHA_HARNESS_PROJECT_DATA_DIR;
    delete process.env.ALPHA_HARNESS_DATA_DIR;
    await fs.rm(root, { recursive: true, force: true });
  });

  const createdResponse = await handleRequest('POST', new URL('http://127.0.0.1:9965/api/harness'), JSON.stringify({ action: 'conversation-create', title: 'MCP isolated chat' }));
  assert.equal(createdResponse.status, 400);
  assert.match((await createdResponse.json()).error, /有效的 Harness 角色/);
  await assert.rejects(fs.access(path.join(dataRoot, 'conversations')),
    error => error.code === 'ENOENT');
});

test('version release tickets are created queued with a fixed title and release workflow', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-release-ticket-'));
  const dataRoot = path.join(root, '.Alpha_Workspace', 'harness');
  process.env.ALPHA_WORKSPACE_ROOT = root;
  process.env.ALPHA_HARNESS_PROJECT_DATA_DIR = dataRoot;
  process.env.ALPHA_HARNESS_DATA_DIR = path.join(root, 'empty-legacy');
  const { handleRequest, buildTicketAgentRolePrompt, buildTicketAgentMcpOverrides, ticketAgentMcpApprovalResult } = await import(pathToFileURL(path.resolve('Harness ENV/src/Runtime/service.ts')).href);
  t.after(async () => {
    delete process.env.ALPHA_WORKSPACE_ROOT;
    delete process.env.ALPHA_HARNESS_PROJECT_DATA_DIR;
    delete process.env.ALPHA_HARNESS_DATA_DIR;
    await fs.rm(root, { recursive: true, force: true });
  });

  const created = await handleRequest('POST', new URL('http://127.0.0.1:9965/api/harness'), JSON.stringify({
    action: 'ticket-create', type: 'version_release', title: 'ignored title',
  }));
  assert.equal(created.status, 201);
  const { ticket } = await created.json();
  assert.equal(ticket.type, 'version_release');
  assert.equal(ticket.title, '更新版本');
  assert.equal(ticket.status, 'queued', 'creating a release ticket must never start it automatically');
  assert.match(ticket.requirement, /推送 GitHub main/);
  assert.match(ticket.requirement, /创建匹配的 Alpha tag/);
  assert.equal(ticket.executionPlan[0].title, '阅读工单相关文档');
  assert.equal(ticket.executionPlan.at(-1).title, '完成代码与测试认领');

  const taskPrompt = buildTicketAgentRolePrompt('role prompt', 'task');
  const releasePrompt = buildTicketAgentRolePrompt('role prompt', 'version_release', ['ticket_project_domain', 'ticket_project_source_ownership', 'ticket_project_test_ownership']);
  assert.ok(!taskPrompt.includes('version_history'));
  assert.match(releasePrompt, /不要把 GitHub 上传或 tag 操作留给外部代理/);
  assert.match(releasePrompt, /不强推/);
  assert.match(releasePrompt, /ticket_project_source_ownership, ticket_project_test_ownership/);
  assert.match(releasePrompt, /mcp__harness_ticket_agent_project__ticket_project_source_ownership/);
  assert.match(releasePrompt, /ticket_project_domain/);

  const overrides = buildTicketAgentMcpOverrides({}, {}, 'http://127.0.0.1:9765/harness-ticket-agent-mcp', 'a'.repeat(64), true);
  const projectMcp = overrides['mcp_servers.harness-ticket-agent-project'];
  assert.match(projectMcp.url, /harness-ticket-agent-release-project-mcp$/);
  assert.ok(projectMcp.enabled_tools.includes('ticket_project_source_ownership'));
  assert.ok(projectMcp.enabled_tools.includes('ticket_project_test_ownership'));
  assert.ok(projectMcp.enabled_tools.includes('ticket_project_domain'));
  assert.ok(projectMcp.enabled_tools.includes('ticket_project_version_history'));
  assert.equal('tools' in projectMcp, false, 'per-tool configuration is unnecessary when the project server defaults to approval');
  const request = { method: 'mcpServer/elicitation/request', params: {
    serverName: 'harness-ticket-agent-project',
    message: 'Allow the harness-ticket-agent-project MCP server to run tool "ticket_project_version_history"?',
    _meta: { codex_approval_kind: 'mcp_tool_call' },
  } };
  assert.equal(ticketAgentMcpApprovalResult(request, 'task'), null, 'ordinary ticket turns cannot auto-approve release tools');
  assert.equal(ticketAgentMcpApprovalResult(request, 'version_release').tool, 'ticket_project_version_history');
  for (const tool of ['ticket_project_source_ownership', 'ticket_project_test_ownership']) {
    const ownershipRequest = { method: 'mcpServer/elicitation/request', params: {
      serverName: 'harness-ticket-agent-project',
      message: `Allow the harness-ticket-agent-project MCP server to run tool "${tool}"?`,
      _meta: { codex_approval_kind: 'mcp_tool_call' },
    } };
    assert.equal(ticketAgentMcpApprovalResult(ownershipRequest, 'task').tool, tool);
    assert.equal(ticketAgentMcpApprovalResult(ownershipRequest, 'version_release').tool, tool);
  }
});

test('local model stream idle timeout cancels a stalled response', async () => {
  const { readLocalModelChatResponse } = await import(pathToFileURL(path.resolve('Harness ENV/src/Runtime/service.ts')).href);
  let streamController;
  let timedOut = false;
  const response = new Response(new ReadableStream({ start(controller) { streamController = controller; } }), {
    headers: { 'content-type': 'text/event-stream' },
  });
  await assert.rejects(readLocalModelChatResponse(response, () => {}, () => {}, error => {
    timedOut = true;
    streamController.error(error);
  }, 20), /响应流空闲超时/);
  assert.equal(timedOut, true);
});
