import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GET } from "../../../Backend/src/http/routes/project/events/route.ts";

test("project event stream sends an initial snapshot and broadcasts roadmap changes", async t => {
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
  const decoder = new TextDecoder();
  const firstEvent = decoder.decode((await reader.read()).value);
  assert.match(firstEvent, /event: ready/u);
  const initialSnapshot = decoder.decode((await reader.read()).value);
  assert.match(initialSnapshot, /event: snapshot/u);
  assert.match(initialSnapshot, /"areas":\["workspace","roadmap","tests"\]/u);

  await writeFile(path.join(root, "fixture/.Superwork/roadmap.json"), JSON.stringify({ schemaVersion: 1 }));
  let change = "";
  for (let attempt = 0; attempt < 5 && !change.includes("event: change"); attempt += 1) {
    change += decoder.decode((await reader.read()).value);
  }
  assert.match(change, /event: change/u);
  assert.match(change, /"areas":\["workspace","roadmap","tests"\]/u);
});
