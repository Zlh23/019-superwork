import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const { projectGraph } = JSON.parse(await readFile("../.Superwork/project.json", "utf8"));
const external = projectGraph.externalEnvironments.filter(env => env.id === "021-fae");
assert.equal(external.length, 1);
assert.ok(!projectGraph.environments.some(env => env.id === "021-fae"));
const expected = {
  "free-port-graph-canvas": ["project-explorer"],
  "free-port-layout-engine": ["project-data"],
  "free-port-node-sizing": ["project-data", "project-explorer"],
  "select-menu": ["project-explorer"],
  "scroll-fade-viewport": ["workspace-layout"],
  "transparent-scrollbars": ["workspace-layout"],
};
const bindings = {};
for (const item of external[0].interfaces) {
  assert.equal(item.scope, "external");
  assert.ok(!bindings[item.id] && item.operations.length);
  bindings[item.id] = item.callers.map(c => c.domainId).sort();
}
for (const id of new Set(Object.values(expected).flat())) {
  const domain = JSON.parse(await readFile("../.Superwork/domains/" + id + ".json", "utf8"));
  assert.ok(!("moduleId" in domain || "moduleIds" in domain || "overlayTags" in domain));
  assert.ok(!domain.interfaces.some(item => item.id in expected));
}
for (const [id, callers] of Object.entries(expected)) assert.deepEqual(bindings[id], callers, id);
const extra = Object.keys(bindings).filter(id => !(id in expected));
console.log(JSON.stringify({
  state: extra.length ? "review" : "passed",
  reason: extra.length ? "请核对新增接口的调用方 " + extra.join(", ") : "外部环境及六项接口绑定符合定义",
  evidence: JSON.stringify(bindings),
}));
