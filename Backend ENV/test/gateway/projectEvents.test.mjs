import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { serveProjectEvents } from '../../src/Gateway/projectEvents.ts';
import { activeProjectEventWatchCount } from '../../src/Gateway/projectEvents.ts';
import { PROJECTS_ROOT } from '../../src/Workspace/catalogRoot.ts';

async function nextEvent(reader, buffer = '') {
  let content = buffer;
  while (true) {
    const { value, done } = await reader.read();
    assert.equal(done, false, 'event stream closed unexpectedly');
    content += new TextDecoder().decode(value);
    const boundary = content.indexOf('\n\n');
    if (boundary < 0) continue;
    const packet = content.slice(0, boundary);
    const remaining = content.slice(boundary + 2);
    const type = packet.match(/^event: (.+)$/m)?.[1];
    const data = packet.match(/^data: (.+)$/m)?.[1];
    if (type && data) return { event: { type, ...JSON.parse(data) }, remaining };
    content = remaining;
  }
}

test('project event stream sends an initial snapshot and debounced project changes', async t => {
  const abort = new AbortController();
  t.after(() => abort.abort());
  const response = serveProjectEvents(new Request('http://127.0.0.1/api/project/events?name=010-my-alpha-workspace', { signal: abort.signal }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const reader = response.body.getReader();
  const first = await nextEvent(reader);
  assert.equal(first.event.type, 'snapshot');
  assert.equal(first.event.project, '010-my-alpha-workspace');

  const probe = path.join(PROJECTS_ROOT, '010-my-alpha-workspace', '.Alpha_Workspace', `.live-sync-probe-${randomUUID()}.tmp`);
  t.after(() => fs.rmSync(probe, { force: true }));
  fs.writeFileSync(probe, 'change');
  const changed = await Promise.race([
    nextEvent(reader, first.remaining),
    new Promise((_, reject) => setTimeout(() => reject(new Error('timed out waiting for project change')), 3000)),
  ]);
  assert.equal(changed.event.type, 'project-changed');
  assert.ok(changed.event.paths.some(item => item.startsWith('.Alpha_Workspace/')));
  assert.ok(changed.event.revision > first.event.revision);
  abort.abort();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(activeProjectEventWatchCount(), 0);
});

test('project event stream rejects invalid projects', async t => {
  const response = serveProjectEvents(new Request('http://127.0.0.1/api/project/events?name=..'));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: '项目名称无效' });
});
