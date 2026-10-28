import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { HarnessTicketsPanel } from '../../../src/Layout/components/HarnessTicketsPanel.tsx';
import { WorkspaceLayoutProvider } from '../../../src/Layout/workspace/WorkspaceLayout.tsx';

const date = '2026-10-28T00:00:00.000Z';
const makeTicket = (id, status, serialNumber = 1) => ({ id, serialNumber, status, title: id, requirement: '需求', conversationId: null, createdAt: date, updatedAt: date });
async function mount(t, initialTickets, initialTicketId = '', initialTranscript = { messages: [] }) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const saved = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  let tickets = initialTickets;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ input: String(input), method: init?.method || 'GET' });
    const url = new URL(String(input), 'http://localhost/');
    return Response.json(url.searchParams.get('action') === 'tickets'
      ? { tickets } : { ticket: tickets.find(ticket => ticket.id === url.searchParams.get('id')), transcript: initialTranscript });
  };
  const root = createRoot(dom.window.document.getElementById('root'));
  const render = async (id) => act(async () => {
    root.render(React.createElement(WorkspaceLayoutProvider, null,
      React.createElement(HarnessTicketsPanel, { projectName: 'test-project', initialTicketId: id, onClose() {} }),
    ));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, { window: saved.window, document: saved.document, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act });
  });
  await render(initialTicketId);
  const doc = dom.window.document;
  return { dom, doc, calls, render, setTickets(value) { tickets = value; },
    rows: () => [...doc.querySelectorAll('[role="tabpanel"] > button strong')].map(item => item.textContent),
    tabs: () => [...doc.querySelectorAll('[role="tab"]')],
    click: async (element) => act(async () => { element.click(); await new Promise(resolve => setTimeout(resolve, 0)); }),
  };
}

test('工单状态页签显示非零计数，列表卡片不重复状态且详情内容无外围卡片并统一布局', async t => {
  const tickets = [
    { ...makeTicket('queued-ticket', 'queued', 1), acceptanceCriteria: ['可读工单验收标准'], executionPlan: [{ id: 'step-1', title: '阅读需求', status: 'pending', detail: '阅读相关资料' }] },
    makeTicket('active-ticket', 'active', 2), makeTicket('review-ticket', 'review', 3), makeTicket('approved-ticket', 'approved', 4),
  ];
  const transcript = {
    messages: [{ role: 'assistant', content: '执行完成。', turnId: 'turn-1' }],
    activity: [
      { id: 'turn-start', turnId: 'turn-1', event: '本轮开始', createdAt: date, details: { startedAt: date } },
      { id: 'turn-done', turnId: 'turn-1', event: '本轮完成', createdAt: '2026-10-28T00:00:03.000Z', details: { completedAt: '2026-10-28T00:00:03.000Z', usage: { totalTokens: 7, inputTokens: 4, outputTokens: 3 } } },
    ],
  };
  const ui = await mount(t, tickets, '', transcript);
  assert.deepEqual(ui.tabs().map(tab => tab.textContent), ['未开始1', '执行中1', '待审核1', '已通过1']);
  assert.deepEqual([...ui.doc.querySelectorAll('.harness-tickets__content-section > header strong')].map(item => item.textContent), ['工单需求', '验收标准', '执行计划']);
  assert.equal(ui.doc.querySelectorAll('.harness-tickets__section-title').length, 3, '三个区域共用标题样式');
  assert.equal(ui.doc.querySelectorAll('.harness-tickets__section-body').length, 3, '三个区域共用正文样式');
  assert.ok(ui.doc.querySelector('.harness-tickets__content-section--divider-after + .harness-tickets__content-section'), '需求与验收标准之间显示独立分隔线');
  const layoutCss = readFileSync(new URL('../../../src/Layout/layout.css', import.meta.url), 'utf8');
  const globalsCss = readFileSync(new URL('../../../src/Layout/framework/globals.css', import.meta.url), 'utf8');
  const ticketCss = layoutCss.slice(layoutCss.indexOf('.harness-tickets {'), layoutCss.indexOf('.harness-window__settings-grid'));
  assert.match(globalsCss, /--font-title:\s*20px;[\s\S]*--font-subtitle:\s*16px;[\s\S]*--font-body:\s*14px;[\s\S]*--font-caption:\s*12px;/, '工作台保留固定四档字号');
  assert.doesNotMatch(ticketCss, /font-size:\s*\d+(?:\.\d+)?px\b/, '工单样式只使用全局字号 token');
  assert.equal(ui.doc.querySelectorAll('.harness-tickets__structured, .harness-tickets__requirement').length, 0, '需求、验收和计划没有外围卡片容器');
  assert.ok(ui.doc.querySelector('.harness-tickets__plan-step'), '保留计划步骤的折叠卡片');
  const assistantCard = ui.doc.querySelector('.harness-window__message--assistant');
  const messageContent = assistantCard.querySelector('.harness-window__message-content');
  const metadata = messageContent.querySelector('.harness-window__turn-metadata');
  assert.ok(assistantCard, '执行者消息使用可折叠聊天卡片');
  assert.equal(metadata.parentElement, messageContent, '用时、完成时间和 Token 放在消息卡片内部');
  assert.equal(messageContent.lastElementChild, metadata, '运行信息排在消息正文之后、卡片内容末尾');
  assert.match(metadata.textContent, /用时 3秒/);
  assert.match(metadata.textContent, /Token 7（输入 4 · 输出 3）/);
  assert.equal(ui.doc.querySelectorAll('.harness-tickets__column--conversation > .harness-window__turn-metadata').length, 0, '运行信息不再显示在卡片外');
  const sidebar = ui.doc.querySelector('aside.harness-tickets__list');
  const detail = ui.doc.querySelector('main.harness-tickets__detail');
  assert.equal(sidebar.parentElement, ui.doc.querySelector('.harness-tickets__layout'));
  assert.equal(detail.parentElement, sidebar.parentElement);
  for (const [index, ticket] of tickets.entries()) {
    await ui.click(ui.tabs()[index]);
    assert.deepEqual(ui.rows(), [`#${String(ticket.serialNumber).padStart(6, '0')} · ${ticket.id}`]);
    assert.equal(ui.doc.querySelector('[role="tabpanel"] > button small'), null, '目录卡片不重复显示工单状态');
    assert.equal(ui.tabs()[index].getAttribute('aria-selected'), 'true');
    await ui.click(ui.doc.querySelector('[role="tabpanel"] > button'));
    assert.equal(ui.doc.querySelector('.harness-tickets__detail > header strong').textContent, `#${String(ticket.serialNumber).padStart(6, '0')} · ${ticket.id}`);
    assert.ok(ui.doc.querySelector('[role="tabpanel"] button[aria-current="true"]'));
  }
  await ui.click(ui.tabs()[0]);
  assert.equal(ui.doc.querySelector('.harness-tickets__detail > header strong').textContent, '#000004 · approved-ticket');
  assert.ok(ui.calls.every(call => call.method === 'GET'));
  assert.deepEqual(tickets.map(ticket => ticket.status), ['queued', 'active', 'review', 'approved']);
  assert.equal(ui.doc.querySelector('.harness-tickets__list'), sidebar);
  assert.deepEqual([...ui.doc.querySelectorAll('.harness-tickets [role="separator"]')].map(item => item.getAttribute('aria-label')), [
    '调整工单目录与工单详情区域',
    '调整需求与验收标准与执行计划区域',
    '调整执行计划与工单对话区域',
  ]);
});

