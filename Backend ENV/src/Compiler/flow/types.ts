/** Backend ordered execution tree. Coordinates never determine child order. */
export type ExecutionTreeNode =
  | { kind: "sequence"; id: string; pathId?: string; stageScope?: boolean; scopeId?: string; behavior?: string; callSiteId?: string; domain?: string; interface?: string; children: ExecutionTreeNode[] }
  | { kind: "choice" | "parallel"; id: string; selectedChildId?: string; children: ExecutionTreeNode[] }
  | { kind: "stay" | "message" | "element" | "step"; id: string; text?: string };

/** L2：controlled-flow 全量内存模型（不含 UI 过滤） */

/** 名称解析后的调用结构节点（嵌套只来自 Call） */
export type CallNode = {
  id: string;
  kind:
    | "callSite"
    | "stageScope"
    | "step"
    | "call"
    | "cross"
    | "await"
    | "ask"
    | "emit"
    | "branch"
    | "branchArm"
    | "other";
  domain?: string;
  interface?: string;
  envName?: string;
  declarationKind?: "interface" | "stage-behavior";
  stageJump?: boolean;
  text?: string;
  children: string[];
  parentId: string | null;
  childCallSiteId?: string | null;
  outboundEvent?: string;
  inboundEvent?: string;
  ops?: string[];
  port?: string;
  type?: string;
  awaitType?: string;
  toEnv?: string;
  ast?: unknown;
};

export type CallStructure = {
  roots: string[];
  nodes: Record<string, CallNode>;
  /** Domain.Interface → 该声明作为独立投影根时的 callSite id */
  interfaceRoots: Record<string, string>;
  scopeRoots?: Record<string, string>;
  errors: string[];
};

export type FlowTab = {
  id: string;
  label: string;
  domains?: string[];
  envs?: string[];
  /** 页签水平锚点：所属 Domain（coroutine/thread 宿主优先） */
  anchorDomain?: string;
};

export type FlowTabGroup = {
  displayFrame?: boolean;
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
  portFaces?: Record<string, string>;
  importedBridges?: string[];
};

export type StageNavigationTarget = {domain:string;interface:string;tabId?:string};

export type StageMapTopology = {
 navigation: Record<string,StageNavigationTarget>;
 ids: {nodes:Record<string,string>;inputs:Record<string,string>;outputs:Record<string,string>};
 stages: string[];
 stageIns: Record<string,string[]>;
 /** 每阶段真实输入端口的 canonical 标签与源语义身份；与 `stageIns` 对齐；合成空 Start 孔无记录 */
 stageInContracts: Record<string,Array<{eventLabel:string;domain:string;interface:string}>>;
 /** 输入端口 ID → 真实声明根种类；与 ids.inputs 一一对应，合成空 Start 孔无条目 */
 inputKinds: Record<string,"scope" | "in">;
 exitsByStage: Record<string,string[]>;
 stageOuts: Record<string,Array<{eventLabel:string;condition:string;switchExpression:string;domain?:string;interface?:string}>>;
 links: Array<{fromStage:string|null;toStage:string;eventLabel:string;condition:string;switchExpression:string;edgeId:string}>;
};

export type FlowIR = {
  stageMapTopologies?: Record<string,StageMapTopology>;
  hasFlow: boolean;
  warnings: string[];
  stages: string[];
  /** Explicit containment only; not a transition or runtime activation. */
  stageParents?: Record<string, string>;
  tabGroups: FlowTabGroup[];
  /** 无 controlled-flow 块时唯一可观察的 tab 派生字段（与 tabGroups 同步） */
  alts?: string[];
  /** Independent callback reading choices; do not create StageMap inputs. */
  handlerGroups?: FlowTabGroup[];
  tabs?: string[];
  tabLabels?: Record<string, string>;
  envs?: FlowEnv[];
  /** 内置人形参与者（非 Environment） */
  humans?: string[];
  links?: unknown[];
  binds?: unknown[];
  bridges?: unknown[];
  blocks?: unknown[];
  exportNames?: string[];
  declaredEvents?: Record<string, string[]>;
  declaredBehaviors?: Record<string, string[]>;
  declaredCallables?: Record<string, string[]>;
  stageScopes?: Array<{stage: string; rootKind: "scope" | "in"; owner: string; behavior: string; handlers: Array<{domain: string; event: string; kind: string; continuations?: Array<{kind: "result"; bridge: string; requestType: string; replyType: string; domain: string; event: string; correlation: "invocation"}>}>}>;
  /** Domain → event → interface 名 */
  declaredEventBind?: Record<string, Record<string, string>>;
  /** Domain → interface → 接口体 AST */
  declaredInterfaceBodies?: Record<string, Record<string, unknown[]>>;
  /** Domain → interface → 按时序 I/O 标记 */
  declaredInterfaceIo?: Record<string, Record<string, Array<{ port: string; dir: string; type: string; raw?: string; ok?: boolean }>>>;
  moduleEnv?: Record<string, string>;
  declaredInterfaces?: Record<string, string[]>;
  declarationErrors?: string[];
  callOwners: Record<string, string | string[]>;
  /** 名称解析错误（CallStructure 构建时填充） */
  resolveErrors?: string[];
  /** 一等调用结构；图只投影它 */
  callStructure?: CallStructure;
};

