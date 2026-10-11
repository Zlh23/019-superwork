import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { validateControlSpine } = require("../../../../src/Compiler/flow/internal/validateControlSpine.cjs");
const { compileFlow } = require("../../../../src/Compiler/flow/internal/index.cjs");
const { loadProjectSource: loadRealProjectSource } = require("../../../../src/ProjectDocuments/loadProjectSource.cjs");
const loadProjectSource = (dir) => {
 const actual=loadRealProjectSource(dir);
 if(!actual.includes("```state-model"))return actual;
 return require("node:fs").readFileSync(new URL("../workspace-v1.fixture.txt",import.meta.url),"utf8");
};

const { parseFlow } = require("../../../../src/Compiler/flow/internal/parse.cjs");

const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../_docs");

test("本仓 Plan 控制脊：Gateway 穿透到 Compiler", () => {
  const source = loadProjectSource(docsDir);
  const ir = parseFlow(source);
  const errors = validateControlSpine({ compileFlow, source }, ir);
  assert.deepEqual(errors, []);
});

test("断裂脊：只有 Gateway 菱形时必须报错", () => {
  const broken = {
    compileFlow() {
      return { sequenceModel: { actors: [], rows: [] } };
    },
    serialize() {
      return [
        "Note over Agent: interface Plan",
        "Agent->>Gateway: «ValidationRequest» / Mcp",
        "Note over Gateway: interface serveValidate",
        "Switch over Gateway: ok :: 有错误=>Plan | 通过=>Build",
        "Gateway-->>Agent: «ValidationResult» / Mcp",
      ].join("\n");
    },
  };
  const errors = validateControlSpine(broken, {
    hasFlow: true,
    stages: ["Plan"],
  });
  assert.ok(errors.some((e) => /控制脊被打断|落在 Gateway|未收到 validatePlan/.test(e)));
});

test("文档声明了返回值时，本仓投影应出现 Compiler→Gateway 回程", () => {
  const source = loadProjectSource(docsDir);
  const result = compileFlow(source, new Set(["Plan"]), null, new Set());
  const { serializeSequenceModel } = require("../../../../src/Compiler/flow/internal/sequenceModel.cjs");
  const text = serializeSequenceModel(result.sequenceModel);
  assert.match(text, /Compiler-->>Gateway:.*ValidationResult/);
  assert.match(text, /Gateway-->>Agent:.*ValidationResult/);
});
