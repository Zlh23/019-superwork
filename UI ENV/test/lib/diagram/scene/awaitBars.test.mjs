import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { buildAwaitActivations } = await import(
  pathToFileURL(path.join(__dirname, "../../../../src/Diagram/geometry/awaitBars.ts")).href
);

test("awaitBars：activation 贴 start/end 的 y", () => {
  const actors = [{ id: "Client", name: "Client", centerX: 100 }];
  const messages = [
    {
      id: "msg-0",
      fromId: "Client",
      toId: "FrontNet",
      label: "·",
      y: 40,
      x1: 0,
      x2: 0,
      kind: "call",
    },
    {
      id: "msg-1",
      fromId: "Client",
      toId: "FrontNet",
      label: "·",
      y: 80,
      x1: 0,
      x2: 0,
      kind: "call",
    },
    {
      id: "msg-2",
      fromId: "FrontNet",
      toId: "Client",
      label: "{{Profile}}",
      y: 200,
      x1: 0,
      x2: 0,
      kind: "return",
    },
  ];
  const activations = buildAwaitActivations(messages, actors, {
    awaitSpans: [
      {
        id: "await-0",
        waitDomain: "Client",
        startMessageId: "msg-1",
        endMessageId: "msg-2",
        inType: "{{Profile}}",
      },
    ],
  });
  assert.equal(activations.length, 1);
  assert.equal(activations[0].box.y, 80);
  assert.equal(activations[0].box.height, 120);
  assert.equal(activations[0].actorId, "Client");
});

test("awaitBars：两处 Client→X: · 时靠 msg-N 选对起点", () => {
  const actors = [{ id: "Client", name: "Client", centerX: 50 }];
  const messages = [
    {
      id: "msg-0",
      fromId: "Client",
      toId: "X",
      label: "·",
      y: 10,
      x1: 0,
      x2: 0,
      kind: "call",
    },
    {
      id: "msg-3",
      fromId: "Client",
      toId: "X",
      label: "·",
      y: 90,
      x1: 0,
      x2: 0,
      kind: "call",
    },
    {
      id: "msg-7",
      fromId: "X",
      toId: "Client",
      label: "Done",
      y: 150,
      x1: 0,
      x2: 0,
      kind: "return",
    },
  ];
  const activations = buildAwaitActivations(messages, actors, {
    awaitSpans: [
      {
        id: "await-0",
        waitDomain: "Client",
        startMessageId: "msg-3",
        endMessageId: "msg-7",
        inType: "Done",
      },
    ],
  });
  assert.equal(activations.length, 1);
  assert.equal(activations[0].box.y, 90);
  assert.equal(activations[0].box.height, 60);
});