/** 前端控制态：只进 L3，不进 L2 */
export type ViewState = {
  openStages: Set<string> | string[];
  activeTabs: Set<string> | string[] | null;
  collapsedEnvs: Set<string> | string[];
  /** 接口展开属于 L3 投影状态；L4 不再从 handler 临时猜消息归属。 */
  expandedInterface?: InterfaceExpansionTarget | null;
};

export type InterfaceExpansionStep = {
  kind: "pseudo" | "call" | "note";
  text: string;
  depth?: number;
  sourceFile?: string;
};

export type InterfaceExpansionTarget = {
  envName: string;
  domain: string;
  interface: string;
  steps?: InterfaceExpansionStep[];
};

/**
 * L3 产物：按当前控制条件投影后的「该画什么」模型。
 * 折叠 = 数据变简单（env 只剩端口时间线 stub + 跨 env hop），不是事后改几何。
 */
export type FlowViewModel = {
  modelVersion?: 4;
  stageScopes?: FlowIR["stageScopes"];
  hasFlow: boolean;
  warnings: string[];
  /** 布局用序列图文本（测试/调试）；Layout 主路径用 sequenceModel */
  /** L3 结构化序列模型；Layout 只消费此字段 */
  sequenceModel: SequenceModel | null;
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
  /** bar（await）语义区间：对齐发射序 msg-N，不靠 Mermaid activate */
  awaitSpans: AwaitSpan[];
  /**
   * L3 消息 morph 身份：与 SequenceModel 消息一一对应（折叠后仍保留）。
   * UI / layout 只消费，不得重算。
   */
  messageMorphKeys: string[];
  /** envName → stub participant id */
  collapsedStubs: Record<string, string>;
  /** L3 stay 边：激活条 / 光点共用（由可见消息 + awaitSpans 推导） */
  stayEdges: StayEdge[];
  executionTree: ExecutionTreeNode | null;
  /** 当前展开接口及稳定步骤；消息通过 messageCallSites 直接回链。 */
  interfaceExpansion?: {
    interfaceId: string;
    expandedCallSiteId?: string | null;
    target: InterfaceExpansionTarget;
    steps: Array<InterfaceExpansionStep & { stepId: string; index: number }>;
    segmentation: NoteSegmentation;
    membership: ExpansionMembership;
    /** CallStructure → sequenceOps 投影（展开根）；无展开根操作时为 null */
    sequenceOps?: SequenceOp[] | null;
  } | null;
  /** 最近一次展开根的 sequenceOps；未展开时为 null */
  sequenceOps?: SequenceOp[] | null;
  /** 与 SequenceModel 消息一一对应；CallStructure 节点 id；null=不属于当前展开 */
  messageCallSites: Array<string | null>;
  /** 投影所用的调用结构（可裁剪） */
  callStructure?: CallStructure | null;
  /** 当前打开 Stage 的 in/out（宿主右侧 Stage rail） */
  stageIO?: {
    stage: string;
    inputs: Array<{ domain: string; interface: string; anchor?: FlowElementAnchor }>;
    outputs: Array<{ domain: string; interface: string; condition?: string; pathId?: string; sourceDomain?: string; sourceEvent?: string; decisionAnchor?: StageDecisionAnchor; anchor?: FlowElementAnchor }>;
  } | null;
};

/** CallStructure.ops → 线性序列语义（emit 播放） */
export type SequenceOp = {
  kind:
    | "interface"
    | "step"
    | "callHop"
    | "enterSite"
    | "leaveSite"
    | "callReturn"
    | "callReturnNote"
    | "drive";
  opId?: string;
  callSiteId?: string;
  domain?: string;
  interface?: string;
  from?: string;
  to?: string;
  label?: string;
  text?: string;
  childCallSiteId?: string;
  driveKind?: string;
  crossDomain?: boolean;
  ast?: unknown;
};

