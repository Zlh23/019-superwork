/** L2：controlled-flow 全量内存模型（不含 UI 过滤） */

export type FlowTab = {
  id: string;
  label: string;
  domains?: string[];
  envs?: string[];
  /** 页签水平锚点：所属 Domain（coroutine/thread 宿主优先） */
  anchorDomain?: string;
};

export type FlowTabGroup = {
  id: string;
  stage?: string;
  tabs: FlowTab[];
  domains?: string[];
  /** alt=互斥；par=并行独立（图上都用页签） */
  mode?: "alt" | "par";
};

export type FlowEnv = {
  name: string;
  modules: string[];
  exports?: string[];
  ports?: string[];
};

export type FlowIR = {
  hasFlow: boolean;
  warnings: string[];
  stages: string[];
  tabGroups: FlowTabGroup[];
  tabs?: string[];
  tabLabels?: Record<string, string>;
  envs: FlowEnv[];
  links: unknown[];
  binds: unknown[];
  blocks: unknown[];
  exportNames: string[];
  declaredEvents: Record<string, string[]>;
  /** Domain → event → 准备体 AST */
  declaredEventBodies?: Record<string, Record<string, unknown[]>>;
  /** Domain → event → method 名 */
  declaredEventBind?: Record<string, Record<string, string>>;
  /** Domain → method → 方法体 AST */
  declaredMethodBodies?: Record<string, Record<string, unknown[]>>;
  /** Domain → method → 按时序 I/O 标记 */
  declaredMethodIo?: Record<string, Record<string, Array<{ port: string; dir: string; type: string }>>>;
  moduleEnv: Record<string, string>;
  declaredInterfaces: Record<string, string[]>;
  callOwners: Record<string, string | string[]>;
};

/** 前端控制态：只进 L3，不进 L2 */
export type ViewState = {
  openStages: Set<string> | string[];
  activeTabs: Set<string> | string[] | null;
  collapsedEnvs: Set<string> | string[];
};

/**
 * L3 产物：按当前控制条件投影后的「该画什么」模型。
 * 折叠 = 数据变简单（env 只剩端口时间线 stub + 跨 env hop），不是事后改几何。
 */
export type FlowViewModel = {
  hasFlow: boolean;
  warnings: string[];
  /** 布局用 Mermaid（无 UI 协议）；由投影直接生成 */
  graph: string;
  stages: string[];
  openStages: string[];
  tabGroups: FlowTabGroup[];
  tabLabels: Record<string, string>;
  activeTabs: string[];
  collapsedEnvs: string[];
  /** Domain/stub → Environment；含折叠 stub */
  moduleToEnv: Record<string, string>;
  exportNames: string[];
  callOwners: Record<string, string | string[]>;
  humanLabels: string[];
  /** Domain.Event：无入站触发的入口 event（图上自环） */
  selfEvents: string[];
  /** 等待条语义区间（对齐发射序 msg-N，不靠 Mermaid activate） */
  awaitSpans: AwaitSpan[];
  /**
   * L3 消息 morph 身份：与 graph 中 ->>/-->> 行一一对应（折叠后仍保留）。
   * UI / layout 只消费，不得重算。
   */
  messageMorphKeys: string[];
  /** envName → stub participant id */
  collapsedStubs: Record<string, string>;
};

/** L3：一次 cross.await 的等待条起止（用稳定 msg-N 对齐 layout 消息） */
export type AwaitSpan = {
  id: string;
  waitDomain: string;
  startMessageId: string;
  endMessageId: string;
  inType: string;
};
