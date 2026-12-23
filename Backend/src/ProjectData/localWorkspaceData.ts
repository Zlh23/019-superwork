import { testOwnerSchema } from "./acceptanceContract";
import { watch, type FSWatcher } from "node:fs";
import { readFile, realpath, readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { ProjectGraph, ProjectWorkflowGuide, SuperworkData, SuperworkDomain, SuperworkDomainSourceFile, SuperworkEnvironment, SuperworkFeature, SuperworkInterface, SuperworkProjectData, TestCatalog, TestCatalogEntry, TestCatalogTargetKind } from "./localWorkspaceContract";
import type { LocalProjectOption } from "./localWorkspaceContract";
import { parseInterfaceContractMarkdown } from "./interfaceContract";

type ProjectRecord = { schemaVersion: number; id: string; name: string; purposeMarkdown: string; startupInstructionsMarkdown: string; workflows: ProjectWorkflowGuide[]; projectGraph: ProjectGraph; environmentIds: string[]; interfaceNameErrors: string[] };
type TestRecord = { schemaVersion: 1; id: "test"; testCatalog: TestCatalog };
const SUPERWORK_SCHEMA_VERSION = 8;
type EnvironmentRecord = { id: string; name: string; file: string; introduction: string; deploymentConfigs: SuperworkEnvironment["deploymentConfigs"]; domainIds: string[] };
type DataRecord = SuperworkData;
type FeatureRecord = SuperworkFeature;
type InterfaceRecord = SuperworkInterface;
type DomainRecord = Omit<SuperworkDomain, "sourceInventory">;

function projectsRoot(override?: string): string {
  return path.resolve(override || process.env.SUPERWORK_PROJECTS_ROOT || path.resolve(process.cwd(), "../.."));
}

function isSafeDirectoryName(value: string): boolean {
  return !!value && value !== "." && value !== ".." && !value.startsWith(".") && !/[\\/\0]/.test(value);
}

function prototypeDirectoryFor(projectDir: string, _environmentName: string, domainId: string, featureId: string): string {
  if (![domainId, featureId].every(value => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value))) throw new Error("Prototype 路径 ID 无效");
  return path.join(projectDir, "Frontend", "Test", "prototypes", domainId, featureId);
}

export async function resolveProjectDirectory(projectKey: string, root?: string): Promise<string> {
  if (!isSafeDirectoryName(projectKey)) throw new Error(`无效项目目录名: ${projectKey}`);
  const base = projectsRoot(root);
  const resolvedBase = await realpath(base);
  const candidate = path.join(resolvedBase, projectKey);
  const resolved = await realpath(candidate);
  if (path.dirname(resolved) !== resolvedBase) throw new Error(`项目目录必须是项目根目录的直接子目录: ${projectKey}`);
  const stats = await stat(resolved);
  if (!stats.isDirectory()) throw new Error(`项目目录不存在: ${projectKey}`);
  return resolved;
}

export async function listLocalProjects(root?: string): Promise<LocalProjectOption[]> {
  const base = projectsRoot(root);
  const resolvedBase = await realpath(base);
  const entries = await readdir(resolvedBase, { withFileTypes: true });
  const projects: LocalProjectOption[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !isSafeDirectoryName(entry.name)) continue;
    try {
      const directory = await resolveProjectDirectory(entry.name, resolvedBase);
      const document = await readJson<unknown>(path.join(directory, ".Superwork"), "project.json");
      if (!isRecord(document) || typeof document.name !== "string" || !document.name.trim()) continue;
      projects.push({ id: entry.name, name: document.name });
    } catch {
      // Directories without a readable Superwork project document are not projects.
    }
  }
  return projects.sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requiredString(record: Record<string, unknown>, key: string, source: string): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`${source}: 字段 ${key} 必须是非空字符串`);
  return value;
}

function requiredStringArray(record: Record<string, unknown>, key: string, source: string): string[] {
  const value = record[key];
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item.trim())) throw new Error(`${source}: 字段 ${key} 必须是字符串数组`);
  return value;
}

