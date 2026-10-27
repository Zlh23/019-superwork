import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

type SearchType = "project" | "environment" | "domain" | "aspect" | "featureGroup" | "feature" | "interface" | "externalInterface" | "source";
type SearchField = { name: string; value: string; weight: number };
type SearchEntry = {
  type: SearchType;
  path: string;
  breadcrumbs: string[];
  fields: SearchField[];
  embeddingText?: string;
  groupTitle?: string;
  feature?: { groupTitle: string; summary: string; descriptionMarkdown: string; isFuture: boolean; title?: string; implementation?: { path: string; line: number } | null };
};

type EmbeddingInfo = { model: string; revision: string; dimensions: number };
type CachedEmbedding = { hash: string; vector: number[] };
type EmbeddingCache = Map<string, CachedEmbedding>;
type PersistedEmbedding = {
  schemaVersion: 1;
  namespaceHash: string;
  entryKeyHash: string;
  textHash: string;
  model: string;
  revision: string;
  dimensions: number;
  vector: number[];
};

const embeddingInfoCache = new Map<string, { info: EmbeddingInfo; expiresAt: number }>();
const embeddingCache = new Map<string, EmbeddingCache>();
const embeddingModel = "Qwen/Qwen3-Embedding-4B";
const embeddingDimensions = 2560;
const embeddingInfoTtlMs = 60_000;
const embeddingCacheSchemaVersion = 1;

function stableHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function embeddingCacheRoot(): string {
  const configuredPath = process.env.ALPHA_EMBEDDING_CACHE_DIR?.trim();
  const basePath = configuredPath || join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "alpha-workspace", "embeddings");
  return resolve(basePath);
}

function persistedEmbeddingPath(directory: string, namespaceHash: string, entryKey: string): { namespaceHash: string; entryKeyHash: string; filePath: string } {
  const entryKeyHash = stableHash(entryKey);
  return { namespaceHash, entryKeyHash, filePath: join(directory, `${entryKeyHash}.json`) };
}

async function readPersistedEmbedding(
  filePath: string,
  namespaceHash: string,
  entryKeyHash: string,
  textHash: string,
  revision: string,
): Promise<CachedEmbedding | undefined> {
  let contents: string;
  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }

  let record: PersistedEmbedding;
  try {
    record = JSON.parse(contents) as PersistedEmbedding;
  } catch {
    return undefined;
  }
  if (record.schemaVersion !== embeddingCacheSchemaVersion
    || record.namespaceHash !== namespaceHash
    || record.entryKeyHash !== entryKeyHash
    || record.textHash !== textHash
    || record.model !== embeddingModel
    || record.revision !== revision
    || record.dimensions !== embeddingDimensions
    || !Array.isArray(record.vector)
    || record.vector.length !== embeddingDimensions
    || record.vector.some((value) => !Number.isFinite(value))) return undefined;
  try {
    return { hash: record.textHash, vector: normalized(record.vector) };
  } catch {
    return undefined;
  }
}

