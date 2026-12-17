import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile, realpath } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { observationMethod } from "../ProjectData/acceptanceContract";
import type { TestCatalogEntry, SuperworkProjectData } from "../ProjectData/localWorkspaceContract";
import type { TestCaseResult } from "./testRunContract";

export const observationInput = z.object({
  projectKey: z.string().min(1), testId: z.string().min(1), method: observationMethod,
  environment: z.string().trim().min(1).max(500), actual: z.string().trim().min(1).max(4000),
  evidence: z.string().trim().min(1).max(2000), outcome: z.enum(["passed", "failed"]),
  sourceRevision: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const record = observationInput.extend({
  id: z.string().uuid(), recordedAt: z.string().datetime(), expected: z.string(), fingerprint: z.string(),
});
type Observation = z.infer<typeof record>;
type Manual = Extract<TestCatalogEntry, {execution:"manual"}>;
export const acceptanceResult = z.object({
  method: observationMethod, history: z.array(record), state: z.enum(["passed","failed","stale","untested"]),
});
function fingerprint(entry: Manual, hashes: Record<string,string>) {
  const keys = entry.targets.map(t => t.kind + ":" + t.id);
  if (entry.owner) keys.push("domain:" + entry.owner.domainId);
  return createHash("sha256").update(JSON.stringify([entry, keys.map(key => hashes[key])])).digest("hex");
}
async function history(dir: string): Promise<Observation[]> {
  try { return z.array(record).parse(JSON.parse(await readFile(path.join(dir, "observations.json"), "utf8"))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
export async function appendObservation(dir: string, entry: Manual, hashes: Record<string,string>, input: z.infer<typeof observationInput>) {
  if ((entry.method ?? "human") !== input.method) throw new Error("该测试未登记此验证方式");
  const item = record.parse({ ...input, id: randomUUID(), recordedAt: new Date().toISOString(),
    expected: entry.expectedOutput, fingerprint: fingerprint(entry, hashes) });
  await mkdir(dir, { recursive: true });
  const rows = await history(dir);
  const temp = path.join(dir, item.id + ".tmp");
  await writeFile(temp, JSON.stringify([item, ...rows]), { flag: "wx", mode: 0o600 });
  await rename(temp, path.join(dir, "observations.json"));
  return item;
}
export async function observationResults(dir: string, entries: TestCatalogEntry[], hashes: Record<string,string>) {
  const rows = await history(dir);
  return entries.filter((entry): entry is Manual => entry.execution === "manual").map(entry => {
    const observations = rows.filter(row => row.testId === entry.id);
    const latest = observations[0];
    const state = !latest ? "untested" : latest.fingerprint === fingerprint(entry, hashes) ? latest.outcome : "stale";
    return { id: entry.id, title: entry.title, targets: entry.targets, verification: entry.verification,
      expectedOutput: entry.expectedOutput, ...acceptanceResult.parse({ method: entry.method ?? "human", state, history: observations }) };
  });
}

// Inspect manifests only. A discovered script never becomes an executable registration by itself.
export async function discoverSuites(root: string, snapshot: SuperworkProjectData) {
  const candidates = [];
  for (const workingDirectory of [".", ...snapshot.environments.map(e => e.name)]) {
    try {
      const file = await realpath(path.resolve(root, workingDirectory, "package.json"));
      if (!file.startsWith(root + path.sep)) continue;
      const pkg = JSON.parse(await readFile(file, "utf8"));
      if (typeof pkg.scripts?.test === "string" && pkg.scripts.test.trim()) {
        candidates.push({ workingDirectory, command: ["npm","test"], files: [], script: pkg.scripts.test });
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  return candidates;
}
