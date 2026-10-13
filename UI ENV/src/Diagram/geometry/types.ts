import type { FlowViewModel } from "../../shared/bridge/Compiler/flow/types";
/** Backend sequenceModel 的浏览器几何与绘制场景。 */

export type Rect = { x: number; y: number; width: number; height: number };

/** 消息语义用的轻量参与者中心（非完整 ActorNode） */
export type ActorCenter = {
  name: string;
  x: number;
  color: string;
  isLink: boolean;
};

export type ActorKind = "module" | "export" | "port" | "env-stub" | "human" | "unknown";

export type EnvNode = {
  id: string;
  annotationId?: string;
  name: string;
  box: Rect;
  colors?: string[];
  actorIds: string[];
  exportIds: string[];
  /** L3 折叠投影落实后：此 env 已收成 tag+时间线 */
  collapsed?: boolean;
};

export type ActorNode = {
  id: string;
  name: string;
  envId: string;
  kind: ActorKind;
  color: string;
  centerX: number;
  header: Rect;
  footer: Rect | null;
  lineY1: number;
  lineY2: number;
};

export type MessageKind = "call" | "return" | "hop" | "note-line" | "other";

export type MessageNode = {
  labelPlacement?: { midX: number; aboveY: number; belowY: number };
  role?: import("../../shared/bridge/Compiler/flow/types").SequenceMessageRole;
  callSiteId?: string | null;
  id: string;
  annotationId?: string;
  /** L3 稳定 morph 身份；缺省时回退 id */
  morphId?: string;
  pathId?: string;
  fromId: string;
  toId: string;
  label: string;
  y: number;
  x1: number;
  x2: number;
  kind: MessageKind;
  dashed: boolean;
  /** Domain 自指（入口 event 自环） */
  selfLoop?: boolean;
  /** 箭头对准的目标 interface 注记；与框同行且端点贴框边 */
  targetInterfaceNoteId?: string;
  /** 贴 interface 外缘的 Domain 侧终点 X（hop stub / call 共用） */
  interfaceEndX?: number;
};

export type NoteExpandGroup = {
  id: string;
  stepIndexes: number[];
  box: Rect;
  /** 只允许落在本 Domain 的 lit activation 上；无合法激活段时不画引线。 */
  anchor?: { x: number; y: number };
};

export type NoteExpand = {
  title: string;
  padX: number;
  padY: number;
  titleH: number;
  /** 当前接口真正运行的片段；调用其他接口期间不属于本接口。 */
  segments?: Rect[];
  /** 注释引导线指向的 Interface moment。 */
  anchor?: { x: number; y: number };
  /** 与左栏伪代码分段一一对应的图上锚点。 */
  groups?: NoteExpandGroup[];
};

export type NoteNode = {
  asyncFrame?: import("../../shared/bridge/Compiler/flow/types").SequenceAsyncFrame;
  mountBoundary?: boolean;
  eventName?: string;
  interfaceLabel?: string;
  interfaceTarget?: import("../../shared/bridge/Compiler/flow/types").SequenceInterfaceTarget;
  declarationKind?: "stage-behavior";
  id: string;
  annotationId?: string;
  text: string;
  /** 归属参与者（按水平位置） */
  actorId: string | null;
  box: Rect;
  /** human / mount / async 等语义，影响画法 */
  role: "human" | "human-open" | "human-close" | "mount" | "async-open" | "async-close" | "await-open" | "await-close" | "event" | "event-in" | "interface" | "interface-step" | "tabs-group" | "plain";
  /** L3 发射的稳定方法步骤身份。 */
  interfaceStepId?: string;
  /** 方法就地展开：归属本方法的虚线框 + 内联 `$` 步 */
  expand?: NoteExpand;
};

export type StageNode = {
  id: string;
  label: string;
  box: Rect;
};

export type DecisionNode = {
  id: string;
  annotationId?: string;
  continuationAnchor?: {kind:"message" | "interface";id:string};
  actorId: string;
  expression: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  cases: Array<{
    label: string;
    target: string;
    /** true：从菱形立刻离开；false：先续跑后续任务，再从下方锚点离开 */
    immediate?: boolean;
  }>;
};

/** stage 内内容框（源语法 par/and 或 alt/else）；页签挂在 Stage 下、锚在所属 Domain */
export type TabGroupNode = {
  id: string;
  /** 所属 Stage 名 */
  stage: string;
  /** 包住当前臂 Domain 内容的外框 */
  box: Rect;
  tabs: Array<{
    id: string;
    label: string;
    domains?: string[];
    envs?: string[];
    /** 水平锚在该 Domain 生命线 */
    anchorDomain?: string;
  }>;
  activeId: string;
  domains: string[];
};

export type FrameNode = {
  id: string;
  kind: "alt" | "opt" | "loop" | "par" | "rect" | "async" | "human" | "other";
  label: string;
  box: Rect;
  domainId: string | null;
  color?: string;
  /** else/and 分隔：标签与水平分割线 Y */
  sections?: Array<{ label: string; y: number }>;
};

export type ActivationNode = {
  id: string;
  actorId: string;
  box: Rect;
  /** await = bar（等回程）；lit = 激活条（消息停留点亮）；call 未用 */
  kind?: "call" | "await" | "lit";
  /** bar：在等的 Type，如 {{Profile}}；图上不写大标签 */
  label?: string;
  /** 激活条：沿线序号（光点按此序移动；树状分叉各枝续编） */
  seq?: number;
  /** 激活条：因果路径 id（stage|顶层入口 event）；嵌套 morph 归到顶层 */
  pathId?: string;
  /** L3 stay 边 id；光点按 children 走树 */
  stayId?: string;
  stayParentId?: string;
  stayChildren?: string[];
  fromAnchor?: { kind: "message" | "interface" | "switch"; id: string };
  toAnchor?: { kind: "message" | "interface" | "switch"; id: string };
  /** 根 lit：对应顶层 in-event 名（emit stay.fromEvent） */
  entryEvent?: string;
};

export type FlowScene = {
  drawingElements?: import("./drawingElements").DrawingElement[];
  width: number;
  height: number;
  environments: EnvNode[];
  actors: ActorNode[];
  messages: MessageNode[];
  notes: NoteNode[];
  stages: StageNode[];
  decisions: DecisionNode[];
  tabGroups: TabGroupNode[];
  frames: FrameNode[];
  activations: ActivationNode[];
  /** 最终布局固化的占位几何；所有后绘 overlay 共用，禁止各自猜测障碍。 */
  overlayObstacles?: Array<{
    id: string;
    kind: "node" | "label" | "activation" | "wire";
    box: Rect;
  }>;
  /** 宿主右侧 Stage IO overlay：当前 Stage 的 in/out 孔与曲线 */
  stageRail?: import("./layout/stageRailGeometry").StageRail;
};

export type SceneMeta = Pick<FlowViewModel,
  "stages" | "tabGroups" | "moduleToEnv" | "collapsedStubs" |
  "awaitSpans" | "stayEdges" | "executionTree" | "messageMorphKeys"
> & {
  collapsedActors: Set<string>;
  active: Set<string>;
  activeTabs: Set<string>;
  exportNames: Set<string>;
  stageIOName?: string;
  stageInputs?: NonNullable<FlowViewModel["stageIO"]>["inputs"];
  stageOutputs?: NonNullable<FlowViewModel["stageIO"]>["outputs"];
};
