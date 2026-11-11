import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadSuperworkProject, resolveProjectDirectory } from "../ProjectData/localWorkspaceData";

export type TestSourceScope = `project:${string}` | `environment:${string}` | `domain:${string}` | `interface:${string}`;
export type TestSourceFingerprints = Record<string, string>;

function digest(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function addPaths(target: Set<string>, paths: Iterable<string>): void {
  for (const item of paths) target.add(item.split(path.sep).join("/"));
}

function targetKey(kind: string, id: string): string {
  return `${kind}:${id}`;
}

const PROJECT_WIDE_FILES = [
  ".Superwork/project.json",
  ".Superwork/domains/project-validation.json",
];
const TEST_RUNTIME_CONFIG_FILES = [
  "package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb",
  "pyproject.toml", "poetry.lock", "requirements.txt", "Pipfile", "Pipfile.lock", "pytest.ini", "tox.ini",
  "Cargo.toml", "Cargo.lock", "go.mod", "go.sum", "composer.json", "composer.lock",
];

export async function captureTestSourceFingerprints(projectKey: string): Promise<{ projectId: string; fingerprints: TestSourceFingerprints; revision: string }> {
  const root = await resolveProjectDirectory(projectKey);
  const snapshot = await loadSuperworkProject({ root, includeSourceLineCounts: false });

  const filesByScope = new Map<string, Set<string>>();
  const allSourceFiles = new Set(snapshot.environments.flatMap(environment => environment.domains.flatMap(domain => domain.sourceInventory.map(file => file.path))));
  const allTestFiles = new Set<string>();
  const scopes: TestSourceScope[] = [`project:${snapshot.project.id}`];
  for (const environment of snapshot.environments) {
    scopes.push(`environment:${environment.id}`);
    for (const domain of environment.domains) {
      scopes.push(`domain:${domain.id}`);
      for (const contract of domain.interfaces) scopes.push(`interface:${contract.id}`);
    }
  }
  for (const externalEnvironment of snapshot.project.projectGraph.externalEnvironments) {
    for (const contract of externalEnvironment.interfaces) scopes.push(`interface:${contract.id}`);
  }
  for (const scope of scopes) filesByScope.set(scope, new Set());

  addPaths(filesByScope.get(`project:${snapshot.project.id}`)!, allSourceFiles);
  for (const environment of snapshot.environments) {
    const environmentDocument = environment.file.startsWith(".Superwork/") ? environment.file : `.Superwork/environments/${environment.file}`;
    addPaths(filesByScope.get(`environment:${environment.id}`)!, [environmentDocument]);
    const envFiles = filesByScope.get(`environment:${environment.id}`)!;
    for (const domain of environment.domains) {
      const domainDocument = `.Superwork/domains/${domain.id}.json`;
      addPaths(filesByScope.get(`project:${snapshot.project.id}`)!, [environmentDocument, domainDocument]);
      addPaths(envFiles, [domainDocument]);
      addPaths(filesByScope.get(`domain:${domain.id}`)!, [environmentDocument, domainDocument]);
      addPaths(envFiles, domain.sourceInventory.map(file => file.path));
      const domainFiles = filesByScope.get(`domain:${domain.id}`)!;
      addPaths(domainFiles, domain.sourceInventory.map(file => file.path));
      for (const contract of domain.interfaces) {
        const interfaceFiles = filesByScope.get(`interface:${contract.id}`)!;
        addPaths(interfaceFiles, domain.sourceInventory.map(file => file.path));
        addPaths(interfaceFiles, [domainDocument, environmentDocument]);
      }
    }
  }

  const domainsById = new Map(snapshot.environments.flatMap(environment => environment.domains.map(domain => [domain.id, { environment, domain }] as const)));
  for (const externalEnvironment of snapshot.project.projectGraph.externalEnvironments) {
    for (const contract of externalEnvironment.interfaces) {
      const interfaceFiles = filesByScope.get(`interface:${contract.id}`)!;
      addPaths(interfaceFiles, [".Superwork/project.json"]);
      for (const caller of contract.callers) {
        const owner = domainsById.get(caller.domainId);
        if (!owner) continue;
        const domainDocument = `.Superwork/domains/${owner.domain.id}.json`;
        const environmentDocument = owner.environment.file.startsWith(".Superwork/")
          ? owner.environment.file
          : `.Superwork/environments/${owner.environment.file}`;
        addPaths(interfaceFiles, [domainDocument, environmentDocument]);
        addPaths(interfaceFiles, owner.domain.sourceInventory.map(file => file.path));
      }
    }
  }

  const validation = snapshot.environments.flatMap(environment => environment.domains).find(domain => domain.id === "project-validation");
  const catalog = validation?.testCatalog;
  if (!catalog) throw new Error("ProjectValidation 缺少结构化 testCatalog，无法绑定测试证据到源码状态");
  const entries = [...catalog.interfaces, ...catalog.domains, ...catalog.environments, ...catalog.project].filter(entry => entry.execution === "automated");
  const runtimeConfigs = new Set<string>();
  for (const entry of entries) {
    const testFiles = entry.files.map(file => path.posix.join(entry.workingDirectory.replaceAll("\\", "/"), file));
    addPaths(allTestFiles, testFiles);
    for (const configFile of TEST_RUNTIME_CONFIG_FILES) {
      runtimeConfigs.add(path.posix.join(entry.workingDirectory.replaceAll("\\", "/"), configFile));
    }
    for (const target of entry.targets) {
      const key = targetKey(target.kind, target.id);
      const scopeFiles = filesByScope.get(key);
      if (!scopeFiles) throw new Error(`测试目录引用了无法建立源码状态的目标：${key}`);
      addPaths(scopeFiles, testFiles);
    }
  }
  addPaths(filesByScope.get(`project:${snapshot.project.id}`)!, allTestFiles);

  for (const scopeFiles of filesByScope.values()) addPaths(scopeFiles, [...PROJECT_WIDE_FILES, ...runtimeConfigs]);

  const allPaths = new Set([...allSourceFiles, ...allTestFiles, ...PROJECT_WIDE_FILES, ...runtimeConfigs, ...[...filesByScope.values()].flatMap(files => [...files])]);
  const fileDigests = new Map<string, string>();
  await Promise.all([...allPaths].map(async relative => {
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(`${root}${path.sep}`)) throw new Error(`源码状态路径越界：${relative}`);
    try { fileDigests.set(relative, digest(await readFile(absolute))); }
    catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") fileDigests.set(relative, digest("<missing>"));
      else throw error;
    }
  }));

  const fingerprints: TestSourceFingerprints = {};
  for (const [scope, files] of filesByScope) {
    const parts = [...files].sort().map(file => `${file}\0${fileDigests.get(file) ?? digest("<missing>")}`);
    fingerprints[scope] = digest(parts.join("\n"));
  }
  const revision = digest(Object.entries(fingerprints).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}\0${value}`).join("\n"));
  return { projectId: snapshot.project.id, fingerprints, revision };
}

export function isTestCaseFresh(sourceScopes: string[], recorded: TestSourceFingerprints, current: TestSourceFingerprints): boolean {
  return sourceScopes.length > 0 && sourceScopes.every(scope => Boolean(recorded[scope]) && recorded[scope] === current[scope]);
}
