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

export type ActorKind = "module" | "export" | "port" | "env-stub" | "unknown";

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
};

export type NoteNode = {
  id: string;
  text: string;
  /** 归属参与者（按水平位置） */
  actorId: string | null;
  box: Rect;
  /** human / mount / async 等语义，影响画法 */
  role: "human" | "human-open" | "human-close" | "mount" | "async-open" | "async-close" | "await-open" | "await-close" | "event" | "method" | "substage" | "tabs-group" | "plain";
  /** event 且无入站触发 → 画 Domain 自环 */
  selfRing?: boolean;
};

export type StageNode = {
  id: string;
  label: string;
  box: Rect;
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
  /** call = 普通激活条；await = 等待条；lit = 时间轴点亮段 */
  kind?: "call" | "await" | "lit";
  /** await 时等人的 Type，如 {{Profile}}；图上不写大标签，仅作语义 */
  label?: string;
  /** lit：沿线序号（悬停光点按此序移动；树状分叉各枝续编） */
  seq?: number;
  /** lit：因果路径 id（stage|event），并行 event 各一条 */
  pathId?: string;
};

export type FlowScene = {
  width: number;
  height: number;
  environments: EnvNode[];
  actors: ActorNode[];
  messages: MessageNode[];
  notes: NoteNode[];
  stages: StageNode[];
  substages: SubStageNode[];
  tabGroups: TabGroupNode[];
  frames: FrameNode[];
  activations: ActivationNode[];
  /** 源 controlled-flow，供语义判断 */
  source: string;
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
  /** 等待条：L3 语义区间，按发射序 msg-N 对齐消息 */
  awaitSpans: Array<{
    id: string;
    waitDomain: string;
    startMessageId: string;
    endMessageId: string;
    inType: string;
  }>;
  /** L3 消息 morph 身份，与发射/折叠后的消息行对齐 */
  messageMorphKeys: string[];
};