async function writePersistedEmbedding(
  filePath: string,
  namespaceHash: string,
  entryKeyHash: string,
  textHash: string,
  revision: string,
  vector: number[],
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
  const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  const record: PersistedEmbedding = {
    schemaVersion: embeddingCacheSchemaVersion,
    namespaceHash,
    entryKeyHash,
    textHash,
    model: embeddingModel,
    revision,
    dimensions: embeddingDimensions,
    vector,
  };
  try {
    await writeFile(temporaryPath, JSON.stringify(record), { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(temporaryPath, filePath);
  } finally {
    await unlink(temporaryPath).catch(() => undefined);
  }
}

async function prunePersistedEmbeddings(directory: string, activeEntryKeyHashes: Set<string>): Promise<void> {
  const files = await readdir(directory, { withFileTypes: true });
  await Promise.all(files
    .filter((file) => file.isFile() && file.name.endsWith(".json") && !activeEntryKeyHashes.has(file.name.slice(0, -5)))
    .map((file) => unlink(join(directory, file.name))));
}

function cacheKey(entry: SearchEntry): string {
  return JSON.stringify([entry.type, entry.path, entry.breadcrumbs, entry.groupTitle ?? ""]);
}

function embeddingEndpoint(baseUrl: string, pathname: string): URL {
  const base = new URL(baseUrl);
  if (base.protocol !== "http:" && base.protocol !== "https:") throw new Error("Embedding API URL 必须使用 HTTP 或 HTTPS");
  base.pathname = `${base.pathname.replace(/\/$/, "")}${pathname}`;
  base.search = "";
  base.hash = "";
  return base;
}

function embeddingRequestHeaders(apiKey: string | undefined, json = false): HeadersInit {
  return {
    ...(json ? { "content-type": "application/json" } : {}),
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
  };
}

async function getEmbeddingInfo(baseUrl: string, apiKey: string | undefined, timeoutMs: number): Promise<EmbeddingInfo> {
  const cached = embeddingInfoCache.get(baseUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.info;

  const healthResponse = await fetch(embeddingEndpoint(baseUrl, "/health"), {
    headers: embeddingRequestHeaders(apiKey),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!healthResponse.ok) throw new Error(`Embedding API /health 返回 HTTP ${healthResponse.status}`);
  const health = await healthResponse.json() as Record<string, unknown>;
  if (health.ready === false || health.modelLoaded === false || health.model_loaded === false || health.status === "loading" || health.status === "unhealthy") {
    throw new Error("Embedding 模型尚未就绪");
  }

  const response = await fetch(embeddingEndpoint(baseUrl, "/info"), {
    headers: embeddingRequestHeaders(apiKey),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Embedding API /info 返回 HTTP ${response.status}`);
  const value = await response.json() as Record<string, unknown>;
  const model = value.model ?? value.modelId ?? value.model_id;
  const revision = value.revision ?? value.modelRevision ?? value.model_revision;
  const dimensions = value.dimensions ?? value.outputDimension ?? value.output_dimension;
  if (value.ready === false || value.status === "loading") throw new Error("Embedding 模型尚未就绪");
  if (typeof model !== "string" || typeof revision !== "string" || !revision.trim() || typeof dimensions !== "number") {
    throw new Error("Embedding API /info 缺少模型标识、revision 或向量维度");
  }
  if (model !== embeddingModel || dimensions !== embeddingDimensions) {
    throw new Error(`Embedding API 模型契约不匹配：需要 ${embeddingModel} / ${embeddingDimensions} 维，实际为 ${model} / ${dimensions} 维`);
  }
  const info = { model, revision, dimensions };
  embeddingInfoCache.set(baseUrl, { info, expiresAt: Date.now() + embeddingInfoTtlMs });
  return info;
}

async function createEmbeddings(
  baseUrl: string,
  apiKey: string | undefined,
  input: string | string[],
  inputType: "query" | "document",
  timeoutMs: number,
): Promise<number[][]> {
  const response = await fetch(embeddingEndpoint(baseUrl, "/v1/embeddings"), {
    method: "POST",
    headers: embeddingRequestHeaders(apiKey, true),
    body: JSON.stringify({ model: embeddingModel, input, input_type: inputType }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Embedding API /v1/embeddings 返回 HTTP ${response.status}`);
  const value = await response.json() as { data?: Array<{ index?: number; embedding?: unknown }> };
  if (!Array.isArray(value.data)) throw new Error("Embedding API 响应缺少 data 数组");
  const expectedCount = Array.isArray(input) ? input.length : 1;
  if (value.data.length !== expectedCount) throw new Error("Embedding API 返回的向量数量与输入数量不一致");
  const ordered = [...value.data].sort((left, right) => (left.index ?? 0) - (right.index ?? 0));
  return ordered.map((item) => {
    if (!Array.isArray(item.embedding) || item.embedding.length !== embeddingDimensions) {
      throw new Error(`Embedding API 返回的向量维度不是 ${embeddingDimensions}`);
    }
    const vector = item.embedding.map(Number);
    if (vector.some((component) => !Number.isFinite(component))) throw new Error("Embedding API 返回了非有限向量值");
    return vector;
  });
}

function normalized(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, component) => sum + component * component, 0));
  if (!Number.isFinite(norm) || norm === 0) throw new Error("Embedding API 返回了零向量或无效向量");
  return vector.map((component) => component / norm);
}

function cosineSimilarity(left: number[], right: number[]): number {
  let score = 0;
  for (let index = 0; index < left.length; index += 1) score += left[index] * right[index];
  return score;
}

function embeddingConfig(): { baseUrl: string; apiKey?: string; timeoutMs: number; batchSize: number } {
  const baseUrl = process.env.ALPHA_EMBEDDING_BASE_URL?.trim();
  if (!baseUrl) throw new Error("未配置 ALPHA_EMBEDDING_BASE_URL");
  const timeoutMs = Number(process.env.ALPHA_EMBEDDING_TIMEOUT_MS ?? 60_000);
  const batchSize = Number(process.env.ALPHA_EMBEDDING_BATCH_SIZE ?? 8);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 300_000) throw new Error("ALPHA_EMBEDDING_TIMEOUT_MS 必须在 1000 到 300000 毫秒之间");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 128) throw new Error("ALPHA_EMBEDDING_BATCH_SIZE 必须在 1 到 128 之间");
  return { baseUrl, apiKey: process.env.ALPHA_EMBEDDING_API_KEY, timeoutMs, batchSize };
}

