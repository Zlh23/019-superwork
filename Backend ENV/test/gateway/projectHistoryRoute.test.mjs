import test from "node:test";
import assert from "node:assert/strict";
import { createBackendServer } from "../../src/Gateway/server.ts";

async function server(t) {
  const app = createBackendServer();
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  return `http://127.0.0.1:${app.address().port}`;
}

const MAIN_PROJECT = "010-my-alpha-workspace";
const UNSUPPORTED_ALPHA_TAG = "alpha-1.5.000";

test("GET /api/project/tags returns tags for main project", async (t) => {
  const origin = await server(t);
  const resp = await fetch(`${origin}/api/project/tags?name=${MAIN_PROJECT}`);
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.ok(Array.isArray(body.tags), "tags should be array");
  assert.equal(body.tags.includes(UNSUPPORTED_ALPHA_TAG), false);
});

test("GET /api/project/tags rejects invalid project name", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/tags?name=..`)).status, 400);
});

test("GET /api/project/tags returns 404 for unknown project", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/tags?name=missing`)).status, 404);
});

test("GET /api/project/compare rejects a tag with an unsupported Alpha schema", async (t) => {
  const origin = await server(t);
  const resp = await fetch(`${origin}/api/project/compare?name=${MAIN_PROJECT}&tag=${UNSUPPORTED_ALPHA_TAG}`);
  assert.equal(resp.status, 422);
  const body = await resp.json();
  assert.match(body.error, /旧版文档结构|当前版本不支持/);
});

test("GET /api/project/compare rejects invalid tag name", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/compare?name=${MAIN_PROJECT}&tag=refs/tags/alpha`)).status, 400);
});

test("GET /api/project/compare returns 404 for unknown tag", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/compare?name=${MAIN_PROJECT}&tag=beta-9.9.999`)).status, 404);
});

test("GET /api/project/compare requires tag parameter", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/compare?name=${MAIN_PROJECT}`)).status, 400);
});
