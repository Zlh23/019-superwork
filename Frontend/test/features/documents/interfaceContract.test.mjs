import assert from "node:assert/strict";
import test from "node:test";
import { parseInterfaceContractMarkdown } from "../../../../Backend/src/ProjectData/interfaceContract.ts";

test("Interface 合约必须提供输入输出、描述和双方示例", () => {
  const parsed = parseInterfaceContractMarkdown(`## 输入\n\`{ id }\`\n\n## 输出\n\`Item\`\n\n## 描述\n读取条目。`);
  assert.deepEqual(parsed.issues, [
    "缺少「输入示例」区块",
    "缺少「输出示例」区块",
  ]);
});

test("Interface 合约拒绝空描述和空示例", () => {
  const parsed = parseInterfaceContractMarkdown(`## 输入\n\`{ id }\`\n\n## 输出\n\`Item\`\n\n## 描述\n   \n\n## 输入示例\n\n## 输出示例\n`);
  assert.ok(parsed.issues.includes("「描述」区块内容为空"));
  assert.ok(parsed.issues.includes("「输入示例」区块内容为空"));
  assert.ok(parsed.issues.includes("「输出示例」区块内容为空"));
});
