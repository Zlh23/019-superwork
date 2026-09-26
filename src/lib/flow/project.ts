import { emitFromView } from "./emit";
import type { AwaitSpan, FlowIR, FlowViewModel, ViewState } from "./types";

function asSet(v: Set<string> | string[] | null | undefined): Set<string> {
  if (v instanceof Set) return v;
  return new Set(v || []);
}

/**
 * L3：按 viewState 计算「当前模型应长什么样」。
 * - 关 stage / 切 tab / 折叠 env 都在这里变成更简单的数据
 * - 折叠 = env 只留端口 stub，跨 env hop 仍挂在 stub 上（不是渲染后再挤）
 */
export function project(ir: FlowIR, viewState: ViewState): FlowViewModel {
  if (!ir?.hasFlow) {
    return {
      hasFlow: false,
      warnings: ir?.warnings || [],
      graph: "",
      stages: [],
      openStages: [],
      tabGroups: [],
      tabLabels: {},
      activeTabs: [],
      collapsedEnvs: [],
      moduleToEnv: {},
      exportNames: [],
      callOwners: {},
      humanLabels: [],
      selfEvents: [],
      awaitSpans: [],
      messageMorphKeys: [],
      collapsedStubs: {},
    };
  }

  // null = 未指定 → 默认全开；[] = 用户全部关上（不得再当成全开）
  const openStages = asSet(
    viewState.openStages == null ? ir.stages : viewState.openStages,
  );
  const collapsedEnvs = asSet(viewState.collapsedEnvs);
  const emitted = emitFromView(ir, {
    openStages,
    activeTabs: viewState.activeTabs,
    collapsedEnvs,
  });

  const humanLabels = (emitted.humanLabels || []).map((h) =>
    typeof h === "string" ? h : h.label,
  );
  const selfEvents = (
    (emitted as { selfEvents?: string[] }).selfEvents || []
  ).slice();
  const awaitSpans = (
    (emitted as { awaitSpans?: AwaitSpan[] }).awaitSpans || []
  ).slice();
  const messageMorphKeys = (
    (emitted as { messageMorphKeys?: string[] }).messageMorphKeys || []
  ).slice();

  const collapsedStubs = (emitted as { collapsedStubs?: Record<string, string> })
    .collapsedStubs || {};
  const moduleToEnv: Record<string, string> = {
    ...ir.moduleEnv,
    ...((emitted as { moduleEnv?: Record<string, string> }).moduleEnv || {}),
  };
  for (const [envName, stubId] of Object.entries(collapsedStubs)) {
    moduleToEnv[stubId] = envName;
    // Mermaid `participant stub as EnvName` 提取出的 actor.id 往往是显示名
    moduleToEnv[envName] = envName;
  }

  return {
    hasFlow: true,
    warnings: [...(ir.warnings || []), ...(emitted.warnings || [])],
    graph: emitted.graph || "",
    stages: ir.stages,
    openStages: [...openStages],
    tabGroups: ir.tabGroups || emitted.tabGroups || [],
    tabLabels: ir.tabLabels || emitted.tabLabels || {},
    activeTabs: emitted.activeTabs || [],
    collapsedEnvs: [...collapsedEnvs],
    moduleToEnv,
    exportNames: [...(ir.exportNames || [])],
    callOwners: ir.callOwners || emitted.callOwners || {},
    humanLabels,
    selfEvents,
    awaitSpans,
    messageMorphKeys,
    collapsedStubs,
  };
}
