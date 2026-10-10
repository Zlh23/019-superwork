import test from "node:test";
import assert from "node:assert/strict";
import { labelPlacementForMessage } from "../../../../../../src/Diagram/scene/render/layers/messageLabelPlace.ts";

test("贴 interface 时载荷在框顶之上、端口在框底之下，X 偏向开阔侧", () => {
  const scene = {
    notes: [
      {
        id: "n1",
        role: "interface",
        box: { x: 100, y: 200, width: 90, height: 24 },
      },
    ],
  };
  const place = labelPlacementForMessage(
    scene,
    {
      y: 212,
      targetInterfaceNoteId: "n1",
      interfaceEndX: 100,
    },
    100,
    260,
    12,
    18,
  );
  assert.ok(place.aboveY < 200, "载荷应在框顶之上");
  assert.ok(place.belowY > 224, "端口应在框底之下");
  assert.ok(place.midX > 100 + 20, "字心应离开框右缘进入开阔段");
  assert.ok(place.midX < 260);
});
