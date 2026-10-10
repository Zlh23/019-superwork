import type { ExecutionTreeNode } from "@backend/Compiler/flow/types";
/** Controlled-flow 图场景：布局坐标来自 Mermaid，语义与渲染归我们。 */

export type Rect = { x: number; y: number; width: number; height: number };

/** 消息语义用的轻量参与者中心（非完整 ActorNode） */
export type ActorCenter = {
  name: string;
  x: number;
  color: string;
  isLink: boolean;
};

export type CallOwners = Record<string, string | string[]>;

export type ActorKind = "module" | "export" | "port" | "env-stub" | "human" | "unknown";

export type EnvNode = {
  id: string;
  name: string;
  box: Rect;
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
  id: string;
  /** L3 稳定 morph 身份；缺省时回退 id */
  morphId?: string;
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
  declarationKind?: "stage-behavior";
  id: string;
  text: string;
  /** 归属参与者（按水平位置） */
  actorId: string | null;
  box: Rect;
  /** human / mount / async 等语义，影响画法 */
  role: "human" | "human-open" | "human-close" | "mount" | "async-open" | "async-close" | "await-open" | "await-close" | "event" | "event-in" | "event-out" | "interface" | "interface-step" | "substage" | "tabs-group" | "plain";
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

/** stage 内横跨全宽、稍窄的子阶段条（保留；与页签 tabs 不同） */
export type SubStageNode = {
  id: string;
  label: string;
  box: Rect;
  actorId: string | null;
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
  width: number;
  height: number;
  environments: EnvNode[];
  actors: ActorNode[];
  messages: MessageNode[];
  notes: NoteNode[];
  stages: StageNode[];
  decisions: DecisionNode[];
  substages: SubStageNode[];
  tabGroups: TabGroupNode[];
  frames: FrameNode[];
  activations: ActivationNode[];
  /** 最终布局固化的占位几何；所有后绘 overlay 共用，禁止各自猜测障碍。 */
  overlayObstacles?: Array<{
    id: string;
    kind: "node" | "label" | "activation" | "wire";
    box: Rect;
  }>;
  /** 源 controlled-flow，供语义判断 */
  source: string;
  /** 宿主右侧 Stage IO overlay：当前 Stage 的 in/out 孔与曲线 */
  stageRail?: import("./layout/stageRail").StageRail;
};

export type SceneMeta = {
  source: string;
  stages: string[];
  active: Set<string>;
  substages: string[];
  activeSubstages: Set<string>;
  substageLabels: Record<string, string>;
  tabGroups: Array<{
    id: string;
    tabs: Array<{
      id: string;
      label: string;
      domains?: string[];
      envs?: string[];
      anchorDomain?: string;
    }>;
    domains?: string[];
    stage?: string;
  }>;
  activeTabs: Set<string>;
  tabLabels: Record<string, string>;
  exportNames: Set<string>;
  moduleToEnv: Record<string, string>;
  collapsedEnvs: Set<string>;
  /** envName → stub participant id（如 _E0） */
  collapsedStubs: Record<string, string>;
  callOwners: Record<string, string | string[]>;
  humanLabels: Set<string>;
  /** Domain.EventName：入口自检测 event */
  selfEvents: Set<string>;
  /** bar：L3 语义区间，按发射序 msg-N 对齐消息 */
  awaitSpans: Array<{
    id: string;
    waitDomain: string;
    startMessageId: string;
    endMessageId: string;
    inType: string;
  }>;
  executionTree?: ExecutionTreeNode | null;
  /** L3 stay 树：激活条与光点共用 */
  stayEdges: Array<{
    id: string;
    seq: number;
    pathId: string;
    actorId: string;
    fromMessageId: string | null;
    toMessageId: string | null;
    fromAnchor?: { kind: "message" | "interface" | "switch"; id: string } | null;
    toAnchor?: { kind: "message" | "interface" | "switch"; id: string };
    parentId: string | null;
    children: string[];
    fromEvent?: string | null;
  }>;
  /** L3 消息 morph 身份，与发射/折叠后的消息行对齐 */
  messageMorphKeys: string[];
  /** 当前打开 Stage 的 in/out（宿主右侧 Stage rail） */
  stageIOName?: string;
  stageInputs?: Array<{ domain: string; interface: string }>;
  stageOutputs?: Array<{ domain: string; interface: string; condition?: string; sourceDomain?: string; sourceEvent?: string }>;
};
