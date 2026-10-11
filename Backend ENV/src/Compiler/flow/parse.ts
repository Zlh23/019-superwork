import { createRequire } from "node:module";
import {FLOW_LAYERS} from "./flowLayers";
import type { FlowIR } from "./types";

const require = createRequire(import.meta.url);
const Flow = require("../flow.cjs") as {
  parseFlow: (source: string) => FlowIR;
};

/** L2：源码 → 全量 IR，不接受 UI 过滤参数 */
export function parse(source: string): FlowIR {
  const ir = Flow.parseFlow(source);
  const {buildStageTopologyPages} = require("./internal/stageTopology.cjs");
  ir.stageMapTopologies = buildStageTopologyPages(ir, FLOW_LAYERS.map(layer => layer.stages.filter(stage => ir.stages.includes(stage))));
  return ir;
}