async function rankByEmbedding(
  projectName: string,
  query: string,
  entries: SearchEntry[],
  limit: number,
): Promise<{ ranked: Array<{ entry: SearchEntry; score: number }>; cacheDiagnostics: string[] }> {
  const config = embeddingConfig();
  const info = await getEmbeddingInfo(config.baseUrl, config.apiKey, config.timeoutMs);
  const cacheNamespace = JSON.stringify([projectName, config.baseUrl, info.model, info.revision, info.dimensions, embeddingCacheSchemaVersion]);
  const namespaceHash = stableHash(cacheNamespace);
  const cacheDirectory = join(embeddingCacheRoot(), namespaceHash);
  const cacheDiagnostics: string[] = [];
  let persistentCacheAvailable = true;
  try {
    await mkdir(cacheDirectory, { recursive: true, mode: 0o700 });
    await chmod(cacheDirectory, 0o700);
  } catch {
    persistentCacheAvailable = false;
    cacheDiagnostics.push("本地向量缓存目录不可用，本次仍使用 Embedding API 完成检索");
  }
  let cache = embeddingCache.get(cacheNamespace);
  if (!cache) {
    cache = new Map();
    embeddingCache.set(cacheNamespace, cache);
  }

  const documents = entries.filter((entry) => entry.embeddingText);
  const pending: Array<{ key: string; hash: string; text: string }> = [];
  for (const entry of documents) {
    const key = cacheKey(entry);
    const text = entry.embeddingText!;
    const hash = stableHash(text);
    let cached = cache.get(key);
    if (cached?.hash !== hash && persistentCacheAvailable) {
      const persisted = persistedEmbeddingPath(cacheDirectory, namespaceHash, key);
      try {
        cached = await readPersistedEmbedding(persisted.filePath, persisted.namespaceHash, persisted.entryKeyHash, hash, info.revision);
        if (cached) cache.set(key, cached);
      } catch {
        persistentCacheAvailable = false;
        cacheDiagnostics.push("本地向量缓存读取失败，本次仍使用 Embedding API 完成检索");
      }
    }
    if (cached?.hash !== hash) pending.push({ key, hash, text });
  }

  for (let offset = 0; offset < pending.length; offset += config.batchSize) {
    const batch = pending.slice(offset, offset + config.batchSize);
    const vectors = await createEmbeddings(config.baseUrl, config.apiKey, batch.map((item) => item.text), "document", config.timeoutMs);
    for (let index = 0; index < batch.length; index += 1) {
      const item = batch[index];
      const cached = { hash: item.hash, vector: normalized(vectors[index]) };
      cache.set(item.key, cached);
      if (!persistentCacheAvailable) continue;
      const persisted = persistedEmbeddingPath(cacheDirectory, namespaceHash, item.key);
      try {
        await writePersistedEmbedding(persisted.filePath, namespaceHash, persisted.entryKeyHash, item.hash, info.revision, cached.vector);
      } catch {
        persistentCacheAvailable = false;
        cacheDiagnostics.push("本地向量缓存写入失败，本次结果可用但不会跨重启复用");
      }
    }
  }

  if (persistentCacheAvailable) {
    const activeEntryKeyHashes = new Set(documents.map((entry) => stableHash(cacheKey(entry))));
    try {
      await prunePersistedEmbeddings(cacheDirectory, activeEntryKeyHashes);
    } catch {
      cacheDiagnostics.push("本地向量缓存清理失败；检索结果不受影响");
    }
  }

  const [queryVector] = await createEmbeddings(config.baseUrl, config.apiKey, query, "query", config.timeoutMs);
  const normalizedQuery = normalized(queryVector);
  const activeKeys = new Set(documents.map(cacheKey));
  for (const key of cache.keys()) if (!activeKeys.has(key)) cache.delete(key);

  const ranked = documents.map((entry) => ({ entry, score: cosineSimilarity(normalizedQuery, cache!.get(cacheKey(entry))!.vector) }))
    .sort((left, right) => right.score - left.score || left.entry.path.localeCompare(right.entry.path))
    .slice(0, Math.min(100, Math.max(limit * 5, 20)));
  return { ranked, cacheDiagnostics };
}
type SearchProject = {
  name: string;
  summaryMarkdown: string;
  environments: Array<{
    name: string;
    overview: { description?: string; dependencies: string; communication: string; startup: string };
    domains: Array<{
      name: string;
      introMarkdown: string;
      externalInterfaces?: Array<{ summary: string; descriptionMarkdown: string; isFuture?: boolean; title?: string; implementation?: { path: string; line: number } | null }>;
      aspects: Array<{
        aspect: string;
        featureGroups: Array<{ title: string; features: Array<{ summary: string; descriptionMarkdown: string; isFuture?: boolean; title?: string; implementation?: { path: string; line: number } | null }> }>;
      }>;
    }>;
  }>;
  sourceOwnership: Record<string, { sha256: string; claims: Array<{ owner?: { kind: "feature"; aspect: string; groupTitle: string; featureSummary: string }; aspect?: string; ranges: Array<[number, number]> }> } | string[]>;
};

