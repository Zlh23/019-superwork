export type DomainNavTarget = {
  envName: string;
  domain: string;
};

export type InterfaceNavTarget = {
  envName: string;
  domain: string;
  /** 接口短名或签名，如 start / start() */
  interface: string;
};

export type ExpandedInterface = {
  envName: string;
  domain: string;
  interface: string;
};

export type InterfaceExpandStep = {
  kind: "pseudo" | "call" | "note";
  text: string;
  depth?: number;
};

export type RenderHandlers = {
  onEnvToggle?: (envName: string, ev?: Event) => void;
  onStageToggle?: (stageLabel: string, ev?: Event) => void;
  onSubStageToggle?: (substageId: string, ev?: Event) => void;
  onTabSelect?: (tabId: string, ev?: Event) => void;
  /** 点击 Domain 头/脚 → 右侧打开该 Domain */
  onDomainSelect?: (target: DomainNavTarget, ev?: Event) => void;
  /** 点击接口方块 → 就地展开 / 收起 */
  onInterfaceSelect?: (target: InterfaceNavTarget, ev?: Event) => void;
  /** 当前就地展开的接口 */
  expandedInterface?: ExpandedInterface | null;
  /** 接口体步骤（$ / call），时序内联展开用 */
  getInterfaceExpandSteps?: (target: ExpandedInterface) => InterfaceExpandStep[];
};
