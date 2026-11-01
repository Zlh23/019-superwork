import { createHash } from "node:crypto";
import {
  mkdir as fsMkdir,
  readFile as fsReadFile,
  realpath as fsRealpath,
  rename as fsRename,
  unlink as fsUnlink,
  writeFile as fsWriteFile,
} from "node:fs/promises";
import path from "node:path";
import {
  listLocalProjects,
  loadSuperworkProject,
  resolveProjectDirectory,
} from "@/ProjectData/localWorkspaceData";
import type { SuperworkProjectData } from "@/ProjectData/localWorkspaceContract";

export type DocumentKind = "project" | "environment" | "domain";

export type DocumentRevision = {
  projectKey: string;
  kind: DocumentKind;
  id: string;
  relativePath: string;
  revision: string;
  content: unknown;
};

export type DocumentUpdate = {
  projectKey: string;
  kind: DocumentKind;
  id: string;
  /** A revision for replacement, or null to create a document that does not exist yet. */
  expectedRevision: string | null;
  content: unknown;
  remove?: boolean;
};

export type DocumentUpdateResult = {
  projectKey: string;
  kind: DocumentKind;
  id: string;
  relativePath: string;
  revision: string;
};

export type EntityTarget =
  | { kind: "project"; id: "project" }
  | { kind: "environment"; id: string }
  | { kind: "domain"; id: string }
  | { kind: "data" | "feature" | "interface"; domainId: string; id: string };

export type ProjectPatch =
  | { op: "set_field"; target: EntityTarget; field: string; value: unknown }
  | {
      op: "set_entity_item_fields";
      domainId: string;
      entityKind: "data" | "feature" | "interface";
      entityId: string;
      collection: "fields" | "sections" | "operations";
      itemKey: string;
      changes: Record<string, unknown>;
    }
  | { op: "set_external_environments"; externalEnvironments: Array<{ id: string; name: string }> }
  | { op: "set_callback_relations"; callbackRelations: Array<{ id: string; domainIds: [string, string]; callbacks: string[] }> }
  | { op: "add_domain"; environmentId: string; domain: unknown; accent: string }
  | { op: "remove_domain"; domainId: string }
  | {
      op: "upsert_entity";
      domainId: string;
      entityKind: "data" | "feature" | "interface";
      entity: unknown;
      interfaceBinding?: { definitionDomainId: string; callers: Array<{ domainId?: string; externalEnvironmentId?: string }>; bidirectional?: boolean };
    }
  | { op: "remove_entity"; domainId: string; entityKind: "data" | "feature" | "interface"; entityId: string };

export class DocumentConflictError extends Error {
  readonly code = "REVISION_CONFLICT";
  constructor(
    message: string,
    readonly currentRevision: string,
  ) {
    super(message);
    this.name = "DocumentConflictError";
  }
}

export class DocumentValidationError extends Error {
  readonly code = "VALIDATION_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

export class DocumentPathError extends Error {
  readonly code = "PATH_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "DocumentPathError";
  }
}

export class DocumentCommitError extends Error {
  readonly code = "COMMIT_FAILED";
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "DocumentCommitError";
  }
}

/** Injectable filesystem hooks for deterministic commit/rollback tests. */
export type DocumentFsHooks = {
  writeFile?: typeof fsWriteFile;
  rename?: typeof fsRename;
  readFile?: typeof fsReadFile;
  unlink?: typeof fsUnlink;
  mkdir?: typeof fsMkdir;
  realpath?: typeof fsRealpath;
};

let fsHooks: DocumentFsHooks = {};

export function setDocumentFsHooks(hooks: DocumentFsHooks | null): void {
  fsHooks = hooks ?? {};
}

const writeFile = ((...args: Parameters<typeof fsWriteFile>) =>
  (fsHooks.writeFile ?? fsWriteFile)(...args)) as typeof fsWriteFile;
const rename = ((...args: Parameters<typeof fsRename>) =>
  (fsHooks.rename ?? fsRename)(...args)) as typeof fsRename;
const readFile = ((...args: Parameters<typeof fsReadFile>) =>
  (fsHooks.readFile ?? fsReadFile)(...args)) as typeof fsReadFile;
const unlink = ((...args: Parameters<typeof fsUnlink>) =>
  (fsHooks.unlink ?? fsUnlink)(...args)) as typeof fsUnlink;
const mkdir = ((...args: Parameters<typeof fsMkdir>) =>
  (fsHooks.mkdir ?? fsMkdir)(...args)) as typeof fsMkdir;
const realpath = ((...args: Parameters<typeof fsRealpath>) =>
  (fsHooks.realpath ?? fsRealpath)(...args)) as typeof fsRealpath;

/** Project-level serial queue for MCP/document reads and writes (prevents observing mid-commit state). */
const projectQueues = new Map<string, Promise<unknown>>();

