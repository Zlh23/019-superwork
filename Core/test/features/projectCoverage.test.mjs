import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { superworkTest } from "../testKit.mjs";
import { loadSuperworkProject } from "../../src/ProjectData/localWorkspaceData.ts";

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));
const readJson = relative => JSON.parse(readFileSync(path.join(projectRoot, relative), "utf8"));

superworkTest(
  { testId: "test-environment-core", targetIds: ["core"], requiresReview: false, expectedOutput: "Core Environment 的 Domain 清单与实际 Domain 文档一致，且每个 Domain 均可读取。" },
  import.meta.url,
  "Core Environment declares every Core Domain document",
  () => {
    const environment = readJson(".Superwork/environments/core.json");
    const project = readJson(".Superwork/project.json");
    const graphDomains = project.projectGraph.domains.filter(domain => domain.environmentId === environment.id);
    assert.deepEqual(new Set(environment.domainIds), new Set(graphDomains.map(domain => domain.id)));
    for (const id of environment.domainIds) assert.equal(readJson(`.Superwork/domains/${id}.json`).id, id);
  },
);

superworkTest(
  { testId: "test-domain-project-validation", targetIds: ["project-validation"], requiresReview: false, expectedOutput: "每个已登记 Domain 与 Interface 均有对应测试目标，所有测试目标和 Interface operation 均可解析。" },
  import.meta.url,
  "ProjectValidation test catalog covers every Domain, Interface and operation-bearing contract",
  () => {
    const project = readJson(".Superwork/project.json");
    const validation = readJson(".Superwork/domains/project-validation.json").testCatalog;
    const domains = validation.domains.flatMap(entry => entry.targets.filter(target => target.kind === "domain").map(target => target.id));
    const interfaces = validation.interfaces.flatMap(entry => entry.targets.filter(target => target.kind === "interface").map(target => target.id));
    const interfaceDocuments = project.projectGraph.interfaces.map(item => {
      const domain = readJson(`.Superwork/domains/${item.definitionDomainId}.json`);
      return domain.interfaces.find(contract => contract.id === item.interfaceId);
    });
    assert.ok(interfaceDocuments.every(Boolean), "each indexed Interface resolves to an Interface document");
    for (const domain of project.projectGraph.domains) assert.ok(domains.includes(domain.id), `missing Domain test target ${domain.id}`);
    for (const contract of interfaceDocuments) {
      assert.ok(interfaces.includes(contract.id), `missing Interface test target ${contract.id}`);
      for (const operation of contract.operations) assert.ok(operation.inputExample.trim() && operation.outputExample.trim(), `${contract.id}.${operation.name} requires input and output examples`);
    }
    for (const entry of [...validation.interfaces, ...validation.domains, ...validation.environments, ...validation.project]) {
      for (const target of entry.targets) {
        const valid = target.kind === "project" ? target.id === project.id
          : target.kind === "environment" ? project.projectGraph.environments.some(item => item.id === target.id)
            : target.kind === "domain" ? project.projectGraph.domains.some(item => item.id === target.id)
              : project.projectGraph.interfaces.some(item => item.interfaceId === target.id);
        assert.ok(valid, `${entry.id} has unresolved ${target.kind} target ${target.id}`);
      }
    }
  },
);

superworkTest(
  { testId: "test-project-document-graph-alignment", targetIds: ["019-superwork"], requiresReview: false, expectedOutput: "项目图中每个 Interface 的定义 Domain、Domain 文档及调用 Domain 均真实对应；无悬空关系。" },
  import.meta.url,
  "Project graph binds every Interface to its defining Domain document and real callers",
  () => {
    const project = readJson(".Superwork/project.json");
    const domainIds = new Set(project.projectGraph.domains.map(item => item.id));
    const environments = new Set(project.projectGraph.environments.map(item => item.id));
    const graphInterfaces = project.projectGraph.interfaces;
    const graphInterfaceIds = new Set(graphInterfaces.map(item => item.interfaceId));
    assert.equal(graphInterfaceIds.size, graphInterfaces.length, "graph Interface IDs are unique");
    for (const item of graphInterfaces) {
      assert.ok(domainIds.has(item.definitionDomainId), `${item.interfaceId} has a defining Domain`);
      const domain = readJson(`.Superwork/domains/${item.definitionDomainId}.json`);
      assert.ok(domain.interfaces.some(contract => contract.id === item.interfaceId), `${item.interfaceId} is declared by ${item.definitionDomainId}`);
      for (const caller of item.callers) {
        if (caller.domainId) assert.ok(domainIds.has(caller.domainId), `${item.interfaceId} caller ${caller.domainId} is a real Domain`);
        if (caller.externalEnvironmentId) assert.ok(project.projectGraph.externalEnvironments.some(environment => environment.id === caller.externalEnvironmentId), `${item.interfaceId} caller ${caller.externalEnvironmentId} is a real external Environment`);
      }
    }
    for (const item of project.projectGraph.domains) assert.ok(environments.has(item.environmentId), `${item.id} belongs to an indexed Environment`);
  },
);

