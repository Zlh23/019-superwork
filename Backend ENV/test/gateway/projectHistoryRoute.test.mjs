import test from "node:test";
import assert from "node:assert/strict";
import { createBackendServer } from "../../src/Gateway/server.ts";

async function server(t) {
  const app = createBackendServer();
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  return `http://127.0.0.1:${app.address().port}`;
}

const MAIN_PROJECT = "010-my-ai-workspace";
const ALPHA_TAG = "alpha-1.1.060";

test("GET /api/project/tags returns tags for main project", async (t) => {
  const origin = await server(t);
  const resp = await fetch(`${origin}/api/project/tags?name=${MAIN_PROJECT}`);
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.ok(Array.isArray(body.tags), "tags should be array");
  assert.ok(body.tags.includes(ALPHA_TAG), ALPHA_TAG + " tag should be present");
});

test("GET /api/project/tags rejects invalid project name", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/tags?name=..`)).status, 400);
});

test("GET /api/project/tags returns 404 for unknown project", async (t) => {
  const origin = await server(t);
  assert.equal((await fetch(`${origin}/api/project/tags?name=missing`)).status, 404);
});

test("GET /api/project/compare returns snapshot for alpha tag", async (t) => {
  const origin = await server(t);
  const resp = await fetch(`${origin}/api/project/compare?name=${MAIN_PROJECT}&tag=${ALPHA_TAG}`);
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.equal(body.tag, ALPHA_TAG);
  assert.ok(typeof body.name === "string");
  assert.equal(body.version, "Alpha 1.1");
  assert.equal(body.projectVersionLabel, "Alpha 1.1");
  assert.ok(body.sourceOwnership && typeof body.sourceOwnership === "object");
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
