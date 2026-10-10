import test from "node:test";
import assert from "node:assert/strict";
import {
  sceneHasExpandedInterface,
  visibleInterfacesFromScene,
} from "../../src/Diagram/scene/visibleInterfaces.ts";

test("文档 Interface 只匹配当前 Scene 中真实可见的接口", () => {
  const scene = {
    actors: [{ id: "compiler", name: "Compiler", envId: "backend" }],
    environments: [{ id: "backend", name: "Backend ENV" }],
    notes: [
      { id: "n1", role: "interface", actorId: "compiler", text: "loadProject()" },
      { id: "n2", role: "plain", actorId: "compiler", text: "not an interface" },
    ],
  };
  assert.deepEqual(visibleInterfacesFromScene(scene), [{
    envName: "Backend ENV",
    domain: "Compiler",
    interface: "loadProject()",
  }]);
});

test("Scene 失去 expand 投影时展开状态必须失效", () => {
  const target = { envName: "Backend ENV", domain: "Compiler", interface: "loadProject()" };
  const base = {
    actors: [{ id: "compiler", name: "Compiler", envId: "backend" }],
    environments: [{ id: "backend", name: "Backend ENV" }],
  };
  assert.equal(sceneHasExpandedInterface({
    ...base,
    notes: [{
      id: "n1",
      role: "interface",
      actorId: "compiler",
      text: "loadProject()",
      expand: { title: "loadProject", padX: 0, padY: 0, titleH: 0 },
    }],
  }, target), true);
  assert.equal(sceneHasExpandedInterface({
    ...base,
    notes: [{ id: "n1", role: "interface", actorId: "compiler", text: "loadProject()" }],
  }, target), false);
});
