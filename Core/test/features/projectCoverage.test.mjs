import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
  { testId: "test-domain-superwork-skills", targetIds: ["superwork-skills"], requiresReview: false, expectedOutput: "Agent Skills 分成按对话意图选择的流程层与按需调用的动作层；协作、截图、测试与文档维护动作均可发现，技能引用有效。" },
  import.meta.url,
  "Agent Skills expose routed workflows and reusable action skills",
  () => {
    const skillRoot = path.join(projectRoot, "Agent/src/SuperworkSkills");
    const skills = readdirSync(skillRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
    const flows = skills.filter(name => name.startsWith("superwork-flow-"));
    const actions = skills.filter(name => name.startsWith("superwork-action-"));
    for (const name of [
      "superwork-flow-router", "superwork-flow-implementation", "superwork-flow-maintenance-review",
      "superwork-flow-design-planning", "superwork-flow-ui-repair", "superwork-flow-code-quality",
      "superwork-flow-performance", "superwork-flow-release", "superwork-flow-collaboration",
    ]) assert.ok(flows.includes(name), `missing workflow Skill ${name}`);
    for (const name of [
      "superwork-action-project-context", "superwork-action-relationship-trace", "superwork-action-document-patch",
      "superwork-action-source-change", "superwork-action-screenshot-qa", "superwork-action-test-evidence",
      "superwork-action-project-structure-diagnostics", "superwork-action-technical-research",
      "superwork-action-performance-measurement", "superwork-action-skill-maintenance",
      "superwork-action-agent-coordination", "superwork-action-github-delivery",
    ]) assert.ok(actions.includes(name), `missing action Skill ${name}`);
    for (const name of skills) {
      const content = readFileSync(path.join(skillRoot, name, "SKILL.md"), "utf8");
      assert.equal(content.match(/^name:\s*(.+)$/mu)?.[1], name);
      assert.ok(content.match(/^description:\s*\S/mu), `${name} needs a trigger description`);
      for (const [, reference] of content.matchAll(/`(superwork-(?:flow|action)-[a-z0-9-]+)`/gu)) {
        assert.ok(skills.includes(reference), `${name} references missing Skill ${reference}`);
      }
    }
  },
);
