import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** projects/ 根目录：本仓库的上一级 */
export const PROJECTS_ROOT = path.resolve(HERE, "../../..");

/** 列出带 docs/__Project.md 的工作目录（跳过本仓库自身） */
export function listProjects(): string[] {
  return fs
    .readdirSync(PROJECTS_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .filter((d) => {
      if (d.name === "010-my-ai-workspace") return false;
      return fs.existsSync(path.join(PROJECTS_ROOT, d.name, "docs", "__Project.md"));
    })
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));
}

export function safeProjectDir(name: string): string | null {
  const trimmed = String(name || "").trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..")) {
    return null;
  }
  const full = path.resolve(PROJECTS_ROOT, trimmed);
  if (full !== path.join(PROJECTS_ROOT, trimmed)) return null;
  return full;
}
