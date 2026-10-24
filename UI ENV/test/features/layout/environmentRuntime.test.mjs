import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { EnvironmentIntro } from '../../../src/Documents/components/OverviewSectionsView.tsx';
import { FloatingPagePreview } from '../../../src/Layout/components/FloatingPagePreview.tsx';
import { WarningFloat } from '../../../src/Layout/components/WarningFloat.tsx';
import { environmentStartupInfo } from '../../../src/shared/environmentRuntime.ts';

function installDom(t, url = 'http://localhost/') {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url });
  const saved = {
    window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement,
    CustomEvent: globalThis.CustomEvent, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, {
      window: saved.window, document: saved.document, HTMLElement: saved.HTMLElement,
      CustomEvent: saved.CustomEvent, fetch: saved.fetch, IS_REACT_ACT_ENVIRONMENT: saved.act,
    });
  });
  return { dom, root, flush };
}

const overview = { description: '用途', dependencies: '依赖', communication: '通信', startup: '## 开发\n启动说明' };
const environmentProps = (environmentName, activeTab, onOpenFloatingPreview = () => {}) => ({
  overview,
  environmentName,
  activeTab,
  onActiveTabChange: () => {},
  floatingPreviewCount: 0,
  onOpenFloatingPreview,
  execution: { devStart: { script: 'npm run dev', scriptHash: 'a'.repeat(64) } },
});

function pointer(dom, type, x, y, pointerId = 1) {
  const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
}

test('启动信息仅包含已配置的工作台服务', () => {
  assert.deepEqual(environmentStartupInfo['Backend ENV'], { port: 9765, directory: 'Backend ENV', command: 'npm run dev', managedByWorkbench: true });
  assert.deepEqual(Object.keys(environmentStartupInfo).sort(), ['Backend ENV', 'UI ENV']);
  assert.equal(environmentStartupInfo['UI ENV'].managedByWorkbench, false);
});

test('启动信息记录端口、目录、命令和进程归属', () => {
  for (const [environmentName, info] of Object.entries(environmentStartupInfo)) {
    assert.ok(Number.isInteger(info.port) && info.port > 0, environmentName);
    assert.ok(info.directory.length > 0, environmentName);
    assert.ok(info.command.length > 0, environmentName);
    assert.equal(typeof info.managedByWorkbench, 'boolean', environmentName);
  }
});

