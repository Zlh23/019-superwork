import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));

// primitives.ts 经 strip-types 直接测纯函数
const {
  splitHopLabel,
  formatHopLine,
} = await import("../../../../src/Diagram/scene/render/primitives.ts");

const Flow = require("../../../../../Backend ENV/src/flow.cjs");
const { loadProjectSource } = require("../../../../../Backend ENV/src/Compiler/loadProjectSource.cjs");
const T004_DOCS = path.resolve(HERE, "../../../../../../T004/docs");
const t004Source = () => loadProjectSource(T004_DOCS);

test("splitHopLabel：载荷 / Port · event", () => {
  const s = splitHopLabel("«Snapshot» / Http · event Http.In");
  assert.equal(s?.payload, "«Snapshot»");
  assert.equal(s?.port, "Http");
  assert.equal(s?.event, "Http.In");
});

test("formatHopLine：单行 Port: payload", () => {
  const line = formatHopLine({ payload: "«Snapshot»", port: "Http" });
  assert.equal(line.portPart, "Http: ");
  assert.equal(line.payloadPart, "«Snapshot»");
  assert.equal(line.line, "Http: «Snapshot»");
  assert.ok(!/\n/.test(line.line));
});

test("跨 Environment hop 不渲染边界圆圈", () => {
  const source = fs.readFileSync(
    path.join(HERE, "../../../../src/Diagram/scene/render/layers/messages.ts"),
    "utf8",
  );
  assert.doesNotMatch(source, /appendChild\(port\(/);
});

test("折叠后跨 env hop 标签仍含载荷 Type（L3 图文）", () => {
  const source = t004Source();
  const r = Flow.compileFlow(
    source,
    new Set(["Start"]),
    new Set(),
    new Set(["Web UI ENV", "Game Backend ENV"]),
  );
  // 双侧折叠：hop 仍带 «Type» / Http，不是只剩端口名
  const hops = [...Flow.serializeSequenceModel(r.sequenceModel).matchAll(/_E\d+->>_E\d+:\s*(.+)/g)].map((m) => m[1]);
  const cross = [...Flow.serializeSequenceModel(r.sequenceModel).matchAll(/(?:_E\d+->>\w+|\w+->>_E\d+):\s*(.+)/g)].map(
    (m) => m[1],
  );
  const labels = [...hops, ...cross];
  assert.ok(labels.length > 0, "应有跨 stub 的 hop");
  const withType = labels.filter((l) => /«[A-Za-z]+»/.test(l));
  assert.ok(
    withType.length > 0,
    `折叠后 hop 应保留载荷，实际: ${labels.slice(0, 5).join(" | ")}`,
  );
  for (const l of withType) {
    const split = splitHopLabel(l.split("·")[0].trim());
    if (!split) continue;
    const formatted = formatHopLine({
      payload: split.payload,
      port: split.port,
    });
    assert.match(formatted.line, /^Http: «/);
  }
});
