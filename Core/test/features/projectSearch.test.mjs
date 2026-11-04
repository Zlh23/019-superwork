import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { clearProjectSearchCachesForTests, searchProject } from "../../src/ProjectData/projectSearch.ts";
import { loadSuperworkProject } from "../../src/ProjectData/localWorkspaceData.ts";

const execFileAsync = promisify(execFile);
const snakeRoot = path.resolve(process.cwd(), "../../Test Snake");

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "superwork-project-search-"));
  const projectDir = path.join(root, "fixture");
  const cacheDir = path.join(root, "cache");
  const previous = {
    root: process.env.SUPERWORK_PROJECTS_ROOT,
    cache: process.env.SUPERWORK_EMBEDDING_CACHE_DIR,
    baseUrl: process.env.SUPERWORK_EMBEDDING_BASE_URL,
    apiKey: process.env.SUPERWORK_EMBEDDING_API_KEY,
    timeout: process.env.SUPERWORK_EMBEDDING_TIMEOUT_MS,
    batch: process.env.SUPERWORK_EMBEDDING_BATCH_SIZE,
    fetch: globalThis.fetch,
  };
  process.env.SUPERWORK_PROJECTS_ROOT = root;
  process.env.SUPERWORK_EMBEDDING_CACHE_DIR = cacheDir;
  delete process.env.SUPERWORK_EMBEDDING_BASE_URL;
  delete process.env.SUPERWORK_EMBEDDING_API_KEY;
  clearProjectSearchCachesForTests();
  await mkdir(projectDir, { recursive: true });
  await Promise.all([".Superwork", "Frontend", "Backend"].map(item => cp(path.join(snakeRoot, item), path.join(projectDir, item), { recursive: true })));
  const projectRecordPath = path.join(projectDir, ".Superwork/project.json");
  const projectRecord = JSON.parse(await readFile(projectRecordPath, "utf8"));
  projectRecord.schemaVersion = 8;
  projectRecord.purposeMarkdown = "Test project for search";
  delete projectRecord.descriptionMarkdown;
  await writeFile(projectRecordPath, JSON.stringify(projectRecord, null, 2));
  const environmentDir = path.join(projectDir, ".Superwork/environments");
  for (const name of await readdir(environmentDir)) {
    const environmentPath = path.join(environmentDir, name);
    const environment = JSON.parse(await readFile(environmentPath, "utf8"));
    environment.dependencies = [];
    await writeFile(environmentPath, JSON.stringify(environment, null, 2));
  }
  const plan = {
    schemaVersion: 6,
    roadmap: { milestones: [{ id: "fixture-roadmap-task", title: "Fixture roadmap item", details: "Search the durable project goal.", status: "in_progress" }] },
    launchPlans: { current: { summary: "搜索测试计划", overview: "A local published-plan-search-sentinel plan overview.", milestoneIds: ["fixture-roadmap-task"], tasks: [{ id: "fixture-launch-task", title: "Fixture launch task", details: "Version-specific searchable details.", milestoneIds: ["fixture-roadmap-task"], acceptanceCriteria: ["The local snapshot is searchable."], status: "planned", relatedDocuments: [], testTargets: [], acceptanceEvidence: [] }] } },
  };
  await writeFile(path.join(projectDir, ".Superwork/roadmap.json"), `${JSON.stringify(plan, null, 2)}\n`);
  await execFileAsync("git", ["init", "-q"], { cwd: projectDir });
  await execFileAsync("git", ["config", "user.email", "search-test@example.invalid"], { cwd: projectDir });
  await execFileAsync("git", ["config", "user.name", "Search Test"], { cwd: projectDir });
  await execFileAsync("git", ["add", "."], { cwd: projectDir });
  await execFileAsync("git", ["commit", "-qm", "fixture"], { cwd: projectDir });
  await execFileAsync("git", ["tag", "v-search-fixture"], { cwd: projectDir });
  plan.launchPlans.current.overview = "The current plan has a distinct searchable overview.";
  await writeFile(path.join(projectDir, ".Superwork/roadmap.json"), `${JSON.stringify(plan, null, 2)}\n`);
  t.after(async () => {
    clearProjectSearchCachesForTests();
    globalThis.fetch = previous.fetch;
    const restore = (name, value) => value === undefined ? delete process.env[name] : process.env[name] = value;
    restore("SUPERWORK_PROJECTS_ROOT", previous.root);
    restore("SUPERWORK_EMBEDDING_CACHE_DIR", previous.cache);
    restore("SUPERWORK_EMBEDDING_BASE_URL", previous.baseUrl);
    restore("SUPERWORK_EMBEDDING_API_KEY", previous.apiKey);
    restore("SUPERWORK_EMBEDDING_TIMEOUT_MS", previous.timeout);
    restore("SUPERWORK_EMBEDDING_BATCH_SIZE", previous.batch);
    await rm(root, { recursive: true, force: true });
  });
  return { root, projectDir, cacheDir };
}

