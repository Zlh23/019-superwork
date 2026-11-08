import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const interfaceDescription = [
  "## 输入", "POST /api/games", "",
  "## 输出", "HTTP 201 GameSnapshot", "",
  "## 描述", "创建并读取蛇棋游戏状态。", "",
  "## 输入示例", "POST /api/games {}", "",
  "## 输出示例", "{ id: 'game-1', status: 'active' }",
].join("\n");

const feature = {
  id: "snake-ui-canvas",
  title: "棋盘绘制",
  sections: [
    { title: "行为", contentMarkdown: "根据蛇和棋盘状态绘制游戏画面。" },
    { title: "更新", contentMarkdown: "每次状态变化后重绘棋盘。" },
  ],
};

function domain(id, environmentId, name, features = [], interfaces = []) {
  return { id, environmentId, name, intro: `${name} test fixture domain.`, data: [], features, interfaces };
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

export async function createTestSnakeProject(root) {
  const domains = [
    domain("snake-game-ui", "frontend", "SnakeGameUI", [feature, {
      id: "snake-ui-input",
      title: "按键输入",
      sections: [
        { title: "行为", contentMarkdown: "将用户按键转换为游戏方向。" },
        { title: "校验", contentMarkdown: "忽略与当前方向相反的输入。" },
      ],
    }]),
    domain("snake-game-service", "backend", "SnakeGameService", [], [{
      id: "snake-game-http-api",
      title: "Snake game HTTP API",
      subtitle: "HTTP API",
      descriptionMarkdown: interfaceDescription,
      operations: [],
    }]),
  ];
  const environments = [
    { id: "frontend", name: "Frontend", file: "Frontend", introduction: "Frontend fixture.", dependencies: [], domainIds: ["snake-game-ui"] },
    { id: "backend", name: "Backend", file: "Backend", introduction: "Backend fixture.", dependencies: [], domainIds: ["snake-game-service"] },
  ];
  const project = {
    schemaVersion: 8,
    id: "test-snake-fixture",
    name: "Test Snake",
    purposeMarkdown: "A self-contained fixture for Superwork tests.",
    startupInstructionsMarkdown: "Test fixture only.",
    environmentIds: environments.map(item => item.id),
    projectGraph: {
      environments: environments.map(({ id, name }) => ({ id, name })),
      domains: domains.map(({ id, environmentId, name }) => ({ id, environmentId, name, accent: "#168bd2" })),
      interfaces: [{ interfaceId: "snake-game-http-api", definitionDomainId: "snake-game-service", callers: [{ domainId: "snake-game-ui" }] }],
      externalEnvironments: [],
      callbackRelations: [],
      communications: [],
      domainRelations: [],
    },
  };
  const roadmap = {
    schemaVersion: 6,
    roadmap: { milestones: [{ id: "fixture-roadmap-task", title: "Fixture roadmap item", details: "Search the durable project goal.", status: "in_progress" }] },
    launchPlans: { current: { summary: "搜索测试计划", overview: "A local published-plan-search-sentinel plan overview.", milestoneIds: ["fixture-roadmap-task"], tasks: [{
      id: "fixture-launch-task",
      title: "Fixture launch task",
      details: "Version-specific searchable details.",
      milestoneIds: ["fixture-roadmap-task"],
      acceptanceCriteria: ["The local snapshot is searchable."],
      status: "planned",
      relatedDocuments: [],
      testTargets: [],
      acceptanceEvidence: [],
    }] } },
  };
  await writeJson(path.join(root, ".Superwork/project.json"), project);
  for (const environment of environments) await writeJson(path.join(root, `.Superwork/environments/${environment.id}.json`), environment);
  for (const item of domains) await writeJson(path.join(root, `.Superwork/domains/${item.id}.json`), item);
  await writeJson(path.join(root, ".Superwork/roadmap.json"), roadmap);
  await writeFile(path.join(root, "AGENTS.md"), "# Test fixture\n");
  await mkdir(path.join(root, "Frontend/src/SnakeGameUI"), { recursive: true });
  await mkdir(path.join(root, "Backend/src/SnakeGameService"), { recursive: true });
  await writeFile(path.join(root, "Frontend/src/SnakeGameUI/app.js"), "export const board = '棋盘绘制';\n");
  await writeFile(path.join(root, "Backend/src/SnakeGameService/server.js"), "export const gameStatus = 'active';\n");
}