function validateProjectWorkflows(value: unknown, source: string): ProjectWorkflowGuide[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${source}: 字段 workflows 必须是数组`);
  const ids = new Set<string>();
  return value.map((item, index) => {
    const itemSource = `${source}:workflows[${index}]`;
    if (!isRecord(item)) throw new Error(`${itemSource} 格式无效`);
    const id = requiredString(item, "id", itemSource);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id)) throw new Error(`${itemSource}: ID 格式无效`);
    if (ids.has(id)) throw new Error(`${itemSource}: 工作流 ID「${id}」重复`);
    ids.add(id);
    return {
      id,
      title: requiredString(item, "title", itemSource),
      descriptionMarkdown: requiredString(item, "descriptionMarkdown", itemSource),
    };
  });
}

function validateDeploymentConfigs(value: unknown, source: string): SuperworkEnvironment["deploymentConfigs"] {
  if (!Array.isArray(value)) throw new Error(`${source}: 字段 deploymentConfigs 必须是数组`);
  const ids = new Set<string>();
  return value.map((item, index) => {
    const itemSource = `${source}:deploymentConfigs[${index}]`;
    if (!isRecord(item)) throw new Error(`${itemSource} 格式无效`);
    const id = requiredString(item, "id", itemSource);
    if (ids.has(id)) throw new Error(`${itemSource}: 部署配置 ID「${id}」重复`);
    ids.add(id);
    return {
      id,
      name: requiredString(item, "name", itemSource),
      platform: requiredString(item, "platform", itemSource),
      architecture: requiredString(item, "architecture", itemSource),
      runtimeRequirements: requiredStringArray(item, "runtimeRequirements", itemSource),
      setupMarkdown: typeof item.setupMarkdown === "string" ? item.setupMarkdown : (() => { throw new Error(`${itemSource}: 字段 setupMarkdown 必须是字符串`); })(),
      launchMarkdown: typeof item.launchMarkdown === "string" ? item.launchMarkdown : (() => { throw new Error(`${itemSource}: 字段 launchMarkdown 必须是字符串`); })(),
    };
  });
}

function validateProjectGraph(value: unknown, source: string, contractErrors: string[] = [], interfaceNameErrors: string[] = []): ProjectGraph {
  if (!isRecord(value) || !Array.isArray(value.environments) || !Array.isArray(value.domains)) {
    throw new Error(`${source}: projectGraph 格式无效`);
  }
  const externalEnvironmentRecords = Array.isArray(value.externalEnvironments) ? value.externalEnvironments : [];
  const interfaceRecords = Array.isArray(value.interfaces) ? value.interfaces : [];
  const environments = value.environments.map((item, index) => {
    const itemSource = `${source}:projectGraph.environments[${index}]`;
    if (!isRecord(item)) throw new Error(`${itemSource} 格式无效`);
    return { id: requiredString(item, "id", itemSource), name: requiredString(item, "name", itemSource) };
  });
  const externalEnvironments = externalEnvironmentRecords.map((item, index) => {
    if (!isRecord(item)) return { id: "", name: "", interfaces: [] };
    const interfaces = Array.isArray(item.interfaces) ? item.interfaces.map((iface, ifaceIndex) => {
      if (!isRecord(iface)) throw new Error(`${source}:projectGraph.externalEnvironments[${index}].interfaces[${ifaceIndex}] 格式无效`);
      const record = validateInterface(iface, `${source}:projectGraph.externalEnvironments[${index}].interfaces[${ifaceIndex}]`, contractErrors, interfaceNameErrors);
      const callers = (Array.isArray(iface.callers) ? iface.callers : []).map(caller => {
        if (!isRecord(caller) || typeof caller.domainId !== "string" || !caller.domainId.trim()) throw new Error(`${source}: 外部 Interface「${record.title}」的 callers 必须声明 Domain`);
        return { domainId: caller.domainId.trim() };
      });
      return { ...record, scope: "external" as const, callers, ...(iface.bidirectional === true ? { bidirectional: true } : {}) };
    }) : [];
    return { id: typeof item.id === "string" ? item.id.trim() : "", name: typeof item.name === "string" ? item.name.trim() : "", interfaces };
  });
  const domains = value.domains.map((item, index) => {
    const itemSource = `${source}:projectGraph.domains[${index}]`;
    if (!isRecord(item)) throw new Error(`${itemSource} 格式无效`);
    const accent = requiredString(item, "accent", itemSource);
    if (!/^#[0-9a-f]{6}$/i.test(accent)) throw new Error(`${itemSource}: accent 必须是六位十六进制颜色`);
    return { id: requiredString(item, "id", itemSource), environmentId: requiredString(item, "environmentId", itemSource), name: requiredString(item, "name", itemSource), accent };
  });
  const interfaces = interfaceRecords.map(item => {
    if (!isRecord(item)) return { interfaceId: "", callers: [], title: "", name: "" };
    const callers = (Array.isArray(item.callers) ? item.callers : []).map(caller => {
      if (!isRecord(caller)) return {};
      return {
        ...(typeof caller.domainId === "string" ? { domainId: caller.domainId } : {}),
        ...(typeof caller.externalEnvironmentId === "string" ? { externalEnvironmentId: caller.externalEnvironmentId } : {}),
      };
    });
    return {
      interfaceId: typeof item.interfaceId === "string" ? item.interfaceId.trim() : "",
      ...(typeof item.definitionDomainId === "string" && item.definitionDomainId.trim() ? { definitionDomainId: item.definitionDomainId.trim() } : {}),
      callers,
      ...(item.bidirectional === true ? { bidirectional: true } : {}),
      title: "",
      name: "",
    };
  });
  const callbackRelations = (Array.isArray(value.callbackRelations) ? value.callbackRelations : []).map(item => {
    if (!isRecord(item)) return { id: "", domainIds: ["", ""] as [string, string], callbacks: [] };
    return {
      id: typeof item.id === "string" ? item.id.trim() : "",
      domainIds: Array.isArray(item.domainIds) && item.domainIds.length === 2
        ? [typeof item.domainIds[0] === "string" ? item.domainIds[0].trim() : "", typeof item.domainIds[1] === "string" ? item.domainIds[1].trim() : ""] as [string, string]
        : ["", ""] as [string, string],
      callbacks: Array.isArray(item.callbacks) ? item.callbacks.filter((callback): callback is string => typeof callback === "string").map(callback => callback.trim()) : [],
    };
  });
  return { environments, externalEnvironments, domains, interfaces, callbackRelations, communications: [], domainRelations: [] };
}

async function readJson<T>(base: string, relativePath: string): Promise<T> {
  let file: string;
  try { file = await resolveContainedPath(base, relativePath); }
  catch (error) {
    if (isRecord(error) && error.code === "ENOENT") throw new Error(`缺少数据文件 ${relativePath}`);
    throw error;
  }
  let raw: string;
  try { raw = await readFile(file, "utf8"); }
  catch (error) { throw new Error(`缺少数据文件 ${relativePath}: ${error instanceof Error ? error.message : String(error)}`); }
  try { return JSON.parse(raw) as T; }
  catch (error) { throw new Error(`JSON 无效 ${relativePath}: ${error instanceof Error ? error.message : String(error)}`); }
}

async function readOptionalJson<T>(base: string, relativePath: string): Promise<T | undefined> {
  let raw: string;
  try { raw = await readFile(await resolveContainedPath(base, relativePath), "utf8"); }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
  try { return JSON.parse(raw) as T; }
  catch (error) { throw new Error(`JSON 无效 ${relativePath}: ${error instanceof Error ? error.message : String(error)}`); }
}

async function resolveContainedPath(root: string, relative: string): Promise<string> {
  if (!relative || path.isAbsolute(relative) || relative.includes("\0")) throw new Error(`拒绝无效路径: ${relative}`);
  const resolvedRoot = await realpath(root);
  const candidate = path.resolve(root, relative);
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) throw new Error(`路径越界: ${relative}`);
  const resolved = await realpath(candidate);
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) throw new Error(`路径越界: ${relative}`);
  return resolved;
}

async function validateProject(value: unknown): Promise<ProjectRecord> {
  const source = ".Superwork/project.json";
  if (!isRecord(value) || value.schemaVersion !== SUPERWORK_SCHEMA_VERSION) throw new Error(`${source}: schemaVersion 必须为 ${SUPERWORK_SCHEMA_VERSION}`);
  if (value.testCatalog !== undefined) throw new Error(`${source}: testCatalog 必须放在独立的 .Superwork/test.json 文档中`);
  const contractErrors: string[] = [];
  const interfaceNameErrors: string[] = [];
  const projectGraph = validateProjectGraph(value.projectGraph, source, contractErrors, interfaceNameErrors);
  if (contractErrors.length) throw new Error(contractErrors.join("\n"));
  const result: ProjectRecord = {
    schemaVersion: SUPERWORK_SCHEMA_VERSION,
    id: requiredString(value, "id", source),
    name: requiredString(value, "name", source),
    purposeMarkdown: requiredString(value, "purposeMarkdown", source),
    startupInstructionsMarkdown: requiredString(value, "startupInstructionsMarkdown", source),
    workflows: validateProjectWorkflows(value.workflows, source),
    projectGraph,
    environmentIds: requiredStringArray(value, "environmentIds", source),
    interfaceNameErrors,
  };
  return result;
}

function validateTestDocument(value: unknown): TestRecord {
  const source = ".Superwork/test.json";
  if (!isRecord(value) || value.schemaVersion !== 1 || value.id !== "test") throw new Error(`${source}: schemaVersion 必须为 1 且 id 必须为 test`);
  return { schemaVersion: 1, id: "test", testCatalog: validateTestCatalog(value.testCatalog, source) };
}

async function validateEnvironment(value: unknown, relative: string): Promise<EnvironmentRecord> {
  if (!isRecord(value)) throw new Error(`${relative}: Environment 格式无效`);
  if (Object.hasOwn(value, "dependencies")) throw new Error(`${relative}: Environment 不再接受 dependencies；请使用 deploymentConfigs`);
  const domainIds = requiredStringArray(value, "domainIds", relative);
  return {
    id: requiredString(value, "id", relative),
    name: requiredString(value, "name", relative),
    file: requiredString(value, "file", relative),
    introduction: requiredString(value, "introduction", relative),
    deploymentConfigs: validateDeploymentConfigs(value.deploymentConfigs, relative),
    domainIds,
  };
}

function validateData(value: unknown, relative: string): DataRecord {
  if (!isRecord(value) || !Array.isArray(value.fields)) throw new Error(`${relative}: Data 格式无效`);
  return {
    id: requiredString(value, "id", relative),
    title: requiredString(value, "title", relative),
    subtitle: requiredString(value, "subtitle", relative),
    descriptionMarkdown: requiredString(value, "descriptionMarkdown", relative),
    fields: value.fields.map((item, index) => {
      const source = `${relative}:fields[${index}]`;
      if (!isRecord(item) || typeof item.required !== "boolean") throw new Error(`${source} 格式无效`);
      return { name: requiredString(item, "name", source), type: requiredString(item, "type", source), required: item.required, description: requiredString(item, "description", source) };
    }),
  };
}

function validateFeature(value: unknown, relative: string): FeatureRecord {
  if (!isRecord(value) || !Array.isArray(value.sections) || value.sections.length < 2) throw new Error(`${relative}: Feature 必须包含至少两个详情 section`);
  if (value.prototype !== undefined && (typeof value.prototype !== "string" || !value.prototype.trim())) throw new Error(`${relative}: prototype 必须是非空 Markdown 字符串`);
  return {
    id: requiredString(value, "id", relative),
    title: requiredString(value, "title", relative),
    sections: value.sections.map((item, index) => {
      const source = `${relative}:sections[${index}]`;
      if (!isRecord(item)) throw new Error(`${source} 格式无效`);
      return { title: requiredString(item, "title", source), contentMarkdown: requiredString(item, "contentMarkdown", source) };
    }),
    ...(typeof value.prototype === "string" ? { prototype: value.prototype } : {}),
  };
}

function validateTestCatalog(value: unknown, relative: string): TestCatalog {
  const groups = ["interfaces", "domains", "environments", "project"] as const;
  if (!isRecord(value) || groups.some(group => !Array.isArray(value[group]))) {
    throw new Error(`${relative}: testCatalog 必须包含 interfaces、domains、environments、project 四个数组`);
  }
  if (value.features !== undefined && !Array.isArray(value.features)) throw new Error("features 必须是数组");
  const seenIds = new Set<string>();
  const validateEntry = (entry: unknown, source: string): TestCatalogEntry => {
    if (!isRecord(entry) || !Array.isArray(entry.targets) || !Array.isArray(entry.files)) {
      throw new Error(`${source}: 测试目录条目格式无效`);
    }
    const id = requiredString(entry, "id", source);
    const title = requiredString(entry, "title", source);
    if (seenIds.has(id)) throw new Error(`${source}: 测试 ID「${id}」重复`);
    seenIds.add(id);
    const targets = entry.targets.map((target, index) => {
      const targetSource = `${source}:targets[${index}]`;
      if (!isRecord(target) || !["interface", "domain", "environment", "project"].includes(String(target.kind))) {
        throw new Error(`${targetSource}: 目标类型无效`);
      }
      return { kind: target.kind as TestCatalogTargetKind, id: requiredString(target, "id", targetSource) };
    });
    if (!targets.length) throw new Error(`${source}: 至少需要一个关联目标`);
    const files = entry.files.map((file, index) => {
      if (typeof file !== "string" || !file.trim()) throw new Error(`${source}: files[${index}] 必须是非空字符串`);
      const normalized = file.replaceAll("\\", "/");
      if (path.isAbsolute(normalized) || /^[a-zA-Z]:/u.test(normalized) || normalized.split("/").some(part => !part || part === "." || part === "..") || /[*?\[\]{}]/u.test(normalized)) {
        throw new Error(`${source}: files 必须是工作目录内的明确相对路径`);
      }
      if (normalized.startsWith("-") || normalized.includes("\0")) throw new Error(`${source}: 测试文件路径无效`);
      return normalized;
    });
    if (new Set(files).size !== files.length) throw new Error(`${source}: 测试文件不能重复`);
    if (!Array.isArray(entry.command) || !entry.command.length || entry.command.some(item => typeof item !== "string" || !item.trim() || item.includes("\0"))) throw new Error(`${source}: 必须声明非空 command 参数数组`);
    const command = entry.command as string[];
    const workingDirectory = requiredString(entry, "workingDirectory", source).replaceAll("\\", "/");
    if (path.isAbsolute(workingDirectory) || /^[a-zA-Z]:/u.test(workingDirectory) || workingDirectory.split("/").some(part => part === "..")) {
        throw new Error(`${source}: workingDirectory 必须位于项目根目录内`);
    }
    if (entry.judge !== "exit-code" && entry.judge !== "json") throw new Error(`${source}: judge 必须是 exit-code 或 json`);
    if (entry.prototype !== undefined && (typeof entry.prototype !== "boolean" || entry.prototype && (!isRecord(entry.owner) || entry.owner.kind !== "feature"))) throw new Error(`${source}: 原型测试必须是布尔值且归属 Feature`);
    if (entry.method !== undefined || entry.execution !== undefined) throw new Error(`${source}: 不接受人工执行字段`);
    if (entry.scenario !== undefined) throw new Error("测试应直接登记 owner");
    const base = {
      id,
      title,
      targets,
      ...(entry.owner === undefined ? {} : { owner: testOwnerSchema.parse(entry.owner) }),
      verification: requiredString(entry, "verification", source),
      expectedOutput: requiredString(entry, "expectedOutput", source),
    };
    return { ...base, files, command, workingDirectory, judge: entry.judge, ...(entry.prototype === true ? { prototype: true } : {}) };
  };
  const interfaces = value.interfaces as unknown[];
  const domains = value.domains as unknown[];
  const environments = value.environments as unknown[];
  const project = value.project as unknown[];
  return {
    ...(Array.isArray(value.features) ? { features: value.features.map((entry, index) => validateEntry(entry, `${relative}:testCatalog.features[${index}]`)) } : {}),
    interfaces: interfaces.map((entry, index) => validateEntry(entry, `${relative}:testCatalog.interfaces[${index}]`)),
    domains: domains.map((entry, index) => validateEntry(entry, `${relative}:testCatalog.domains[${index}]`)),
    environments: environments.map((entry, index) => validateEntry(entry, `${relative}:testCatalog.environments[${index}]`)),
    project: project.map((entry, index) => validateEntry(entry, `${relative}:testCatalog.project[${index}]`)),
  };
}

function interfaceTitleUnits(title: string): number {
  return Array.from(title).reduce((units, character) => units + (/[A-Za-z]/u.test(character) ? 0.5 : 1), 0);
}

function validateInterface(value: unknown, relative: string, contractErrors: string[], interfaceNameErrors: string[] = contractErrors): InterfaceRecord {
  if (!isRecord(value)) throw new Error(`${relative}: Interface 格式无效`);
  const id = requiredString(value, "id", relative);
  const title = requiredString(value, "title", relative);
  const titleUnits = interfaceTitleUnits(title);
  if (titleUnits > 6) interfaceNameErrors.push(`${relative}: Interface「${title}」(${id})名称为 ${titleUnits} 个计量字符，超过上限 6`);
  const subtitle = requiredString(value, "subtitle", relative);
  const descriptionMarkdown = typeof value.descriptionMarkdown === "string" ? value.descriptionMarkdown : "";
  const operations = Array.isArray(value.operations) ? value.operations.map((item, index) => {
    const source = `${relative}:operations[${index}]`;
    if (!isRecord(item)) throw new Error(`${source} 格式无效`);
    const operation: NonNullable<InterfaceRecord["operations"]>[number] = {
      name: typeof item.name === "string" ? item.name.trim() : "",
      input: typeof item.input === "string" ? item.input.trim() : "",
      output: typeof item.output === "string" ? item.output.trim() : "",
      description: typeof item.description === "string" ? item.description.trim() : "",
      inputExample: typeof item.inputExample === "string" ? item.inputExample.trim() : "",
      outputExample: typeof item.outputExample === "string" ? item.outputExample.trim() : "",
    };
    for (const key of ["name", "input", "output", "description", "inputExample", "outputExample"] as const) {
      if (!operation[key]) contractErrors.push(`Interface「${title}」(${id})的操作「${operation.name || `第 ${index + 1} 项`}」缺少「${({ name: "名称", input: "输入伪代码", output: "输出伪代码", description: "描述", inputExample: "输入示例", outputExample: "输出示例" })[key]}」`);
    }
    return {
      name: operation.name,
      input: operation.input,
      output: operation.output,
      description: operation.description,
      inputExample: operation.inputExample,
      outputExample: operation.outputExample,
    };
  }) : undefined;
  const contract = parseInterfaceContractMarkdown(descriptionMarkdown);
  if (!contract.description.trim()) contractErrors.push(`Interface「${title}」(${id})缺少「描述」区块或内容为空`);
  if (operations?.length) {
    for (const issue of contract.issues.filter(issue => issue.includes("描述"))) contractErrors.push(`Interface「${title}」(${id})${issue}`);
  } else {
    contractErrors.push(...contract.issues.map(issue => `Interface「${title}」(${id})${issue}`));
  }
  return {
    id,
    title,
    subtitle,
    descriptionMarkdown,
    parsedContract: contract,
    ...(operations ? { operations } : {}),
    scope: "internal",
  };
}

function validateEntityIds(domain: DomainRecord, relative: string): void {
  const ids = [...domain.data, ...domain.features, ...domain.interfaces].map(item => item.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${relative}: Data、Feature、Interface 的 ID 必须在 Domain 内唯一`);
}

