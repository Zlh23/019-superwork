import assert from "node:assert/strict";
import test from "node:test";
import { parseInterfaceContractMarkdown } from "../../../src/shared/interfaceContract.ts";

test("Interface 合约必须提供输入输出、说明、备注和双方示例", () => {
  const parsed = parseInterfaceContractMarkdown(`## 输入\n\`{ id }\`\n\n## 输出\n\`Item\`\n\n## 描述\n读取条目。`);
  assert.deepEqual(parsed.issues, [
    "缺少「备注」区块",
    "缺少「输入示例」区块",
    "缺少「输出示例」区块",
  ]);
});

test("Interface 合约拒绝空备注和空示例", () => {
  const parsed = parseInterfaceContractMarkdown(`## 输入\n\`{ id }\`\n\n## 输出\n\`Item\`\n\n## 描述\n读取条目。\n\n## 备注\n   \n\n## 输入示例\n\n## 输出示例\n`);
  assert.ok(parsed.issues.includes("「备注」区块内容为空"));
  assert.ok(parsed.issues.includes("「输入示例」区块内容为空"));
  assert.ok(parsed.issues.includes("「输出示例」区块内容为空"));
});
