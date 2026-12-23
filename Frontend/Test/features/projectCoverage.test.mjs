import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { superworkTest } from "../testKit.mjs";
import { loadSuperworkProject } from "../../../Backend/src/ProjectData/localWorkspaceData.ts";
import { readProjectMap } from "../../../Backend/src/ProjectData/documentWriteService.ts";

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));
const readJson = relative => JSON.parse(readFileSync(path.join(projectRoot, relative), "utf8"));

superworkTest(
  { testId: "test-feature-prototype-registration", targetIds: ["project-data"], requiresReview: false, expectedOutput: "每个 Feature 原型都有独立 Test/prototypes 目录和登记的 Prototype 特殊测试，目录或入口缺失时本测试失败。" },
  import.meta.url,
  "Feature Prototype specs have dedicated registered test directories",
  () => {
    const testCatalog = readJson(".Superwork/test.json").testCatalog;
    const entries = testCatalog.features.filter(entry => entry.prototype === true);
    const features = readdirSync(path.join(projectRoot, ".Superwork/domains"))
      .filter(name => name.endsWith(".json"))
      .flatMap(name => { const domain = readJson(`.Superwork/domains/${name}`); return domain.features.filter(feature => feature.prototype).map(feature => ({ domain, feature })); });
    assert.ok(features.length > 0, "This project must keep at least one documented Feature Prototype example");
    for (const { domain, feature } of features) {
      const matches = entries.filter(entry => entry.owner?.kind === "feature" && entry.owner.domainId === domain.id && entry.owner.id === feature.id);
      assert.equal(matches.length, 1, `${domain.id}/${feature.id} must have exactly one Prototype test`);
      const directory = path.join(projectRoot, "Frontend/Test/prototypes", domain.id, feature.id);
      assert.ok(existsSync(directory), `missing Prototype directory for ${domain.id}/${feature.id}`);
      assert.ok(matches[0].files.some(file => file.startsWith(`Test/prototypes/${domain.id}/${feature.id}/`)), `Prototype test must execute a file from ${domain.id}/${feature.id}`);
      for (const file of matches[0].files) assert.ok(existsSync(path.join(projectRoot, matches[0].workingDirectory, file)), `missing Prototype test file ${file}`);
    }
  },
);

superworkTest(
  { testId: "test-environment-agent", targetIds: ["agent"], requiresReview: false, expectedOutput: "Agent Environment 明确属于外部 Agent 工作环境，并将 AgentSkills Domain 映射到实际 Skill 文件目录。" },
  import.meta.url,
  "Agent Environment maps to its external Agent Skills domain",
  () => {
    const environment = readJson(".Superwork/environments/agent.json");
    const project = readJson(".Superwork/project.json");
    const graphDomains = project.projectGraph.domains.filter(domain => domain.environmentId === environment.id);
    assert.deepEqual(new Set(environment.domainIds), new Set(graphDomains.map(domain => domain.id)));
    assert.deepEqual(environment.domainIds, ["agent-skills"]);
    assert.match(environment.introduction, /外部 Agent 工作环境/u);
    assert.ok(readdirSync(path.join(projectRoot, "Agent/src/AgentSkills"), { withFileTypes: true }).some(entry => entry.isDirectory()));
    const onboarding = readFileSync(path.join(projectRoot, "README.md"), "utf8");
    assert.match(onboarding, /Agent\/src\/AgentSkills/u);
    assert.match(onboarding, /\.agents\/skills/u);
    assert.match(onboarding, /codex mcp add 019-superwork --url http:\/\/127\.0\.0\.1:9664\/api\/mcp/u);
    assert.match(onboarding, /codex mcp list/u);
    assert.match(readFileSync(path.join(projectRoot, ".SuperworkIgnore"), "utf8"), /^README\.md$/mu);
  },
);

superworkTest(
  { testId: "test-environment-frontend", targetIds: ["frontend"], requiresReview: false, expectedOutput: "Frontend Environment 的 Domain 清单与实际 Domain 文档一致，且每个 Domain 均可读取。" },
  import.meta.url,
  "Frontend Environment declares every Frontend Domain document",
  () => {
    const environment = readJson(".Superwork/environments/frontend.json");
    const project = readJson(".Superwork/project.json");
    const graphDomains = project.projectGraph.domains.filter(domain => domain.environmentId === environment.id);
    assert.deepEqual(new Set(environment.domainIds), new Set(graphDomains.map(domain => domain.id)));
    for (const id of environment.domainIds) assert.equal(readJson(`.Superwork/domains/${id}.json`).id, id);
  },
);

