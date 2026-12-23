import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { loadSuperworkProject, resolveProjectDirectory } from "./localWorkspaceData";
import type { SuperworkData, SuperworkProjectData } from "./localWorkspaceContract";
import { readProjectRoadmap } from "./roadmapService";
import { parseRoadmapDocument, type RoadmapDocument, type LaunchPlan } from "./roadmapContract";

export const projectSearchTypes = [
  "project", "milestone", "launchPlan", "environment", "domain", "data", "feature", "interface", "operation", "source",
] as const;
export type ProjectSearchType = typeof projectSearchTypes[number];
export type ProjectSearchRequest = {
  projectKey: string;
  query: string;
  types?: ProjectSearchType[];
  scope?: { kind: "environment" | "domain"; id: string };
  planScope?: "all" | "roadmap" | "current" | "published";
  limit?: number;
};

type SearchField = { name: string; value: string; weight: number };
type PlanCategory = "roadmap" | "current" | "published";
type SearchEntry = {
  key: string;
  type: ProjectSearchType;
  id: string;
  path: string;
  breadcrumbs: string[];
  environmentId?: string;
  domainId?: string;
  planCategory?: PlanCategory;
  historyTag?: string;
  matchedField: string;
  fields: SearchField[];
  semanticText: string;
};
type RankedEntry = { entry: SearchEntry; score: number; field: string; excerpt: string; exact: boolean };
type EmbeddingInfo = { model: string; revision: string; dimensions: number };
type CachedVector = { textHash: string; vector: number[] };
type PersistedVector = {
  schemaVersion: 1;
  namespaceHash: string;
  entryKeyHash: string;
  textHash: string;
  model: string;
  revision: string;
  dimensions: number;
  vector: number[];
};
type LocalPlanSnapshot = { tag: string; commit: string; plan: LaunchPlan; milestones: RoadmapDocument["roadmap"]["milestones"] };
type LocalTagCache = { fingerprint: string; plans: LocalPlanSnapshot[]; diagnostic?: string };

const embeddingModel = "Qwen/Qwen3-Embedding-4B";
const embeddingDimensions = 2560;
const embeddingInfoCache = new Map<string, { info: EmbeddingInfo; expiresAt: number }>();
const vectorCache = new Map<string, Map<string, CachedVector>>();
const vectorRequests = new Map<string, Promise<void>>();
const projectIndexCache = new Map<string, { fingerprint: string; entries: SearchEntry[] }>();
const localTagCache = new Map<string, LocalTagCache>();
const execFileAsync = promisify(execFile);

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalize(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("und");
}

function compact(value: string): string {
  return normalize(value).replace(/[\s\p{P}\p{S}_]+/gu, "");
}

function tokenize(value: string): string[] {
  const normalized = normalize(value);
  const result = new Set<string>();
  for (const match of normalized.matchAll(/[a-z0-9]+(?:[_./:@-][a-z0-9]+)*/gu)) result.add(match[0]);
  for (const match of normalized.matchAll(/[\u3400-\u9fff\uF900-\uFAFF]+/gu)) {
    const chars = Array.from(match[0]);
    if (chars.length === 1) result.add(chars[0]);
    else for (let index = 0; index < chars.length - 1; index += 1) result.add(chars[index] + chars[index + 1]);
  }
  return [...result];
}

