import type { FlowViewModel } from "../shared/bridge/Compiler/flow/types";

/** A missing server model is an error; the UI never recompiles the flow. */
export function acceptFlowProjection(payload: unknown): FlowViewModel {
  if (!payload || typeof payload !== "object") throw new Error("服务端流程模型缺失");
  const model = (payload as { viewModel?: FlowViewModel }).viewModel;
  if (!model?.sequenceModel || !model.executionTree || model.executionTree.kind !== "sequence") throw new Error("服务端流程模型缺少执行树");
  if (!Array.isArray(model.sequenceModel.actors) || !Array.isArray(model.sequenceModel.rows)) throw new Error("服务端流程序列缺少参与者或执行行");
  if (!Array.isArray(model.executionTree.children)) throw new Error("服务端执行树缺少顺序节点");
  if (model.modelVersion !== 4) throw new Error("服务端逻辑视图版本无效");
  return model;
}
