import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { safeProjectDir } from "@backend/Workspace/projectPath";

type FeatureGroup = { title: string; features: string[] };
type InterfaceDoc = { sig: string; markdown: string };
type AspectDoc = {
  id: string;
  title: string;
  featureGroups: FeatureGroup[];
  implementedInterfaces: string[];
};
type DomainDoc = {
  name: string;
  introMarkdown: string;
  aspects: AspectDoc[];
  interfaces: InterfaceDoc[];
};
type EnvironmentDoc = { name: string; introMarkdown: string; domains: DomainDoc[] };
type ProjectDoc = {
  schemaVersion: number;
  name: string;
  summaryMarkdown: string;
  environments: EnvironmentDoc[];
  sourceOwnership: Record<string, string[]>;
  [key: string]: unknown;
};

const require = createRequire(import.meta.url);
const { validateDocumentRules } = require("../FileRules/public.cjs") as {
  validateDocumentRules(docsDir: string, options: { workspace: unknown }): { errors: string[] };
};

const featureGroupSchema = z.object({
  title: z.string().trim().min(1),
  features: z.array(z.string().trim().min(1)).min(1),
}).strict();
const interfaceSchema = z.object({ sig: z.string().trim().min(1), markdown: z.string() }).strict();

function projectPaths(projectName: string) {
  const projectDir = safeProjectDir(projectName);
  if (!projectDir || !fs.existsSync(projectDir) || fs.lstatSync(projectDir).isSymbolicLink()) {
    throw new Error(`项目不存在或项目名无效：${projectName}`);
  }
  const docsDir = path.join(projectDir, "_docs");
  const filePath = path.join(docsDir, "project.json");
  if (fs.lstatSync(docsDir).isSymbolicLink() || !fs.statSync(docsDir).isDirectory()) {
    throw new Error("项目文档目录无效");
  }
  if (fs.lstatSync(filePath).isSymbolicLink() || !fs.statSync(filePath).isFile()) {
    throw new Error("project.json 路径无效");
  }
  const realDocs = fs.realpathSync(docsDir);
  if (!fs.realpathSync(filePath).startsWith(`${realDocs}${path.sep}`)) {
    throw new Error("project.json 路径越界");
  }
  return { projectDir, docsDir, filePath };
}