/** L3→UI：结构化序列与明确展示分类。 */
export type SequenceInterfaceTarget = {envName: string; domain: string; interface: string};
export type SequenceMessageRole = "annotate" | "request" | "sub" | "return" | "payload" | "call";

export type NoteSegmentation = {
  ok: boolean;
  groups: Array<{start: number; end: number; stepIndexes: number[]; anchorCallStepId: string | null}>;
  separators: Array<{stepIndex: number; stepId: string | null}>;
  errors: string[];
};

export type SequenceNoteRole = "stage" | "human" | "human-open" | "human-close" | "mount" | "async-open" | "async-close" | "await-open" | "await-close" | "event" | "event-in" | "interface" | "interface-step" | "tabs-group" | "plain";

export type StageDecisionAnchor = {id: string; immediate: boolean; label: string};

export type FlowElementAnchor = {kind: "message" | "interface"; id: string};

export type SequenceModel = {
  pathTerminals?: Record<string, FlowElementAnchor>;
  environmentOrder?: string[];
  actors: Array<{ name: string; isHuman: boolean; envName: string; collapsed?: boolean; kind?: "human" | "port" | "export" | "module" | "unknown" }>;
  rows: Array<
    | { kind: "execution-step"; executionScope?: {stage?: string; eventKey?: string}; step: { id: string; text: string; actor?: string; branches?: Array<{id:string;armId:string;kind:string;label:string}> } }
    | { kind: "stage"; executionScope?: {stage?: string; eventKey?: string}; label: string }
    | { kind: "note"; executionScope?: {stage?: string; eventKey?: string}; note: { id?: string; annotationId?: string; eventName?: string; asyncFrame?: SequenceAsyncFrame; mountBoundary?: boolean; interfaceLabel?: string; interfaceTarget?: SequenceInterfaceTarget; role?: SequenceNoteRole; displayText?: string; interfaceStepId?: string; actors: string[]; text: string; declarationKind?: "stage-behavior" } }
    | {
        kind: "switch";
        executionScope?: {stage?: string; eventKey?: string};
        decision: {
          id?: string;
          annotationId?: string;
          continuationAnchor?: {kind:"message" | "interface";id:string};
          actor: string;
          expression: string;
          cases: Array<{ label: string; target: string; immediate?: boolean }>;
        };
      }
    | {
        kind: "message";
        executionScope?: {stage?: string; eventKey?: string};
        message: { pathId?: string; selfLoop?: boolean; kind?: "call" | "return" | "hop" | "note-line" | "other"; id?: string; annotationId?: string; role?: SequenceMessageRole; callSiteId?: string | null; targetInterfaceNoteId?: string; from: string; to: string; label: string; dashed: boolean };
      }
  >;
};

/** L3：一条 bar 的起止（等回程 Type；不是激活条 lit） */
export type AwaitSpan = {
  id: string;
  waitDomain: string;
  startMessageId: string;
  endMessageId: string;
  inType: string;
};

/** L3：一条 stay/lit 边（接口体调用树；from 空=接口根） */
export type StayEdge = {
  id: string;
  seq: number;
  pathId: string;
  actorId: string;
  /** 唯一的控制端点表示；坐标映射由 UI 完成。 */
  fromAnchor: { kind: "message" | "interface" | "switch"; id: string } | null;
  toAnchor: { kind: "message" | "interface" | "switch"; id: string };
  parentId: string | null;
  children: string[];
  /** 根边：无 from 消息时挂在顶层 in-event 名上（L4 投影到 in-tag） */
  fromEvent?: string | null;
  /** 所属 CallStructure callSite（若发射时已知） */
  callSiteId?: string | null;
};

export type ExpansionMembership = {
  messageIds: string[];
  stepMessageIds: Record<string, string[]>;
};

export type SequenceAsyncFrame = {kind: "coroutine" | "thread"; domain: string; label: string; closeNoteId?: string};

/**
 * Compiler 将源码批注 anchor 映射到当前 Flow 逻辑投影时的临时关联；不是持久批注身份。
 * annotationKey 始终来自源码；elementRef 只用于当前快照显示与跳转，重编译后可变，
 * 不可用于批注身份或写回。无唯一可靠映射的批注不产生 Flow target。
 */
export type FlowAnnotationTarget = {
  annotationKey: string;
  elementRef: string;
};
