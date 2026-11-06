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
  { testId: "test-domain-agent-skills", targetIds: ["main-agent", "project-agent", "project-validation"], requiresReview: false, expectedOutput: "主 Agent 从当前工作区发现能力并按真实对象路由；开始前交接包含项目/task、目标对象、允许操作、完成条件和排除项；在当前用户授权范围内直接执行只读检查及可逆日常运维/重启恢复，设备接管、远端写入部署、发布分别应用其门禁；新远端目标/文件清单先预览核对并须当前用户精确授权，发布准备后须用户后续明确确认，Agent 自报授权不替代用户授权；用户纠正立即覆盖冲突假设；稳定决定仅记入对应项目记录；项目 Agent 工作流角色边界与引用有效。" },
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
    const mainSkill = readFileSync(path.join(mainSkillRoot, "main-agent-project-delegation/SKILL.md"), "utf8");
    const implementation = readFileSync(path.join(projectSkillRoot, "superwork-flow-implementation/SKILL.md"), "utf8");
    const release = readFileSync(path.join(projectSkillRoot, "superwork-flow-release/SKILL.md"), "utf8");
    assert.match(mainSkill, /Discover before routing/u);
    assert.match(mainSkill, /tools registered in the current session/u);
    assert.match(mainSkill, /currently available Skills/u);
    assert.match(mainSkill, /connected project configuration/u);
    assert.match(mainSkill, /current browser\/app surfaces/u);
    assert.match(mainSkill, /operation target, boundaries, and callable entry point/u);
    assert.match(mainSkill, /do not copy their tool names, Skill inventory, project list, or browser list/u);
    assert.match(mainSkill, /project Agent.*SSH\/MCP\/browser channels/u);
    assert.match(mainSkill, /do not invent another Agent or channel/u);
    assert.match(mainSkill, /exact project key and Plan `taskId`/u);
    assert.match(mainSkill, /verify the selected task exists in that project's current Plan/u);
    assert.match(mainSkill, /matches exactly/u);
    assert.match(mainSkill, /first create, correct, or split the task through the project MCP/u);
    assert.match(mainSkill, /Never omit `taskId`, silently substitute another task, or fall back to a project-level Agent thread/u);
    assert.match(mainSkill, /This pair identifies the task-scoped persistent conversation/u);
    assert.match(mainSkill, /do not open a parallel Agent session/u);
    assert.match(mainSkill, /Keep the Agent's response separate from automated test\/run reports and from the main Agent's own acceptance review/u);
    assert.match(mainSkill, /Independently compare the delivered result with every acceptance criterion/u);
    assert.match(mainSkill, /read Core current test status/u);
    assert.match(mainSkill, /matches the current candidate source snapshot/u);
    assert.match(mainSkill, /rerun stale or untested required checks/u);
    assert.match(mainSkill, /historical pass/u);
    assert.match(mainSkill, /main Agent owns the final MCP status update/u);
    assert.match(mainSkill, /independent human acceptance criterion/u);
    assert.match(mainSkill, /responsible party.*evidence class.*target\/scope.*environment.*time or Run ID.*report\/test\/observation locator/u);
    assert.match(mainSkill, /only when every required completion criterion and independent human acceptance criterion has evidence/u);
    assert.match(implementation, /Main Agent owns independent acceptance and the final MCP status update/u);
    assert.match(implementation, /must not mark the task completed based only on its implementation report/u);
    assert.match(mainSkill, /real project\/host\/service\/page involved/u);
    assert.match(mainSkill, /allowed operations/u);
    assert.match(mainSkill, /observable completion conditions/u);
    assert.match(mainSkill, /explicit exclusions/u);
    assert.match(mainSkill, /do not ask again for ordinary details/u);
    assert.match(mainSkill, /would change the implementation route or the authorized operation boundary/u);
    for (const text of [mainSkill, implementation]) {
      assert.match(text, /read-only/u);
      assert.match(text, /reversible/u);
      assert.match(text, /restart/u);
      assert.match(text, /recover/u);
      assert.match(text, /device takeover/iu);
      assert.match(text, /remote write/iu);
      assert.match(text, /publication/iu);
    }
    assert.match(mainSkill, /Agent-reported authorization fields/u);
    assert.match(mainSkill, /exact destination and file list/u);
    assert.match(mainSkill, /subsequent explicit confirmation/u);
    const routerPolicy = router.slice(router.indexOf("## Match authorization to the operation"));
    for (const expected of [/current user conversation/u, /read-only/u, /reversible routine operations/u, /device takeover/iu, /destination and file list/u, /preview and verify/u, /subsequent message/u, /cannot substitute for that user authorization/u]) {
      assert.match(routerPolicy, expected, `Project Agent router describes authorization decision for ${expected}`);
    }
    assert.match(release, /preparation covers all pre-publication work/iu);
    assert.match(release, /wait for the user to review and explicitly confirm/iu);
    assert.match(mainSkill, /Apply corrections immediately/u);
    assert.match(mainSkill, /treat the correction as authoritative over conflicting earlier assumptions/u);
    assert.match(mainSkill, /use it in all later analysis, routing, and handoffs/u);
    assert.match(mainSkill, /Keep one-off conversational context in the current task context/u);
    assert.match(mainSkill, /Record a decision in the appropriate Plan or project Feature\/Data only when it is stable and will affect later implementation/u);
    assert.match(mainSkill, /This Skill defines the handling method; project records describe project behavior and facts/u);
    const scopeHandoffIndex = mainSkill.indexOf("Before work starts, make a concise scope handoff");
    const dispatchIndex = mainSkill.indexOf("Send the handoff through the connected project's");
    assert.ok(scopeHandoffIndex >= 0 && scopeHandoffIndex < dispatchIndex, "fix scope and acceptance before dispatching work");
    const routeDiscoveryIndex = mainSkill.indexOf("Discover before routing");
    const routeSelectionIndex = mainSkill.indexOf("Select the route that matches the requested action");
    assert.ok(routeDiscoveryIndex >= 0 && routeDiscoveryIndex < routeSelectionIndex, "discover candidates before selecting an operation route");
    for (const requestKind of ["remote Windows hosts", "project implementation", "target services", "browser acceptance"]) {
      assert.ok(mainSkill.includes(requestKind), `routing instructions need explicit coverage for ${requestKind}`);
    }

    const mainAgent = readJson(".Superwork/domains/main-agent.json");
    const delegationFeature = mainAgent.features.find(feature => feature.id === "main-agent-project-delegation");
    assert.ok(delegationFeature, "MainAgent delegation Feature is present");
    const acceptanceSection = delegationFeature.sections.find(section => section.title === "任务会话与验收证据");
    assert.ok(acceptanceSection, "Feature documents task session and acceptance evidence ownership");
    assert.match(acceptanceSection.contentMarkdown, /项目标识和当前 Plan 稳定 `taskId` 唯一确定/u);
    assert.match(acceptanceSection.contentMarkdown, /主 Agent 独立验收分别记录/u);
    const responsibilitySection = delegationFeature.sections.find(section => section.title === "职责边界");
    assert.ok(responsibilitySection, "Feature documents Main Agent responsibility boundaries");
    assert.match(responsibilitySection.contentMarkdown, /用户明确纠正时，以修正后的项目、目标、约束和职责更新当前任务/u);
    assert.match(responsibilitySection.contentMarkdown, /据此路由后续工作/u);
    assert.doesNotMatch(responsibilitySection.contentMarkdown, /一次性对话|Skill 规则|记录方法/u);

    const validation = readJson(".Superwork/domains/project-validation.json").testCatalog;
    const agentSkillsTest = validation.domains.find(entry => entry.id === "test-domain-agent-skills");
    assert.ok(agentSkillsTest, "ProjectValidation catalog includes the Agent Skills test");
    for (const expected of ["taskId", "MCP 修正 Plan", "专属持久会话", "独立验收", "保持未完成", "用户明确纠正", "稳定项目决定", "一次性对话信息", "Skill 讲方法"] ) {
      assert.ok(agentSkillsTest.verification.includes(expected) || agentSkillsTest.expectedOutput.includes(expected), `Agent Skills catalog entry covers ${expected}`);
    }

    const roadmap = readJson(".Superwork/roadmap.json");
    const currentPlan = roadmap.launchPlans.current;
    const closureTask = currentPlan.tasks.find(task => task.id === "close-tasks-on-acceptance-evidence");
    assert.ok(closureTask, "current Plan retains the exact acceptance-evidence closure task ID");
    assert.deepEqual(closureTask.testTargets, [{ kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    if (closureTask.status === "completed") {
      assert.ok(closureTask.acceptanceEvidence.length > 0, "completed closure task has recorded acceptance evidence");
    }
    assert.ok(closureTask.acceptanceCriteria.some(criterion => criterion.includes("主 Agent") && criterion.includes("人工验收")));
    assert.ok(closureTask.acceptanceCriteria.some(criterion => criterion.includes("源码快照") && criterion.includes("旧提交历史通过")));
    assert.ok(closureTask.acceptanceCriteria.some(criterion => criterion.includes("责任方") && criterion.includes("报告/testId/观察定位")));
    assert.ok(closureTask.acceptanceCriteria.some(criterion => criterion.includes("通过 MCP") && criterion.includes("completed")));

    const delegatedTask = currentPlan.tasks.find(task => task.id === "delegate-through-task-scoped-agent");
    assert.ok(delegatedTask, "current Plan retains the stable delegated task ID");
    assert.ok(delegatedTask.acceptanceCriteria.some(criterion => criterion.includes("taskId 不匹配") && criterion.includes("MCP 修正/拆分 Plan")));
    assert.ok(delegatedTask.acceptanceCriteria.some(criterion => criterion.includes("主 Agent 独立验收分别保存")));
    const correctionsTask = currentPlan.tasks.find(task => task.id === "retain-corrections-as-current-decision");
    assert.ok(correctionsTask, "current Plan retains the stable corrections task ID");
    assert.ok(correctionsTask.acceptanceCriteria.some(criterion => criterion.includes("立即覆盖") && criterion.includes("后续分析、路由和任何委派")));
    assert.ok(correctionsTask.acceptanceCriteria.some(criterion => criterion.includes("一次性对话上下文只留在当前任务上下文")));
    assert.ok(correctionsTask.acceptanceCriteria.some(criterion => criterion.includes("Agent Skill 说明执行方法")));
    assert.ok(correctionsTask.testTargets.some(target => target.kind === "domain" && target.id === "project-validation"));
  },
);

superworkTest(
  { testId: "test-domain-release-worktree-baseline", targetIds: ["main-agent", "project-agent", "project-validation"], requiresReview: false, expectedOutput: "MainAgent、ProjectAgent、ProjectValidation Skills/Feature/Plan 与自动断言明确区分已发布 Tag/commit、HEAD/candidate、工作树 tracked/untracked 改动和报告源码快照；旧提交测试不证明当前候选；dirty candidate 报告不能放行 Tag，发布需要 clean worktree 和精确 commit；目录覆盖本任务精确 taskId 和三个 Domain。" },
  import.meta.url,
  "Main Agent and Project Agent distinguish published baseline candidate worktree and report snapshot",
  () => {
    const mainSkill = readFileSync(path.join(projectRoot, "Agent/src/MainAgent/Skills/main-agent-project-delegation/SKILL.md"), "utf8");
    const implementation = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-flow-implementation/SKILL.md"), "utf8");
    const testEvidence = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-action-test-evidence/SKILL.md"), "utf8");
    for (const [name, content] of [["MainAgent", mainSkill], ["ProjectAgent", implementation]]) {
      assert.match(content, /most recent published Tag.*exact commit/isu, `${name} reads the published baseline from Git`);
      assert.match(content, /current `HEAD`\/candidate commit/isu, `${name} identifies the candidate commit`);
      assert.match(content, /tracked (?:working-tree|worktree) changes/iu, `${name} identifies tracked worktree changes`);
      assert.match(content, /untracked files/iu, `${name} identifies untracked content`);
      assert.match(content, /source snapshot|source revision/iu, `${name} checks the report source snapshot`);
      assert.match(content, /Historical (?:reports|results).*only.*recorded source snapshot/isu, `${name} limits historical evidence to its recorded source`);
      assert.match(content, /Do not ask the user to restate|do not ask the user to restate/iu, `${name} reads available version facts instead of asking the user`);
    }
    assert.match(testEvidence, /Confirm that results belong to the current source state/iu);
    assert.match(testEvidence, /stale or untested cases as passing/iu);

    const mainAgent = readJson(".Superwork/domains/main-agent.json");
    const delegation = mainAgent.features.find(feature => feature.id === "main-agent-project-delegation");
    const acceptance = delegation?.sections.find(section => section.title === "任务会话与验收证据")?.contentMarkdown ?? "";
    assert.match(acceptance, /已发布 Tag\/commit.*HEAD\/candidate.*工作树未提交\/未跟踪改动.*报告源码快照/u);
    assert.match(acceptance, /不以旧提交报告证明当前候选通过/u);

    const projectAgent = readJson(".Superwork/domains/project-agent.json");
    const workflow = projectAgent.features.find(feature => feature.id === "project-agent-workflows");
    const implementationSection = workflow?.sections.find(section => section.title === "项目实施闭环")?.contentMarkdown ?? "";
    assert.match(implementationSection, /最近已发布 Tag\/commit.*当前 Plan tag.*HEAD\/candidate.*未提交和未跟踪改动/u);
    assert.match(implementationSection, /候选有变化时依据 Core 当前测试状态重跑/u);

    const validation = readJson(".Superwork/domains/project-validation.json");
    const gate = validation.features.find(feature => feature.id === "tag-release-quality-gate");
    const preflight = gate?.sections.find(section => section.title === "发布前检查")?.contentMarkdown ?? "";
    const conditions = gate?.sections.find(section => section.title === "放行条件")?.contentMarkdown ?? "";
    assert.match(preflight, /最近已发布 Tag 及 commit.*当前 Plan tag.*HEAD\/candidate commit.*tracked.*untracked/isu);
    assert.match(preflight, /sourceRevision\/精确 commit/iu);
    assert.match(conditions, /工作树没有 tracked 未提交改动和 untracked 文件/u);
    assert.match(conditions, /dirty candidate 报告.*不得放行/u);
    assert.match(conditions, /拟打 Tag 的 commit 完全一致/u);

    const plan = readJson(".Superwork/roadmap.json").launchPlans.current;
    const task = plan.tasks.find(item => item.id === "distinguish-worktree-and-release-commit");
    assert.ok(task, "the exact current Plan task is registered");
    assert.equal(plan.tag, "alpha-2.2", "the current candidate remains distinct from its published baseline");
    assert.equal(task.status, "completed", "the main Agent closed the task after independent acceptance");
    assert.deepEqual(task.testTargets, [{ kind: "domain", id: "main-agent" }, { kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.ok(task.relatedDocuments.some(doc => doc.domainId === "main-agent" && doc.id === "main-agent-project-delegation"));
    for (const expected of ["已发布 Tag", "HEAD/candidate", "未提交", "未跟踪", "sourceRevision", "旧提交通过", "当前候选", "Core 当前状态", "clean worktree", "精确 commit"]) {
      assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes(expected)), `Plan criteria cover ${expected}`);
    }

    const catalog = validation.testCatalog.domains.find(entry => entry.id === "test-domain-release-worktree-baseline");
    assert.ok(catalog, "ProjectValidation catalogs this exact workflow assertion");
    assert.deepEqual(catalog.targets, [{ kind: "domain", id: "main-agent" }, { kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.deepEqual(catalog.files, ["test/features/projectCoverage.test.mjs"]);
    assert.equal(catalog.execution, "automated");
    assert.match(catalog.verification, /(?:已发布|最近发布) Tag\/commit.*HEAD\/candidate.*tracked.*untracked.*源码快照/u);
  },
);

superworkTest(
  { testId: "test-domain-project-agent-diagnostic-evidence", targetIds: ["project-agent"], requiresReview: false, expectedOutput: "ProjectAgent 实施与诊断 Skills 要求把直接观察事实、证据支持的推断和未验证假设分开，逐项链接日志/测试/实际观察；先做区分竞争解释的最小检查；目标不可访问时说明未验证边界且不把 Mock/Fake 当作实机证据；ProjectValidation 目录和当前 Plan 声明同一目标。" },
  import.meta.url,
  "Project Agent diagnostics separate facts inferences and hypotheses with traceable evidence",
  () => {
    const skillRoot = path.join(projectRoot, "Agent/src/ProjectAgent/Skills");
    const implementation = readFileSync(path.join(skillRoot, "superwork-flow-implementation/SKILL.md"), "utf8");
    const diagnostics = readFileSync(path.join(skillRoot, "superwork-action-project-structure-diagnostics/SKILL.md"), "utf8");
    const testEvidence = readFileSync(path.join(skillRoot, "superwork-action-test-evidence/SKILL.md"), "utf8");
    for (const content of [implementation, diagnostics, testEvidence]) {
      assert.match(content, /Observed facts.{0,120}Inferences.{0,120}Unverified hypotheses|observations?.{0,120}inferences?.{0,120}hypotheses/isu);
      assert.match(content, /specific log|exact diagnostic.*log.*test|test ID\/run ID/isu);
      assert.match(content, /smallest (?:safe )?(?:check|test|observation).*distinguish|smallest safe check whose outcomes differ/isu);
      assert.match(content, /inaccessible|cannot be accessed|inaccessible.*unverified/isu);
      assert.match(content, /mock.*fake|mock\/fake/isu);
    }
    for (const heading of ["Observed facts", "Inferences", "Unverified hypotheses", "Minimal discriminating check", "Access limits"]) {
      assert.ok(diagnostics.includes(`**${heading}:**`), `diagnostic report format includes ${heading}`);
    }
    assert.match(diagnostics, /log\/test\/run\/source locator|log, test\/run result, source location/iu);
    assert.match(diagnostics, /environment-and-time-stamped observation/iu);

    const validation = readJson(".Superwork/domains/project-validation.json").testCatalog;
    const catalogEntry = validation.domains.find(entry => entry.id === "test-domain-project-agent-diagnostic-evidence");
    assert.ok(catalogEntry, "ProjectValidation catalogs focused ProjectAgent diagnostic evidence checks");
    assert.deepEqual(catalogEntry.targets, [{ kind: "domain", id: "project-agent" }]);
    assert.ok(catalogEntry.files.includes("test/features/projectCoverage.test.mjs"));
    for (const expected of ["分开记录", "每项判断", "最小", "未验证", "模拟结果"]) {
      assert.ok(catalogEntry.verification.includes(expected) || catalogEntry.expectedOutput.includes(expected), `diagnostic catalog entry covers ${expected}`);
    }

    const currentPlan = readJson(".Superwork/roadmap.json").launchPlans.current;
    const task = currentPlan.tasks.find(item => item.id === "separate-facts-inferences-and-hypotheses");
    assert.ok(task, "current Plan retains the requested task ID");
    assert.deepEqual(task.testTargets, [
      { kind: "domain", id: "project-agent" },
      { kind: "domain", id: "project-validation" },
    ]);
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("事实") && criterion.includes("推断") && criterion.includes("待验证的假设")));
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("区分竞争性解释的最小检查")));
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("明确写出未验证")));
  },
);