function enqueueProjectOp<T>(projectKey: string, task: () => Promise<T>): Promise<T> {
  const previous = projectQueues.get(projectKey) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  projectQueues.set(
    projectKey,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

function contentRevision(value: unknown): string {
  const normalized = JSON.stringify(value);
  return createHash("sha256").update(normalized).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function documentRelativePath(kind: DocumentKind, id: string): string {
  if (!id || id.includes("/") || id.includes("\\") || id.includes("\0") || id.includes("..")) {
    throw new DocumentPathError(`非法文档 ID: ${id}`);
  }
  if (kind === "project") {
    if (id !== "project") throw new DocumentPathError("项目文档 ID 必须为 project");
    return "project.json";
  }
  if (kind === "environment") return `environments/${id}.json`;
  return `domains/${id}.json`;
}

async function resolveSuperworkFile(projectDir: string, relativePath: string): Promise<string> {
  const dataDir = await realpath(path.join(projectDir, ".Superwork"));
  const candidate = path.resolve(dataDir, relativePath);
  if (candidate !== dataDir && !candidate.startsWith(`${dataDir}${path.sep}`)) {
    throw new DocumentPathError(`路径越出 .Superwork: ${relativePath}`);
  }
  const resolved = await realpath(candidate);
  if (resolved !== dataDir && !resolved.startsWith(`${dataDir}${path.sep}`)) {
    throw new DocumentPathError(`路径越出 .Superwork: ${relativePath}`);
  }
  return resolved;
}

async function readRawDocument(projectDir: string, relativePath: string): Promise<unknown> {
  const resolved = await resolveSuperworkFile(projectDir, relativePath);
  const raw = await readFile(resolved, "utf8");
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new DocumentValidationError(`JSON 无效 ${relativePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function readRawDocumentIfExists(projectDir: string, relativePath: string): Promise<unknown | undefined> {
  try {
    return await readRawDocument(projectDir, relativePath);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

async function readRawBytes(projectDir: string, relativePath: string): Promise<Buffer> {
  const resolved = await resolveSuperworkFile(projectDir, relativePath);
  return readFile(resolved);
}

function assertDocumentIdentity(kind: DocumentKind, id: string, content: unknown): void {
  if (!isRecord(content)) throw new DocumentValidationError(`${kind} 文档必须是 JSON 对象`);
  if (kind === "project") {
    if (typeof content.id !== "string" || !content.id.trim()) {
      throw new DocumentValidationError("project.json 缺少 id");
    }
    return;
  }
  if (content.id !== id) {
    throw new DocumentValidationError(`${kind} 文档 id「${String(content.id)}」与目标 id「${id}」不一致`);
  }
}

type StagedWrite = {
  relativePath: string;
  target: string;
  temp?: string;
  originalBytes?: Buffer;
  content: unknown;
  remove?: boolean;
};

async function resolveWritableDocumentTarget(projectDir: string, relativePath: string): Promise<string> {
  const dataDir = await realpath(path.join(projectDir, ".Superwork"));
  const target = path.resolve(dataDir, relativePath);
  if (target !== dataDir && !target.startsWith(`${dataDir}${path.sep}`)) {
    throw new DocumentPathError(`路径越出 .Superwork: ${relativePath}`);
  }

  const parent = path.dirname(target);
  await mkdir(parent, { recursive: true });
  const resolvedParent = await realpath(parent);
  if (resolvedParent !== dataDir && !resolvedParent.startsWith(`${dataDir}${path.sep}`)) {
    throw new DocumentPathError(`路径越出 .Superwork: ${relativePath}`);
  }
  return path.join(resolvedParent, path.basename(target));
}

async function prepareStagedWrite(projectDir: string, relativePath: string, content: unknown): Promise<StagedWrite> {
  const target = await resolveWritableDocumentTarget(projectDir, relativePath);
  let originalBytes: Buffer | undefined;
  try {
    originalBytes = await readRawBytes(projectDir, relativePath);
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }
  const temp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  const body = `${JSON.stringify(content, null, 2)}\n`;
  await writeFile(temp, body, "utf8");
  return { relativePath, target, temp, originalBytes, content };
}

async function prepareStagedDelete(projectDir: string, relativePath: string): Promise<StagedWrite> {
  const dataDir = await realpath(path.join(projectDir, ".Superwork"));
  const target = path.resolve(dataDir, relativePath);
  if (target !== dataDir && !target.startsWith(`${dataDir}${path.sep}`)) {
    throw new DocumentPathError(`路径越出 .Superwork: ${relativePath}`);
  }
  return { relativePath, target, originalBytes: await readRawBytes(projectDir, relativePath), content: null, remove: true };
}

async function cleanupPath(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch {
    /* best-effort */
  }
}

/**
 * All-or-none commit: temps already written; rename each into place.
 * On any rename failure, restore originals for files already replaced and remove leftover temps.
 */
async function commitStagedWrites(staged: StagedWrite[]): Promise<void> {
  const committed: StagedWrite[] = [];
  try {
    for (const item of staged) {
      if (item.remove) await unlink(item.target);
      else if (item.temp) await rename(item.temp, item.target);
      committed.push(item);
    }
  } catch (error) {
    const restoreErrors: string[] = [];
    for (const item of committed.reverse()) {
      try {
        if (item.originalBytes) await writeFile(item.target, item.originalBytes);
        else await unlink(item.target);
      } catch (restoreError) {
        restoreErrors.push(
          `${item.relativePath}: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`,
        );
      }
    }
    for (const item of staged) {
      if (item.temp) await cleanupPath(item.temp);
    }
    const detail = error instanceof Error ? error.message : String(error);
    const restoreNote = restoreErrors.length
      ? `；回滚亦不完整：${restoreErrors.join("; ")}`
      : "；已回滚到提交前内容";
    throw new DocumentCommitError(`批量文档提交失败（${detail}）${restoreNote}`, error);
  }
}

async function validateUpdatedProject(projectKey: string, updates: DocumentUpdate[]): Promise<SuperworkProjectData> {
  const { cp, mkdtemp, readdir, rm, stat, writeFile: writeText } = await import("node:fs/promises");
  const os = await import("node:os");
  const projectDir = await resolveProjectDirectory(projectKey);
  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), "superwork-validate-"));
  const stagingProject = path.join(stagingRoot, projectKey);
  try {
    await cp(path.join(projectDir, ".Superwork"), path.join(stagingProject, ".Superwork"), { recursive: true });
    const snapshot = await loadSuperworkProject({ projectName: projectKey });
    for (const environment of snapshot.environments) {
      for (const domain of environment.domains) {
        const relative = path.join(environment.name, "src", domain.name);
        const stagingDomainDir = path.join(stagingProject, relative);
        await mkdir(stagingDomainDir, { recursive: true });
        try {
          const sourceDir = path.join(projectDir, relative);
          const entries = await readdir(sourceDir, { withFileTypes: true });
          const firstFile = entries.find(entry => entry.isFile() && !entry.name.startsWith("."));
          if (firstFile) {
            await cp(path.join(sourceDir, firstFile.name), path.join(stagingDomainDir, firstFile.name));
          } else {
            await writeText(path.join(stagingDomainDir, ".keep"), "");
          }
        } catch {
          await writeText(path.join(stagingDomainDir, ".keep"), "");
        }
      }
    }
    for (const update of updates) {
      const relativePath = documentRelativePath(update.kind, update.id);
      if (update.remove) {
        await rm(path.join(stagingProject, ".Superwork", relativePath), { force: true });
        continue;
      }
      assertDocumentIdentity(update.kind, update.id, update.content);
      const staged = await prepareStagedWrite(stagingProject, relativePath, update.content);
      if (staged.temp) await rename(staged.temp, staged.target);
    }
    const stagedSnapshot = await loadSuperworkProject({ root: stagingProject, projectName: projectKey });
    for (const environment of stagedSnapshot.environments) {
      for (const domain of environment.domains) {
        const directory = path.join(stagingProject, environment.name, "src", domain.name);
        await mkdir(directory, { recursive: true });
        if ((await readdir(directory)).length === 0) await writeText(path.join(directory, ".keep"), "");
      }
    }
    try {
      const agents = path.join(projectDir, "AGENTS.md");
      await stat(agents);
      await cp(agents, path.join(stagingProject, "AGENTS.md"));
    } catch {
      /* optional */
    }
    return await loadSuperworkProject({ root: stagingProject, projectName: projectKey });
  } finally {
    await rm(stagingRoot, { recursive: true, force: true });
  }
}

async function readDocumentUnlocked(options: {
  projectKey: string;
  kind: DocumentKind;
  id: string;
}): Promise<DocumentRevision> {
  const projectDir = await resolveProjectDirectory(options.projectKey);
  const relativePath = documentRelativePath(options.kind, options.id);
  const content = await readRawDocument(projectDir, relativePath);
  if (options.kind !== "project") {
    const snapshot = await loadSuperworkProject({ projectName: options.projectKey });
    if (options.kind === "environment" && !snapshot.environments.some(env => env.id === options.id)) {
      throw new DocumentPathError(`Environment 不在项目文档中: ${options.id}`);
    }
    if (options.kind === "domain" && !snapshot.environments.some(env => env.domains.some(domain => domain.id === options.id))) {
      throw new DocumentPathError(`Domain 不在项目文档中: ${options.id}`);
    }
  } else {
    await loadSuperworkProject({ projectName: options.projectKey });
  }
  return {
    projectKey: options.projectKey,
    kind: options.kind,
    id: options.id,
    relativePath: `.Superwork/${relativePath}`,
    revision: contentRevision(content),
    content,
  };
}

async function readProjectSnapshotUnlocked(
  projectKey: string,
): Promise<SuperworkProjectData & { documents: DocumentRevision[] }> {
  const snapshot = await loadSuperworkProject({ projectName: projectKey });
  const documents: DocumentRevision[] = [
    await readDocumentUnlocked({ projectKey, kind: "project", id: "project" }),
  ];
  for (const environment of snapshot.environments) {
    documents.push(await readDocumentUnlocked({ projectKey, kind: "environment", id: environment.id }));
    for (const domain of environment.domains) {
      documents.push(await readDocumentUnlocked({ projectKey, kind: "domain", id: domain.id }));
    }
  }
  return { ...snapshot, documents };
}

function documentRefForTarget(target: EntityTarget): { kind: DocumentKind; id: string } {
  if (target.kind === "project") return { kind: "project", id: "project" };
  if (target.kind === "environment") return { kind: "environment", id: target.id };
  if (target.kind === "domain" || target.kind === "data" || target.kind === "feature" || target.kind === "interface") {
    return { kind: "domain", id: target.kind === "domain" ? target.id : target.domainId };
  }
  throw new DocumentPathError("不支持的文档实体类型");
}

function targetRecord(document: unknown, target: EntityTarget): Record<string, unknown> {
  if (!isRecord(document)) throw new DocumentValidationError("目标文档必须是 JSON 对象");
  if (target.kind === "project") return document;
  if (target.kind === "environment") return document;
  if (target.kind === "domain") return document;
  const domain = document as Record<string, unknown>;
  const collectionName = target.kind === "data" ? "data" : target.kind === "feature" ? "features" : "interfaces";
  const collection = domain[collectionName];
  if (!Array.isArray(collection)) throw new DocumentValidationError(`Domain 缺少 ${collectionName} 列表`);
  const entity = collection.find(item => isRecord(item) && item.id === target.id);
  if (!isRecord(entity)) throw new DocumentPathError(`找不到 ${target.kind} 实体: ${target.id}`);
  return entity;
}

function allowedFields(target: EntityTarget): Set<string> {
  switch (target.kind) {
    case "project": return new Set(["name", "startupInstructionsMarkdown"]);
    case "environment": return new Set(["name", "introduction"]);
    case "domain": return new Set(["name", "intro"]);
    case "data": return new Set(["title", "subtitle", "fields", "descriptionMarkdown"]);
    case "feature": return new Set(["title", "sections"]);
    case "interface": return new Set(["title", "subtitle", "descriptionMarkdown", "operations"]);
  }
}

function conciseEntity(target: EntityTarget, document: unknown): unknown {
  const record = targetRecord(document, target);
  if (target.kind === "project") {
    return {
      id: record.id,
      name: record.name,
      startupInstructionsMarkdown: record.startupInstructionsMarkdown,
    };
  }
  if (target.kind === "environment") {
    return { id: record.id, name: record.name, introduction: record.introduction, domainIds: record.domainIds };
  }
  if (target.kind === "domain") {
    return {
      id: record.id,
      environmentId: record.environmentId,
      name: record.name,
      intro: record.intro,
      data: Array.isArray(record.data) ? record.data.filter(isRecord).map(item => ({ id: item.id, title: item.title })) : [],
      features: Array.isArray(record.features) ? record.features.filter(isRecord).map(item => ({ id: item.id, title: item.title })) : [],
      interfaces: Array.isArray(record.interfaces) ? record.interfaces.filter(isRecord).map(item => ({ id: item.id, title: item.title, subtitle: item.subtitle })) : [],
    };
  }
  return record;
}

export type ProjectMapScope = { kind: "environment" | "domain"; id: string };

async function readProjectMapUnlocked(
  projectKey: string,
  options: { scope?: ProjectMapScope; includeGraph?: boolean; includeDiagnostics?: boolean } = {},
) {
  const snapshot = await readProjectSnapshotUnlocked(projectKey);
  const includeEntityIndex = Boolean(options.scope);
  let environments = snapshot.environments;
  if (options.scope?.kind === "environment") {
    environments = snapshot.environments.filter(environment => environment.id === options.scope?.id);
    if (!environments.length) throw new DocumentPathError(`找不到 Environment: ${options.scope.id}`);
  } else if (options.scope?.kind === "domain") {
    const owner = snapshot.environments.find(environment => environment.domains.some(domain => domain.id === options.scope?.id));
    if (!owner) throw new DocumentPathError(`找不到 Domain: ${options.scope.id}`);
    environments = [{ ...owner, domains: owner.domains.filter(domain => domain.id === options.scope?.id) }];
  }
  return {
    project: {
      id: snapshot.project.id,
      name: snapshot.project.name,
      environmentIds: environments.map(environment => environment.id),
    },
    environments: environments.map(environment => ({
      id: environment.id,
      name: environment.name,
      domains: environment.domains.map(domain => ({
        id: domain.id,
        name: domain.name,
        ...(includeEntityIndex ? {
          data: domain.data.map(item => ({ id: item.id, title: item.title })),
          features: domain.features.map(item => ({ id: item.id, title: item.title })),
          interfaces: domain.interfaces.map(item => ({ id: item.id, title: item.title, subtitle: item.subtitle })),
        } : {}),
      })),
    })),
    ...(options.includeGraph ? { graph: {
      externalEnvironments: snapshot.project.projectGraph.externalEnvironments,
      callbackRelations: snapshot.project.projectGraph.callbackRelations,
      interfaces: snapshot.project.projectGraph.interfaces.map(item => ({
        interfaceId: item.interfaceId,
        title: item.title,
        definitionDomainId: item.definitionDomainId,
        callers: item.callers,
        ...(item.bidirectional ? { bidirectional: true } : {}),
      })),
    } } : {}),
    diagnostics: options.includeDiagnostics
      ? { errors: snapshot.rootErrors, warnings: snapshot.rootWarnings }
      : { errors: snapshot.rootErrors.length, warnings: snapshot.rootWarnings.length },
  };
}

async function readEntityUnlocked(projectKey: string, target: EntityTarget) {
  const ref = documentRefForTarget(target);
  const document = await readDocumentUnlocked({ projectKey, ...ref });
  let source = document.content;
  if (target.kind === "domain" || target.kind === "data" || target.kind === "feature" || target.kind === "interface") {
    if (target.kind === "domain") {
      const snapshot = await loadSuperworkProject({ projectName: projectKey });
      const domain = snapshot.environments.flatMap(environment => environment.domains).find(item => item.id === target.id);
      if (!domain) throw new DocumentPathError(`找不到 Domain: ${target.id}`);
      source = {
        id: domain.id,
        environmentId: domain.environmentId,
        name: domain.name,
        intro: domain.intro,
        data: domain.data,
        features: domain.features,
        interfaces: domain.interfaces,
      };
    } else {
      if (!isRecord(source)) throw new DocumentValidationError("Domain 文档必须是 JSON 对象");
      const domain = source;
      if (domain.id !== target.domainId) throw new DocumentPathError(`Domain ID 不匹配: ${target.domainId}`);
      const collectionName = target.kind === "data" ? "data" : target.kind === "feature" ? "features" : "interfaces";
      const collection = domain[collectionName];
      if (!Array.isArray(collection)) throw new DocumentValidationError(`Domain 缺少 ${collectionName} 列表`);
      source = collection.find(item => isRecord(item) && item.id === target.id);
      if (!isRecord(source)) throw new DocumentPathError(`找不到 ${target.kind} 实体: ${target.id}`);
    }
  }
  return {
    target,
    entity: target.kind === "data" || target.kind === "feature" || target.kind === "interface"
      ? source
      : conciseEntity(target, source),
  };
}

async function readEntityContextUnlocked(projectKey: string, target: EntityTarget) {
  const snapshot = await loadSuperworkProject({ projectName: projectKey });
  const allDomains = snapshot.environments.flatMap(environment => environment.domains);
  let entity: unknown;
  let domainIds: Set<string>;
  if (target.kind === "project") {
    entity = conciseEntity(target, snapshot.project);
    domainIds = new Set(allDomains.map(domain => domain.id));
  } else if (target.kind === "environment") {
    const environment = snapshot.environments.find(item => item.id === target.id);
    if (!environment) throw new DocumentPathError(`找不到 Environment: ${target.id}`);
    entity = conciseEntity(target, environment);
    domainIds = new Set(environment.domains.map(domain => domain.id));
  } else {
    const domainId = target.kind === "domain" ? target.id : target.domainId;
    const domain = allDomains.find(item => item.id === domainId);
    if (!domain) throw new DocumentPathError(`找不到 Domain: ${domainId}`);
    if (target.kind === "domain") entity = conciseEntity(target, domain);
    else {
      const collection = target.kind === "data" ? domain.data : target.kind === "feature" ? domain.features : domain.interfaces;
      entity = collection.find(item => item.id === target.id);
      if (!entity) throw new DocumentPathError(`找不到 ${target.kind} 实体: ${target.id}`);
    }
    domainIds = new Set([domain.id]);
  }

  const interfaceBindings = snapshot.project.projectGraph.interfaces.filter(binding =>
    (target.kind !== "interface" || binding.interfaceId === target.id)
    && (domainIds.has(binding.definitionDomainId) || binding.callers.some(caller => Boolean(caller.domainId && domainIds.has(caller.domainId)))),
  );
  let matchTerms: Set<string>;
  if (target.kind === "interface") {
    const iface = entity as { id: string; title?: string; subtitle?: string };
    matchTerms = new Set([iface.id, iface.title, iface.subtitle].filter((term): term is string => Boolean(term)));
  } else {
    matchTerms = new Set<string>(domainIds);
    for (const domain of allDomains) if (domainIds.has(domain.id)) matchTerms.add(domain.name);
  }
  const relevant = (message: string) => [...matchTerms].some(term => term && message.includes(`「${term}」`));
  return {
    entity,
    context: {
      interfaceBindings,
      diagnostics: {
        errors: snapshot.rootErrors.filter(relevant),
        warnings: snapshot.rootWarnings.filter(relevant),
      },
    },
  };
}

async function applyProjectPatchLocked(
  projectKey: string,
  changes: ProjectPatch[],
) {
  if (!changes.length) throw new DocumentValidationError("补丁 changes 不能为空");
  const documents = new Map<string, DocumentUpdate>();
  const touched: Array<Record<string, unknown>> = [];

  const loadForPatch = async (ref: { kind: DocumentKind; id: string }): Promise<Record<string, unknown>> => {
    const key = `${ref.kind}:${ref.id}`;
    const existing = documents.get(key);
    if (existing) return existing.content as Record<string, unknown>;
    const current = await readDocumentUnlocked({ projectKey, ...ref });
    const update: DocumentUpdate = { projectKey, ...ref, expectedRevision: current.revision, content: current.content };
    documents.set(key, update);
    if (!isRecord(update.content)) throw new DocumentValidationError(`${current.relativePath} 必须是 JSON 对象`);
    return update.content;
  };

  for (const change of changes) {
    if (change.op === "set_external_environments") {
      const projectDocument = await loadForPatch({ kind: "project", id: "project" });
      const projectGraph = projectDocument.projectGraph;
      if (!isRecord(projectGraph) || !Array.isArray(projectGraph.environments)) {
        throw new DocumentValidationError("项目文档缺少 projectGraph Environment 列表");
      }
      const seen = new Set<string>();
      for (const external of change.externalEnvironments) {
        const id = external.id.trim();
        const name = external.name.trim();
        if (!id || !name || /[\\/\0]/u.test(id) || id === "." || id === "..") {
          throw new DocumentValidationError("外部 Environment 的 id 和 name 必须是非空的安全名称");
        }
        if (seen.has(id)) throw new DocumentValidationError(`外部 Environment ID「${id}」重复`);
        if ((projectGraph.environments as unknown[]).some(item => isRecord(item) && item.id === id)) {
          throw new DocumentValidationError(`外部 Environment ID「${id}」与项目内部 Environment 冲突`);
        }
        seen.add(id);
      }
      projectGraph.externalEnvironments = change.externalEnvironments.map(item => ({ id: item.id.trim(), name: item.name.trim() }));
      touched.push({ op: change.op, externalEnvironmentIds: [...seen] });
      continue;
    }

    if (change.op === "set_callback_relations") {
      const projectDocument = await loadForPatch({ kind: "project", id: "project" });
      const projectGraph = projectDocument.projectGraph;
      if (!isRecord(projectGraph) || !Array.isArray(projectGraph.domains)) throw new DocumentValidationError("项目文档缺少 projectGraph.domains 列表");
      const domains = new Map((projectGraph.domains as unknown[]).filter(isRecord).map(domain => [String(domain.id), domain]));
      const ids = new Set<string>();
      const domainPairs = new Set<string>();
      for (const relation of change.callbackRelations) {
        const id = relation.id.trim();
        const callbacks = relation.callbacks.map(callback => callback.trim());
        if (!id || ids.has(id)) throw new DocumentValidationError(`回调关系 ID「${id || "（空）"}」为空或重复`);
        ids.add(id);
        if (!callbacks.length || callbacks.some(callback => !callback)) throw new DocumentValidationError(`回调关系「${id}」必须列出实际回调名称`);
        const [firstDomainId, secondDomainId] = relation.domainIds;
        const from = domains.get(firstDomainId);
        const to = domains.get(secondDomainId);
        if (!from || !to) throw new DocumentValidationError(`回调关系「${id}」引用了不存在的 Domain`);
        if (firstDomainId === secondDomainId) throw new DocumentValidationError(`回调关系「${id}」不能连接 Domain 自身`);
        if (from.environmentId !== to.environmentId) throw new DocumentValidationError(`回调关系「${id}」必须位于同一个 Environment`);
        const pair = [firstDomainId, secondDomainId].sort().join("\0");
        if (domainPairs.has(pair)) throw new DocumentValidationError(`Domain「${firstDomainId}」与「${secondDomainId}」只能有一条回调关系，请合并其回调名称`);
        domainPairs.add(pair);
      }
      projectGraph.callbackRelations = change.callbackRelations.map(relation => ({
        id: relation.id.trim(),
        domainIds: [...relation.domainIds] as [string, string],
        callbacks: relation.callbacks.map(callback => callback.trim()),
      }));
      touched.push({ op: change.op, callbackRelationIds: [...ids] });
      continue;
    }

    if (change.op === "set_field") {
      const ref = documentRefForTarget(change.target);
      const content = await loadForPatch(ref);
      let entity: Record<string, unknown>;
      if (change.target.kind === "environment") entity = content;
      else if (change.target.kind === "domain") entity = content;
      else if (change.target.kind === "project") entity = content;
      else entity = targetRecord(content, change.target);
      if (!allowedFields(change.target).has(change.field)) {
        throw new DocumentValidationError(`不允许修改 ${change.target.kind} 的字段 ${change.field}`);
      }
      entity[change.field] = change.value;
      touched.push({ op: change.op, target: change.target, field: change.field });
      continue;
    }

    if (change.op === "set_entity_item_fields") {
      const domain = await loadForPatch({ kind: "domain", id: change.domainId });
      if (domain.id !== change.domainId) throw new DocumentPathError(`Domain ID 不匹配: ${change.domainId}`);
      const collectionName = change.entityKind === "data" ? "data" : change.entityKind === "feature" ? "features" : "interfaces";
      const collection = domain[collectionName];
      if (!Array.isArray(collection)) throw new DocumentValidationError(`Domain 缺少 ${collectionName} 列表`);
      const entity = collection.find(item => isRecord(item) && item.id === change.entityId);
      if (!isRecord(entity)) throw new DocumentPathError(`找不到 ${change.entityKind} 实体: ${change.entityId}`);
      const expectedCollection = change.entityKind === "data" ? "fields" : change.entityKind === "feature" ? "sections" : "operations";
      if (change.collection !== expectedCollection) {
        throw new DocumentValidationError(`${change.entityKind} 的子项集合必须为 ${expectedCollection}`);
      }
      const items = entity[change.collection];
      if (!Array.isArray(items)) throw new DocumentValidationError(`${change.entityKind}「${change.entityId}」缺少 ${change.collection} 列表`);
      const keyField = change.collection === "sections" ? "title" : "name";
      const matches = items.filter(item => isRecord(item) && item[keyField] === change.itemKey);
      if (matches.length !== 1) throw new DocumentPathError(`${change.collection} 子项「${change.itemKey}」必须唯一匹配，实际匹配 ${matches.length} 项`);
      const allowedItemFields = change.collection === "fields"
        ? new Set(["name", "type", "required", "description"])
        : change.collection === "sections"
          ? new Set(["title", "contentMarkdown"])
          : new Set(["name", "input", "output", "description", "inputExample", "outputExample"]);
      const changedFields = Object.keys(change.changes);
      if (!changedFields.length || changedFields.some(field => !allowedItemFields.has(field))) {
        throw new DocumentValidationError(`${change.collection} 子项补丁字段为空或不受支持`);
      }
      Object.assign(matches[0], change.changes);
      touched.push({ op: change.op, entityKind: change.entityKind, domainId: change.domainId, entityId: change.entityId, collection: change.collection, itemKey: change.itemKey, fields: changedFields });
      continue;
    }

    if (change.op === "add_domain") {
      if (!isRecord(change.domain)) throw new DocumentValidationError("新增 Domain 必须包含 Domain 文档");
      const domainId = typeof change.domain.id === "string" ? change.domain.id.trim() : "";
      const domainName = typeof change.domain.name === "string" ? change.domain.name.trim() : "";
      if (!domainId || !domainName || /[\\/\0]/u.test(domainId) || /[\\/\0]/u.test(domainName) || domainId === "." || domainId === ".." || domainName === "." || domainName === "..") {
        throw new DocumentValidationError("新增 Domain 的 id 与 name 必须是安全的单层目录名");
      }
      if (change.domain.environmentId !== change.environmentId
        || !Array.isArray(change.domain.data) || !Array.isArray(change.domain.features) || !Array.isArray(change.domain.interfaces)) {
        throw new DocumentValidationError("新增 Domain 必须指定正确的 environmentId，并包含 data、features、interfaces 数组");
      }
      if (!/^#[0-9a-f]{6}$/i.test(change.accent)) throw new DocumentValidationError("Domain accent 必须是六位十六进制颜色");
      const domainKey = `domain:${domainId}`;
      if (documents.has(domainKey)) throw new DocumentValidationError(`本批补丁重复操作 Domain「${domainId}」`);
      const environment = await loadForPatch({ kind: "environment", id: change.environmentId });
      const projectDocument = await loadForPatch({ kind: "project", id: "project" });
      if (!Array.isArray(environment.domainIds)) throw new DocumentValidationError(`Environment「${change.environmentId}」缺少 domainIds 列表`);
      const projectGraph = projectDocument.projectGraph;
      if (!isRecord(projectGraph) || !Array.isArray(projectGraph.domains)) throw new DocumentValidationError("项目文档缺少 projectGraph.domains 列表");
      if (environment.domainIds.includes(domainId) || (projectGraph.domains as unknown[]).some(item => isRecord(item) && item.id === domainId)) {
        throw new DocumentValidationError(`Domain「${domainId}」已经存在`);
      }
      environment.domainIds.push(domainId);
      (projectGraph.domains as unknown[]).push({ id: domainId, environmentId: change.environmentId, name: domainName, accent: change.accent });
      documents.set(domainKey, { projectKey, kind: "domain", id: domainId, expectedRevision: null, content: change.domain });
      touched.push({ op: change.op, domainId, environmentId: change.environmentId });
      continue;
    }

    if (change.op === "remove_domain") {
      const domain = await loadForPatch({ kind: "domain", id: change.domainId });
      if (!Array.isArray(domain.data) || !Array.isArray(domain.features) || !Array.isArray(domain.interfaces)) {
        throw new DocumentValidationError(`Domain「${change.domainId}」文档格式无效`);
      }
      if (domain.data.length || domain.features.length || domain.interfaces.length) {
        throw new DocumentValidationError(`Domain「${change.domainId}」仍包含实体；请先迁移或删除 Data、Feature、Interface`);
      }
      const environmentId = typeof domain.environmentId === "string" ? domain.environmentId : "";
      const environment = await loadForPatch({ kind: "environment", id: environmentId });
      const projectDocument = await loadForPatch({ kind: "project", id: "project" });
      if (!Array.isArray(environment.domainIds)) throw new DocumentValidationError(`Environment「${environmentId}」缺少 domainIds 列表`);
      const projectGraph = projectDocument.projectGraph;
      if (!isRecord(projectGraph) || !Array.isArray(projectGraph.domains) || !Array.isArray(projectGraph.interfaces)) {
        throw new DocumentValidationError("项目文档缺少 Domain 或 Interface 图清单");
      }
      const referenced = (projectGraph.interfaces as unknown[]).some(item => isRecord(item)
        && (item.definitionDomainId === change.domainId
          || (Array.isArray(item.callers) && item.callers.some(caller => isRecord(caller) && caller.domainId === change.domainId))));
      if (referenced) throw new DocumentValidationError(`Domain「${change.domainId}」仍被项目图 Interface 引用`);
      const callbackReferenced = Array.isArray(projectGraph.callbackRelations) && (projectGraph.callbackRelations as unknown[]).some(item => isRecord(item)
        && Array.isArray(item.domainIds) && item.domainIds.includes(change.domainId));
      if (callbackReferenced) throw new DocumentValidationError(`Domain「${change.domainId}」仍被项目图回调关系引用`);
      environment.domainIds = environment.domainIds.filter(id => id !== change.domainId);
      projectGraph.domains = (projectGraph.domains as unknown[]).filter(item => !isRecord(item) || item.id !== change.domainId);
      const update = documents.get(`domain:${change.domainId}`);
      if (!update) throw new DocumentValidationError(`找不到 Domain 文档更新记录「${change.domainId}」`);
      update.remove = true;
      update.content = null;
      touched.push({ op: change.op, domainId: change.domainId, environmentId });
      continue;
    }

    const domainRef = { kind: "domain" as const, id: change.domainId };
    const domainDocument = await loadForPatch(domainRef);
    if (domainDocument.id !== change.domainId) throw new DocumentPathError(`Domain 文档 ID 不匹配: ${change.domainId}`);
    const domain = domainDocument;
    const collectionName = change.entityKind === "data" ? "data" : change.entityKind === "feature" ? "features" : "interfaces";
    if (!Array.isArray(domain[collectionName])) throw new DocumentValidationError(`Domain 缺少 ${collectionName} 列表`);
    const collection = domain[collectionName] as unknown[];

    if (change.op === "upsert_entity") {
      if (!isRecord(change.entity) || typeof change.entity.id !== "string" || !change.entity.id) {
        throw new DocumentValidationError("新增或替换实体必须包含非空稳定 id");
      }
      const entity = change.entity;
      const entityId = entity.id;
      const entityIndex = collection.findIndex(item => isRecord(item) && item.id === entityId);
      if (entityIndex < 0) collection.push(entity);
      else collection[entityIndex] = entity;
      if (change.entityKind === "interface") {
        if (!change.interfaceBinding) throw new DocumentValidationError("写入 Interface 必须同时提供 interfaceBinding");
        if (change.interfaceBinding.definitionDomainId !== change.domainId) {
          throw new DocumentValidationError("Interface 的定义 Domain 必须与目标 Domain 相同");
        }
        const projectDocument = await loadForPatch({ kind: "project", id: "project" });
        const projectGraph = projectDocument.projectGraph;
        if (!isRecord(projectGraph) || !Array.isArray(projectGraph.interfaces)) {
          throw new DocumentValidationError("项目文档缺少 projectGraph.interfaces 列表");
        }
        const links = projectGraph.interfaces as unknown[];
        const binding = {
          interfaceId: entityId,
          definitionDomainId: change.interfaceBinding.definitionDomainId,
          callers: change.interfaceBinding.callers,
          ...(change.interfaceBinding.bidirectional ? { bidirectional: true } : {}),
        };
        const linkIndex = links.findIndex(item => isRecord(item) && item.interfaceId === entityId);
        if (linkIndex < 0) links.push(binding);
        else links[linkIndex] = binding;
        touched.push({ op: "bind_interface", interfaceId: entityId, definitionDomainId: change.domainId });
      }
      touched.push({ op: change.op, entityKind: change.entityKind, domainId: change.domainId, entityId });
      continue;
    }

    const entityIndex = collection.findIndex(item => isRecord(item) && item.id === change.entityId);
    if (entityIndex < 0) throw new DocumentPathError(`找不到 ${change.entityKind} 实体: ${change.entityId}`);
    collection.splice(entityIndex, 1);
    if (change.entityKind === "interface") {
      const projectDocument = await loadForPatch({ kind: "project", id: "project" });
      const projectGraph = projectDocument.projectGraph;
      if (!isRecord(projectGraph) || !Array.isArray(projectGraph.interfaces)) {
        throw new DocumentValidationError("项目文档缺少 projectGraph.interfaces 列表");
      }
      projectGraph.interfaces = (projectGraph.interfaces as unknown[]).filter(item => !isRecord(item) || item.interfaceId !== change.entityId);
    }
    touched.push({ op: change.op, entityKind: change.entityKind, domainId: change.domainId, entityId: change.entityId });
  }

  const updates = [...documents.values()];
  const updated = await applyUpdatesLocked(updates);
  const snapshot = await loadSuperworkProject({ projectName: projectKey });
  return {
    applied: touched,
    updated: updated.map(({ kind, id }) => ({ kind, id })),
    diagnostics: { errors: snapshot.rootErrors, warnings: snapshot.rootWarnings },
  };
}

async function applyUpdatesLocked(updates: DocumentUpdate[]): Promise<DocumentUpdateResult[]> {
  if (updates.length === 0) throw new DocumentValidationError("更新列表不能为空");
  const projectKeys = new Set(updates.map(item => item.projectKey));
  if (projectKeys.size !== 1) throw new DocumentValidationError("批量更新必须针对同一项目");
  const projectKey = updates[0].projectKey;
  const projectDir = await resolveProjectDirectory(projectKey);

  for (const update of updates) {
    const relativePath = documentRelativePath(update.kind, update.id);
    const current = await readRawDocumentIfExists(projectDir, relativePath);
    if (update.expectedRevision === null) {
      if (current !== undefined) {
        throw new DocumentConflictError(
          `文档已存在，不能按创建操作覆盖: ${relativePath}`,
          contentRevision(current),
        );
      }
      continue;
    }
    if (current === undefined) {
      throw new DocumentConflictError(`文档已不存在，请重新读取项目后再更新: ${relativePath}`, "missing");
    }
    const currentRevision = contentRevision(current);
    if (currentRevision !== update.expectedRevision) {
      throw new DocumentConflictError(
        `文档修订冲突: ${relativePath}（请先重新读取后再写入）`,
        currentRevision,
      );
    }
    if (!update.remove) assertDocumentIdentity(update.kind, update.id, update.content);
  }

  try {
    await validateUpdatedProject(projectKey, updates);
  } catch (error) {
    if (
      error instanceof DocumentConflictError
      || error instanceof DocumentPathError
      || error instanceof DocumentValidationError
      || error instanceof DocumentCommitError
    ) {
      throw error;
    }
    throw new DocumentValidationError(error instanceof Error ? error.message : String(error));
  }

  const staged: StagedWrite[] = [];
  try {
    for (const update of updates) {
      const relativePath = documentRelativePath(update.kind, update.id);
      staged.push(update.remove
        ? await prepareStagedDelete(projectDir, relativePath)
        : await prepareStagedWrite(projectDir, relativePath, update.content));
    }
    await commitStagedWrites(staged);
  } catch (error) {
    for (const item of staged) if (item.temp) await cleanupPath(item.temp);
    if (error instanceof DocumentCommitError || error instanceof DocumentPathError) throw error;
    throw new DocumentCommitError(
      `批量文档提交失败：${error instanceof Error ? error.message : String(error)}`,
      error,
    );
  }

  return updates.map(update => ({
    projectKey,
    kind: update.kind,
    id: update.id,
    relativePath: `.Superwork/${documentRelativePath(update.kind, update.id)}`,
    revision: update.remove ? "deleted" : contentRevision(update.content),
  }));
}

export async function listProjectsForMcp(root?: string) {
  return listLocalProjects(root);
}

/**
 * UI/API project snapshot reader. Shares the project-level queue with MCP writes so
 * callers never observe a mid-batch document set. Returns only SuperworkProjectData.
 */
export async function loadQueuedSuperworkProject(projectKey: string): Promise<SuperworkProjectData> {
  return enqueueProjectOp(projectKey, () => loadSuperworkProject({ projectName: projectKey }));
}

export async function readDocument(options: {
  projectKey: string;
  kind: DocumentKind;
  id: string;
}): Promise<DocumentRevision> {
  return enqueueProjectOp(options.projectKey, () => readDocumentUnlocked(options));
}

export async function readProjectSnapshot(projectKey: string): Promise<SuperworkProjectData & { documents: DocumentRevision[] }> {
  return enqueueProjectOp(projectKey, () => readProjectSnapshotUnlocked(projectKey));
}

export async function readProjectMap(projectKey: string, options: { scope?: ProjectMapScope; includeGraph?: boolean; includeDiagnostics?: boolean } = {}) {
  return enqueueProjectOp(projectKey, () => readProjectMapUnlocked(projectKey, options));
}

export async function readEntity(projectKey: string, target: EntityTarget) {
  return enqueueProjectOp(projectKey, () => readEntityUnlocked(projectKey, target));
}

export async function readEntityContext(projectKey: string, target: EntityTarget) {
  return enqueueProjectOp(projectKey, () => readEntityContextUnlocked(projectKey, target));
}

export async function applyProjectPatch(
  projectKey: string,
  changes: ProjectPatch[],
) {
  return enqueueProjectOp(projectKey, () => applyProjectPatchLocked(projectKey, changes));
}

export async function updateDocuments(updates: DocumentUpdate[]): Promise<DocumentUpdateResult[]> {
  if (updates.length === 0) throw new DocumentValidationError("更新列表不能为空");
  const projectKey = updates[0].projectKey;
  return enqueueProjectOp(projectKey, () => applyUpdatesLocked(updates));
}

export async function updateDocument(update: DocumentUpdate): Promise<DocumentUpdateResult> {
  const [result] = await updateDocuments([update]);
  return result;
}
