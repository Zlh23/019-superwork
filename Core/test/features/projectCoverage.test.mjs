import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { superworkTest } from "../testKit.mjs";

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
  { testId: "test-domain-superwork-skills", targetIds: ["superwork-skills"], requiresReview: false, expectedOutput: "项目工作流 Skill 面向实现变更；维护审查 Skill 仅面向语义审查，并要求按 ProjectValidation 证据核对项目对齐。" },
  import.meta.url,
  "Agent skills have distinct implementation and semantic review triggers",
  () => {
    const workflow = readFileSync(path.join(projectRoot, "Agent/src/SuperworkSkills/superwork-project-workflow/SKILL.md"), "utf8");
    const review = readFileSync(path.join(projectRoot, "Agent/src/SuperworkSkills/superwork-project-maintenance-review/SKILL.md"), "utf8");
    assert.match(workflow.split("---")[1], /implementing, modifying, or extending code or documents/u);
    assert.match(review.split("---")[1], /only for a semantic audit/u);
    assert.match(review.split("---")[1], /For implementation, follow superwork-project-workflow/u);
    assert.match(review, /ProjectValidation rules/u);
    assert.match(review, /Interface, Domain, Environment, or Project tests/u);
    assert.match(review, /unverified/u);
  },
);
