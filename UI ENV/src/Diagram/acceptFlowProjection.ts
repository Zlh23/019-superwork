import type { FlowViewModel } from "@backend/Compiler/flow/types";

/** A missing server model is an error; the UI never recompiles the flow. */
export function acceptFlowProjection(payload: unknown): FlowViewModel {
  if (!payload || typeof payload !== "object") throw new Error("服务端流程模型缺失");
  const model = (payload as { viewModel?: FlowViewModel }).viewModel;
  if (!model?.sequenceModel || !model.executionTree || model.executionTree.kind !== "sequence") throw new Error("服务端流程模型缺少执行树");
  return model;
}
