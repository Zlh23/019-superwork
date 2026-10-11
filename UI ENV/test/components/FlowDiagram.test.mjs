import test from "node:test";
import assert from "node:assert/strict";
import {
  visibleInterfacesFromScene,
} from "../../src/Diagram/scene/visibleInterfaces.ts";

test("文档 Interface 只匹配当前 Scene 中真实可见的接口", () => {
  const scene = {
    actors: [{ id: "compiler", name: "Compiler", envId: "backend" }],
    environments: [{ id: "backend", name: "Backend ENV" }],
    notes: [
      { id: "n1", role: "interface", actorId: "compiler", interfaceTarget:{envName:"Backend ENV",domain:"Compiler",interface:"loadProject"}, text: "misleading text" },
      { id: "n2", role: "plain", actorId: "compiler", text: "not an interface" },
    ],
  };
  assert.deepEqual(visibleInterfacesFromScene(scene), [{
    envName: "Backend ENV",
    domain: "Compiler",
    interface: "loadProject",
  }]);
});