superworkTest(
  { testId: "test-domain-project-agent-outcome-based-acceptance", targetIds: ["project-agent", "project-validation"], requiresReview: false, expectedOutput: "ProjectAgent 按用户目标行为倒推分层验收，分别记录适用层级、结果、证据方式与环境；服务/接口通过不替代目标应用行为，Mock/Fake 不作实机证据；资源移交与恢复独立验收；无目标行为证据时 E2E 保持未完成。" },
  import.meta.url,
  "Project Agent acceptance follows user outcomes and preserves evidence boundaries",
  () => {
    const skillRoot = path.join(projectRoot, "Agent/src/ProjectAgent/Skills");
    const implementation = readFileSync(path.join(skillRoot, "superwork-flow-implementation/SKILL.md"), "utf8");
    const testEvidence = readFileSync(path.join(skillRoot, "superwork-action-test-evidence/SKILL.md"), "utf8");
    for (const content of [implementation, testEvidence]) {
      assert.match(content, /Derive acceptance checks backwards from the user's final observable behavior|Build the result from the user's requested behavior backwards/iu);
      assert.match(content, /Service startup\/connectivity/iu);
      assert.match(content, /Interface behavior/iu);
      assert.match(content, /target.application behavior/iu);
      assert.match(content, /device\/resource recovery/iu);
      assert.match(content, /automated test, browser, remote host\/real device, or human observation|automation, browser, live host\/device, or human/iu);
      assert.match(content, /target(?: and environment|\/environment)/iu);
      assert.match(content, /Mock\/Fake results? (?:establish only|do not establish).*live/iu);
      assert.match(content, /direct evidence.*requested behavior|direct target-application\/user-outcome evidence/iu);
      assert.match(content, /unverified/iu);
    }

    const projectAgent = readJson(".Superwork/domains/project-agent.json");
    const workflowFeature = projectAgent.features.find(feature => feature.id === "project-agent-workflows");
    assert.ok(workflowFeature, "ProjectAgent workflow Feature is present");
    const implementationSection = workflowFeature.sections.find(section => section.title === "项目实施闭环");
    assert.ok(implementationSection, "ProjectAgent Feature records its implementation behavior");
    assert.match(implementationSection.contentMarkdown, /验收按用户目标行为倒推分层/u);
    assert.match(implementationSection.contentMarkdown, /目标应用.*直接证据/u);
    assert.match(implementationSection.contentMarkdown, /资源归还.*原环境恢复独立验证/u);

    const validationDomain = readJson(".Superwork/domains/project-validation.json");
    const validationFeature = validationDomain.features.find(feature => feature.id === "project-validation-rules");
    const deliverySection = validationFeature.sections.find(section => section.title === "测试与交付判定");
    assert.match(deliverySection.contentMarkdown, /启动\/连通、接口行为、目标应用行为(?:、|及)设备或资源恢复/u);
    assert.match(deliverySection.contentMarkdown, /证据.*目标、环境/u);
    assert.match(deliverySection.contentMarkdown, /Mock\/Fake/u);
    assert.match(deliverySection.contentMarkdown, /未验证/u);

    const catalog = validationDomain.testCatalog;
    const entry = catalog.domains.find(item => item.id === "test-domain-project-agent-outcome-based-acceptance");
    assert.ok(entry, "ProjectValidation catalogs the focused outcome-based acceptance check");
    assert.deepEqual(entry.targets, [{ kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.ok(entry.files.includes("test/features/projectCoverage.test.mjs"));
    assert.equal(entry.execution, "automated");
    for (const expected of ["目标行为", "Mock/Fake", "资源", "未验证", "环境"]) {
      assert.ok(entry.verification.includes(expected) || entry.expectedOutput.includes(expected), `catalog entry covers ${expected}`);
    }

    const currentPlan = readJson(".Superwork/roadmap.json").launchPlans.current;
    const task = currentPlan.tasks.find(item => item.id === "require-outcome-based-e2e-acceptance");
    assert.ok(task, "current Plan retains the exact task ID");
    assert.deepEqual(task.testTargets, [
      { kind: "domain", id: "project-agent" },
      { kind: "domain", id: "project-validation" },
    ]);
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("服务启动/连通、接口行为、目标应用行为、设备或资源恢复")));
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("自动化、浏览器、远程主机/实机、人工")));
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("目标应用或用户实际目标行为有直接证据")));
    assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes("Mock/Fake")));
  },
);

