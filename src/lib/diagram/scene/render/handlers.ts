export type DomainNavTarget = {
  envName: string;
  domain: string;
};

export type MethodNavTarget = {
  envName: string;
  domain: string;
  /** 方法短名或签名，如 start / start() */
  method: string;
};

export type RenderHandlers = {
  onEnvToggle?: (envName: string, ev?: Event) => void;
  onStageToggle?: (stageLabel: string, ev?: Event) => void;
  onSubStageToggle?: (substageId: string, ev?: Event) => void;
  onTabSelect?: (tabId: string, ev?: Event) => void;
  /** 点击 Domain 头/脚 → 右侧打开该 Domain */
  onDomainSelect?: (target: DomainNavTarget, ev?: Event) => void;
  /** 点击方法方块 → 右侧打开该方法 */
  onMethodSelect?: (target: MethodNavTarget, ev?: Event) => void;
};
