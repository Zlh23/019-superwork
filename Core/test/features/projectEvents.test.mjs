import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GET } from "../../app/api/project/events/route.ts";

test("project event stream announces readiness without emitting a reload snapshot", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-events-"));
  const previousRoot = process.env.SUPERWORK_PROJECTS_ROOT;
  process.env.SUPERWORK_PROJECTS_ROOT = root;
  await mkdir(path.join(root, "fixture/.Superwork/environments"), { recursive: true });
  await mkdir(path.join(root, "fixture/.Superwork/domains"), { recursive: true });
  await mkdir(path.join(root, "fixture/App/src"), { recursive: true });
  await writeFile(path.join(root, "fixture/.Superwork/environments/app.json"), JSON.stringify({ name: "App" }));
  t.after(async () => {
    if (previousRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
    else process.env.SUPERWORK_PROJECTS_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  });

  const response = await GET(new Request("http://localhost/api/project/events?name=fixture"));
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  t.after(() => reader.cancel());
  const { value } = await reader.read();
  const firstEvent = new TextDecoder().decode(value);
  assert.match(firstEvent, /event: ready/u);
  assert.doesNotMatch(firstEvent, /event: snapshot/u);
});