function validateDomain(value: unknown, relative: string, contractErrors: string[]): DomainRecord {
  if (!isRecord(value) || !Array.isArray(value.data) || !Array.isArray(value.features) || !Array.isArray(value.interfaces)) {
    throw new Error(`${relative}: Domain 必须包含 data、features、interfaces 数组`);
  }
  const domain: DomainRecord = {
    id: requiredString(value, "id", relative),
    environmentId: requiredString(value, "environmentId", relative),
    name: requiredString(value, "name", relative),
    intro: requiredString(value, "intro", relative),
    data: value.data.map((item, index) => validateData(item, `${relative}:data[${index}]`)),
    features: value.features.map((item, index) => validateFeature(item, `${relative}:features[${index}]`)),
    interfaces: value.interfaces.map((item, index) => validateInterface(item, `${relative}:interfaces[${index}]`, contractErrors)),
  };
  if (value.testCatalog !== undefined) throw new Error(`${relative}: Domain 不接受 testCatalog；测试目录存放于 .Superwork/test.json`);
  validateEntityIds(domain, relative);
  return domain;
}

async function listDomainSources(root: string, directory: string, includeLineCounts = true): Promise<SuperworkDomainSourceFile[]> {
  const files: SuperworkDomainSourceFile[] = [];
  const visit = async (relativeDirectory: string): Promise<void> => {
    const absoluteDirectory = await resolveContainedPath(root, relativeDirectory);
    const entries = await readdir(absoluteDirectory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const relativePath = `${relativeDirectory}/${entry.name}`;
      if (entry.isDirectory()) {
        await visit(relativePath);
      } else if (entry.isFile()) {
        const content = includeLineCounts ? await readSource(root, relativePath) : undefined;
        const lineCount = content === undefined ? 0 : (content.length === 0 ? 0 : content.split(/\r\n?|\n/).length);
        files.push({ path: relativePath, lineCount });
      }
    }
  };
  await visit(directory);
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

async function readSource(root: string, relative: string): Promise<string> {
  const normalized = relative.replaceAll("\\", "/");
  if (normalized.split("/").some(part => part === "..") || normalized.startsWith("/") || normalized.includes(":")) {
    throw new Error(`拒绝越界源码路径: ${relative}`);
  }
  const pathParts = normalized.split("/");
  if (pathParts.some(part => part === ".Superwork" || part === ".git")) throw new Error(`拒绝读取项目元数据或 Git 文件: ${relative}`);
  const source = await resolveContainedPath(root, normalized);
  return readFile(source, "utf8");
}

export async function loadSuperworkProject(options: { projectName?: string; root?: string; environmentName?: string; includeSourceLineCounts?: boolean; strictTestCatalog?: boolean }): Promise<SuperworkProjectData> {
  if (!options.projectName && !options.root) throw new Error("必须指定项目目录名");
  const projectDir = options.root ? path.resolve(options.root) : await resolveProjectDirectory(options.projectName!, process.env.SUPERWORK_PROJECTS_ROOT);
  const dataDir = await resolveContainedPath(projectDir, ".Superwork");
  const project = await validateProject(await readJson<unknown>(dataDir, "project.json"));
  let testDocument: TestRecord | undefined;
  let testCatalogError: string | undefined;
  try {
    const raw = await readOptionalJson<unknown>(dataDir, "test.json");
    if (raw !== undefined) testDocument = validateTestDocument(raw);
  } catch (error) {
    if (options.strictTestCatalog) throw error;
    testCatalogError = "测试目录无效：" + (error instanceof Error ? error.message : String(error));
  }
  const graphWarnings: string[] = [];
  const interfaceErrors: string[] = [...project.interfaceNameErrors];
  if (testCatalogError) interfaceErrors.push(testCatalogError);
  const environments: EnvironmentRecord[] = [];
  for (const id of project.environmentIds) {
    const relative = `environments/${id}.json`;
    const environment = await validateEnvironment(await readJson<unknown>(dataDir, relative), `.Superwork/${relative}`);
    if (environment.id !== id) throw new Error(`Environment 引用 ${id} 与文件 ID ${environment.id} 不一致`);
    environments.push(environment);
  }
  const environmentById = new Map(environments.map(environment => [environment.id, environment]));
  const graphEnvironmentIds = project.projectGraph.environments.map(environment => environment.id);
  if (new Set(graphEnvironmentIds).size !== graphEnvironmentIds.length || graphEnvironmentIds.length !== environments.length || environments.some(environment => !graphEnvironmentIds.includes(environment.id) || project.projectGraph.environments.find(graphEnvironment => graphEnvironment.id === environment.id)?.name !== environment.name)) {
    throw new Error(".Superwork/project.json: 项目图 Environment 与项目文档不一致");
  }
  const graphDomainById = new Map(project.projectGraph.domains.map(domain => [domain.id, domain]));
  if (graphDomainById.size !== project.projectGraph.domains.length || project.projectGraph.domains.length !== environments.reduce((count, environment) => count + environment.domainIds.length, 0)) {
    throw new Error(".Superwork/project.json: 项目图 Domain ID 重复或数量与 Environment 文档不一致");
  }
  for (const environment of environments) for (const domainId of environment.domainIds) {
    if (graphDomainById.get(domainId)?.environmentId !== environment.id) throw new Error(`.Superwork/project.json: Domain「${domainId}」在项目图中的 Environment 归属不一致`);
  }
  for (const domain of project.projectGraph.domains) if (!environmentById.has(domain.environmentId)) throw new Error(`.Superwork/project.json: Domain「${domain.id}」引用了不存在的 Environment`);
  const callbackRelationIds = new Set<string>();
  const callbackDomainPairs = new Set<string>();
  for (const relation of project.projectGraph.callbackRelations) {
    if (!relation.id || callbackRelationIds.has(relation.id)) {
      graphWarnings.push(`项目图回调关系 ID「${relation.id || "（缺少 ID）"}」为空或重复`);
      continue;
    }
    callbackRelationIds.add(relation.id);
    const [firstDomainId, secondDomainId] = relation.domainIds;
    const from = graphDomainById.get(firstDomainId);
    const to = graphDomainById.get(secondDomainId);
    if (!from || !to) {
      graphWarnings.push(`项目图回调关系「${relation.id}」引用了不存在的 Domain`);
      continue;
    }
    if (from.id === to.id) graphWarnings.push(`项目图回调关系「${relation.id}」不能连接 Domain 自身`);
    if (from.environmentId !== to.environmentId) graphWarnings.push(`项目图回调关系「${relation.id}」跨 Environment；回调关系应显示在单个 Environment 图中`);
    if (!relation.callbacks.length || relation.callbacks.some(callback => !callback)) graphWarnings.push(`项目图回调关系「${relation.id}」缺少回调名称`);
    const pair = [firstDomainId, secondDomainId].sort().join("\0");
    if (callbackDomainPairs.has(pair)) graphWarnings.push(`项目图中 Domain「${firstDomainId}」与「${secondDomainId}」重复定义回调关系`);
    callbackDomainPairs.add(pair);
  }
  const externalEnvironmentIds = new Set<string>();
  for (const external of project.projectGraph.externalEnvironments) {
    if (!external.name) graphWarnings.push(`项目图外部 Environment「${external.id || "（缺少 ID）"}」缺少名称`);
    if (externalEnvironmentIds.has(external.id)) graphWarnings.push(`项目图中的外部 Environment ID「${external.id}」重复`);
    externalEnvironmentIds.add(external.id);
    if (environmentById.has(external.id)) graphWarnings.push(`外部 Environment「${external.name}」与内部 Environment 共用了 ID「${external.id}」`);
  }
  const rootEntries = await readdir(projectDir, { withFileTypes: true });
  const ignoredRootEntries = await readAllowedRootEntries(projectDir);
  const environmentNames = new Set(environments.map(environment => environment.name));
  const rootWarnings: string[] = graphWarnings;
  for (const entry of rootEntries) {
    if (entry.name.startsWith(".")) continue;
    if (/^agents?\.md$/iu.test(entry.name)) continue;
    if (ignoredRootEntries.has(entry.name.toLocaleLowerCase())) continue;
    if (entry.name === "Ref" && entry.isDirectory()) continue;
    if (environmentNames.has(entry.name) && entry.isDirectory()) continue;
    const caseInsensitiveEnvironmentName = [...environmentNames].find(name => name.toLocaleLowerCase() === entry.name.toLocaleLowerCase());
    if (caseInsensitiveEnvironmentName && entry.isDirectory()) {
      rootWarnings.push(`Environment 文件夹「${entry.name}」大小写与 Environment 名称「${caseInsensitiveEnvironmentName}」不一致`);
      continue;
    }
    if (environmentNames.has(entry.name)) {
      rootWarnings.push(`Environment「${entry.name}」对应的根目录项必须是同名文件夹`);
      continue;
    }
    rootWarnings.push(`项目根目录包含未登记为 Environment 的项目项「${entry.name}」`);
  }
  for (const name of environmentNames) {
    if (rootEntries.some(entry => entry.name === name && entry.isDirectory())) continue;
    if (rootEntries.some(entry => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase() && entry.isDirectory())) continue;
    rootWarnings.push(`项目根目录缺少与 Environment「${name}」同名的文件夹`);
  }
  const selectedEnvironment = options.environmentName ? environments.find(item => item.name === options.environmentName) : undefined;
  if (options.environmentName && !selectedEnvironment) throw new Error(`Environment 不存在: ${options.environmentName}`);

  const environmentData: SuperworkEnvironment[] = [];
  for (const environment of selectedEnvironment ? [selectedEnvironment] : environments) {
    const domains: SuperworkDomain[] = await Promise.all(environment.domainIds.map(async id => {
      const relative = `domains/${id}.json`;
      const domain = validateDomain(await readJson<unknown>(dataDir, relative), `.Superwork/${relative}`, interfaceErrors);
      if (domain.id !== id || domain.environmentId !== environment.id) throw new Error(`Domain 引用 ${id} 的 ID 或 Environment 归属不一致`);
      if (project.projectGraph.domains.find(graphDomain => graphDomain.id === domain.id)?.name !== domain.name) throw new Error(`Domain「${domain.id}」在项目图中的名称与 Domain 文档不一致`);
      const expectedDomainDirectory = `${environment.name}/src/${domain.name}`;
      try {
        const domainDirectoryPath = await resolveContainedPath(projectDir, expectedDomainDirectory);
        const domainDirectoryEntries = await readdir(domainDirectoryPath);
        if (domainDirectoryEntries.length === 0) rootWarnings.push(`Domain「${domain.name}」的源码目录「${expectedDomainDirectory}」为空`);
      } catch {
        rootWarnings.push(`Domain「${domain.name}」的源码必须存放在「${expectedDomainDirectory}」目录下`);
      }
      let sourceInventory: SuperworkDomainSourceFile[] = [];
      try {
        sourceInventory = await listDomainSources(projectDir, expectedDomainDirectory, options.includeSourceLineCounts !== false);
      }
      catch (error) {
        if (!rootWarnings.some(warning => warning.includes(`Domain「${domain.name}」的源码必须存放`))) {
          rootWarnings.push(`读取 Domain「${domain.name}」源码目录失败：${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (sourceInventory.length === 0 && !rootWarnings.some(warning => warning.includes(`Domain「${domain.name}」的源码目录「${expectedDomainDirectory}」为空`))) {
        rootWarnings.push(`Domain「${domain.name}」的源码目录「${expectedDomainDirectory}」为空`);
      }
      if (domain.features.length === 0 && sourceInventory.length > 0) {
        rootWarnings.push(`Domain「${domain.name}」有源码文件但没有 Feature 文档，无法从项目文档了解其行为能力`);
      }
      const features = await Promise.all(domain.features.map(async feature => {
        if (!feature.prototype) return feature;
        const directory = prototypeDirectoryFor(projectDir, environment.name, domain.id, feature.id);
        let exists = false;
        try {
          const resolved = await realpath(directory);
          if (resolved === projectDir || resolved.startsWith(projectDir + path.sep)) {
            exists = (await stat(resolved)).isDirectory();
          }
        } catch (error) {
          if (error instanceof Error && error.message.startsWith("Prototype 目录越界")) throw error;
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        return { ...feature, prototypeDirectory: path.relative(projectDir, directory).split(path.sep).join("/"), prototypeDirectoryExists: exists };
      }));
      return {
        id: domain.id,
        environmentId: domain.environmentId,
        name: domain.name,
        intro: domain.intro,
        sourceInventory,
        data: domain.data,
        features,
        interfaces: domain.interfaces,
      } satisfies SuperworkDomain;
    }));
    environmentData.push({ id: environment.id, name: environment.name, file: environment.file, introduction: environment.introduction, deploymentConfigs: environment.deploymentConfigs, domains });
  }
  const domainById = new Map(environmentData.flatMap(environment => environment.domains.map(domain => [domain.id, domain] as const)));
  project.projectGraph.domains = project.projectGraph.domains.map(graphDomain => {
    const domain = domainById.get(graphDomain.id);
    return graphDomain;
  });
  const testCatalog = testDocument?.testCatalog;
  if (testCatalog) {
    if (project.id === "019-superwork") {
      if (testCatalog.domains.length || testCatalog.environments.length || testCatalog.project.length) {
        interfaceErrors.push("019 测试目录只允许 Feature 或 Interface 测试");
      }
      for (const entry of testCatalog.features ?? []) {
        if (entry.owner?.kind !== "feature") interfaceErrors.push(`Feature 测试 ${entry.id} 的归属类型不符`);
      }
      for (const entry of testCatalog.interfaces) {
        if (entry.owner?.kind !== "interface") interfaceErrors.push(`Interface 测试 ${entry.id} 的归属类型不符`);
      }
    }
    for (const entry of Object.values(testCatalog).flat() as TestCatalogEntry[]) {
      if (!entry.owner && project.id === "019-superwork") interfaceErrors.push(`测试 ${entry.id} 必须关联 Feature 或 Interface`);
      if (entry.owner) {
        const owner = entry.owner;
        const owned = "externalEnvironmentId" in owner
          ? project.projectGraph.externalEnvironments.find(environment => environment.id === owner.externalEnvironmentId)?.interfaces
          : owner.kind === "feature"
            ? domainById.get(owner.domainId)?.features
            : domainById.get(owner.domainId)?.interfaces;
        if (!owned?.some(entity => entity.id === owner.id)) interfaceErrors.push(`测试 ${entry.id} 的归属不存在`);
      }
      {
        try {
          const dir = entry.workingDirectory === "." ? projectDir : await resolveContainedPath(projectDir, entry.workingDirectory);
          if (!(await stat(dir)).isDirectory()) throw new Error();
        } catch { interfaceErrors.push(`测试条目 ${entry.id} 的工作目录不可用`); }
      }
      for (const target of entry.targets) {
        const exists = target.kind === "project" ? target.id === project.id
          : target.kind === "environment" ? environmentData.some(environment => environment.id === target.id)
            : target.kind === "domain" ? domainById.has(target.id)
              : [...domainById.values()].some(domain => domain.interfaces.some(contract => contract.id === target.id))
                || project.projectGraph.externalEnvironments.some(environment => environment.interfaces.some(contract => contract.id === target.id));
        if (!exists) interfaceErrors.push(`Project 测试条目「${entry.title}」关联了不存在的 ${target.kind}「${target.id}」`);
      }
      for (const file of entry.files) {
        try {
          const absolute = await resolveContainedPath(projectDir, path.posix.join(entry.workingDirectory, file));
          if (!(await stat(absolute)).isFile()) throw new Error("不是文件");
        } catch {
          interfaceErrors.push(`Project 测试条目「${entry.title}」引用的测试文件「${entry.workingDirectory}/${file}」不存在或不可读取`);
        }
      }
    }
  }
  const linkedDomainInterfaceIds = new Set<string>();
  const interfaceIds = new Set<string>();
  const resolvedInterfaces: typeof project.projectGraph.interfaces = [];
  const calls: NonNullable<ProjectGraph["communications"]> = [];
  const usedExternalEnvironmentIds = new Set<string>();
  for (const graphInterface of project.projectGraph.interfaces) {
    if (!graphInterface.interfaceId) {
      rootWarnings.push("项目图中有 Interface 声明缺少 interfaceId，无法连接到 Domain 定义");
      continue;
    }
    if (!graphInterface.definitionDomainId) {
      rootWarnings.push(`项目图 Interface「${graphInterface.interfaceId}」缺少定义 Domain，无法连接到 Domain 定义`);
      continue;
    }
    if (interfaceIds.has(graphInterface.interfaceId)) {
      rootWarnings.push(`项目图重复声明 Interface「${graphInterface.interfaceId}」；每个 Interface 应只声明一次调用方列表`);
      continue;
    }
    interfaceIds.add(graphInterface.interfaceId);
    const definitionDomain = domainById.get(graphInterface.definitionDomainId);
    if (!definitionDomain) {
      rootWarnings.push(`项目图 Interface「${graphInterface.interfaceId}」引用了不存在的定义 Domain「${graphInterface.definitionDomainId}」`);
      continue;
    }
    const definition = definitionDomain.interfaces.find(item => item.id === graphInterface.interfaceId);
    if (!definition) {
      const foundElsewhere = [...domainById.values()].some(domain => domain.interfaces.some(item => item.id === graphInterface.interfaceId));
      rootWarnings.push(foundElsewhere
        ? `项目图 Interface「${graphInterface.interfaceId}」连接到错误的 Domain「${definitionDomain.name}」`
        : `项目图 Interface「${graphInterface.interfaceId}」在 Domain「${definitionDomain.name}」中找不到对应定义`);
      continue;
    }
    linkedDomainInterfaceIds.add(`${definitionDomain.id}:${definition.id}`);
    const resolved = { ...graphInterface, title: definition.title, name: definition.subtitle };
    resolvedInterfaces.push(resolved);
    if (!graphInterface.callers.length) rootWarnings.push(`项目图 Interface「${definition.title}」没有声明调用方`);
    const seenCallers = new Set<string>();
    for (const [index, caller] of graphInterface.callers.entries()) {
      const hasDomain = Boolean(caller.domainId);
      const hasExternal = Boolean(caller.externalEnvironmentId);
      if (hasDomain === hasExternal) {
        rootWarnings.push(`项目图 Interface「${definition.title}」的第 ${index + 1} 个调用方必须且只能填写一个 Domain 或外部 Environment`);
        continue;
      }
      const callerKey = hasDomain ? `domain:${caller.domainId}` : `external:${caller.externalEnvironmentId}`;
      if (seenCallers.has(callerKey)) {
        rootWarnings.push(`项目图 Interface「${definition.title}」重复声明了调用方「${caller.domainId || caller.externalEnvironmentId}」`);
        continue;
      }
      seenCallers.add(callerKey);
      let callerDomain: SuperworkDomain | undefined;
      if (caller.domainId) {
        callerDomain = domainById.get(caller.domainId);
        if (!callerDomain) {
          rootWarnings.push(`项目图 Interface「${definition.title}」引用了不存在的调用方 Domain「${caller.domainId}」`);
          continue;
        }
      } else if (caller.externalEnvironmentId) {
        const external = project.projectGraph.externalEnvironments.find(item => item.id === caller.externalEnvironmentId);
        if (!external) {
          rootWarnings.push(`项目图 Interface「${definition.title}」引用了不存在的外部 Environment「${caller.externalEnvironmentId}」`);
          continue;
        }
        usedExternalEnvironmentIds.add(external.id);
      }
      calls.push({
        id: `${graphInterface.interfaceId}:${caller.domainId || caller.externalEnvironmentId}`,
        interfaceId: graphInterface.interfaceId,
        title: definition.title,
        name: `${definition.title}: ${definition.subtitle}`,
        ...(caller.domainId ? { callerDomainId: caller.domainId } : { callerExternalEnvironmentId: caller.externalEnvironmentId }),
        definitionDomainId: definitionDomain.id,
        ...(graphInterface.bidirectional ? { bidirectional: true } : {}),
      });
    }
  }
  for (const external of project.projectGraph.externalEnvironments) for (const iface of external.interfaces) {
    if (interfaceIds.has(iface.id)) {
      rootWarnings.push(`Interface「${iface.id}」重复归属到多个位置`);
      continue;
    }
    interfaceIds.add(iface.id);
    if (!iface.callers.length) rootWarnings.push(`外部 Environment「${external.name}」的 Interface「${iface.title}」没有声明调用方`);
    const seenCallers = new Set<string>();
    for (const [index, caller] of iface.callers.entries()) {
      if (seenCallers.has(caller.domainId)) {
        rootWarnings.push(`外部 Interface「${iface.title}」重复声明了调用方 Domain「${caller.domainId}」`);
        continue;
      }
      seenCallers.add(caller.domainId);
      if (!domainById.has(caller.domainId)) {
        rootWarnings.push(`外部 Interface「${iface.title}」的第 ${index + 1} 个调用方引用了不存在的 Domain「${caller.domainId}」`);
        continue;
      }
      usedExternalEnvironmentIds.add(external.id);
      calls.push({
        id: `${iface.id}:${caller.domainId}`,
        interfaceId: iface.id,
        title: iface.title,
        name: `${iface.title}: ${iface.subtitle}`,
        callerDomainId: caller.domainId,
        interfaceOwnerExternalEnvironmentId: external.id,
        ...(iface.bidirectional ? { bidirectional: true } : {}),
      });
    }
  }
  for (const domain of domainById.values()) for (const iface of domain.interfaces) {
    if (!linkedDomainInterfaceIds.has(`${domain.id}:${iface.id}`)) rootWarnings.push(`Domain「${domain.name}」的 Interface「${iface.title}」未在项目图中声明`);
  }
  for (const external of project.projectGraph.externalEnvironments) {
    if (!usedExternalEnvironmentIds.has(external.id)) rootWarnings.push(`外部 Environment「${external.name}」没有连接任何 Interface`);
  }
  const domainRelations = calls.flatMap(call => {
    if (!call.callerDomainId || call.callerDomainId === call.definitionDomainId) return [];
    if (!call.definitionDomainId) return [];
    const caller = domainById.get(call.callerDomainId), definition = domainById.get(call.definitionDomainId);
    return caller && definition && caller.environmentId === definition.environmentId
      ? [{ fromDomainId: caller.id, toDomainId: definition.id, interfaceId: call.interfaceId, label: call.title }]
      : [];
  });
  project.projectGraph = { ...project.projectGraph, interfaces: resolvedInterfaces, communications: calls, domainRelations };
  for (const environment of environmentData) {
    for (const domain of environment.domains) {
      const definitionEnvironmentId = domain.environmentId;
      const externalIds = new Set(calls.filter(call => call.definitionDomainId === domain.id && (
        Boolean(call.callerExternalEnvironmentId) || Boolean(call.callerDomainId && domainById.get(call.callerDomainId)?.environmentId !== definitionEnvironmentId)
      )).map(call => call.interfaceId));
      domain.interfaces = domain.interfaces.map(iface => ({ ...iface, scope: externalIds.has(iface.id) ? "external" : "internal" }));
    }
  }
  return {
    project: { id: project.id, name: project.name, purposeMarkdown: project.purposeMarkdown, startupInstructionsMarkdown: project.startupInstructionsMarkdown, workflows: project.workflows, projectGraph: project.projectGraph },
    environments: environmentData,
    ...(testCatalogError ? { testCatalogError } : {}),
    ...(testDocument ? { testCatalog: testDocument.testCatalog } : {}),
    rootErrors: [...new Set(interfaceErrors)],
    rootWarnings: [...new Set(rootWarnings)],
  };
}

async function readAllowedRootEntries(projectDir: string): Promise<Set<string>> {
  try {
    const text = await readFile(path.join(projectDir, ".SuperworkIgnore"), "utf8");
    return new Set(text
      .split(/\r?\n/u)
      .map(line => line.trim())
      .filter(line => line && !line.startsWith("#") && !/[\\/]/u.test(line))
      .map(line => line.toLocaleLowerCase()));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Set();
    throw error;
  }
}

export async function readProjectSource(options: { projectName?: string; path: string; root?: string }): Promise<string> {
  if (!options.projectName && !options.root) throw new Error("必须指定项目目录名");
  const snapshot = await loadSuperworkProject({ root: options.root, projectName: options.projectName });
  const allowedPaths = new Set(snapshot.environments.flatMap(environment => environment.domains.flatMap(domain => domain.sourceInventory.map(source => source.path))));
  if (!allowedPaths.has(options.path)) throw new Error(`源码不在任何受管理的 Domain 源码清单中: ${options.path}`);
  const projectDir = options.root ? path.resolve(options.root) : await resolveProjectDirectory(options.projectName!, process.env.SUPERWORK_PROJECTS_ROOT);
  return readSource(projectDir, options.path);
}

export function createLocalProjectWatcher(onChange: (paths: string[]) => void, root: string, onReady?: () => void): () => void {
  const watchers = new Map<string, FSWatcher>();
  const environmentRoots = new Set<string>();
  const changedPaths = new Set<string>();
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const notify = (directory: string, filename: string | Buffer | null) => {
    const changedPath = filename === null ? directory : path.join(directory, filename.toString());
    changedPaths.add(path.relative(root, changedPath).split(path.sep).join("/"));
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (closed) return;
      const batch = [...changedPaths];
      changedPaths.clear();
      onChange(batch);
    }, 100);
  };
  const closeTree = (directory: string) => {
    for (const [watchedPath, watcher] of watchers) {
      if (watchedPath === directory || watchedPath.startsWith(`${directory}${path.sep}`)) {
        watcher.close();
        watchers.delete(watchedPath);
      }
    }
  };
  const isGitRepositoryRoot = async (directory: string) => {
    try {
      await stat(path.join(directory, ".git"));
      return true;
    } catch {
      return false;
    }
  };
  const scanDirectory = async (directory: string): Promise<void> => {
    try {
      const entries = await readdir(directory, { withFileTypes: true });
      const ignoredDirectories = new Set(["node_modules", ".git", ".next", "dist", "build", "coverage", ".cache", "target", "test-results"]);
      const candidates = entries.filter(entry => entry.isDirectory() && !entry.name.startsWith(".") && !ignoredDirectories.has(entry.name));
      const childDirectories = new Set((await Promise.all(candidates.map(async entry => {
        const child = path.join(directory, entry.name);
        return await isGitRepositoryRoot(child) ? null : child;
      }))).filter((child): child is string => child !== null));
      await Promise.all([...childDirectories].map(watchTree));
      for (const watchedPath of watchers.keys()) {
        if (path.dirname(watchedPath) === directory && !childDirectories.has(watchedPath)) closeTree(watchedPath);
      }
    } catch {
      closeTree(directory);
    }
  };
  const watchTree = async (directory: string): Promise<void> => {
    if (closed || watchers.has(directory)) return;
    try {
      const watcher = watch(directory, { persistent: false }, (eventType, filename) => {
        notify(directory, filename);
        if (eventType === "rename") void scanDirectory(directory);
      });
      if (closed) watcher.close();
      else watchers.set(directory, watcher);
      if (!closed) await scanDirectory(directory);
    } catch { /* Missing directories are surfaced by the data API on the next read. */ }
  };
  const refreshEnvironmentTrees = async () => {
    try {
      const environmentDirectory = path.join(root, ".Superwork/environments");
      const environmentFiles = (await readdir(environmentDirectory)).filter(file => file.endsWith(".json"));
      const environments = await Promise.all(environmentFiles.map(async file => {
        const value: unknown = JSON.parse(await readFile(path.join(environmentDirectory, file), "utf8"));
        return isRecord(value) && typeof value.name === "string" ? value.name : "";
      }));
      const nextRoots = new Set(environments.filter(Boolean).map(name => path.join(root, name)));
      for (const previousRoot of environmentRoots) if (!nextRoots.has(previousRoot)) closeTree(previousRoot);
      environmentRoots.clear();
      nextRoots.forEach(environmentRoots.add, environmentRoots);
      await Promise.all([...nextRoots].map(watchTree));
    } catch { /* Environment sources remain readable; the next refresh reports data errors. */ }
  };
  const watchMetadataDirectory = (directory: string, refreshEnvironments = false) => {
    try {
      const watcher = watch(directory, { persistent: false }, (eventType, filename) => {
        notify(directory, filename);
        if (refreshEnvironments && (directory !== root || eventType === "rename")) void refreshEnvironmentTrees();
      });
      watchers.set(directory, watcher);
    } catch { /* Missing directories are surfaced by the data API on the next read. */ }
  };
  watchMetadataDirectory(root, true);
  watchMetadataDirectory(path.join(root, ".Superwork"));
  watchMetadataDirectory(path.join(root, ".Superwork/environments"), true);
  watchMetadataDirectory(path.join(root, ".Superwork/domains"));
  void refreshEnvironmentTrees().finally(() => onReady?.());
  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    watchers.forEach(watcher => watcher.close());
    watchers.clear();
  };
}

export function createProjectsCatalogWatcher(onChange: () => void, root = projectsRoot()): () => void {
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watchers = new Map<string, FSWatcher>();
  const notify = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { if (!closed) onChange(); }, 100);
  };
  const scan = async () => {
    if (closed) return;
    try {
      const entries = await readdir(root, { withFileTypes: true });
      const metadataDirectories = entries.filter(entry => entry.isDirectory() && !entry.isSymbolicLink() && !entry.name.startsWith("."))
        .map(entry => path.join(root, entry.name, ".Superwork"));
      const active = new Set(metadataDirectories);
      for (const [directory, watcher] of watchers) {
        if (active.has(directory)) continue;
        watcher.close();
        watchers.delete(directory);
      }
      for (const directory of metadataDirectories) {
        if (watchers.has(directory)) continue;
        try {
          const watcher = watch(directory, { persistent: false }, () => notify());
          if (closed) watcher.close();
          else watchers.set(directory, watcher);
        } catch { /* Project directories without Superwork metadata are not in the catalog. */ }
      }
    } catch { /* Catalog reads report missing or unavailable project roots. */ }
  };
  let rootWatcher: FSWatcher | undefined;
  try {
    rootWatcher = watch(root, { persistent: false }, (eventType) => {
      if (eventType === "rename") void scan();
      notify();
    });
  } catch { /* Catalog reads report missing or unavailable project roots. */ }
  void scan();
  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    rootWatcher?.close();
    watchers.forEach(watcher => watcher.close());
    watchers.clear();
  };
}