const normalize = (value: string) => value.normalize("NFKC").toLowerCase();
const compact = (value: string) => normalize(value).replace(/[^\p{L}\p{N}]/gu, "");

function terms(value: string): string[] {
  const chunks = normalize(value).match(/[\p{Script=Han}]+|[a-z0-9]+/gu) ?? [];
  const result = new Set<string>();
  for (const chunk of chunks) {
    if (/^[\p{Script=Han}]+$/u.test(chunk)) {
      if (chunk.length === 1) result.add(chunk);
      else for (let index = 0; index < chunk.length - 1; index += 1) result.add(chunk.slice(index, index + 2));
    } else result.add(chunk);
  }
  return [...result];
}

function excerpt(value: string, query: string, queryTerms: string[], maxLength = 260): string {
  const lowered = normalize(value);
  const phrase = normalize(query).trim();
  let index = phrase.length > 1 ? lowered.indexOf(phrase) : -1;
  if (index < 0) {
    const term = queryTerms.find((item) => lowered.includes(item));
    index = term ? lowered.indexOf(term) : 0;
  }
  const start = Math.max(0, index - Math.floor(maxLength / 3));
  const end = Math.min(value.length, start + maxLength);
  return `${start > 0 ? "…" : ""}${value.slice(start, end).trim()}${end < value.length ? "…" : ""}`;
}

function scoreEntry(entry: SearchEntry, query: string, queryTerms: string[]) {
  const phrase = compact(query);
  let bestField: SearchField | undefined;
  let bestFieldScore = 0;
  let score = 0;
  const matchedTerms = new Set<string>();
  for (const field of entry.fields) {
    const normalizedValue = compact(field.value);
    let fieldScore = 0;
    if (phrase.length > 1 && normalizedValue.includes(phrase)) fieldScore += field.weight * 4;
    for (const term of queryTerms) {
      if (normalizedValue.includes(compact(term))) {
        matchedTerms.add(term);
        fieldScore += field.weight * (term.length < 3 ? 0.8 : 1.2);
      }
    }
    if (fieldScore > bestFieldScore) {
      bestField = field;
      bestFieldScore = fieldScore;
    }
    score += fieldScore;
  }
  const coverage = matchedTerms.size / queryTerms.length;
  if (!bestField || matchedTerms.size === 0 || coverage < 0.5) return null;
  score += 6 * matchedTerms.size / queryTerms.length;
  return { score, matchedField: bestField.name, excerpt: excerpt(bestField.value, query, queryTerms) };
}