superworkTest(
  { testId: "test-domain-resource-handoff-lifecycle", targetIds: ["project-agent", "project-validation"], requiresReview: false, expectedOutput: "Skill、Feature、Plan、测试目录与自动断言对资源生命周期和证据边界一致；资源类别与能力独立验收；假设备据不能标记真实硬件行为、归还或恢复通过。" },
  import.meta.url,
  "Project Agent resource handoff lifecycle evidence is complete and category-specific",
  () => {
    const implementation = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-flow-implementation/SKILL.md"), "utf8");
    const testEvidence = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-action-test-evidence/SKILL.md"), "utf8");
    for (const content of [implementation, testEvidence]) {
      assert.match(content, /baseline|移交前/iu);
      assert.match(content, /target.side behavior|目标端实际行为/iu);
      assert.match(content, /return result|归还结果/iu);
      assert.match(content, /original.environment.*(?:restoration|recovery)|原环境.*(?:恢复|功能)/isu);
      assert.match(content, /USB.*(?:HID|input|输入)/isu);
      assert.match(content, /audio.*(?:playback|capture)|音频.*(?:播放|采集)/isu);
      assert.match(content, /camera.*(?:capture|video)|摄像头.*(?:采集|视频)/isu);
      assert.match(content, /enumerat(?:ed|ion).*not.*(?:proof|pass)|移动或枚举.*(?:不能|不是).*(?:功能|验收)/isu);
      assert.match(content, /one resource category.*(?:another|other)|一类资源.*(?:其他|另一)/isu);
      assert.match(content, /Fake.*Mock.*(?:unverified|未测|不证明)/isu);
    }

    const projectAgent = readJson(".Superwork/domains/project-agent.json");
    const workflow = projectAgent.features.find(feature => feature.id === "project-agent-workflows");
    const implementationSection = workflow?.sections.find(section => section.title === "项目实施闭环");
    assert.ok(implementationSection, "ProjectAgent Feature records the resource handoff workflow");
    for (const expected of ["移交前", "目标端", "归还结果", "原环境", "USB/HID", "音频", "摄像头", "Fake/Mock"]) {
      assert.ok(implementationSection.contentMarkdown.includes(expected), `ProjectAgent Feature covers ${expected}`);
    }

    const validation = readJson(".Superwork/domains/project-validation.json");
    const rules = validation.features.find(feature => feature.id === "project-validation-rules");
    const delivery = rules?.sections.find(section => section.title === "测试与交付判定");
    assert.ok(delivery, "ProjectValidation Feature records resource evidence policy");
    for (const expected of ["移交前", "目标端", "归还结果", "原环境", "USB/HID", "音频", "摄像头", "未测/未验证", "Mock/模拟传输"]) {
      assert.ok(delivery.contentMarkdown.includes(expected), `ProjectValidation Feature covers ${expected}`);
    }

    const catalogEntry = validation.testCatalog.domains.find(entry => entry.id === "test-domain-resource-handoff-lifecycle");
    assert.ok(catalogEntry, "ProjectValidation catalog registers this resource lifecycle test");
    assert.deepEqual(catalogEntry.targets, [{ kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.deepEqual(catalogEntry.files, ["test/features/projectCoverage.test.mjs"]);
    assert.equal(catalogEntry.execution, "automated");
    for (const expected of ["USB/HID", "音频", "摄像头", "移交前", "目标端", "归还", "恢复", "Fake/Mock"]) {
      assert.ok(catalogEntry.verification.includes(expected), `catalog verification covers ${expected}`);
    }

    const plan = readJson(".Superwork/roadmap.json").launchPlans.current;
    const task = plan.tasks.find(item => item.id === "verify-resource-handoff-lifecycle");
    assert.ok(task, "current Plan retains the exact resource lifecycle task ID");
    assert.deepEqual(task.testTargets, [{ kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.equal(task.status, "completed", "the reusable workflow task is complete while unperformed real-resource checks remain explicitly unverified");
    for (const expected of ["移交前", "目标端实际行为", "归还结果", "原环境恢复", "USB", "音频", "摄像头", "Fake/Mock", "未测/未验证"]) {
      assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes(expected)), `Plan criteria cover ${expected}`);
    }
  },
);

superworkTest(
  { testId: "test-domain-compact-traceable-evidence", targetIds: ["project-agent", "project-validation"], requiresReview: false, expectedOutput: "Plan 与对话用短验收摘要指向既有详细报告；验收状态、范围/环境/时间或 Run ID、证据分类、失败原因与日志定位可核查；历史保留且无重复日志存储或旧结构兼容层。" },
  import.meta.url,
  "Project Agent records compact conclusions with traceable detailed evidence",
  () => {
    const implementation = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-flow-implementation/SKILL.md"), "utf8");
    const testEvidence = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-action-test-evidence/SKILL.md"), "utf8");
    for (const content of [implementation, testEvidence]) {
      assert.match(content, /passed.*failed.*unverified.*not applicable/isu);
      assert.match(content, /scope|范围/iu);
      assert.match(content, /environment.*time|环境.*时间/iu);
      assert.match(content, /Run ID/iu);
      assert.match(content, /report.*test ID.*log|报告.*test ID.*日志/iu);
      assert.match(content, /failure reason|失败原因/iu);
      assert.match(content, /existing (?:test )?report|既有(?:运行)?报告/iu);
      assert.match(content, /automated.*browser.*remote.*(?:target application|目标应用).*human|自动化.*浏览器.*远端.*目标应用.*人工/isu);
      assert.match(content, /preserve history|preserve historical runs|保留历史/iu);
      assert.match(content, /(?:do not|avoid).*(?:second|duplicate).*(?:log|storage)|(?:不新建|避免).*日志存储/iu);
      assert.match(content, /without legacy fallback|no legacy fallback|不添加旧结构回退/iu);
    }

    const projectAgent = readJson(".Superwork/domains/project-agent.json");
    const workflow = projectAgent.features.find(feature => feature.id === "project-agent-workflows");
    const implementationSection = workflow?.sections.find(section => section.title === "项目实施闭环");
    assert.ok(implementationSection, "ProjectAgent Feature records compact evidence behavior");
    for (const expected of ["短状态", "Run ID", "报告或日志定位", "必要失败原因", "不重复粘贴", "另建日志存储"]) {
      assert.ok(implementationSection.contentMarkdown.includes(expected), `ProjectAgent Feature covers ${expected}`);
    }

    const validation = readJson(".Superwork/domains/project-validation.json");
    const rules = validation.features.find(feature => feature.id === "project-validation-rules");
    const delivery = rules?.sections.find(section => section.title === "测试与交付判定");
    assert.ok(delivery, "ProjectValidation Feature records the compact evidence contract");
    for (const expected of ["精简摘要", "范围", "环境", "Run ID", "testId", "stdout/stderr", "不新建日志存储", "旧结构回退"]) {
      assert.ok(delivery.contentMarkdown.includes(expected), `ProjectValidation Feature covers ${expected}`);
    }
    const reporting = validation.features.find(feature => feature.id === "automated-test-run-reporting");
    const reportContract = reporting?.sections.find(section => section.title === "运行与报告")?.contentMarkdown ?? "";
    assert.match(reportContract, /Run ID.*testId/isu);
    assert.match(reportContract, /stdout\/stderr/iu);
    const resultTree = validation.features.find(feature => feature.id === "test-results-tree-and-status-summary");
    const resultContract = resultTree?.sections.find(section => section.title === "结果证据")?.contentMarkdown ?? "";
    assert.match(resultContract, /Run ID.*testId/isu);
    assert.match(resultContract, /详细实际输出/iu);

    const catalogEntry = validation.testCatalog.domains.find(entry => entry.id === "test-domain-compact-traceable-evidence");
    assert.ok(catalogEntry, "ProjectValidation catalogs this task's compact evidence check");
    assert.deepEqual(catalogEntry.targets, [{ kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.deepEqual(catalogEntry.files, ["test/features/projectCoverage.test.mjs"]);
    assert.equal(catalogEntry.execution, "automated");
    for (const expected of ["Run ID", "testId", "自动化", "浏览器", "远端主机/设备", "目标应用", "人工", "失败原因", "不新建冗余日志存储", "不删历史", "不加旧结构兼容层"]) {
      assert.ok(catalogEntry.verification.includes(expected), `catalog verification covers ${expected}`);
    }

    const plan = readJson(".Superwork/roadmap.json").launchPlans.current;
    const task = plan.tasks.find(item => item.id === "store-compact-traceable-evidence");
    assert.ok(task, "current Plan retains the exact task ID");
    assert.deepEqual(task.testTargets, [{ kind: "domain", id: "project-agent" }, { kind: "domain", id: "project-validation" }]);
    assert.deepEqual(task.relatedDocuments, [
      { kind: "feature", domainId: "project-validation", id: "automated-test-run-reporting" },
      { kind: "feature", domainId: "project-validation", id: "test-results-tree-and-status-summary" },
      { kind: "feature", domainId: "project-agent", id: "project-agent-workflows" },
    ]);
    for (const expected of ["验收状态", "环境与时间或 Run ID", "报告/日志定位", "浏览器", "远程主机/设备", "失败原因", "不删除既有历史", "详细报告定位"]) {
      assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes(expected)), `Plan criteria cover ${expected}`);
    }
  },
);

superworkTest(
  { testId: "test-domain-deliver-next-actions-and-limits", targetIds: ["main-agent", "project-agent", "project-validation"], requiresReview: false, expectedOutput: "最终交付给出可核验的入口、当前运行状态和最短用户操作路径；已验证、未验证、未完成和用户操作项分别表达；性能/输入体验仅在注明实际测试条件与证据时报告；不填补证据空白或重复已知细节。" },
  import.meta.url,
  "Agent delivery gives the user a direct next action and evidence-bound limits",
  () => {
    const mainSkill = readFileSync(path.join(projectRoot, "Agent/src/MainAgent/Skills/main-agent-project-delegation/SKILL.md"), "utf8");
    const projectSkill = readFileSync(path.join(projectRoot, "Agent/src/ProjectAgent/Skills/superwork-flow-implementation/SKILL.md"), "utf8");
    assert.match(mainSkill, /feature entry point.*observed current service\/project state.*shortest executable next step/iu);
    assert.match(mainSkill, /verified, unverified, incomplete.*user must do/iu);
    assert.match(mainSkill, /performance or input experience only when actually tested.*conditions, environment, evidence, and result/iu);
    assert.match(mainSkill, /avoid generic checklists.*details the user already supplied/iu);
    assert.match(projectSkill, /verified feature entry point.*observed current service\/project status.*shortest executable next action/iu);
    assert.match(projectSkill, /verified facts, unverified limits, incomplete work, and user actions/iu);
    assert.match(projectSkill, /performance or input-experience claims only with actual test conditions, environment, evidence, and results/iu);

    const validation = readJson(".Superwork/domains/project-validation.json");
    const entry = validation.testCatalog.domains.find(item => item.id === "test-domain-deliver-next-actions-and-limits");
    assert.ok(entry, "ProjectValidation catalogs the exact delivery task");
    assert.deepEqual(entry.targets, [
      { kind: "domain", id: "main-agent" },
      { kind: "domain", id: "project-agent" },
      { kind: "domain", id: "project-validation" },
    ]);
    assert.deepEqual(entry.files, ["test/features/projectCoverage.test.mjs"]);
    assert.equal(entry.execution, "automated");
    for (const expected of ["入口", "运行状态", "最短", "已验证", "未验证", "未完成", "用户", "性能", "输入体验", "实际测试条件", "证据"]) {
      assert.ok(entry.verification.includes(expected) || entry.expectedOutput.includes(expected), `catalog covers ${expected}`);
    }

    const task = readJson(".Superwork/roadmap.json").launchPlans.current.tasks.find(item => item.id === "deliver-next-actions-and-limits");
    assert.ok(task, "current Plan contains the exact task ID");
    assert.deepEqual(task.testTargets, [
      { kind: "domain", id: "main-agent" },
      { kind: "domain", id: "project-agent" },
      { kind: "domain", id: "project-validation" },
    ]);
    for (const expected of ["入口", "运行状态", "最短可执行操作路径", "已验证结果", "未验证限制", "未完成工作", "用户需要执行", "性能或输入体验", "实际测试条件"]) {
      assert.ok(task.acceptanceCriteria.some(criterion => criterion.includes(expected)), `Plan criteria cover ${expected}`);
    }
  },
);