test('Environment 运行状态每两秒刷新并更新开发页签状态灯', async t => {
  const { dom, root, flush } = installDom(t);
  let intervalMs = 0;
  let intervalCallback;
  let reads = 0;
  let status = 'stopped';
  dom.window.setInterval = (callback, ms) => { intervalCallback = callback; intervalMs = ms; return 1; };
  dom.window.clearInterval = () => {};
  globalThis.fetch = async () => { reads += 1; return Response.json({ status, managed: false, canStart: false, canStop: false }); };
  await act(async () => { root.render(React.createElement(EnvironmentIntro, environmentProps('Backend ENV', 3))); await flush(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  assert.equal(intervalMs, 2000);
  assert.equal(reads, 1);
  assert.equal(dom.window.document.querySelector('[role="status"]').textContent, '未启动');
  status = 'running';
  await act(async () => { intervalCallback(); await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.equal(reads, 2);
  assert.equal(dom.window.document.querySelector('[role="status"]').textContent, '运行中');
});

test('外部启动的服务保持可见但不能由工作台关闭', async t => {
  const { dom, root, flush } = installDom(t);
  globalThis.fetch = async () => Response.json({ status: 'running', managed: false, canStart: false, canStop: false });
  await act(async () => { root.render(React.createElement(EnvironmentIntro, environmentProps('Backend ENV', 3))); await flush(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  assert.equal(dom.window.document.querySelector('[role="status"]').textContent, '运行中');
  const start = [...dom.window.document.querySelectorAll('.environment-startup__execution-row button')].find(button => button.textContent === '启动开发');
  assert.ok(start);
  assert.equal(start.disabled, true);
  assert.ok(dom.window.document.querySelector('.environment-startup__reason').textContent.includes('不是由当前工作台启动'));
});

test('浮动预览窗口支持重复打开、拖动、调整大小、最小化、恢复和关闭', async t => {
  const { dom, root, flush } = installDom(t);
  const closed = [], minimized = [], activated = [];
  const windows = [
    { id: 1, environmentName: 'UI ENV', previewUrl: 'http://127.0.0.1:9664/', minimized: false },
    { id: 2, environmentName: 'Backend ENV', previewUrl: 'http://127.0.0.1:9765/', minimized: true },
  ];
  await act(async () => { root.render(React.createElement(FloatingPagePreview, { windows, onClose: id => closed.push(id), onMinimize: id => minimized.push(id), onActivate: id => activated.push(id) })); await flush(); });
  const panels = dom.window.document.querySelectorAll('.environment-floating-page');
  assert.equal(panels.length, 2);
  assert.equal(panels[1].getAttribute('aria-hidden'), 'true');
  const panel = panels[0];
  panel.getBoundingClientRect = () => ({ left: 100, top: 100, width: 400, height: 300, right: 500, bottom: 400, x: 100, y: 100, toJSON() {} });
  panel.setPointerCapture = () => {};
  const header = panel.querySelector('.environment-floating-page__header');
  header.setPointerCapture = () => {};
  await act(async () => { header.dispatchEvent(pointer(dom, 'pointerdown', 100, 100)); });
  await act(async () => { header.dispatchEvent(pointer(dom, 'pointermove', 140, 130)); await flush(); });
  assert.equal(panel.style.left, '140px');
  assert.equal(panel.style.top, '130px');
  const resize = panel.querySelector('[aria-label="调整浮动页面大小"]');
  resize.setPointerCapture = () => {};
  await act(async () => { resize.dispatchEvent(pointer(dom, 'pointerdown', 400, 300)); });
  await act(async () => { resize.dispatchEvent(pointer(dom, 'pointermove', 460, 340)); await flush(); });
  assert.equal(panel.style.width, '460px');
  assert.equal(panel.style.height, '340px');
  await act(async () => { panel.querySelector('[aria-label="最小化浮动页面"]').click(); panel.querySelector('[aria-label="关闭浮动页面"]').click(); });
  assert.deepEqual(minimized, [1]);
  assert.deepEqual(closed, [1]);
  assert.ok(activated.includes(1));
});

test('预览目标向 iframe 提供 Environment 名称和地址', async t => {
  const { dom, root, flush } = installDom(t);
  const target = { environmentName: 'Backend ENV', previewUrl: 'http://127.0.0.1:9765/' };
  await act(async () => { root.render(React.createElement(FloatingPagePreview, { windows: [{ ...target, id: 1, minimized: false }], onClose: () => {}, onMinimize: () => {}, onActivate: () => {} })); await flush(); });
  assert.equal(dom.window.document.querySelector('iframe').getAttribute('src'), target.previewUrl);
  assert.equal(dom.window.document.querySelector('aside.environment-floating-page').getAttribute('aria-label'), `${target.environmentName} 浮动页面`);
});

test('浮动预览窗口保留自身标识与最小化状态', async t => {
  const { dom, root, flush } = installDom(t);
  const preview = { id: 27, environmentName: 'Backend ENV', previewUrl: 'http://127.0.0.1:9765/', minimized: true };
  await act(async () => { root.render(React.createElement(FloatingPagePreview, { windows: [preview], onClose: () => {}, onMinimize: () => {}, onActivate: () => {} })); await flush(); });
  const panel = dom.window.document.querySelector('aside.environment-floating-page');
  assert.ok(panel);
  assert.equal(panel.getAttribute('aria-hidden'), 'true');
  assert.equal(panel.style.visibility, 'hidden');
  assert.equal(panel.querySelector('iframe').getAttribute('title'), 'Backend ENV 页面');
});

test('工作台预览列表同时保留窗口与其最小化状态', async t => {
  const { dom, root, flush } = installDom(t);
  const windows = [
    { id: 1, environmentName: 'UI ENV', previewUrl: 'http://127.0.0.1:9664/', minimized: false },
    { id: 2, environmentName: 'Backend ENV', previewUrl: 'http://127.0.0.1:9765/', minimized: true },
  ];
  await act(async () => { root.render(React.createElement(FloatingPagePreview, { windows, onClose: () => {}, onMinimize: () => {}, onActivate: () => {} })); await flush(); });
  const panels = [...dom.window.document.querySelectorAll('aside.environment-floating-page')];
  assert.equal(panels.length, 2);
  assert.equal(panels[0].getAttribute('aria-hidden'), 'false');
  assert.equal(panels[1].getAttribute('aria-hidden'), 'true');
  assert.equal(panels[0].style.visibility, 'visible');
  assert.equal(panels[1].style.visibility, 'hidden');
});

test('最小化预览共用可拖动工具栏并恢复所选窗口', async t => {
  const { dom, root } = installDom(t);
  const restored = [];
  await act(() => root.render(React.createElement(WarningFloat, { warnings: [], minimizedPreviews: [{ id: 4, environmentName: 'Backend ENV', label: 'Backend ENV' }], onRestore: id => restored.push(id) })));
  const toolbar = dom.window.document.querySelector('[aria-label="警告和最小化预览工具栏"]');
  const head = toolbar.querySelector('.warning-float-head');
  toolbar.getBoundingClientRect = () => ({ left: 10, top: 10, width: 220, height: 44, right: 230, bottom: 54, x: 10, y: 10, toJSON() {} });
  head.setPointerCapture = () => {};
  await act(async () => { head.dispatchEvent(pointer(dom, 'pointerdown', 10, 10)); });
  await act(async () => { head.dispatchEvent(pointer(dom, 'pointermove', 35, 50)); });
  assert.equal(toolbar.style.left, '35px');
  assert.equal(toolbar.style.top, '50px');
  await act(() => toolbar.querySelector('.warning-float-preview').click());
  assert.deepEqual(restored, [4]);
});