export async function searchProject(
  projectId: string,
  project: SearchProject,
  query: string,
  types: SearchType[] | undefined,
  limit: number,
) {
  const entries: SearchEntry[] = [];
  const add = (entry: SearchEntry) => {
    if (!types || types.includes(entry.type) || (types.includes("feature") && entry.type === "externalInterface") || (types.includes("interface") && entry.type === "feature" && entry.feature?.groupTitle === "Interface")) entries.push(entry);
  };

  const projectSummary = project.summaryMarkdown;
  if(projectSummary.trim())add({
    type: "project", path: ".", breadcrumbs: [project.name],
    fields: [{ name: "name", value: project.name, weight: 9 }, { name: "summary", value: projectSummary, weight: 5 }],
    embeddingText: `${project.name}\n${projectSummary}`,
  });

  const scopedEnvironments = project.environments;
  const scopedAspectPaths = new Set<string>();
  for (const environment of scopedEnvironments) {
    const environmentPath = environment.name;
    const overview = environment.overview;
    add({
      type: "environment", path: environmentPath, breadcrumbs: [environment.name],
      fields: [
        { name: "name", value: environment.name, weight: 10 },
        { name: "description", value: overview.description || "", weight: 8 },
        { name: "dependencies", value: overview.dependencies, weight: 4 },
        { name: "communication", value: overview.communication, weight: 4 },
        { name: "startup", value: overview.startup, weight: 4 },
      ],
      embeddingText: [environment.name, overview.description, overview.dependencies, overview.communication, overview.startup].filter(Boolean).join("\n"),
    });
    for (const domain of environment.domains) {
      const domainPath = `${environment.name}.${domain.name}`;
      add({
        type: "domain", path: domainPath, breadcrumbs: [environment.name, domain.name],
        fields: [{ name: "name", value: domain.name, weight: 10 }, { name: "description", value: domain.introMarkdown, weight: 5 }],
        embeddingText: `${environment.name}.${domain.name}\n${domain.introMarkdown}`,
      });
      for (const aspect of domain.aspects) {
        const aspectPath = `${domainPath}.${aspect.aspect}`;
        scopedAspectPaths.add(aspectPath);
        const aspectText = aspect.featureGroups.flatMap((group) => [group.title, ...group.features.map((feature) => feature.summary)]).join("\n");
        const aspectDetails = aspect.featureGroups.flatMap((group) => [group.title, ...group.features.flatMap((feature) => [feature.summary, feature.descriptionMarkdown])]).join("\n");
        add({
          type: "aspect", path: aspectPath, breadcrumbs: [environment.name, domain.name, aspect.aspect],
          fields: [
            { name: "name", value: aspect.aspect, weight: 10 },
            { name: "features", value: aspectText, weight: 5 },
          ],
          embeddingText: `${aspectPath}\n${aspectDetails}`,
        });
        for (const group of aspect.featureGroups) {
          add({
            type: "featureGroup", path: aspectPath, breadcrumbs: [environment.name, domain.name, aspect.aspect, group.title], groupTitle: group.title,
            fields: [
              { name: "title", value: group.title, weight: 10 },
              { name: "features", value: group.features.map((feature) => feature.summary).join("\n"), weight: 6 },
            ],
            embeddingText: `${aspectPath}\n${group.title}\n${group.features.flatMap((feature) => [feature.summary, feature.descriptionMarkdown]).join("\n")}`,
          });
          for (const feature of group.features) add({
            type: "feature", path: aspectPath, breadcrumbs: [environment.name, domain.name, aspect.aspect, group.title, feature.title || feature.summary],
            fields: [
              { name: "summary", value: feature.summary, weight: 12 },
              ...(feature.title ? [{ name: "title", value: feature.title, weight: 12 }] : []),
              { name: "description", value: feature.descriptionMarkdown, weight: 5 },
              ...(feature.implementation ? [{ name: "implementation", value: `${feature.implementation.path}:${feature.implementation.line}`, weight: 4 }] : []),
            ],
            embeddingText: `${aspectPath}\n${group.title}\n${feature.title || ""}\n${feature.summary}\n${feature.descriptionMarkdown}\n${feature.implementation ? `${feature.implementation.path}:${feature.implementation.line}` : ""}`,
            feature: { groupTitle: group.title, summary: feature.summary, descriptionMarkdown: feature.descriptionMarkdown, isFuture: feature.isFuture ?? false, ...(feature.title ? { title: feature.title } : {}), ...(feature.implementation !== undefined ? { implementation: feature.implementation } : {}) },
          });
        }
      }
      const externalFeatures = domain.externalInterfaces ?? [];
      if (externalFeatures.length) {
        scopedAspectPaths.add(domainPath);
        const groupTitle = "外部接口";
        add({ type: "featureGroup", path: domainPath, breadcrumbs: [environment.name, domain.name, groupTitle], groupTitle,
          fields: [{ name: "title", value: groupTitle, weight: 10 }, { name: "features", value: externalFeatures.map((feature) => feature.summary).join("\n"), weight: 6 }],
          embeddingText: `${domainPath}\n${groupTitle}\n${externalFeatures.flatMap((feature) => [feature.summary, feature.descriptionMarkdown]).join("\n")}` });
        for (const feature of externalFeatures) add({
          type: "externalInterface", path: domainPath, breadcrumbs: [environment.name, domain.name, groupTitle, feature.title || feature.summary], groupTitle,
          fields: [{ name: "summary", value: feature.summary, weight: 12 }, ...(feature.title ? [{ name: "title", value: feature.title, weight: 12 }] : []), { name: "description", value: feature.descriptionMarkdown, weight: 5 }, ...(feature.implementation ? [{ name: "implementation", value: `${feature.implementation.path}:${feature.implementation.line}`, weight: 4 }] : [])],
          embeddingText: `${domainPath}\n${groupTitle}\n${feature.title || ""}\n${feature.summary}\n${feature.descriptionMarkdown}`,
          feature: { groupTitle, summary: feature.summary, descriptionMarkdown: feature.descriptionMarkdown, isFuture: feature.isFuture ?? false, ...(feature.title ? { title: feature.title } : {}), ...(feature.implementation !== undefined ? { implementation: feature.implementation } : {}) },
        });
      }
    }
  }

  for (const [sourcePath, ownership] of Object.entries(project.sourceOwnership)) {
    const owners = Array.isArray(ownership) ? ownership : ownership.claims.map((claim) => claim.owner?.aspect || claim.aspect || "");
    const scopedOwners = owners.filter((owner) => scopedAspectPaths.has(owner));
    if (scopedOwners.length === 0) continue;
    add({
      type: "source", path: sourcePath, breadcrumbs: [sourcePath, ...scopedOwners],
      fields: [{ name: "path", value: sourcePath, weight: 12 }, { name: "aspect", value: scopedOwners.join("\n"), weight: 7 }],
    });
  }

  const queryTerms = terms(query);
  const lexicalRanked = entries.flatMap((entry) => {
    const match = scoreEntry(entry, query, queryTerms);
    return match ? [{ ...entry, ...match }] : [];
  }).sort((left, right) => right.score - left.score || left.path.localeCompare(right.path));

  let retrievalMode: "hybrid" | "keyword" = "keyword";
  let retrievalDiagnostics: string[] = [];
  let ranked = lexicalRanked;
  if (entries.some((entry) => Boolean(entry.embeddingText))) {
    try {
      const semantic = await rankByEmbedding(projectId, query, entries, limit);
      retrievalDiagnostics.push(...semantic.cacheDiagnostics);
      const fused = new Map<string, { entry: SearchEntry; lexicalMatch?: { matchedField: string; excerpt: string }; score: number }>();
      const rrfConstant = 60;
      lexicalRanked.forEach((result, index) => {
        const key = cacheKey(result);
        const current = fused.get(key) ?? { entry: result, score: 0 };
        current.lexicalMatch = { matchedField: result.matchedField, excerpt: result.excerpt };
        current.score += 1 / (rrfConstant + index + 1);
        fused.set(key, current);
      });
      semantic.ranked.forEach(({ entry }, index) => {
        const key = cacheKey(entry);
        const current = fused.get(key) ?? { entry, score: 0 };
        current.score += 1 / (rrfConstant + index + 1);
        fused.set(key, current);
      });
      ranked = [...fused.values()].sort((left, right) => right.score - left.score || left.entry.path.localeCompare(right.entry.path)).map((item) => ({
        ...item.entry,
        matchedField: item.lexicalMatch?.matchedField ?? "semantic",
        excerpt: item.lexicalMatch?.excerpt ?? excerpt(item.entry.embeddingText ?? "", query, queryTerms),
        score: item.score,
      }));
      retrievalMode = "hybrid";
    } catch (error) {
      const reason = error instanceof Error ? error.message : "未知错误";
      retrievalDiagnostics = [`语义向量检索不可用，已回退到关键词检索：${reason}`];
    }
  }

  const results = ranked.slice(0, limit).map((result) => ({
    type: result.type,
    path: result.path,
    breadcrumbs: result.breadcrumbs,
    matchedField: result.matchedField,
    excerpt: result.excerpt,
    ...(result.groupTitle ? { groupTitle: result.groupTitle } : {}),
    ...(result.feature ? { feature: result.feature } : {}),
  }));

  return {
    query,
    retrievalMode,
    ...(retrievalDiagnostics.length ? { retrievalDiagnostics } : {}),
    totalMatches: ranked.length,
    returned: results.length,
    truncated: ranked.length > results.length,
    results,
  };
}
