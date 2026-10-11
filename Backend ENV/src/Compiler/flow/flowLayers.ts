/**
 * StageMap 顶层流程层（产品契约，与 _docs/__Project.md 对齐）。
 * 层间无 Stage 转移边；切层只改可见森林。
 */

export type FlowLayerId = "协作" | "生命";

export type FlowLayerDef = {
  id: FlowLayerId;
  /** 本层 Stage 名（产品归属；IR 可能尚未全部声明） */
  stages: string[];
};

export const FLOW_LAYERS: FlowLayerDef[] = [
  { id: "协作", stages: ["Plan", "Build"] },
  { id: "生命", stages: ["Start", "Update", "End"] },
];

export const DEFAULT_FLOW_LAYER: FlowLayerId = "协作";

export function isFlowLayerId(value: unknown): value is FlowLayerId {
  return FLOW_LAYERS.some((layer) => layer.id === value);
}

export function layerOfStage(stage: string): FlowLayerId | null {
  const hit = FLOW_LAYERS.find((layer) => layer.stages.includes(stage));
  return hit?.id ?? null;
}

export function stagesInLayer(
  layerId: FlowLayerId | string | null | undefined,
  irStages: string[] | null | undefined,
): string[] {
  const layer = FLOW_LAYERS.find((item) => item.id === layerId) || FLOW_LAYERS[0];
  const known = new Set(irStages || []);
  return layer.stages.filter((stage) => known.has(stage));
}

/** 持久化/默认：非法层回落；若 openStage 属另一层则跟 Stage 走 */
export function resolveFlowLayer(
  raw: string | null | undefined,
  openStages: string[] | null | undefined,
): FlowLayerId {
  const fromStage = openStages?.[0] ? layerOfStage(openStages[0]) : null;
  if (isFlowLayerId(raw)) {
    if (fromStage && fromStage !== raw) return fromStage;
    return raw;
  }
  return fromStage || DEFAULT_FLOW_LAYER;
}

export function defaultStageForLayer(
  layerId: FlowLayerId,
  irStages: string[] | null | undefined,
): string | null {
  return stagesInLayer(layerId, irStages)[0] || null;
}