function readProject(projectName: string): { data: ProjectDoc; filePath: string; docsDir: string } {
  const { filePath, docsDir } = projectPaths(projectName);
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(`project.json 无法读取：${error instanceof Error ? error.message : String(error)}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("project.json 顶层必须是对象");
  return { data: data as ProjectDoc, filePath, docsDir };
}

function asWorkspace(data: ProjectDoc) {
  return {
    environments: data.environments.map((environment) => ({
      name: environment.name,
      parts: {
        domains: environment.domains.map((domain) => ({
          name: domain.name,
          interfaces: domain.interfaces,
          documents: domain.aspects.map((aspect) => ({
            id: aspect.id,
            title: aspect.title,
            reading: { featureGroups: aspect.featureGroups },
            implementedInterfaces: aspect.implementedInterfaces,
          })),
        })),
      },
    })),
    sourceOwnership: data.sourceOwnership,
  };
}

function validateCandidate(data: ProjectDoc, docsDir: string) {
  if (data.schemaVersion !== 1 || typeof data.name !== "string" || typeof data.summaryMarkdown !== "string" ||
      !Array.isArray(data.environments) || !data.sourceOwnership || typeof data.sourceOwnership !== "object" || Array.isArray(data.sourceOwnership)) {
    throw new Error("project.json 结构无效");
  }
  const result = validateDocumentRules(docsDir, { workspace: asWorkspace(data) });
  if (result.errors.length) throw new Error(`项目校验失败：${result.errors.join("；")}`);
}

function writeAtomically(filePath: string, data: ProjectDoc) {
  const tempPath = path.join(path.dirname(filePath), `.project-${randomUUID()}.tmp`);
  let fd: number | undefined;
  try {
    fd = fs.openSync(tempPath, "wx", 0o600);
    fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd);
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

function mutate<T>(projectName: string, action: (data: ProjectDoc) => T): T {
  const { data, filePath, docsDir } = readProject(projectName);
  const next = structuredClone(data);
  const result = action(next);
  validateCandidate(next, docsDir);
  // Re-check the destination immediately before replacing it.
  const current = projectPaths(projectName);
  if (current.filePath !== filePath) throw new Error("项目路径在写入期间发生变化");
  writeAtomically(filePath, next);
  return result;
}

function findEnvironment(data: ProjectDoc, name: string) {
  const environment = data.environments.find((item) => item.name === name);
  if (!environment) throw new Error(`Environment 不存在：${name}`);
  return environment;
}

function findDomain(data: ProjectDoc, environmentName: string, domainName: string) {
  const domain = findEnvironment(data, environmentName).domains.find((item) => item.name === domainName);
  if (!domain) throw new Error(`Domain 不存在：${environmentName}/${domainName}`);
  return domain;
}

function findAspect(data: ProjectDoc, environmentName: string, domainName: string, aspectId: string) {
  const domain = findDomain(data, environmentName, domainName);
  const aspect = domain.aspects.find((item) => item.id === aspectId);
  if (!aspect) throw new Error(`Aspect 不存在：${environmentName}/${domainName}/${aspectId}`);
  return { domain, aspect };
}

function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function errorResult(error: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] };
}

function run<T>(action: () => T) {
  try { return jsonResult(action()); }
  catch (error) { return errorResult(error); }
}

export function createMcpHandler() {
  const server = new McpServer({ name: "alpha-workspace", version: "1.1.25-alpha" });
  const text = z.string();
  const project = { project: text.describe("项目目录名") };

  server.tool("environment_list", "列出项目中的 Environment", project, (args) => run(() => {
    const { data } = readProject(args.project);
    return data.environments;
  }));
  server.tool("environment_read", "读取 Environment 描述及其 Domain", { ...project, name: text.describe("Environment 名称") }, (args) => run(() => {
    const { data } = readProject(args.project);
    return findEnvironment(data, args.name);
  }));
  server.tool("environment_create", "创建 Environment", {
    ...project, name: text.trim().min(1), introMarkdown: text.default(""),
  }, (args) => run(() => mutate(args.project, (data) => {
    if (data.environments.some((item) => item.name === args.name)) throw new Error(`Environment 已存在：${args.name}`);
    data.environments.push({ name: args.name, introMarkdown: args.introMarkdown, domains: [] });
    return { created: args.name };
  })));
  server.tool("environment_update", "更新 Environment 描述", {
    ...project, name: text, introMarkdown: text,
  }, (args) => run(() => mutate(args.project, (data) => {
    findEnvironment(data, args.name).introMarkdown = args.introMarkdown;
    return { updated: args.name };
  })));
  server.tool("environment_delete", "级联删除 Environment 及其文档子项；源码文件与源码认领不会被自动修改", {
    ...project, name: text,
  }, (args) => run(() => mutate(args.project, (data) => {
    const index = data.environments.findIndex((item) => item.name === args.name);
    if (index < 0) throw new Error(`Environment 不存在：${args.name}`);
    data.environments.splice(index, 1);
    return { deleted: args.name };
  })));

  server.tool("domain_list", "列出 Environment 下的 Domain", { ...project, environment: text }, (args) => run(() => {
    return findEnvironment(readProject(args.project).data, args.environment).domains;
  }));
  server.tool("domain_read", "读取 Domain 描述及其 Aspect", {
    ...project, environment: text, name: text,
  }, (args) => run(() => findDomain(readProject(args.project).data, args.environment, args.name)));
  server.tool("domain_create", "创建 Domain", {
    ...project, environment: text, name: text.trim().min(1), introMarkdown: text.default(""),
  }, (args) => run(() => mutate(args.project, (data) => {
    const environment = findEnvironment(data, args.environment);
    if (data.environments.some((item) => item.domains.some((domain) => domain.name === args.name))) {
      throw new Error(`Domain 名称在项目内必须唯一：${args.name}`);
    }
    environment.domains.push({ name: args.name, introMarkdown: args.introMarkdown, aspects: [], interfaces: [] });
    return { created: `${args.environment}/${args.name}` };
  })));
  server.tool("domain_update", "更新 Domain 描述", {
    ...project, environment: text, name: text, introMarkdown: text,
  }, (args) => run(() => mutate(args.project, (data) => {
    findDomain(data, args.environment, args.name).introMarkdown = args.introMarkdown;
    return { updated: `${args.environment}/${args.name}` };
  })));
  server.tool("domain_delete", "级联删除 Domain 及其 Aspect、接口文档；源码文件与源码认领不会被自动修改", {
    ...project, environment: text, name: text,
  }, (args) => run(() => mutate(args.project, (data) => {
    const environment = findEnvironment(data, args.environment);
    const index = environment.domains.findIndex((item) => item.name === args.name);
    if (index < 0) throw new Error(`Domain 不存在：${args.environment}/${args.name}`);
    environment.domains.splice(index, 1);
    return { deleted: `${args.environment}/${args.name}` };
  })));

  server.tool("aspect_list", "列出 Domain 下的 Aspect", {
    ...project, environment: text, domain: text,
  }, (args) => run(() => findDomain(readProject(args.project).data, args.environment, args.domain).aspects));
  server.tool("aspect_read", "读取 Aspect、Feature Group 与接口 README", {
    ...project, environment: text, domain: text, aspectId: text,
  }, (args) => run(() => {
    const { domain, aspect } = findAspect(readProject(args.project).data, args.environment, args.domain, args.aspectId);
    return {
      ...aspect,
      interfaces: domain.interfaces.filter((item) => aspect.implementedInterfaces.includes(item.sig)),
    };
  }));
  server.tool("aspect_create", "创建 Aspect 与其 Feature Group、接口 README", {
    ...project, environment: text, domain: text, aspectId: text.trim().min(1), title: text.trim().min(1),
    featureGroups: z.array(featureGroupSchema).default([]), interfaces: z.array(interfaceSchema).default([]),
  }, (args) => run(() => mutate(args.project, (data) => {
    const domain = findDomain(data, args.environment, args.domain);
    if (domain.aspects.some((item) => item.id === args.aspectId)) throw new Error(`Aspect 已存在：${args.aspectId}`);
    const signatures = args.interfaces.map((item) => item.sig);
    if (new Set(signatures).size !== signatures.length || signatures.some((sig) => domain.interfaces.some((item) => item.sig === sig))) {
      throw new Error("接口签名重复");
    }
    domain.aspects.push({ id: args.aspectId, title: args.title, featureGroups: args.featureGroups, implementedInterfaces: signatures });
    domain.interfaces.push(...args.interfaces);
    return { created: `${args.environment}/${args.domain}/${args.aspectId}` };
  })));
  server.tool("aspect_update", "更新 Aspect 的 Feature Group 或接口 README", {
    ...project, environment: text, domain: text, aspectId: text,
    featureGroups: z.array(featureGroupSchema).optional(), interfaces: z.array(interfaceSchema).optional(),
  }, (args) => run(() => mutate(args.project, (data) => {
    const { domain, aspect } = findAspect(data, args.environment, args.domain, args.aspectId);
    if (args.featureGroups === undefined && args.interfaces === undefined) throw new Error("至少提供 featureGroups 或 interfaces");
    if (args.featureGroups !== undefined) aspect.featureGroups = args.featureGroups;
    if (args.interfaces !== undefined) {
      const old = new Set(aspect.implementedInterfaces);
      const signatures = args.interfaces.map((item) => item.sig);
      if (new Set(signatures).size !== signatures.length || signatures.some((sig) => domain.interfaces.some((item) => !old.has(item.sig) && item.sig === sig))) {
        throw new Error("接口签名重复");
      }
      domain.interfaces = domain.interfaces.filter((item) => !old.has(item.sig)).concat(args.interfaces);
      aspect.implementedInterfaces = signatures;
    }
    return { updated: `${args.environment}/${args.domain}/${args.aspectId}` };
  })));
  server.tool("aspect_delete", "级联删除 Aspect 与其接口 README；源码文件与源码认领不会被自动修改", {
    ...project, environment: text, domain: text, aspectId: text,
  }, (args) => run(() => mutate(args.project, (data) => {
    const { domain, aspect } = findAspect(data, args.environment, args.domain, args.aspectId);
    const interfaces = new Set(aspect.implementedInterfaces);
    domain.aspects = domain.aspects.filter((item) => item.id !== args.aspectId);
    domain.interfaces = domain.interfaces.filter((item) => !interfaces.has(item.sig));
    return { deleted: `${args.environment}/${args.domain}/${args.aspectId}` };
  })));

  server.tool("source_ownership_list", "列出源码认领", project, (args) => run(() => readProject(args.project).data.sourceOwnership));
  server.tool("source_ownership_read", "读取单个源码文件的 Aspect 认领", {
    ...project, path: text,
  }, (args) => run(() => {
    const owners = readProject(args.project).data.sourceOwnership[args.path];
    if (!owners) throw new Error(`源码没有认领记录：${args.path}`);
    return { path: args.path, aspects: owners };
  }));
  server.tool("source_ownership_create", "为源码文件创建 Aspect 认领", {
    ...project, path: text, aspects: z.array(text.min(1)).min(1),
  }, (args) => run(() => mutate(args.project, (data) => {
    if (Object.hasOwn(data.sourceOwnership, args.path)) throw new Error(`源码认领已存在：${args.path}`);
    data.sourceOwnership[args.path] = args.aspects;
    return { created: { path: args.path, aspects: args.aspects } };
  })));
  server.tool("source_ownership_update", "替换源码文件的 Aspect 认领", {
    ...project, path: text, aspects: z.array(text.min(1)).min(1),
  }, (args) => run(() => mutate(args.project, (data) => {
    if (!Object.hasOwn(data.sourceOwnership, args.path)) throw new Error(`源码认领不存在：${args.path}`);
    data.sourceOwnership[args.path] = args.aspects;
    return { updated: { path: args.path, aspects: args.aspects } };
  })));
  server.tool("source_ownership_delete", "删除一条源码文件与 Aspect 的认领；不得使源码变成未认领", {
    ...project, path: text, aspectId: text,
  }, (args) => run(() => mutate(args.project, (data) => {
    const owners = data.sourceOwnership[args.path];
    if (!owners?.includes(args.aspectId)) throw new Error(`源码认领不存在：${args.path} → ${args.aspectId}`);
    const remaining = owners.filter((owner) => owner !== args.aspectId);
    if (remaining.length) data.sourceOwnership[args.path] = remaining;
    else delete data.sourceOwnership[args.path];
    return { deleted: { path: args.path, aspectId: args.aspectId } };
  })));

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
  const ready = server.connect(transport);
  return { transport, ready, close: () => server.close() };
}
