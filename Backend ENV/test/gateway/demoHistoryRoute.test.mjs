import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBackendServer } from "../../src/Gateway/server.ts";

async function server(t) {
  const app = createBackendServer();
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  return `http://127.0.0.1:${app.address().port}`;
}

const project = "010-my-alpha-workspace";
const tag = "26-10-18-21-24";
const demoRepository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.Demo/Diagram Demo Environment");

test("Demo version endpoint reads tags from its independent submodule", async (t) => {
  const origin = await server(t);
  const response = await fetch(`${origin}/api/demo/tags?name=${project}`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(Array.isArray(body.tags));
  assert.ok(body.tags.includes(tag));
  assert.ok(!body.tags.includes("v0.1.0"));
  assert.deepEqual(body.tags, [...body.tags].sort((left, right) => right.localeCompare(left)));
});

test("Demo version endpoint compares the selected tag with the current submodule version", async (t) => {
  const origin = await server(t);
  const before = execFileSync("git", ["-C", demoRepository, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const response = await fetch(`${origin}/api/demo/compare?${new URLSearchParams({ name: project, tag })}`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.tag, tag);
  assert.ok(Array.isArray(body.files));
  assert.equal(execFileSync("git", ["-C", demoRepository, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), before);
});

test("Demo version comparison requires a version label", async (t) => {
  const origin = await server(t);
  const response = await fetch(`${origin}/api/demo/compare?name=${project}`);
  assert.equal(response.status, 400);
});

test("Demo version comparison rejects unknown tags", async (t) => {
  const origin = await server(t);
  const response = await fetch(`${origin}/api/demo/compare?${new URLSearchParams({ name: project, tag: "missing-version" })}`);
  assert.equal(response.status, 400);
});

test("Demo version comparison rejects legacy tags", async (t) => {
  const origin = await server(t);
  const response = await fetch(`${origin}/api/demo/compare?${new URLSearchParams({ name: project, tag: "v0.1.0" })}`);
  assert.equal(response.status, 400);
});
