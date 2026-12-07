import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { resolveProjectDirectory } from "./localWorkspaceData";
import { FREE_PORT_LAYOUT_ENGINE_VERSION } from "./freePortLayoutIdentity";

const MAX_LAYOUT_BYTES = 8 * 1024 * 1024;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const dataRoot = () => path.join(process.env.XDG_DATA_HOME || path.join(homedir(), ".local", "share"), "superwork", "graph-layouts");

export type PersistedFreePortLayout = { cacheKey: string; snapshot: { key: string; result: { initial: unknown; optimized: unknown } } };

function isLayoutSnapshot(value: unknown): value is PersistedFreePortLayout {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const persisted = value as Record<string, unknown>;
  if (typeof persisted.cacheKey !== "string" || !persisted.cacheKey || !persisted.snapshot || typeof persisted.snapshot !== "object") return false;
  const snapshot = persisted.snapshot as Record<string, unknown>;
  if (typeof snapshot.key !== "string" || !snapshot.key || !snapshot.result || typeof snapshot.result !== "object") return false;
  const result = snapshot.result as Record<string, unknown>;
  return Boolean(result.initial && typeof result.initial === "object" && result.optimized && typeof result.optimized === "object");
}

async function layoutFile(projectKey: string, scope: string) {
  await resolveProjectDirectory(projectKey);
  if (!scope.trim() || scope.length > 300) throw new Error("布局缓存 scope 无效");
  return path.join(dataRoot(), digest(projectKey).slice(0, 24), `${digest(`${FREE_PORT_LAYOUT_ENGINE_VERSION}:${scope}`)}.json`);
}

export async function readFreePortLayout(projectKey: string, scope: string): Promise<PersistedFreePortLayout | null> {
  const file = await layoutFile(projectKey, scope);
  try {
    const raw = await readFile(file, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isLayoutSnapshot(parsed)) throw new Error("布局缓存内容格式无效");
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function writeFreePortLayout(projectKey: string, scope: string, snapshot: unknown): Promise<void> {
  if (!isLayoutSnapshot(snapshot)) throw new Error("布局快照必须包含 key 和完整 initial/optimized 结果");
  const serialized = `${JSON.stringify(snapshot)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > MAX_LAYOUT_BYTES) throw new Error("布局快照超过 8 MB 限制");
  const target = await layoutFile(projectKey, scope);
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, serialized, { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(temporary, target);
  } catch (error) {
    const { rm } = await import("node:fs/promises");
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}
