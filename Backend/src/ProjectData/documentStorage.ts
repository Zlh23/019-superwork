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
import { DocumentCommitError, DocumentPathError, DocumentValidationError } from "./documentWriteErrors";

/** Injectable filesystem hooks for deterministic commit/rollback verification. */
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

export type StagedDocumentWrite = {
  relativePath: string;
  target: string;
  temp?: string;
  originalBytes?: Buffer;
  content: unknown;
  remove?: boolean;
};

export function documentContentRevision(value: unknown): string {
  const normalized = JSON.stringify(value);
  return createHash("sha256").update(normalized).digest("hex");
}

export function documentRelativePath(kind: "project" | "environment" | "domain" | "test", id: string): string {
  if (!id || id.includes("/") || id.includes("\\") || id.includes("\0") || id.includes("..")) {
    throw new DocumentPathError(`非法文档 ID: ${id}`);
  }
  if (kind === "project") {
    if (id !== "project") throw new DocumentPathError("项目文档 ID 必须为 project");
    return "project.json";
  }
  if (kind === "test") {
    if (id !== "test") throw new DocumentPathError("Test 文档 ID 必须为 test");
    return "test.json";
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

export async function readRawDocument(projectDir: string, relativePath: string): Promise<unknown> {
  const resolved = await resolveSuperworkFile(projectDir, relativePath);
  const raw = await readFile(resolved, "utf8");
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new DocumentValidationError(`JSON 无效 ${relativePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function readRawDocumentIfExists(projectDir: string, relativePath: string): Promise<unknown | undefined> {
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

export async function prepareStagedDocumentWrite(projectDir: string, relativePath: string, content: unknown): Promise<StagedDocumentWrite> {
  const target = await resolveWritableDocumentTarget(projectDir, relativePath);
  let originalBytes: Buffer | undefined;
  try {
    originalBytes = await readRawBytes(projectDir, relativePath);
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }
  const temp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  await writeFile(temp, `${JSON.stringify(content, null, 2)}\n`, "utf8");
  return { relativePath, target, temp, originalBytes, content };
}

export async function prepareStagedDocumentDelete(projectDir: string, relativePath: string): Promise<StagedDocumentWrite> {
  const dataDir = await realpath(path.join(projectDir, ".Superwork"));
  const target = path.resolve(dataDir, relativePath);
  if (target !== dataDir && !target.startsWith(`${dataDir}${path.sep}`)) {
    throw new DocumentPathError(`路径越出 .Superwork: ${relativePath}`);
  }
  return { relativePath, target, originalBytes: await readRawBytes(projectDir, relativePath), content: null, remove: true };
}

export async function cleanupStagedDocumentWrite(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch {
    // Best-effort cleanup after a failed transaction.
  }
}

/** Commit staged document changes as one transaction, restoring prior bytes after a failed rename. */
export async function commitStagedDocumentWrites(staged: StagedDocumentWrite[]): Promise<void> {
  const committed: StagedDocumentWrite[] = [];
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
        restoreErrors.push(`${item.relativePath}: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`);
      }
    }
    for (const item of staged) if (item.temp) await cleanupStagedDocumentWrite(item.temp);
    const detail = error instanceof Error ? error.message : String(error);
    const restoreNote = restoreErrors.length ? `；回滚亦不完整：${restoreErrors.join("; ")}` : "；已回滚到提交前内容";
    throw new DocumentCommitError(`批量文档提交失败（${detail}）${restoreNote}`, error);
  }
}
