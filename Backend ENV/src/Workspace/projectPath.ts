import fs from "node:fs";
import path from "node:path";
import { PROJECTS_ROOT } from "./catalogRoot";

export function safeProjectDir(name: string): string | null {
  const trimmed = String(name || "").trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..")) {
    return null;
  }
  const full = path.resolve(PROJECTS_ROOT, trimmed);
  if (full !== path.join(PROJECTS_ROOT, trimmed)) return null;
  try {
    if (fs.lstatSync(full).isSymbolicLink()) return null;
  } catch {
    // A missing project remains a valid lookup target and becomes a 404 in loadProject.
  }
  return full;
}
