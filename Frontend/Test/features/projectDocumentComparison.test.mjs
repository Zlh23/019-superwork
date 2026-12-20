import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GET } from "../../../Backend/src/http/routes/project/document-comparison/route.ts";
import { superworkTest } from "../testKit.mjs";

const projectRoot = path.resolve(process.cwd(), "..");

async function readJsonFiles(directory, prefix = "") {
  const result = new Map();
  for (const entry of await readdir(path.join(directory, prefix), { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) {
      for (const [key, value] of await readJsonFiles(directory, relative)) result.set(key, value);
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      result.set(relative, await readFile(path.join(directory, relative), "utf8"));
    }
  }
  return result;
}

superworkTest(
  { testId: "test-interface-previous-project-document-snapshot-api", targetIds: ["previous-project-document-snapshot-api"], requiresReview: false, expectedOutput: "指定已发布 Tag 时返回该 Tag 的 Project、Environment 与 Domain 文档快照；历史 Roadmap 使用旧状态值时不影响文档比较，GitHub Tag 不存在时返回明确错误。" },
  import.meta.url,
  "previous project document snapshot API loads a complete selected Tag snapshot",
  async t => {
    const projectsRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-document-snapshot-"));
    const projectKey = `snapshot-${randomUUID()}`;
    const fixtureRoot = path.join(projectsRoot, projectKey);
    const fakeBin = path.join(projectsRoot, "bin");
    const oldRoot = process.env.SUPERWORK_PROJECTS_ROOT;
    const oldPath = process.env.PATH;
    const oldFetch = globalThis.fetch;
    const commit = "a".repeat(40);
    await cp(path.join(projectRoot, ".Superwork"), path.join(fixtureRoot, ".Superwork"), { recursive: true });
    await mkdir(fakeBin, { recursive: true });
    const gitScript = [
      "#!/bin/sh",
      'case "$*" in',
      "  *\"remote get-url origin\"*) printf '%s\\n' 'git@github.com:owner/repo.git' ;;",
      `  *\"ls-remote --tags origin\"*) printf '%s\\n' '${commit} refs/tags/alpha-1.0' ;;`,
      '  *\"cat-file -e\"*) exit 1 ;;',
      "  *) exit 1 ;;",
      "esac",
      "",
    ].join("\n");
    const gitPath = path.join(fakeBin, "git");
    await import("node:fs/promises").then(({ writeFile }) => writeFile(gitPath, gitScript, { mode: 0o755 }));
    process.env.SUPERWORK_PROJECTS_ROOT = projectsRoot;
    process.env.PATH = `${fakeBin}${path.delimiter}${oldPath || ""}`;
    const historicalFiles = await readJsonFiles(path.join(fixtureRoot, ".Superwork"));
    const historicalRoadmap = JSON.parse(historicalFiles.get("roadmap.json"));
    historicalRoadmap.roadmap.milestones[0].status = "in_progress";
    historicalFiles.set("roadmap.json", JSON.stringify(historicalRoadmap));
    globalThis.fetch = async input => {
      const url = new URL(String(input));
      const relativePath = url.pathname.split(`/${commit}/`)[1];
      const value = historicalFiles.get(relativePath.replace(/^\.Superwork\//u, ""));
      return value === undefined
        ? new Response("not found", { status: 404 })
        : new Response(value, { status: 200, headers: { "content-type": "application/json" } });
    };
    t.after(async () => {
      globalThis.fetch = oldFetch;
      if (oldRoot === undefined) delete process.env.SUPERWORK_PROJECTS_ROOT;
      else process.env.SUPERWORK_PROJECTS_ROOT = oldRoot;
      if (oldPath === undefined) delete process.env.PATH;
      else process.env.PATH = oldPath;
      await rm(projectsRoot, { recursive: true, force: true });
    });

    const response = await GET(new Request(`http://127.0.0.1/api/project/document-comparison?projectKey=${projectKey}&tag=alpha-1.0`));
    const payload = await response.json();
    assert.equal(response.status, 200, payload.error);
    assert.equal(payload.previous.tag, "alpha-1.0");
    assert.equal(payload.previous.commit, commit);
    assert.equal(payload.previous.project.id, "019-superwork");
    assert.ok(payload.previous.environments.length > 0);
    assert.ok(payload.previous.environments.some(environment => environment.domains.length > 0));
    assert.equal(Object.hasOwn(payload.previous, "roadmap"), false);
    assert.equal(Object.hasOwn(payload.previous, "launchPlan"), false);

    const missing = await GET(new Request(`http://127.0.0.1/api/project/document-comparison?projectKey=${projectKey}&tag=alpha-9.9`));
    assert.equal(missing.status, 502);
    assert.match((await missing.json()).error, /不存在/u);
  },
);
