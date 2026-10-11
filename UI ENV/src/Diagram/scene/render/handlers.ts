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

export type RenderHandlers = {
  onEnvToggle?: (envName: string, ev?: Event) => void;
  /** 点击 Domain 头/脚 → 右侧打开该 Domain */
  onDomainSelect?: (target: DomainNavTarget, ev?: Event) => void;
  /** 点击接口方块 → 就地展开 / 收起 */
  onInterfaceSelect?: (target: InterfaceNavTarget, ev?: Event) => void;
};