superworkTest(
  { testId: "test-project-root-and-source-layout", targetIds: ["019-superwork"], requiresReview: false, expectedOutput: "登记源码均位于各自 Environment 下 src/<Domain>/；Domain 文件夹直接位于 src 下。" },
  import.meta.url,
  "Project source inventory follows Environment/src/Domain layout",
  async () => {
    const snapshot = await loadSuperworkProject({ root: projectRoot });
    for (const environment of snapshot.environments) for (const domain of environment.domains) {
      const domainDirectory = `${environment.name}/src/${domain.name}/`;
      assert.ok(domain.sourceInventory.length > 0, `${domain.id} has an inventoried source file`);
      for (const file of domain.sourceInventory) assert.ok(file.path.startsWith(domainDirectory), `${file.path} must be under ${domainDirectory}`);
    }
  },
);

superworkTest(
  { testId: "test-environment-agent", targetIds: ["agent"], requiresReview: false, expectedOutput: "Agent Environment 的 Domain 清单与实际 Domain 文档一致，且每个 Domain 均可读取。" },
  import.meta.url,
  "Agent Environment declares every Agent Domain document",
  () => {
    const environment = readJson(".Superwork/environments/agent.json");
    const project = readJson(".Superwork/project.json");
    const graphDomains = project.projectGraph.domains.filter(domain => domain.environmentId === environment.id);
    assert.deepEqual(new Set(environment.domainIds), new Set(graphDomains.map(domain => domain.id)));
    for (const id of environment.domainIds) assert.equal(readJson(`.Superwork/domains/${id}.json`).id, id);
  },
);

superworkTest(
  { testId: "test-project-index-alignment", targetIds: ["019-superwork"], requiresReview: false, expectedOutput: "Project、Environment、Domain 与 Interface ID 唯一，且所有父级引用可解析。" },
  import.meta.url,
  "Project index resolves every Environment Domain and Interface",
  () => {
    const project = readJson(".Superwork/project.json");
    const environmentIds = new Set(project.projectGraph.environments.map(item => item.id));
    const domainIds = new Set(project.projectGraph.domains.map(item => item.id));
    const interfaceIds = new Set(project.projectGraph.interfaces.map(item => item.interfaceId));
    assert.equal(environmentIds.size, project.projectGraph.environments.length);
    assert.equal(domainIds.size, project.projectGraph.domains.length);
    assert.equal(interfaceIds.size, project.projectGraph.interfaces.length);
    for (const domain of project.projectGraph.domains) assert.ok(environmentIds.has(domain.environmentId));
    for (const item of project.projectGraph.interfaces) assert.ok(domainIds.has(item.definitionDomainId));
    for (const environmentId of project.environmentIds) assert.ok(environmentIds.has(environmentId));
  },
);

superworkTest(
  { testId: "test-domain-agent-skills", targetIds: ["main-agent", "project-agent"], requiresReview: false, expectedOutput: "主 Agent 只持有项目委派 Skill；项目 Agent 持有完整的项目流程和动作 Skills，名称、触发描述、角色归属与引用有效。" },
  import.meta.url,
  "Main Agent delegates project work and Project Agent owns project workflows",
  () => {
    const mainSkillRoot = path.join(projectRoot, "Agent/src/MainAgent/Skills");
    const projectSkillRoot = path.join(projectRoot, "Agent/src/ProjectAgent/Skills");
    const mainSkills = readdirSync(mainSkillRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
    const projectSkills = readdirSync(projectSkillRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
    assert.deepEqual(mainSkills, ["main-agent-project-delegation"]);
    const flows = projectSkills.filter(name => name.startsWith("superwork-flow-"));
    const actions = projectSkills.filter(name => name.startsWith("superwork-action-"));
    for (const name of [
      "superwork-flow-router", "superwork-flow-implementation", "superwork-flow-maintenance-review",
      "superwork-flow-design-planning", "superwork-flow-ui-repair", "superwork-flow-code-quality",
      "superwork-flow-performance", "superwork-flow-release", "superwork-flow-collaboration",
    ]) assert.ok(flows.includes(name), `missing project workflow Skill ${name}`);
    for (const name of [
      "superwork-action-project-context", "superwork-action-relationship-trace", "superwork-action-document-patch",
      "superwork-action-source-change", "superwork-action-screenshot-qa", "superwork-action-test-evidence",
      "superwork-action-project-structure-diagnostics", "superwork-action-technical-research",
      "superwork-action-performance-measurement", "superwork-action-skill-maintenance",
      "superwork-action-agent-coordination", "superwork-action-github-delivery",
    ]) assert.ok(actions.includes(name), `missing project action Skill ${name}`);
    const allSkills = [
      ...mainSkills.map(name => ({ root: mainSkillRoot, name })),
      ...projectSkills.map(name => ({ root: projectSkillRoot, name })),
    ];
    for (const { root, name } of allSkills) {
      const content = readFileSync(path.join(root, name, "SKILL.md"), "utf8");
      assert.equal(content.match(/^name:\s*(.+)$/mu)?.[1], name);
      assert.ok(content.match(/^description:\s*\S/mu), `${name} needs a trigger description`);
      if (root === mainSkillRoot) assert.match(content, /send_project_agent_message/u);
      for (const [, reference] of content.matchAll(/`(superwork-(?:flow|action)-[a-z0-9-]+)`/gu)) {
        assert.ok(projectSkills.includes(reference), `${name} references missing Project Agent Skill ${reference}`);
      }
    }
    const router = readFileSync(path.join(projectSkillRoot, "superwork-flow-router/SKILL.md"), "utf8");
    assert.match(router, /main-agent-project-delegation/u);
  },
);