superworkTest(
  { testId: "test-domain-project-validation", targetIds: ["project-validation"], requiresReview: false, expectedOutput: "所有测试目标和 Interface operation 均可解析。" },
  import.meta.url,
  "Project-level test catalog validates declared targets and operation examples",
  () => {
    const project = readJson(".Superwork/project.json");
    const validation = readJson(".Superwork/test.json").testCatalog;
    assert.ok(validation.features.length > 0);
    for (const group of ["domains", "environments", "project"]) assert.equal(validation[group].length, 0, group);
    for (const test of validation.features) assert.equal(test.owner.kind, "feature");
    for (const test of validation.interfaces) assert.equal(test.owner.kind, "interface");
    const interfaceDocuments = project.projectGraph.interfaces.map(item => {
      const domain = readJson(`.Superwork/domains/${item.definitionDomainId}.json`);
      return domain.interfaces.find(contract => contract.id === item.interfaceId);
    });
    assert.ok(interfaceDocuments.every(Boolean), "each indexed Interface resolves to an Interface document");
    for (const contract of interfaceDocuments) {
      for (const operation of contract.operations) assert.ok(operation.inputExample.trim() && operation.outputExample.trim(), `${contract.id}.${operation.name} requires input and output examples`);
    }
    for (const entry of Object.values(validation).flat()) {
      {
        assert.ok(["exit-code", "json"].includes(entry.judge));
        assert.ok(entry.command.length && entry.workingDirectory);
        for (const file of entry.files) assert.ok(!path.isAbsolute(file) && !file.split("/").includes(".."));
      }
      for (const target of entry.targets) {
        const valid = target.kind === "project" ? target.id === project.id
          : target.kind === "environment" ? project.projectGraph.environments.some(item => item.id === target.id)
            : target.kind === "domain" ? project.projectGraph.domains.some(item => item.id === target.id)
            : project.projectGraph.interfaces.some(item => item.interfaceId === target.id)
              || project.projectGraph.externalEnvironments.some(environment => environment.interfaces.some(item => item.id === target.id));
        assert.ok(valid, `${entry.id} has unresolved ${target.kind} target ${target.id}`);
      }
    }
  },
);

