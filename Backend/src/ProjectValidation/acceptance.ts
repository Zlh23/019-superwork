import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { SuperworkProjectData } from "../ProjectData/localWorkspaceContract";

// Inspect manifests only. A discovered script never becomes an executable registration by itself.
export async function discoverSuites(root: string, snapshot: SuperworkProjectData) {
  const candidates = [];
  for (const workingDirectory of [".", ...snapshot.environments.map(e => e.name)]) {
    try {
      const file = await realpath(path.resolve(root, workingDirectory, "package.json"));
      if (!file.startsWith(root + path.sep)) continue;
      const pkg = JSON.parse(await readFile(file, "utf8"));
      if (typeof pkg.scripts?.test === "string" && pkg.scripts.test.trim()) {
        candidates.push({ workingDirectory, command: ["npm","test"], files: [], judge: "exit-code", script: pkg.scripts.test });
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  return candidates;
}