function mockEmbeddingFetch(targetTitle, documentRequests) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, "embedding.test", "search must not make network calls outside the configured Embedding service");
    if (url.pathname.endsWith("/health")) return Response.json({ ready: true });
    if (url.pathname.endsWith("/info")) return Response.json({ model: "Qwen/Qwen3-Embedding-4B", revision: "fixture-r1", dimensions: 2560 });
    assert.ok(url.pathname.endsWith("/v1/embeddings"));
    const body = JSON.parse(init.body);
    const values = Array.isArray(body.input) ? body.input : [body.input];
    if (body.input_type === "document") documentRequests.push(...values);
    return Response.json({ data: values.map((value, index) => {
      const vector = new Array(2560).fill(0);
      if (body.input_type === "query" || String(value).includes(targetTitle)) vector[0] = 1;
      else vector[1] = 1;
      return { index, embedding: vector };
    }) });
  };
}

test("关键词搜索支持层级过滤、Tag 计划和源码路径，但不索引源码正文或请求 GitHub", async t => {
  const { projectDir } = await fixture(t);
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error("unexpected network request"); };
  const sourcePath = path.join(projectDir, "Frontend/src/SnakeGameUI/app.js");
  await writeFile(sourcePath, `${await readFile(sourcePath, "utf8")}\nconst privateSearchSentinel = "SOURCE_BODY_MUST_NOT_BE_INDEXED";\n`);

  const feature = await searchProject({ projectKey: "fixture", query: "snake-ui-canvas", types: ["feature"], scope: { kind: "domain", id: "snake-game-ui" }, limit: 1 });
  assert.equal(feature.retrievalMode, "keyword");
  assert.equal(feature.results[0]?.id, "snake-ui-canvas");
  assert.equal(feature.returned, 1);
  assert.equal(feature.truncated, true);
  const chinese = await searchProject({ projectKey: "fixture", query: "棋盘绘制", types: ["feature"], scope: { kind: "domain", id: "snake-game-ui" } });
  assert.ok(chinese.results.some(result => result.id === "snake-ui-canvas"), "Chinese bigram matching locates documented Features");

  const source = await searchProject({ projectKey: "fixture", query: "app.js", types: ["source"], scope: { kind: "domain", id: "snake-game-ui" } });
  assert.ok(source.results.some(result => result.id === "Frontend/src/SnakeGameUI/app.js"));
  const body = await searchProject({ projectKey: "fixture", query: "SOURCE_BODY_MUST_NOT_BE_INDEXED", limit: 5 });
  assert.equal(body.results.length, 0);
  const published = await searchProject({ projectKey: "fixture", query: "published-plan-search-sentinel", planScope: "published" });
  assert.ok(published.results.some(result => result.path.startsWith("v-search-fixture /")));
  const milestone = await searchProject({ projectKey: "fixture", query: "Fixture roadmap item", types: ["milestone"], planScope: "roadmap" });
  assert.equal(milestone.results[0]?.id, "fixture-roadmap-task");
  const claimedMilestone = await searchProject({ projectKey: "fixture", query: "Fixture roadmap item", types: ["launchPlan"], planScope: "current" });
  assert.ok(claimedMilestone.results.some(result => result.id === "fixture-launch-task"));
  const currentOnly = await searchProject({ projectKey: "fixture", query: "published-plan-search-sentinel", planScope: "current" });
  assert.equal(currentOnly.results.length, 0);
  assert.equal(fetchCalls, 0, "keyword search and local Tag scans must not request GitHub");

  const metadataOnly = await loadSuperworkProject({ projectName: "fixture", includeSourceLineCounts: false });
  const indexedSource = metadataOnly.environments.flatMap(environment => environment.domains).flatMap(domain => domain.sourceInventory).find(sourceFile => sourceFile.path.endsWith("/app.js"));
  assert.ok(indexedSource);
  assert.equal(indexedSource.lineCount, 0, "metadata-only loading does not read source bodies to count lines");
});

