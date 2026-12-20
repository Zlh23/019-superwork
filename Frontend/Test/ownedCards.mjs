import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";
import { OwnedTests } from "../src/ProjectTestView/components/OwnedTests.tsx";

const { window } = new JSDOM("<main></main>");
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import("react-dom/client");
const host = document.querySelector("main");
const root = createRoot(host);
const ownedTests = ["feature", "interface"].map(kind => ({
  id: kind, title: kind + " 专属检查", owner: { kind, domainId: "demo", id: "same" },
  judge: "json", verification: "核对文档", expectedOutput: "仅本项可见",
}));
const cases = ownedTests.map(({id}) => ({
  testId: id, state: "review", actualOutput: "已捕获 " + id, latestRunId: "run-" + id, review: { state: "pending" },
}));
globalThis.fetch = async () => Response.json({ ownedTests, cases });
const evidence = [];
for (const {owner, title, id} of ownedTests) {
  await act(async () => root.render(React.createElement(OwnedTests, { projectKey: "demo", owner, revision: 1 })));
  assert.equal(host.querySelectorAll("details").length, 1);
  const card = host.querySelector("details");
  assert.equal(card.querySelector(".owned-test-card__title").textContent, title);
  card.querySelector("summary").click();
  assert.ok(card.open);
  for (const text of ["待复核", "仅本项可见", "已捕获 " + id, "run-" + id]) assert.ok(card.textContent.includes(text), text);
  evidence.push(card.textContent);
}
await act(async () => root.unmount());
window.close();
console.log(JSON.stringify({ state: "passed", reason: "切换归属和展开卡片成功", evidence: evidence.join(" / ") }));