function excerpt(value: string, query: string, maxLength = 260): string {
  const text = value.replace(/[`*_>#|]/gu, " ").replace(/\s+/gu, " ").trim();
  if (text.length <= maxLength) return text;
  const needle = compact(query);
  const normalized = compact(text);
  const matchIndex = needle ? normalized.indexOf(needle) : -1;
  const start = matchIndex >= 0 ? Math.max(0, matchIndex - Math.floor(maxLength / 3)) : 0;
  const clipped = text.slice(start, start + maxLength).trim();
  return `${start > 0 ? "…" : ""}${clipped}${start + maxLength < text.length ? "…" : ""}`;
}

function semanticChunks(text: string, maxLength = 1500, overlap = 160): string[] {
  const normalized = text.replace(/\s+/gu, " ").trim();
  if (normalized.length <= maxLength) return [normalized];
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + maxLength, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(" ", end);
      if (boundary > start + Math.floor(maxLength * 0.65)) end = boundary;
    }
    chunks.push(normalized.slice(start, end).trim());
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function addEntry(
  entries: SearchEntry[],
  input: Omit<SearchEntry, "key" | "semanticText"> & { semanticText?: string },
): void {
  const semanticText = (input.semanticText ?? input.fields.map(field => field.value).join("\n")).trim();
  const chunks = semanticChunks(semanticText);
  chunks.forEach((chunk, index) => entries.push({ ...input, key: `${input.type}:${input.id}:${input.path}:${index}`, semanticText: chunk }));
}

function field(name: string, value: unknown, weight: number): SearchField | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return { name, value: value.trim(), weight };
}

function makeEntries(snapshot: SuperworkProjectData, roadmap: RoadmapDocument, localPlans: LocalPlanSnapshot[]): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const projectFields = [
    field("name", snapshot.project.name, 10),
    field("purpose", snapshot.project.purposeMarkdown, 8),
    field("startup instructions", snapshot.project.startupInstructionsMarkdown, 3),
    field("workflows", snapshot.project.workflows.map(workflow => `${workflow.title}\n${workflow.descriptionMarkdown}`).join("\n\n"), 7),
  ].filter((value): value is SearchField => value !== null);
  addEntry(entries, { type: "project", id: snapshot.project.id, path: snapshot.project.name, breadcrumbs: [snapshot.project.name], fields: projectFields, matchedField: "project" });

  for (const milestone of roadmap.roadmap.milestones) {
    const fields = [field("id", milestone.id, 10), field("title", milestone.title, 10), field("details", milestone.details, 4)].filter((value): value is SearchField => value !== null);
    addEntry(entries, { type: "milestone", id: milestone.id, path: `Milestone / ${milestone.title}`, breadcrumbs: [snapshot.project.name, "Milestones", milestone.title], fields, planCategory: "roadmap", matchedField: "milestone" });
  }

  const addPlan = (plan: LaunchPlan, category: PlanCategory, label: string, milestones = roadmap.roadmap.milestones) => {
    const milestoneIndex = new Map(milestones.map(milestone => [milestone.id, milestone]));
    const claimedMilestones = plan.milestoneIds.map(id => milestoneIndex.get(id)).filter((milestone): milestone is NonNullable<typeof milestone> => Boolean(milestone));
    const overviewFields = [field("version", label, 9), field("summary", plan.summary, 9), field("overview", plan.overview, 5), ...claimedMilestones.map(milestone => field("milestone", milestone.title, 8))].filter((value): value is SearchField => value !== null);
    if (overviewFields.length) addEntry(entries, { type: "launchPlan", id: `plan:${label}`, path: `${label} / Launch Plan`, breadcrumbs: [snapshot.project.name, label, "Launch Plan"], fields: overviewFields, planCategory: category, historyTag: category === "published" ? label : undefined, matchedField: "launch plan" });
    for (const task of plan.tasks) {
      const taskMilestones = task.milestoneIds.map(id => milestoneIndex.get(id)).filter((milestone): milestone is NonNullable<typeof milestone> => Boolean(milestone));
      const fields = [field("version", label, 7), field("task id", task.id, 9), field("title", task.title, 10), field("details", task.details, 4), ...taskMilestones.map(milestone => field("milestone", milestone.title, 8)), ...task.acceptanceCriteria.map((criterion, index) => field(`acceptance criterion ${index + 1}`, criterion, 3))].filter((value): value is SearchField => value !== null);
      addEntry(entries, { type: "launchPlan", id: task.id, path: `${label} / ${task.title}`, breadcrumbs: [snapshot.project.name, label, "Launch Plan", task.title], fields, planCategory: category, historyTag: category === "published" ? label : undefined, matchedField: "launch task" });
    }
  };
  addPlan(roadmap.launchPlans.current, "current", "Current Plan");
  for (const { tag, plan, milestones } of localPlans) addPlan(plan, "published", tag, milestones);

  for (const environment of snapshot.environments) {
    addEntry(entries, {
      type: "environment", id: environment.id, path: environment.name, breadcrumbs: [snapshot.project.name, environment.name], environmentId: environment.id,
      matchedField: "environment", fields: [field("name", environment.name, 10), field("introduction", environment.introduction, 5), ...environment.deploymentConfigs.flatMap(config => [field("deployment configuration", config.name, 6), field("deployment platform", config.platform, 5), field("deployment architecture", config.architecture, 4), ...config.runtimeRequirements.map(requirement => field("runtime requirement", requirement, 4)), field("deployment setup", config.setupMarkdown, 2), field("deployment launch", config.launchMarkdown, 2)])].filter((value): value is SearchField => value !== null),
    });
    for (const domain of environment.domains) {
      const domainPath = `${environment.name} / ${domain.name}`;
      const breadcrumbs = [snapshot.project.name, environment.name, domain.name];
      addEntry(entries, {
        type: "domain", id: domain.id, path: domainPath, breadcrumbs, environmentId: environment.id, domainId: domain.id, matchedField: "domain",
        fields: [field("name", domain.name, 10), field("introduction", domain.intro, 5)].filter((value): value is SearchField => value !== null),
      });
      for (const data of domain.data) addDataEntries(entries, environment.id, domain.id, domainPath, breadcrumbs, data);
      for (const feature of domain.features) {
        const basePath = `${domainPath} / ${feature.title}`;
        for (const section of feature.sections) {
          const sectionPath = `${basePath} / ${section.title}`;
          const fields = [field("feature", feature.title, 10), field("feature id", feature.id, 9), field("section", section.title, 8), field("details", section.contentMarkdown, 3)].filter((value): value is SearchField => value !== null);
          addEntry(entries, { type: "feature", id: feature.id, path: sectionPath, breadcrumbs: [...breadcrumbs, feature.title, section.title], environmentId: environment.id, domainId: domain.id, fields, matchedField: "feature section", semanticText: `${feature.title}\n${section.title}\n${section.contentMarkdown}` });
        }
      }
      for (const contract of domain.interfaces) {
        const contractPath = `${domainPath} / ${contract.title}`;
        const contractFields = [field("interface title", contract.title, 10), field("interface id", contract.id, 9), field("method or route", contract.subtitle, 8), field("description", contract.descriptionMarkdown, 4)].filter((value): value is SearchField => value !== null);
        addEntry(entries, { type: "interface", id: contract.id, path: contractPath, breadcrumbs: [...breadcrumbs, contract.title], environmentId: environment.id, domainId: domain.id, fields: contractFields, matchedField: "interface" });
        for (const operation of contract.operations ?? []) {
          const operationFields = [field("operation", operation.name, 10), field("input", operation.input, 6), field("output", operation.output, 6), field("description", operation.description, 5), field("input example", operation.inputExample, 2), field("output example", operation.outputExample, 2)].filter((value): value is SearchField => value !== null);
          addEntry(entries, { type: "operation", id: operation.name, path: `${contractPath} / ${operation.name}`, breadcrumbs: [...breadcrumbs, contract.title, operation.name], environmentId: environment.id, domainId: domain.id, fields: operationFields, matchedField: "interface operation" });
        }
      }
      for (const source of domain.sourceInventory) {
        addEntry(entries, {
          type: "source", id: source.path, path: source.path, breadcrumbs: [...breadcrumbs, source.path], environmentId: environment.id, domainId: domain.id, matchedField: "source path",
          fields: [field("path", source.path, 10), field("domain", domain.name, 4), field("environment", environment.name, 3)].filter((value): value is SearchField => value !== null),
        });
      }
    }
  }
  for (const environment of snapshot.project.projectGraph.externalEnvironments) {
    for (const contract of environment.interfaces) {
      const path = `${environment.name} / ${contract.title}`;
      const breadcrumbs = [snapshot.project.name, environment.name, contract.title];
      const contractFields = [field("interface title", contract.title, 10), field("interface id", contract.id, 9), field("method or route", contract.subtitle, 8), field("description", contract.descriptionMarkdown, 4)].filter((value): value is SearchField => value !== null);
      addEntry(entries, { type: "interface", id: contract.id, path, breadcrumbs, environmentId: environment.id, fields: contractFields, matchedField: "external interface" });
      for (const operation of contract.operations ?? []) {
        const operationFields = [field("operation", operation.name, 10), field("input", operation.input, 6), field("output", operation.output, 6), field("description", operation.description, 5), field("input example", operation.inputExample, 2), field("output example", operation.outputExample, 2)].filter((value): value is SearchField => value !== null);
        addEntry(entries, { type: "operation", id: operation.name, path: `${path} / ${operation.name}`, breadcrumbs: [...breadcrumbs, operation.name], environmentId: environment.id, fields: operationFields, matchedField: "external interface operation" });
      }
    }
  }
  return entries;
}

function addDataEntries(entries: SearchEntry[], environmentId: string, domainId: string, domainPath: string, breadcrumbs: string[], data: SuperworkData): void {
  const basePath = `${domainPath} / ${data.title}`;
  addEntry(entries, {
    type: "data", id: data.id, path: basePath, breadcrumbs: [...breadcrumbs, data.title], environmentId, domainId, matchedField: "data",
    fields: [field("title", data.title, 10), field("data id", data.id, 9), field("subtitle", data.subtitle, 7), field("description", data.descriptionMarkdown, 4)].filter((value): value is SearchField => value !== null),
  });
  for (const dataField of data.fields) {
    const fields = [field("data", data.title, 8), field("field name", dataField.name, 10), field("type", dataField.type, 7), field("required", String(dataField.required), 3), field("description", dataField.description, 5)].filter((value): value is SearchField => value !== null);
    addEntry(entries, { type: "data", id: data.id, path: `${basePath} / ${dataField.name}`, breadcrumbs: [...breadcrumbs, data.title, dataField.name], environmentId, domainId, fields, matchedField: "data field" });
  }
}

async function readLocalLaunchPlans(projectKey: string, projectDirectory: string): Promise<LocalTagCache> {
  const { stdout } = await execFileAsync("git", ["-C", projectDirectory, "for-each-ref", "--format=%(refname:strip=2)%00%(*objectname)%00%(objectname)", "refs/tags"], { encoding: "utf8", timeout: 12_000, maxBuffer: 4 * 1024 * 1024 });
  const refs = stdout.split(/\r?\n/u).filter(Boolean).map(line => {
    const [tag, peeled, object] = line.split("\0");
    const commit = /^[a-f0-9]{40,64}$/iu.test(peeled ?? "") ? peeled : object;
    return { tag, commit };
  }).filter((item): item is { tag: string; commit: string } => Boolean(item.tag) && /^[a-f0-9]{40,64}$/iu.test(item.commit ?? ""));
  const fingerprint = hash(refs.map(item => `${item.tag}:${item.commit}`).join("\n"));
  const cached = localTagCache.get(projectKey);
  if (cached?.fingerprint === fingerprint) return cached;
  const plans: LocalPlanSnapshot[] = [];
  let unavailableSnapshots = 0;
  for (let offset = 0; offset < refs.length; offset += 6) {
    await Promise.all(refs.slice(offset, offset + 6).map(async ({ tag, commit }) => {
      try {
        const result = await execFileAsync("git", ["-C", projectDirectory, "show", `${commit}:.Superwork/roadmap.json`], { encoding: "utf8", timeout: 12_000, maxBuffer: 2 * 1024 * 1024 });
        const document = parseRoadmapDocument(JSON.parse(result.stdout));
        const plan = document.launchPlans.current;
        if (plan && (plan.overview.trim() || plan.milestoneIds.length || plan.tasks.length)) plans.push({ tag, commit, plan, milestones: document.roadmap.milestones });
        else unavailableSnapshots += 1;
      } catch {
        unavailableSnapshots += 1;
      }
    }));
  }
  plans.sort((a, b) => b.tag.localeCompare(a.tag, "en", { numeric: true }));
  const diagnostic = unavailableSnapshots > 0
    ? `${unavailableSnapshots} 个本地 Tag 没有可搜索的有效 Roadmap 快照。`
    : undefined;
  const result = { fingerprint, plans, ...(diagnostic ? { diagnostic } : {}) };
  localTagCache.set(projectKey, result);
  return result;
}

function indexFingerprint(entries: SearchEntry[]): string {
  return hash(entries.map(entry => `${entry.key}\0${entry.semanticText}\0${entry.fields.map(item => `${item.name}:${item.value}`).join("\0")}`).join("\n"));
}

function getEmbeddingConfig() {
  const baseUrl = process.env.SUPERWORK_EMBEDDING_BASE_URL?.trim();
  if (!baseUrl) throw new Error("未配置 SUPERWORK_EMBEDDING_BASE_URL");
  const timeoutMs = Number(process.env.SUPERWORK_EMBEDDING_TIMEOUT_MS ?? 60_000);
  const batchSize = Number(process.env.SUPERWORK_EMBEDDING_BATCH_SIZE ?? 8);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300_000) throw new Error("SUPERWORK_EMBEDDING_TIMEOUT_MS 必须在 1000 到 300000 毫秒之间");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 128) throw new Error("SUPERWORK_EMBEDDING_BATCH_SIZE 必须在 1 到 128 之间");
  return { baseUrl, apiKey: process.env.SUPERWORK_EMBEDDING_API_KEY?.trim() || undefined, timeoutMs, batchSize };
}

function embeddingUrl(baseUrl: string, endpoint: string): URL {
  const url = new URL(baseUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Embedding API URL 必须使用 HTTP 或 HTTPS");
  url.pathname = `${url.pathname.replace(/\/$/u, "")}${endpoint}`;
  url.search = "";
  url.hash = "";
  return url;
}

function embeddingHeaders(apiKey?: string, json = false): HeadersInit {
  return { ...(json ? { "content-type": "application/json" } : {}), ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) };
}

async function embeddingInfo(config: ReturnType<typeof getEmbeddingConfig>): Promise<EmbeddingInfo> {
  const cached = embeddingInfoCache.get(config.baseUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.info;
  const health = await fetch(embeddingUrl(config.baseUrl, "/health"), { headers: embeddingHeaders(config.apiKey), signal: AbortSignal.timeout(config.timeoutMs) });
  if (!health.ok) throw new Error(`Embedding API /health 返回 HTTP ${health.status}`);
  const healthValue = await health.json() as Record<string, unknown>;
  if (healthValue.ready === false || healthValue.modelLoaded === false || healthValue.model_loaded === false || healthValue.status === "loading" || healthValue.status === "unhealthy") throw new Error("Embedding 模型尚未就绪");
  const response = await fetch(embeddingUrl(config.baseUrl, "/info"), { headers: embeddingHeaders(config.apiKey), signal: AbortSignal.timeout(config.timeoutMs) });
  if (!response.ok) throw new Error(`Embedding API /info 返回 HTTP ${response.status}`);
  const value = await response.json() as Record<string, unknown>;
  const model = value.model ?? value.modelId ?? value.model_id;
  const revision = value.revision ?? value.modelRevision ?? value.model_revision;
  const dimensions = value.dimensions ?? value.outputDimension ?? value.output_dimension;
  if (value.ready === false || value.status === "loading") throw new Error("Embedding 模型尚未就绪");
  if (typeof model !== "string" || typeof revision !== "string" || !revision.trim() || typeof dimensions !== "number") throw new Error("Embedding API /info 缺少模型标识、revision 或向量维度");
  if (model !== embeddingModel || dimensions !== embeddingDimensions) throw new Error(`Embedding API 模型契约不匹配：需要 ${embeddingModel} / ${embeddingDimensions} 维，实际为 ${model} / ${dimensions} 维`);
  const info = { model, revision, dimensions };
  embeddingInfoCache.set(config.baseUrl, { info, expiresAt: Date.now() + 60_000 });
  return info;
}

function normalizeVector(vector: number[], dimensions: number): number[] {
  if (vector.length !== dimensions || vector.some(value => !Number.isFinite(value))) throw new Error(`Embedding API 返回的向量维度或数值无效，需要 ${dimensions} 个有限数值`);
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!Number.isFinite(magnitude) || magnitude === 0) throw new Error("Embedding API 返回零向量或无效向量");
  return vector.map(value => value / magnitude);
}

async function createEmbeddings(config: ReturnType<typeof getEmbeddingConfig>, texts: string | string[], inputType: "query" | "document", info: EmbeddingInfo): Promise<number[][]> {
  const response = await fetch(embeddingUrl(config.baseUrl, "/v1/embeddings"), {
    method: "POST", headers: embeddingHeaders(config.apiKey, true),
    body: JSON.stringify({ model: info.model, input: texts, input_type: inputType }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });
  if (!response.ok) throw new Error(`Embedding API /v1/embeddings 返回 HTTP ${response.status}`);
  const value = await response.json() as { data?: Array<{ index?: number; embedding?: unknown }> };
  const expectedCount = Array.isArray(texts) ? texts.length : 1;
  if (!Array.isArray(value.data) || value.data.length !== expectedCount) throw new Error("Embedding API 返回的向量数量与输入不一致");
  return [...value.data].sort((left, right) => (left.index ?? 0) - (right.index ?? 0)).map(item => {
    if (!Array.isArray(item.embedding)) throw new Error("Embedding API 响应缺少 embedding 数组");
    return normalizeVector(item.embedding.map(Number), info.dimensions);
  });
}

function cacheDirectory(config: ReturnType<typeof getEmbeddingConfig>, projectKey: string, info: EmbeddingInfo): { namespaceHash: string; directory: string } {
  const endpoint = new URL(config.baseUrl);
  const namespaceHash = hash(JSON.stringify([projectKey, endpoint.origin, endpoint.pathname.replace(/\/+$/u, ""), info.model, info.revision, info.dimensions]));
  const root = process.env.SUPERWORK_EMBEDDING_CACHE_DIR?.trim()
    || path.join(process.env.XDG_CACHE_HOME || path.join(homedir(), ".cache"), "superwork", "embeddings");
  return { namespaceHash, directory: path.resolve(root, namespaceHash) };
}

function persistedPath(directory: string, entryKey: string): { entryKeyHash: string; path: string } {
  const entryKeyHash = hash(entryKey);
  return { entryKeyHash, path: path.join(directory, `${entryKeyHash}.json`) };
}

async function readPersistedVector(filePath: string, namespaceHash: string, entryKeyHash: string, textHash: string, info: EmbeddingInfo): Promise<number[] | undefined> {
  let content: string;
  try { content = await readFile(filePath, "utf8"); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
  let record: PersistedVector;
  try { record = JSON.parse(content) as PersistedVector; }
  catch { return undefined; }
  if (record.schemaVersion !== 1 || record.namespaceHash !== namespaceHash || record.entryKeyHash !== entryKeyHash || record.textHash !== textHash
      || record.model !== info.model || record.revision !== info.revision || record.dimensions !== info.dimensions || !Array.isArray(record.vector)) return undefined;
  try { return normalizeVector(record.vector, info.dimensions); }
  catch { return undefined; }
}

async function writePersistedVector(filePath: string, entryKeyHash: string, textHash: string, vector: number[], namespaceHash: string, info: EmbeddingInfo): Promise<void> {
  const directory = path.dirname(filePath);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  const record: PersistedVector = { schemaVersion: 1, namespaceHash, entryKeyHash, textHash, model: info.model, revision: info.revision, dimensions: info.dimensions, vector };
  try {
    await writeFile(temporary, JSON.stringify(record), { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(temporary, filePath);
    await chmod(filePath, 0o600);
  } finally { await unlink(temporary).catch(() => undefined); }
}

async function pruneVectorFiles(directory: string, active: Set<string>): Promise<void> {
  const files = await readdir(directory, { withFileTypes: true });
  await Promise.all(files.filter(file => file.isFile() && file.name.endsWith(".json") && !active.has(file.name.slice(0, -5))).map(file => unlink(path.join(directory, file.name))));
}

async function ensureDocumentVectors(projectKey: string, entries: SearchEntry[], activeEntries: SearchEntry[], config: ReturnType<typeof getEmbeddingConfig>, info: EmbeddingInfo, diagnostics: string[]): Promise<Map<string, CachedVector>> {
  const { namespaceHash, directory } = cacheDirectory(config, projectKey, info);
  const memory = vectorCache.get(namespaceHash) ?? new Map<string, CachedVector>();
  vectorCache.set(namespaceHash, memory);
  const waiting = vectorRequests.get(namespaceHash);
  if (waiting) await waiting;
  const request = (async () => {
    const pathByKey = new Map(activeEntries.map(entry => [entry.key, persistedPath(directory, entry.key)]));
    for (const entry of entries) if (!pathByKey.has(entry.key)) pathByKey.set(entry.key, persistedPath(directory, entry.key));
    const activeFileKeys = new Set([...pathByKey.values()].map(item => item.entryKeyHash));
    const missing: SearchEntry[] = [];
    for (const entry of entries) {
      const textHash = hash(entry.semanticText);
      if (memory.get(entry.key)?.textHash === textHash) continue;
      const target = pathByKey.get(entry.key)!;
      try {
        const vector = await readPersistedVector(target.path, namespaceHash, target.entryKeyHash, textHash, info);
        if (vector) memory.set(entry.key, { textHash, vector });
        else missing.push(entry);
      } catch (error) {
        diagnostics.push(`持久向量缓存读取失败，改用内存索引：${error instanceof Error ? error.message : String(error)}`);
        missing.push(entry);
      }
    }
    if (missing.length) {
      for (let offset = 0; offset < missing.length; offset += config.batchSize) {
        const batch = missing.slice(offset, offset + config.batchSize);
        const vectors = await createEmbeddings(config, batch.map(entry => entry.semanticText), "document", info);
        await Promise.all(batch.map(async (entry, index) => {
          const textHash = hash(entry.semanticText);
          const vector = vectors[index];
          memory.set(entry.key, { textHash, vector });
          const target = pathByKey.get(entry.key)!;
          try { await writePersistedVector(target.path, target.entryKeyHash, textHash, vector, namespaceHash, info); }
          catch (error) { diagnostics.push(`持久向量缓存写入失败，继续使用内存向量：${error instanceof Error ? error.message : String(error)}`); }
        }));
      }
    }
    try { await pruneVectorFiles(directory, activeFileKeys); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") diagnostics.push(`持久向量缓存清理失败：${error instanceof Error ? error.message : String(error)}`);
    }
    const activeMemoryKeys = new Set(activeEntries.map(entry => entry.key));
    for (const key of memory.keys()) if (!activeMemoryKeys.has(key)) memory.delete(key);
  })();
  vectorRequests.set(namespaceHash, request);
  try { await request; }
  finally { if (vectorRequests.get(namespaceHash) === request) vectorRequests.delete(namespaceHash); }
  return memory;
}

function scoreKeywords(query: string, entries: SearchEntry[]): RankedEntry[] {
  const queryTokens = tokenize(query);
  const queryCompact = compact(query);
  return entries.flatMap(entry => {
    let best = 0;
    let bestField = entry.matchedField;
    let bestExcerpt = "";
    let exact = false;
    let totalTokenCoverage = 0;
    for (const item of entry.fields) {
      const compactValue = compact(item.value);
      const entryTokens = new Set(tokenize(item.value));
      const matched = queryTokens.filter(token => entryTokens.has(token));
      const coverage = queryTokens.length ? matched.length / queryTokens.length : 0;
      const isPhrase = Boolean(queryCompact && compactValue.includes(queryCompact));
      if (coverage < 0.5 && !isPhrase) continue;
      let score = item.weight * coverage;
      if (isPhrase) score += item.weight * 1.25;
      if (normalize(item.value) === normalize(query) || compactValue === queryCompact) score += 8;
      if (score > best) {
        best = score;
        bestField = item.name;
        bestExcerpt = excerpt(item.value, query);
        exact = isPhrase;
      }
      totalTokenCoverage = Math.max(totalTokenCoverage, coverage);
    }
    if (!best && queryCompact) {
      const item = entry.fields.find(value => compact(value.value).includes(queryCompact));
      if (item) { best = item.weight; bestField = item.name; bestExcerpt = excerpt(item.value, query); exact = true; }
    }
    return best > 0 ? [{ entry, score: best + totalTokenCoverage * 0.01, field: bestField, excerpt: bestExcerpt, exact }] : [];
  }).sort((left, right) => right.score - left.score || left.entry.path.localeCompare(right.entry.path, "zh-CN"));
}

function similarity(left: number[], right: number[]): number {
  let value = 0;
  for (let index = 0; index < left.length; index += 1) value += left[index] * right[index];
  return value;
}

function filterEntries(entries: SearchEntry[], request: ProjectSearchRequest, snapshot: SuperworkProjectData): SearchEntry[] {
  if (request.scope) {
    if (request.scope.kind === "environment" && !snapshot.environments.some(environment => environment.id === request.scope?.id)) throw new Error(`Environment 不存在：${request.scope.id}`);
    if (request.scope.kind === "domain" && !snapshot.environments.some(environment => environment.domains.some(domain => domain.id === request.scope?.id))) throw new Error(`Domain 不存在：${request.scope.id}`);
  }
  const types = request.types ? new Set(request.types) : null;
  const planScope = request.planScope ?? "all";
  return entries.filter(entry => {
    if (types && !types.has(entry.type)) return false;
    if (request.scope?.kind === "environment" && entry.environmentId !== request.scope.id) return false;
    if (request.scope?.kind === "domain" && entry.domainId !== request.scope.id) return false;
    if (planScope === "all") return true;
    if (planScope === "roadmap") return entry.planCategory === "roadmap";
    if (planScope === "current") return entry.planCategory === "current";
    return entry.planCategory === "published";
  });
}

function rankReciprocalRankFusion(lexical: RankedEntry[], semantic: Array<{ entry: SearchEntry; score: number }>, limit: number): Array<{ entry: SearchEntry; score: number; field: string; excerpt: string }> {
  const fused = new Map<string, { entry: SearchEntry; score: number; field: string; excerpt: string; exact: boolean }>();
  lexical.forEach((item, index) => fused.set(item.entry.key, { entry: item.entry, score: 1.2 / (60 + index + 1), field: item.field, excerpt: item.excerpt, exact: item.exact }));
  semantic.forEach((item, index) => {
    const existing = fused.get(item.entry.key);
    if (existing) existing.score += 1 / (60 + index + 1);
    else {
      fused.set(item.entry.key, { entry: item.entry, score: 1 / (60 + index + 1), field: "semantic match", excerpt: excerpt(item.entry.semanticText, ""), exact: false });
    }
  });
  const ordered = [...fused.values()].sort((left, right) => right.score - left.score + Number(right.exact) * 0.002 - Number(left.exact) * 0.002 || left.entry.path.localeCompare(right.entry.path, "zh-CN"));
  const unique = new Map<string, typeof ordered[number]>();
  for (const item of ordered) {
    const resultKey = `${item.entry.type}:${item.entry.id}:${item.entry.path}`;
    const current = unique.get(resultKey);
    if (!current || item.score > current.score) unique.set(resultKey, item);
  }
  return [...unique.values()].slice(0, limit).map(({ entry, score, field, excerpt: text }) => ({ entry, score, field, excerpt: text }));
}

export async function searchProject(request: ProjectSearchRequest) {
  const limit = request.limit ?? 8;
  const snapshot = await loadSuperworkProject({ projectName: request.projectKey, includeSourceLineCounts: false });
  const roadmap = (await readProjectRoadmap(request.projectKey, { localOnly: true })).document;
  const diagnostics: string[] = [];
  let localPlans: LocalPlanSnapshot[] = [];
  try {
    const projectDirectory = await resolveProjectDirectory(request.projectKey);
    const local = await readLocalLaunchPlans(request.projectKey, projectDirectory);
    localPlans = local.plans;
    if (request.planScope === "published" && local.diagnostic) diagnostics.push(local.diagnostic);
  } catch (error) {
    diagnostics.push(`本地 Tag Launch Plan 不可用：${error instanceof Error ? error.message : String(error)}`);
  }
  const entries = makeEntries(snapshot, roadmap, localPlans);
  const fingerprint = indexFingerprint(entries);
  let index = projectIndexCache.get(request.projectKey);
  if (!index || index.fingerprint !== fingerprint) {
    index = { fingerprint, entries };
    projectIndexCache.set(request.projectKey, index);
  }
  const candidates = filterEntries(index.entries, request, snapshot);
  const lexical = scoreKeywords(request.query, candidates);
  let semantic: Array<{ entry: SearchEntry; score: number }> = [];
  let retrievalMode: "hybrid" | "keyword" = "keyword";
  try {
    const config = getEmbeddingConfig();
    const info = await embeddingInfo(config);
    const vectors = await ensureDocumentVectors(request.projectKey, candidates, index.entries, config, info, diagnostics);
    const [queryVector] = await createEmbeddings(config, request.query, "query", info);
    semantic = candidates.flatMap(entry => {
      const cached = vectors.get(entry.key);
      if (!cached || cached.textHash !== hash(entry.semanticText)) return [];
      return [{ entry, score: similarity(queryVector, cached.vector) }];
    }).sort((left, right) => right.score - left.score).slice(0, Math.max(20, limit * 6));
    retrievalMode = "hybrid";
  } catch (error) {
    diagnostics.push(`语义检索不可用，已使用关键词结果：${error instanceof Error ? error.message : String(error)}`);
  }
  const allRanked = retrievalMode === "hybrid" ? rankReciprocalRankFusion(lexical, semantic, Math.max(20, limit * 6)) : lexical.map(item => ({ entry: item.entry, score: item.score, field: item.field, excerpt: item.excerpt }));
  const ranked = allRanked.slice(0, limit);
  const results = ranked.map(({ entry, score, field: matchedField, excerpt: text }) => ({
    type: entry.type,
    id: entry.id,
    path: entry.path,
    breadcrumbs: entry.breadcrumbs,
    matchedField,
    excerpt: text,
    score: Number(score.toFixed(6)),
  }));
  return {
    query: request.query.trim(),
    retrievalMode,
    ...(diagnostics.length ? { diagnostics: [...new Set(diagnostics)].slice(0, 5) } : {}),
    total: allRanked.length,
    returned: results.length,
    truncated: allRanked.length > results.length,
    results,
  };
}

export async function findProjectWork(projectKey: string, query: string) {
  const [snapshot, { document }] = await Promise.all([
    loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false }),
    readProjectRoadmap(projectKey, { localOnly: true }),
  ]);
  const hits = scoreKeywords(query, makeEntries(snapshot, document, []));
  const milestones = new Map(document.roadmap.milestones.map(({ id, title, status }) => [id, { id, title, status }]));
  const tasks = new Map(document.launchPlans.current.tasks.map(task => [task.id, task]));
  const taskHits = hits.filter(({ entry }) => entry.matchedField === "launch task");
  const taskIds = [...new Set(taskHits.map(({ entry }) => entry.id))].slice(0, 4);
  const matchedMilestones = hits.flatMap(({ entry }) => entry.type === "milestone" && milestones.get(entry.id)?.status !== "completed" ? [entry.id] : []);
  const milestoneIds = [...new Set([...matchedMilestones, ...[...milestones.values()].filter(item => item.status === "current").map(item => item.id)])].slice(0, 4);
  const documents = new Map<string, { kind: string; id: string; domainId: string; path: string }>();
  for (const { entry } of hits) {
    if (!entry.domainId || !["data", "feature", "interface", "source"].includes(entry.type)) continue;
    const key = JSON.stringify([entry.type, entry.domainId, entry.id]);
    if (!documents.has(key)) documents.set(key, { kind: entry.type, id: entry.id, domainId: entry.domainId, path: entry.path });
    if (documents.size === 4) break;
  }
  return {
    projectKey,
    tasks: taskIds.flatMap(id => {
      const task = tasks.get(id);
      return task ? [{ id, title: task.title, status: task.status, milestones: task.milestoneIds.map(id => milestones.get(id)) }] : [];
    }),
    milestones: milestoneIds.map(id => ({ ...milestones.get(id), matched: matchedMilestones.includes(id) })),
    documents: [...documents.values()],
  };
}

export function clearProjectSearchCachesForTests(): void {
  embeddingInfoCache.clear();
  vectorCache.clear();
  vectorRequests.clear();
  projectIndexCache.clear();
  localTagCache.clear();
}

// Return source text, never infer a decision from a hit or send evidence to an embedding service.
export async function decisionSources(projectKey: string, query: string, offset: number, limit: number) {
  const snapshot = await loadSuperworkProject({ projectName: projectKey, includeSourceLineCounts: false });
  const { document } = await readProjectRoadmap(projectKey, { localOnly: true });
  const diagnostics: string[] = [];
  let plans: LocalPlanSnapshot[] = [];
  try {
    const local = await readLocalLaunchPlans(projectKey, await resolveProjectDirectory(projectKey));
    plans = local.plans;
    if (local.diagnostic) diagnostics.push(local.diagnostic);
  } catch { diagnostics.push("无法读取本地 Tag，仅查当前工作区。"); }
  if (!plans.length) diagnostics.push("没有可查的本地历史计划。");
  const entries = makeEntries(snapshot, document, plans).filter(e => e.type !== "source" && e.key.endsWith(":0"));
  for (const { tag, milestones } of plans) {
    for (const m of milestones) {
      entries.push({ key: tag + ":" + m.id, type: "milestone", id: m.id, planCategory: "published", historyTag: tag,
        path: tag + " / " + m.title, breadcrumbs: [snapshot.project.name, tag, m.title],
        matchedField: "milestone", semanticText: "", fields: [
          { name: "id", value: m.id, weight: 10 }, { name: "title", value: m.title, weight: 10 },
          { name: "details", value: m.details, weight: 4 },
        ] });
    }
  }
  const versions = new Map(plans.map(p => [p.tag, p]));
  const historyOf = (entry: SearchEntry) => entry.historyTag ? versions.get(entry.historyTag) : undefined;
  for (const entry of entries) {
    if (entry.type !== "launchPlan") continue;
    const plan = historyOf(entry)?.plan ?? document.launchPlans.current;
    const task = plan.tasks.find(t => t.id === entry.id);
    if (!task) continue;
    task.acceptanceEvidence.forEach((value, i) => entry.fields.push({ name: "acceptanceEvidence[" + i + "]", value, weight: 5 }));
    task.relatedDocuments.forEach((ref, i) => entry.fields.push({ name: "relatedDocuments[" + i + "]", value: ref.id, weight: 8 }));
  }
  const ranked = scoreKeywords(query, entries);
  const results = ranked.slice(offset, offset + limit).map(({ entry, field: matchedField }) => {
    const history = historyOf(entry);
    const plan = history?.plan ?? document.launchPlans.current;
    const task = entry.type === "launchPlan" ? plan.tasks.find(t => t.id === entry.id) : undefined;
    const fields = entry.fields.filter(f => f.name === matchedField || ["details", "description", "overview", "introduction", "purpose"].includes(f.name));
    return {
      version: history ? { tag: history.tag, commit: history.commit } : { workspace: true, tag: plan.tag },
      type: entry.type, id: entry.id, domainId: entry.domainId, environmentId: entry.environmentId,
      path: entry.path, taskStatus: task?.status, matchedField,
      fields: fields.map(({ name, value }) => ({ name, value })),
      ...(task ? { evidenceCount: task.acceptanceEvidence.length } : {}),
    };
  });
  return { projectKey, query, scope: "当前项目文档及计划、本地 Tag 的 Roadmap；仅关键词检索。结果为原文候选，任务状态不证明方案被采纳。未记载的理由与备选方案不得推断。",
    historicalPlans: plans.length, diagnostics, total: ranked.length, results,
    nextOffset: offset + limit < ranked.length ? offset + limit : null };
}