test('空状态下数量隐藏，键盘切换和刷新保留筛选', async t => {
  const ui = await mount(t, [makeTicket('queued-ticket', 'queued')]);
  await ui.click(ui.tabs()[1]);
  assert.equal(ui.tabs()[0].textContent, '未开始1');
  assert.equal(ui.tabs()[1].textContent, '执行中');
  assert.equal(ui.tabs()[2].textContent, '待审核');
  assert.equal(ui.tabs()[3].textContent, '已通过');
  assert.match(ui.doc.querySelector('[role="tabpanel"]').textContent, /暂无执行中工单/);
  await ui.click(ui.doc.querySelector('.harness-tickets__list > header button'));
  assert.equal(ui.tabs()[1].getAttribute('aria-selected'), 'true');
  await act(() => ui.tabs()[1].dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  assert.equal(ui.tabs()[2].getAttribute('aria-selected'), 'true');
  assert.equal(ui.doc.activeElement, ui.tabs()[2]);
  ui.setTickets([]);
  await ui.click(ui.doc.querySelector('.harness-tickets__list > header button'));
  assert.match(ui.doc.querySelector('[role="tabpanel"]').textContent, /尚无工单/);
});

test('外部定位与生命周期刷新揭示对应状态工单，不调用生命周期写接口', async t => {
  const activeId = '11111111-1111-4111-8111-111111111111';
  const approvedId = '22222222-2222-4222-8222-222222222222';
  const active = makeTicket(activeId, 'active', 2);
  const ui = await mount(t, [makeTicket('queued-ticket', 'queued', 1), active, makeTicket(approvedId, 'approved', 3)], activeId);
  assert.deepEqual(ui.rows(), [`#000002 · ${activeId}`]);
  assert.equal(ui.tabs()[1].getAttribute('aria-selected'), 'true');
  ui.setTickets([makeTicket('queued-ticket', 'queued', 1), { ...active, status: 'approved' }, makeTicket(approvedId, 'approved', 3)]);
  await act(async () => {
    ui.dom.window.dispatchEvent(new ui.dom.window.CustomEvent('alpha-workspace:project-changed', {
      detail: { project: 'test-project', paths: [`.Alpha_Workspace/harness/tickets/${activeId}.json`] },
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  assert.equal(ui.tabs()[3].getAttribute('aria-selected'), 'true');
  assert.deepEqual(ui.rows(), ['#000002 · ' + activeId, '#000003 · ' + approvedId]);
  await ui.render(approvedId);
  assert.equal(ui.doc.querySelector('.harness-tickets__detail > header strong').textContent, '#000003 · ' + approvedId);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});
