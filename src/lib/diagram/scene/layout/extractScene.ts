import type { FlowScene, SceneMeta } from "../types";
import { buildAwaitActivations } from "../awaitBars";
import { markEnvStubs, materializeCollapse } from "../materialize";
import { assignColors } from "./extract/colors";
import { extractActors } from "./extract/actors";
import { extractEnvironments } from "./extract/environments";
import { extractMessages } from "./extract/messages";
import { extractNotes } from "./extract/notes";
import { measurePageSpan } from "./extract/page";
import { extractStages } from "./extract/stages";
import { extractSubStages } from "./extract/substages";
import { extractTabGroups } from "./extract/tabs";
import { extractFrames } from "./extract/frames";
import { buildAsyncFrames } from "./frames/async";
import { buildHumanSpanFrames } from "./frames/human";
import { uniformVerticalRhythm } from "./rhythm";
import { reserveEventChipSpace } from "./reserveEventChipSpace";
import { reserveEnvLabelSpace } from "./reserveEnvLabelSpace";
import {
  applyActorTagGeometry,
  compressHorizontalGaps,
} from "./tightenActors";
import { buildLitTimelineSegments } from "../litTimeline";

export function extractScene(svg: SVGSVGElement, meta: SceneMeta): FlowScene {
  const colors = assignColors(meta);
  const actors = extractActors(svg, meta, colors);
  applyActorTagGeometry(actors);
  const environments = extractEnvironments(svg, actors, meta);
  // 先标 stub（只信 collapsedStubs），后续 frame/tab 按场景字段过滤
  markEnvStubs(actors, environments, meta);
  const messages = extractMessages(svg, actors, meta);
  const notes = extractNotes(svg, actors, meta);
  const page = measurePageSpan(svg);
  const stages = extractStages(svg, meta, page);
  const substages = extractSubStages(notes, meta, page);
  const activations = buildAwaitActivations(messages, actors, meta);
  // hop 端点几何在 materializeCollapse 里按 stub/Domain 一次落实
  const frames = [
    ...extractFrames(svg, actors),
    ...buildAsyncFrames(
      notes,
      actors,
      messages,
      activations,
      environments,
      meta,
    ),
    ...buildHumanSpanFrames(
      notes,
      actors,
      messages,
      activations,
      environments,
      stages,
      meta,
    ),
  ];
  const tabGroups = extractTabGroups(
    notes,
    meta,
    actors,
    messages,
    activations,
    frames,
    stages,
    environments,
  );

  const humanFrameDomains = new Set(
    frames.filter((f) => f.kind === "human").map((f) => f.domainId),
  );
  const visibleNotes = notes.filter((n) => {
    if (n.role === "async-open" || n.role === "async-close") return false;
    if (n.role === "await-open" || n.role === "await-close") return false;
    if (n.role === "substage") return false;
    if (n.role === "tabs-group") return false;
    // start() 被吃进框；finish() 若落在框外仍当普通 human 注记显示
    if (n.role === "human-open" && humanFrameDomains.has(n.actorId)) return false;
    if (n.role === "human-close") {
      // 只有当 finish 落在某个 human 框 y 范围内才隐藏
      const framed = frames.some(
        (f) =>
          f.kind === "human" &&
          f.domainId === n.actorId &&
          n.box.y >= f.box.y - 4 &&
          n.box.y <= f.box.y + f.box.height + 4,
      );
      if (framed) return false;
      // 否则改成普通 human 小标签
      n.role = "human";
    }
    return true;
  });

  let width = 800;
  let height = 600;
  try {
    const box = svg.getBBox();
    // 右/下边界：即使 box.x/y < 0，也要用 x+width；左上裁切由 finalizeSvgViewport 修
    width = Math.max(120, Math.ceil(box.x + box.width + 48));
    height = Math.max(120, Math.ceil(box.y + box.height + 48));
  } catch {
    const vb = svg.viewBox?.baseVal;
    if (vb) {
      width = Math.max(width, Math.ceil((vb.x || 0) + vb.width));
      height = Math.max(height, Math.ceil((vb.y || 0) + vb.height));
    }
  }

  const scene: FlowScene = {
    width,
    height,
    environments,
    actors,
    messages,
    notes: visibleNotes,
    stages,
    substages,
    tabGroups,
    frames,
    activations,
    source: meta.source,
  };
  // 唯一行距：可见内容按时间序重排，相邻行间距恒定（不再混用 Mermaid 原距 + 压缝）
  uniformVerticalRhythm(scene, { rowGap: 24, sameRowEps: 6 });
  // Domain / env 横向再收一档，避免左下图区放不下
  compressHorizontalGaps(scene, 0.82);
  // await 条先占位供 frame 等用；最终 y 在预留空间后再算
  scene.activations = buildAwaitActivations(scene.messages, scene.actors, meta);
  // L3 折叠 stubs → 场景字段；L4 只认 env-stub
  materializeCollapse(scene, meta);
  // Stage 下 event 芯片占一行，把下方内容整体下推
  reserveEventChipSpace(scene, meta);
  // Environment 上下标签对称留白（底标签不再贴内容）
  reserveEnvLabelSpace(scene);
  // 点亮段 / await 用最终 y（芯片预留之后）
  scene.activations = [
    ...buildLitTimelineSegments(
      scene.messages,
      scene.notes,
      scene.actors,
      scene.stages,
    ),
    ...buildAwaitActivations(scene.messages, scene.actors, meta),
  ];
  return scene;
}
