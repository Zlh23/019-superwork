import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createBackendServer } from "../../src/Gateway/server.ts";
import { PROJECTS_ROOT } from "../../src/Workspace/catalogRoot.ts";

const ASPECT = "Backend ENV.Workspace.TestFeature";
const TAG = "alpha-1.0.000";

async function server(t) {
  const app = createBackendServer();
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => app.close(resolve)));
  return `http://127.0.0.1:${app.address().port}`;
}

function createTestProject(name, ownership, includeAspect = true) {
  const dir = path.join(PROJECTS_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, ".Alpha_Workspace"), { recursive: true });

  const aspects = includeAspect
    ? [{
        aspect: "TestFeature",
        featureGroups: [{
          title: "Test",
          features: [{ summary: "test feature", descriptionMarkdown: "" }],
        }],
      }]
    : [];

  const project = {
    schemaVersion: 6,
    name,
    versionLabel: "test",
    summaryMarkdown: "Test project",
    sourceOwnership: ownership || {},
    environments: [{
      name: "Backend ENV",
      overview: { description: "", dependencies: "", communication: "", startup: "" },
      domains: [{
        name: "Workspace",
        introMarkdown: "",
        aspects,
      }],
    }],
  };

  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));
  return { dir, project };
}

function setupGit(dir, files) {
  for (const [filePath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, filePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  execSync("git init --initial-branch=main", { cwd: dir });
  execSync('git config user.email "test@test.com"', { cwd: dir });
  execSync('git config user.name "Test"', { cwd: dir });
  execSync("git add .", { cwd: dir });
  execSync('git commit -m "initial"', { cwd: dir });
  execSync(`git tag ${TAG}`, { cwd: dir });
}

function uniqueName(prefix) {
  return `${prefix}-${process.pid}-${Date.now()}`;
}

// --- GET /api/project/source-diff ---

test("GET /api/project/source-diff returns aspect file diffs for a tagged project", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-diff-ok");
  const { dir } = createTestProject(name, { "src/feature.ts": [ASPECT] });
  setupGit(dir, { "src/feature.ts": "function hello() { return 'original'; }\n" });
  fs.writeFileSync(path.join(dir, "src", "feature.ts"), "function hello() { return 'modified'; }\n");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const resp = await fetch(
    `${origin}/api/project/source-diff?name=${encodeURIComponent(name)}&tag=${TAG}&aspect=${encodeURIComponent(ASPECT)}`,
  );
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.equal(body.tag, TAG);
  assert.equal(body.aspect, ASPECT);
  assert.equal(body.aspectStatus, "modified");
  assert.ok(Array.isArray(body.files));
  assert.equal(body.files.length, 1);
  assert.equal(body.files[0].path, "src/feature.ts");
  assert.equal(body.files[0].status, "modified");
  assert.ok(typeof body.files[0].patch === "string" && body.files[0].patch.length > 0);
  assert.ok(typeof body.files[0].addedLines === "number");
  assert.ok(typeof body.files[0].removedLines === "number");
  assert.ok(body.addedLines > 0 || body.removedLines > 0);
});

test("GET /api/project/source-diff requires tag and aspect", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-diff-missing-params");
  const { dir } = createTestProject(name, { "src/feature.ts": [ASPECT] });
  setupGit(dir, { "src/feature.ts": "ok\n" });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=${encodeURIComponent(name)}&aspect=${encodeURIComponent(ASPECT)}`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=${encodeURIComponent(name)}&tag=${TAG}`)).status,
    400,
  );
});