superworkTest(
  { testId: "test-domain-agent-skills", targetIds: ["agent-skills"], requiresReview: false, expectedOutput: "Agent Environment 中每个已登记外部 Agent Skill 都有可读取的 SKILL.md，路由与实施流程保留 Superwork MCP 共享任务记录和发布二阶段确认规则。" },
  import.meta.url,
  "External Agent Skills are present and retain project workflow boundaries",
  () => {
    const skillRoot = path.join(projectRoot, "Agent/src/AgentSkills");
    const skillDirectories = readdirSync(skillRoot, { withFileTypes: true }).filter(entry => entry.isDirectory());
    assert.ok(skillDirectories.length > 0, "AgentSkills Domain contains external Agent Skills");
    for (const directory of skillDirectories) {
      const relative = `Agent/src/AgentSkills/${directory.name}/SKILL.md`;
      const contents = readFileSync(path.join(projectRoot, relative), "utf8");
      assert.ok(contents.trim(), `${relative} is non-empty`);
      assert.match(contents.replace(/\r\n/gu, "\n"), /^---\nname: [a-z0-9-]+\ndescription: .+\n---/u, `${relative} has valid Skill metadata`);
    }

    const router = readFileSync(path.join(skillRoot, "superwork-flow-router/SKILL.md"), "utf8");
    const implementation = readFileSync(path.join(skillRoot, "superwork-flow-implementation/SKILL.md"), "utf8");
    const testEvidence = readFileSync(path.join(skillRoot, "superwork-action-test-evidence/SKILL.md"), "utf8");
    const context = readFileSync(path.join(skillRoot, "superwork-action-project-context/SKILL.md"), "utf8");
    const bootstrap = readFileSync(path.join(skillRoot, "superwork-action-project-document-bootstrap/SKILL.md"), "utf8");
    const documentPatch = readFileSync(path.join(skillRoot, "superwork-action-document-patch/SKILL.md"), "utf8");
    const refresh = readFileSync(path.join(skillRoot, "superwork-action-refresh-mcp-skills/SKILL.md"), "utf8");
    assert.match(router, /superwork-action-project-context/u);
    assert.match(router, /Project workflow descriptions/u);
    assert.match(router, /proactively create or complete the affected source-grounded descriptions/u);
    assert.match(context, /inspect its `workflows` collection/u);
    assert.match(bootstrap, /Do not leave the initialized workflow collection empty/u);
    assert.match(documentPatch, /no separate `update_workflow` tool/u);
    assert.match(refresh, /A change only to `\.Superwork` project data does not require restarting the server or reloading Skills/u);
    assert.match(refresh, /Reconnect the MCP in the target Agent host/u);
    assert.match(refresh, /Start a new Agent session/u);
    const projectDocument = readJson(".Superwork/project.json");
    const refreshGuide = projectDocument.workflows.find(item => item.id === "refresh-mcp-and-skills");
    assert.ok(refreshGuide, "the project workflow list describes MCP and Skill refresh");
    assert.match(refreshGuide.descriptionMarkdown, /新 Agent 会话/u);
    for (const tool of ["read_task_context", "read_document_relations", "query_decision_sources", "read_project_task"]) assert.ok(context.includes(tool));
    assert.match(context, /stale tests/u);
    assert.match(router, /ask which task/u);
    assert.match(router, /With a known task ID, start with `read_task_context`/u);
    assert.match(router, /Read-only requests need no Plan task/u);
    assert.match(router, /Before changing project code, confirm a current Plan task attached to a milestone/u);
    assert.match(router, /Documentation-only changes, including project records, can be made directly/u);
    assert.match(router, /milestone checkpoint in `superwork-action-github-delivery`/u);
    assert.match(router, /An explicit user request to publish the current version authorizes `publish_project_release`/u);
    assert.match(implementation, /update its persistent record through Superwork MCP/u);
    assert.match(implementation, /After every source, configuration, Skill, or project-record change/u);
    assert.match(testEvidence, /Run tests after every project source, configuration, Skill, or project-record change/u);
    assert.match(testEvidence, /do not omit a relevant check because the user did not explicitly ask to test/u);
    assert.match(implementation, /For an explicit request to publish the current version, call the `publish_project_release` MCP tool/u);
  },
);

