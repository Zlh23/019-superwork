import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { superworkTest } from "../testKit.mjs";

const componentSource = readFileSync(fileURLToPath(new URL("../../../Frontend/src/ProjectTestView/components/TestWindow.tsx", import.meta.url)), "utf8");

superworkTest(
  { testId: "test-interface-test-window-component", targetIds: ["test-window-component"], requiresReview: false, expectedOutput: "测试浮窗包含判定结果与未运行统计、按文档层级折叠的目录，并在详情中展示预期、实际结果与诊断输出。" },
  import.meta.url,
  "TestWindow exposes the documented hierarchy and evidence sections",
  () => {
    assert.match(componentSource, /<details key=\{node\.id\}/u);
    assert.match(componentSource, /buildTestTree/u);
    assert.match(componentSource, /node\.children\.map\(renderNode\)/u);
    assert.match(componentSource, /summaryPassed/u);
    assert.match(componentSource, /summaryFailed/u);
    assert.match(componentSource, /summaryUntested/u);
    assert.match(componentSource, /<h4>预期结果<\/h4>/u);
    assert.match(componentSource, /<h4>实际结果<\/h4>/u);
    assert.match(componentSource, /<h4>诊断与输出<\/h4>/u);
  },
);