test("GET /api/project/source-diff rejects invalid project name, tag, or aspect", async (t) => {
  const origin = await server(t);
  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=..&tag=${TAG}&aspect=${encodeURIComponent(ASPECT)}`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=010-my-alpha-workspace&tag=refs/tags/alpha-1.0.000&aspect=${encodeURIComponent(ASPECT)}`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=010-my-alpha-workspace&tag=${TAG}&aspect=`)).status,
    400,
  );
});

test("GET /api/project/source-diff returns 404 for unknown project or tag", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-diff-404");
  const { dir } = createTestProject(name, { "src/feature.ts": [ASPECT] });
  setupGit(dir, { "src/feature.ts": "ok\n" });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=missing-http-source-diff&tag=${TAG}&aspect=${encodeURIComponent(ASPECT)}`)).status,
    404,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source-diff?name=${encodeURIComponent(name)}&tag=beta-9.9.999&aspect=${encodeURIComponent(ASPECT)}`)).status,
    404,
  );
});

test("GET /api/project/source-diff returns 422 for unsupported historical schema", async (t) => {
  const origin = await server(t);
  const resp = await fetch(
    `${origin}/api/project/source-diff?name=010-my-alpha-workspace&tag=alpha-1.5.000&aspect=${encodeURIComponent("Backend ENV.Workspace.Project Discovery")}`,
  );
  assert.equal(resp.status, 422);
  const body = await resp.json();
  assert.ok(typeof body.error === "string");
});

// --- GET /api/project/source ---

test("GET /api/project/source returns claimed UTF-8 source content", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-ok");
  const content = "export function claimed() { return 1; }\n";
  const { dir } = createTestProject(name, { "src/claimed.ts": [ASPECT] });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "claimed.ts"), content);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const resp = await fetch(
    `${origin}/api/project/source?name=${encodeURIComponent(name)}&aspect=${encodeURIComponent(ASPECT)}&path=${encodeURIComponent("src/claimed.ts")}`,
  );
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.deepEqual(body, { path: "src/claimed.ts", content });
});

test("GET /api/project/source returns only an authorized test case body and its proof lines", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-test-source-ok");
  const testPath = "Backend ENV/test/reader.behavior.test.mjs";
  const testName = "uses an example input and asserts the expected output";
  const testBody = [
    `test('${testName}', async () => {`,
    "  const input = { name: 'Ada' };",
    "  const output = await greet(input);",
    "  assert.equal(output, 'Hello Ada');",
    "});",
  ].join("\n");
  const { dir, project } = createTestProject(name, {});
  fs.mkdirSync(path.dirname(path.join(dir, testPath)), { recursive: true });
  fs.writeFileSync(path.join(dir, testPath), `${testBody}\n`);
  project.testOwnership = {
    [testPath]: {
      sha256: createHash("sha256").update(`${testBody}\n`).digest("hex"),
      claims: [{
        owner: { kind: "feature", aspect: ASPECT, groupTitle: "Test", featureSummary: "test feature" },
        tests: [{ name: testName, ranges: [[1, 1]] }],
      }],
    },
  };
  fs.writeFileSync(path.join(dir, ".Alpha_Workspace", "project.json"), JSON.stringify(project));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const params = new URLSearchParams({
    name,
    aspect: ASPECT,
    path: testPath,
    testName,
    testLine: "1",
  });
  const response = await fetch(`${origin}/api/project/source?${params}`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    path: testPath,
    content: testBody,
    ranges: [[1, 5]],
  });

  const unclaimed = new URLSearchParams({ ...Object.fromEntries(params), aspect: "Backend ENV.Workspace.Other" });
  assert.equal((await fetch(`${origin}/api/project/source?${unclaimed}`)).status, 404);
});

test("GET /api/project/source requires aspect and path", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-missing-params");
  const { dir } = createTestProject(name, { "src/claimed.ts": [ASPECT] });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "claimed.ts"), "ok\n");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  assert.equal(
    (await fetch(`${origin}/api/project/source?name=${encodeURIComponent(name)}&path=src/claimed.ts`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source?name=${encodeURIComponent(name)}&aspect=${encodeURIComponent(ASPECT)}`)).status,
    400,
  );
});

test("GET /api/project/source rejects invalid project name or path traversal", async (t) => {
  const origin = await server(t);
  assert.equal(
    (await fetch(`${origin}/api/project/source?name=..&aspect=${encodeURIComponent(ASPECT)}&path=src/a.ts`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source?name=010-my-alpha-workspace&aspect=${encodeURIComponent(ASPECT)}&path=${encodeURIComponent("../secret.ts")}`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source?name=010-my-alpha-workspace&aspect=${encodeURIComponent(ASPECT)}&path=${encodeURIComponent("/abs/path.ts")}`)).status,
    400,
  );
});

test("GET /api/project/source returns 404 for unknown project or aspect", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-404");
  const { dir } = createTestProject(name, { "src/claimed.ts": [ASPECT] });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "claimed.ts"), "ok\n");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  assert.equal(
    (await fetch(`${origin}/api/project/source?name=missing-http-source&aspect=${encodeURIComponent(ASPECT)}&path=src/claimed.ts`)).status,
    404,
  );
  assert.equal(
    (await fetch(`${origin}/api/project/source?name=${encodeURIComponent(name)}&aspect=${encodeURIComponent("Backend ENV.Workspace.MissingAspect")}&path=src/claimed.ts`)).status,
    404,
  );
});

test("GET /api/project/source returns 422 for unclaimed path or missing file", async (t) => {
  const origin = await server(t);
  const name = uniqueName("http-source-422");
  const { dir } = createTestProject(name, { "src/claimed.ts": [ASPECT] });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "claimed.ts"), "ok\n");
  fs.writeFileSync(path.join(dir, "src", "other.ts"), "other\n");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const unclaimed = await fetch(
    `${origin}/api/project/source?name=${encodeURIComponent(name)}&aspect=${encodeURIComponent(ASPECT)}&path=${encodeURIComponent("src/other.ts")}`,
  );
  assert.equal(unclaimed.status, 422);
  assert.match((await unclaimed.json()).error, /未认领/);

  fs.unlinkSync(path.join(dir, "src", "claimed.ts"));
  const gone = await fetch(
    `${origin}/api/project/source?name=${encodeURIComponent(name)}&aspect=${encodeURIComponent(ASPECT)}&path=${encodeURIComponent("src/claimed.ts")}`,
  );
  assert.equal(gone.status, 422);
  assert.match((await gone.json()).error, /无法安全读取|超过 2 MiB/);
});