superworkTest(
  { testId: "test-project-document-graph-alignment", targetIds: ["019-superwork", "project-data-runtime-services", "frontend-backend-http-api", "superwork-mcp-api", "project-explorer-component-api", "test-window-component", "project-validation-test-runs", "test-report-ingress", "github-history-access", "optional-embedding-http-api"], requiresReview: false, expectedOutput: "项目图中每个 Interface 的定义 Domain、Domain 文档及调用 Domain 均真实对应；反向源码调用、HTTP 路由、外部提供方方向与持久化配置也都有契约记录。" },
  import.meta.url,
  "Project graph binds every Interface to its defining Domain document and real callers",
  async () => {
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

    // Graph structure validation only checks that declared edges resolve. Keep a small, explicit
    // reverse-coverage check for known runtime calls and routes so unregistered source operations fail.
    const domain = id => readJson(`.Superwork/domains/${id}.json`);
    const operationNames = (domainId, interfaceId) => {
      const contract = domain(domainId).interfaces.find(item => item.id === interfaceId);
      assert.ok(contract, `missing Interface ${domainId}.${interfaceId}`);
      const names = (contract.operations ?? []).map(operation => operation.name);
      assert.equal(new Set(names).size, names.length, `${domainId}.${interfaceId} operation names are unique`);
      return new Set(names);
    };
    const runtimeOperations = operationNames("project-data", "project-data-runtime-services");
    const validationRuntimeSource = readFileSync(path.join(projectRoot, "Backend/src/ProjectValidation/testRunService.ts"), "utf8");
    for (const operation of ["resolveProjectDirectory", "loadSuperworkProject", "readProjectRoadmap", "publishProjectRealtimeEvent"]) {
      assert.match(validationRuntimeSource, new RegExp(`\\b${operation}\\b`, "u"));
      assert.ok(runtimeOperations.has(operation), `ProjectValidation calls undocumented ProjectData.${operation}`);
    }

    const testViewOperations = operationNames("project-test-view", "test-window-component");
    const roadmapPanelSource = readFileSync(path.join(projectRoot, "Frontend/src/WorkspaceLayout/components/RoadmapPanel.tsx"), "utf8");
    const documentStructureSource = readFileSync(path.join(projectRoot, "Frontend/src/WorkspaceLayout/components/DocumentStructureWindow.tsx"), "utf8");
    const testPresentationSource = readFileSync(path.join(projectRoot, "Frontend/src/ProjectTestView/testPresentation.ts"), "utf8");
    const testWindowSource = readFileSync(path.join(projectRoot, "Frontend/src/ProjectTestView/components/TestWindow.tsx"), "utf8");
    const launchPlanTaskSource = readFileSync(path.join(projectRoot, "Frontend/src/WorkspaceLayout/components/LaunchPlanTaskView.tsx"), "utf8");
    const testPresentationConsumers = `${testPresentationSource}\n${testWindowSource}\n${launchPlanTaskSource}`;
    for (const operation of ["buildTestTree", "testStatusCounts", "testTreeNodeCounts", "buildDocumentDiagnostics", "documentStructureRules", "ruleForDiagnostic"]) {
      assert.ok(testViewOperations.has(operation), `WorkspaceLayout calls undocumented ProjectTestView operation ${operation}`);
      const implementationAndCalls = ["buildTestTree", "testStatusCounts", "testTreeNodeCounts"].includes(operation)
        ? testPresentationConsumers
        : `${roadmapPanelSource}\n${documentStructureSource}`;
      assert.ok(implementationAndCalls.includes(operation), `WorkspaceLayout source no longer calls ${operation}`);
    }
    const explorerOperations = operationNames("project-explorer", "project-explorer-component-api");
    const documentWorkbenchSource = readFileSync(path.join(projectRoot, "Frontend/src/WorkspaceLayout/components/DocumentWorkbench.tsx"), "utf8");
    assert.match(documentWorkbenchSource, /<EnvironmentPanel[\s\S]*?testIndicators=\{featureTestIndicators\}/u, "Environment tabs receive the same aggregated indicators as Domain tabs");
    const domainDistributionSource = readFileSync(path.join(projectRoot, "Frontend/src/ProjectExplorer/components/DomainDesignDistribution.tsx"), "utf8");
    for (const operation of ["buildSourceTree"]) {
      assert.ok(explorerOperations.has(operation), `WorkspaceLayout calls undocumented ProjectExplorer operation ${operation}`);
      assert.ok(domainDistributionSource.includes(operation), `ProjectExplorer source no longer calls ${operation}`);
    }
    for (const operation of ["colorsForDomains", "compareEntity"]) {
      assert.ok(explorerOperations.has(operation), `WorkspaceLayout calls undocumented ProjectExplorer operation ${operation}`);
      assert.ok(documentWorkbenchSource.includes(operation), `WorkspaceLayout source no longer calls ${operation}`);
    }

    const httpOperations = operationNames("project-data", "frontend-backend-http-api");
    const httpContract = domain("project-data").interfaces.find(item => item.id === "frontend-backend-http-api");
    const routeContracts = [
      ["projects/route.ts", "/api/projects", ["GET"]],
      ["project/route.ts", "/api/project", ["GET"]],
      ["project/source/route.ts", "/api/project/source", ["GET"]],
      ["project/events/route.ts", "/api/project/events", ["GET"]],
      ["project/document-comparison/route.ts", "/api/project/document-comparison", ["GET"]],
      ["roadmap/route.ts", "/api/roadmap", ["GET"]],
      ["test-runs/route.ts", "/api/test-runs", ["GET", "POST"]],
      ["test-runs/current/route.ts", "/api/test-runs/current", ["GET"]],
      ["test-runs/[runId]/route.ts", "/api/test-runs/{runId}", ["GET"]],
    ];
    for (const [relativePath, routePath, methods] of routeContracts) {
      const source = readFileSync(path.join(projectRoot, "Backend/src/http/routes", relativePath), "utf8");
      for (const method of methods) {
        assert.match(source, new RegExp(`export\\s+async\\s+function\\s+${method}\\b`, "u"), `${routePath} implements ${method}`);
        assert.ok(httpOperations.has(`${method} ${routePath}`)
          || httpContract.operations.some(operation => operation.input.startsWith(`${method} ${routePath}`)),
        `Backend ${method} ${routePath} has a documented HTTP operation`);
      }
    }

    const projectData = domain("project-data");
    const embeddingCache = projectData.data.find(item => item.id === "project-search-embedding-cache");
    const searchSource = readFileSync(path.join(projectRoot, "Backend/src/ProjectData/projectSearch.ts"), "utf8");
    assert.ok(embeddingCache, "persistent Embedding vectors have an independent Data record");
    assert.match(searchSource, /SUPERWORK_EMBEDDING_CACHE_DIR/u);
    assert.match(searchSource, /XDG_CACHE_HOME/u);
    assert.match(embeddingCache.descriptionMarkdown, /SUPERWORK_EMBEDDING_CACHE_DIR/u);
    assert.match(embeddingCache.descriptionMarkdown, /XDG_CACHE_HOME/u);

    const bindingsById = new Map(project.projectGraph.externalEnvironments.flatMap(environment => environment.interfaces.map(item => [item.id, { ...item, providerExternalEnvironmentId: environment.id }])));
    const externalContracts = [
      ["github-history-access", "github-history-provider", "project-data", ["listRemoteTags", "readRemoteRoadmap", "readRemoteDocument"]],
      ["optional-embedding-http-api", "project-embedding-provider", "project-data", ["GET /health", "GET /info", "POST /v1/embeddings"]],
    ];
    for (const [interfaceId, providerId, callerDomainId, expectedOperations] of externalContracts) {
      const binding = bindingsById.get(interfaceId);
      assert.ok(binding, `${interfaceId} is represented in the project graph`);
      assert.equal(binding.providerExternalEnvironmentId, providerId, `${interfaceId} names its external provider`);
      assert.deepEqual(binding.callers, [{ domainId: callerDomainId }], `${interfaceId} records the internal caller while the external Environment remains its provider`);
      assert.ok(project.projectGraph.externalEnvironments.some(environment => environment.id === providerId), `${interfaceId} provider Environment exists`);
      const operations = new Set((binding.operations ?? []).map(operation => operation.name));
      for (const operation of expectedOperations) assert.ok(operations.has(operation), `${interfaceId} documents ${operation}`);
    }
    const exposedMap = await readProjectMap("019-superwork", { includeGraph: true });
    const exposedBindings = new Map(exposedMap.graph.externalEnvironments.flatMap(environment => environment.interfaces.map(item => [item.id, { ...item, providerExternalEnvironmentId: environment.id }])));
    for (const [interfaceId, providerId] of externalContracts) {
      assert.equal(exposedBindings.get(interfaceId)?.providerExternalEnvironmentId, providerId, `read_project_map exposes external provider ${providerId}`);
    }
    const mcpSource = readFileSync(path.join(projectRoot, "Backend/src/ProjectData/superworkMcp.ts"), "utf8");
    const writerSource = readFileSync(path.join(projectRoot, "Backend/src/ProjectData/documentWriteService.ts"), "utf8");
    const graphSource = readFileSync(path.join(projectRoot, "Backend/src/ProjectData/localWorkspaceData.ts"), "utf8");
    assert.match(mcpSource, /externalEnvironments: z\.array/u);
    assert.match(writerSource, /projectGraph\.externalEnvironments/u);
    assert.match(graphSource, /project\.projectGraph\.externalEnvironments/u);
    const roadmapSource = readFileSync(path.join(projectRoot, "Backend/src/ProjectData/roadmapService.ts"), "utf8");
    assert.match(roadmapSource, /\["ls-remote", "--tags", "origin"\]/u);
    assert.match(roadmapSource, /raw\.githubusercontent\.com/u);
    for (const endpoint of ["/health", "/info", "/v1/embeddings"]) assert.ok(searchSource.includes(endpoint), `Embedding source calls ${endpoint}`);

    const projectDataContracts = domain("project-data").interfaces;
    const validationContracts = domain("project-validation").interfaces;
    const registeredTools = [
      "Backend/src/ProjectData/superworkMcp.ts",
      "Backend/src/ProjectData/roadmapMcp.ts",
      "Backend/src/ProjectValidation/testMcp.ts",
    ].flatMap(relativePath => {
      const source = readFileSync(path.join(projectRoot, relativePath), "utf8");
      return [...source.matchAll(/server\.registerTool\(\s*"([a-z_]+)"/gu)].map(match => match[1]);
    });
    const declaredMcpContracts = [
      JSON.stringify(projectDataContracts.find(item => item.id === "superwork-mcp-api")),
      JSON.stringify(validationContracts.find(item => item.id === "project-validation-test-runs")),
    ].join("\n");
    for (const toolName of registeredTools) assert.ok(declaredMcpContracts.includes(toolName), `registered MCP tool ${toolName} has a documented Interface operation`);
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
);;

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
);;;;;;;;