test("语义搜索融合关键词，复用向量缓存并只重算变更条目", async t => {
  const { projectDir } = await fixture(t);
  const domainPath = path.join(projectDir, ".Superwork/domains/snake-game-ui.json");
  const domain = JSON.parse(await readFile(domainPath, "utf8"));
  const feature = domain.features.find(item => item.id === "snake-ui-canvas");
  const targetTitle = feature.title;
  process.env.SUPERWORK_EMBEDDING_BASE_URL = "http://embedding.test";
  const documentRequests = [];
  globalThis.fetch = mockEmbeddingFetch(targetTitle, documentRequests);

  const first = await searchProject({ projectKey: "fixture", query: "meaningfully unrelated semantic phrase", types: ["feature"] });
  assert.equal(first.retrievalMode, "hybrid");
  assert.equal(first.results[0]?.id, "snake-ui-canvas", "semantic-only match should surface first");
  const initialDocumentRequestCount = documentRequests.length;
  assert.ok(initialDocumentRequestCount > 0);

  await searchProject({ projectKey: "fixture", query: "another unrelated phrase", types: ["feature"] });
  assert.equal(documentRequests.length, initialDocumentRequestCount, "unchanged documents reuse in-process vectors");

  clearProjectSearchCachesForTests();
  const afterProcessCacheClear = await searchProject({ projectKey: "fixture", query: "semantic again", types: ["feature"] });
  assert.equal(afterProcessCacheClear.retrievalMode, "hybrid");
  assert.equal(documentRequests.length, initialDocumentRequestCount, "persistent vector cache avoids re-embedding unchanged documents");

  domain.features.find(item => item.id === "snake-ui-canvas").sections[0].contentMarkdown += "\nA changed searchable paragraph.";
  await writeFile(domainPath, JSON.stringify(domain));
  const beforeChange = documentRequests.length;
  await searchProject({ projectKey: "fixture", query: "semantic update", types: ["feature"] });
  assert.equal(documentRequests.length - beforeChange, 1, "only the changed feature section is re-embedded");
});

test("Embedding 服务或缓存损坏时返回关键词结果和诊断", async t => {
  const { projectDir } = await fixture(t);
  process.env.SUPERWORK_EMBEDDING_BASE_URL = "http://embedding.test";
  globalThis.fetch = async () => new Response("offline", { status: 503 });
  const domainPath = path.join(projectDir, ".Superwork/domains/snake-game-ui.json");
  const domain = JSON.parse(await readFile(domainPath, "utf8"));
  const featureId = domain.features[0].id;
  const result = await searchProject({ projectKey: "fixture", query: featureId, types: ["feature"] });
  assert.equal(result.retrievalMode, "keyword");
  assert.equal(result.results[0]?.id, featureId);
  assert.match(result.diagnostics?.[0] ?? "", /语义检索不可用/u);
});

test("持久向量缓存不可写时仍可用内存向量完成语义检索", async t => {
  const { projectDir, cacheDir } = await fixture(t);
  const domain = JSON.parse(await readFile(path.join(projectDir, ".Superwork/domains/snake-game-ui.json"), "utf8"));
  process.env.SUPERWORK_EMBEDDING_BASE_URL = "http://embedding.test";
  const documentRequests = [];
  globalThis.fetch = mockEmbeddingFetch(domain.features[0].title, documentRequests);
  await writeFile(cacheDir, "cache path is intentionally not a directory");
  const result = await searchProject({ projectKey: "fixture", query: "semantic cache fallback", types: ["feature"] });
  assert.equal(result.retrievalMode, "hybrid");
  assert.ok(result.results.length > 0);
  assert.ok(result.diagnostics?.some(message => /缓存(读取|写入)失败/u.test(message)));
  assert.ok(documentRequests.length > 0);
});

test("并发 Agent 搜索共享同一批文档向量请求", async t => {
  const { projectDir } = await fixture(t);
  const domain = JSON.parse(await readFile(path.join(projectDir, ".Superwork/domains/snake-game-ui.json"), "utf8"));
  process.env.SUPERWORK_EMBEDDING_BASE_URL = "http://embedding.test";
  process.env.SUPERWORK_EMBEDDING_BATCH_SIZE = "128";
  const documentRequests = [];
  let documentBatches = 0;
  const mockedFetch = mockEmbeddingFetch(domain.features[0].title, documentRequests);
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith("/v1/embeddings") && JSON.parse(init.body).input_type === "document") {
      documentBatches += 1;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    return mockedFetch(input, init);
  };

  const [first, second] = await Promise.all([
    searchProject({ projectKey: "fixture", query: "first semantic query", types: ["feature"] }),
    searchProject({ projectKey: "fixture", query: "second semantic query", types: ["feature"] }),
  ]);
  assert.equal(first.retrievalMode, "hybrid");
  assert.equal(second.retrievalMode, "hybrid");
  assert.equal(documentBatches, 1, "the first concurrent searches share one scoped document embedding batch");
  const documentCount = documentRequests.length;
  assert.ok(documentCount > 0);
  await searchProject({ projectKey: "fixture", query: "third semantic query", types: ["feature"] });
  assert.equal(documentRequests.length, documentCount, "concurrent first queries leave reusable vectors for later Agents");
});
