import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { loadWorkspaceDocs } = require("../../../src/ProjectDocuments/loadWorkspaceDocs.cjs");

test("documentFacts 分离原始 Environment 声明与内部设计伪代码，UI 投影保留合并步骤", () => {
  const docsDir = fs.mkdtempSync(path.join(os.tmpdir(), "bnd03-pd-"));
  try {
    const envDir = path.join(docsDir, "_TestEnv");
    const domainDir = path.join(envDir, "TestDomain");
    fs.mkdirSync(domainDir, { recursive: true });

    fs.writeFileSync(path.join(docsDir, "__Project.md"), [
      "# Project",
      "",
      "```controlled-flow",
      "declare environment TestEnv",
      "```",
      "",
    ].join("\n"));

    // Environment 声明 Interface 但无实现体（无步骤）。
    fs.writeFileSync(path.join(envDir, "_TestEnv.md"), [
      "# TestEnv",
      "",
      "环境简介散文。",
      "",
      "```controlled-flow",
      "declare environment TestEnv",
      "  domain TestDomain",
      "    run() → Result",
      "```",
      "",
    ].join("\n"));

    fs.writeFileSync(path.join(domainDir, "TestDomain.md"), [
      "# TestDomain",
      "",
      "主文件散文。",
      "",
    ].join("\n"));

    // 内部设计伪代码块提供实现步骤。
    fs.writeFileSync(path.join(domainDir, "design.md"), [
      "# Design",
      "",
      "实现 Interface：`run() → Result`",
      "",
      "内部设计散文。",
      "",
      "## 伪代码",
      "",
      "```pseudo",
      "run() → Result",
      "  $ 合并步骤内部设计",
      "```",
      "",
    ].join("\n"));

    const result = loadWorkspaceDocs(docsDir);

    // 精确结构：原始声明事实无实现步骤。
    assert.deepEqual(result.documentFacts, {
      environmentDeclarations: [
        {
          environment: "TestEnv",
          file: "_TestEnv/_TestEnv.md",
          domains: [
            {
              name: "TestDomain",
              fields: [],
              interfaces: [
                { name: "run", sig: "run() → Result", steps: [] },
              ],
            },
          ],
        },
      ],
      designPseudoInterfaces: [
        {
          environment: "TestEnv",
          domain: "TestDomain",
          documentId: "design.md",
          signatures: ["run() → Result"],
        },
      ],
    });

    // UI 投影仍含合并进来的实现步骤。
    const uiIface = result.environments[0].parts.domains[0].interfaces[0];
    assert.equal(uiIface.sig, "run() → Result");
    assert.deepEqual(uiIface.steps, [
      { kind: "pseudo", text: "合并步骤内部设计", sourceFile: "", depth: 2 },
    ]);

    // 内部 Markdown 文本不进入 documentFacts。
    const factsJson = JSON.stringify(result.documentFacts);
    assert.ok(!factsJson.includes("内部设计散文"));
    assert.ok(!factsJson.includes("主文件散文"));
    assert.ok(!factsJson.includes("环境简介散文"));
    assert.ok(!factsJson.includes("合并步骤内部设计"));
  } finally {
    fs.rmSync(docsDir, { recursive: true, force: true });
  }
});
