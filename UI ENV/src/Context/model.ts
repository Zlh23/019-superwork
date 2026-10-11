import {normalizeReviewDomain} from "./legacyNavigation.ts";
import type { EnvironmentDoc } from "@/Documents/components/EnvironmentPanel";
import type { ProjectDocView } from "@/Documents/components/ProjectOverviewCard";
import type { FlowIR } from "../shared/bridge/Compiler/flow";

export type TestDirectory = {title:string; source:string; focus:FocusInput | null; passed:number; total:number; tests:Array<{title:string;input:string;expected:string;note:string;status:string}>; children:TestDirectory[]};

export type WorkspaceProject = {
  testTree?: TestDirectory;
  name: string;
  path?: string;
  source: string;
  hasFlow: boolean;
  errors: string[];
  warnings: string[];
  ir: FlowIR | null;
  error?: string;
  projectDoc: ProjectDocView | null;
  environments: EnvironmentDoc[];
};

export type InterfaceSelection = {
  envName: string;
  domain: string;
  interface: string;
};

/** 工作台唯一的导航身份；越靠后的字段存在时，前面的父级必须同时存在。 */
export type WorkspaceFocus = {
  testId?: string;
  envName: string;
  /** 空或省略 = Environment 概览 */
  domain?: string;
  /** 内部设计页签 id（含 __document__: 前缀） */
  internalFile?: string;
  /** 对外 Interface 签名；存在时由当前内部文件实现 */
  interface?: string;
  rev: number;
};

export type FocusInput = {
  testId?: string;
  envName: string;
  domain?: string;
  internalFile?: string;
  interface?: string;
};

export type AnnotationNavigationTarget = FocusInput & {
  stage?: string;
  elementId?: string;
  flowElementId?: string;
  stepId?: string;
};

export type AnnotationNavigation = {
  stage?: string;
  stageTabId?: string;
  focus: FocusInput | null;
};

const bareInterface = (value: string) => String(value || "")
  .replace(/^(?:interface|method)\s+/i, "")
  .replace(/\s*·\s*.*$/, "")
  .split("(")[0]
  .trim();

const environmentIdentity = (value: string) => String(value || "")
  .trim()
  .replace(/\s*ENV$/i, "")
  .trim()
  .toLowerCase();

/** 把 Agent 的宽松语义目标解析为工作台真实使用的 Stage/tab 与文档页签身份。 */
export function resolveAnnotationNavigation(
  project: WorkspaceProject | null,
  target: AnnotationNavigationTarget,
): AnnotationNavigation {
  const ir = project?.ir;
  const env = project?.environments.find((item) =>
    environmentIdentity(item.name) === environmentIdentity(target.envName));
  const requestedDomain = target.domain || "";
  const migratedDomain = normalizeReviewDomain(requestedDomain, target.envName);
  const domainName = env?.parts.domains.some(item => item.name === requestedDomain) ? requestedDomain : migratedDomain;
  const domain = env?.parts.domains.find((item) => item.name === domainName);
  const wantedInterface = bareInterface(target.interface || "");
  const interfaceSig = wantedInterface
    ? domain?.interfaces.find((item) => bareInterface(item.sig) === wantedInterface)?.sig || target.interface || ""
    : "";

  const wantedFile = String(target.internalFile || "").replace(/^__document__:/, "");
  const explicitDocument = wantedFile
    ? domain?.documents?.find((doc) =>
        doc.id === wantedFile || doc.title === wantedFile || doc.path === wantedFile ||
        doc.path.split(/[\\/]/).pop()?.replace(/\.md$/i, "") === wantedFile.replace(/\.md$/i, ""))
    : undefined;
  const owningDocument = wantedInterface
    ? domain?.documents?.find((doc) =>
        (doc.implementedInterfaces || []).some((sig) => bareInterface(sig) === wantedInterface))
    : undefined;
  const document = explicitDocument || owningDocument;

  let stage = target.stage || "";
  let stageTabId = "";
  if (!stage && target.domain) {
    const groups = ir?.tabGroups || [];
    const exact = groups.find((group) => group.tabs.some((tab) =>
      tab.anchorDomain === domainName && wantedInterface && bareInterface(tab.label) === wantedInterface));
    const containing = exact || groups.find((group) =>
      group.tabs.some((tab) => tab.anchorDomain === domainName || tab.domains?.includes(domainName)) ||
      group.domains?.includes(domainName));
    stage = containing?.stage || "";
    const tab = containing?.tabs.find((item) =>
      item.anchorDomain === domainName && wantedInterface && bareInterface(item.label) === wantedInterface)
      || containing?.tabs.find((item) => item.anchorDomain === domainName)
      || containing?.tabs[0];
    stageTabId = tab?.id || "";
  } else if (stage) {
    const group = ir?.tabGroups?.find((item) => item.stage === stage);
    stageTabId = group?.tabs.find((item) => item.anchorDomain === domainName)?.id || group?.tabs[0]?.id || "";
  }

  return {
    stage: stage || undefined,
    stageTabId: stageTabId || undefined,
    focus: env
      ? {
          envName: env.name,
          domain: domain?.name || "",
          internalFile: document ? `__document__:${document.id}` : "",
          interface: interfaceSig,
        }
      : null,
  };
}

export type WorkspaceViewState = {
  openStages: string[];
  /** StageMap 顶层流程层（协作 / 生命） */
  activeFlowLayer: string | null;
  activeTabs: string[];
  collapsedEnvs: string[];
  focus: WorkspaceFocus | null;
};

export function sameInterface(
  current: InterfaceSelection | null,
  target: InterfaceSelection,
): boolean {
  if (!current || current.envName !== target.envName || current.domain !== target.domain) {
    return false;
  }
  const wanted = target.interface.replace(/\(\)\s*$/, "").trim();
  const currentName = current.interface.replace(/\(.*$/, "").trim();
  return current.interface === target.interface || currentName === wanted;
}

/** 只有最细粒度确实到达 Interface 时，Focus 才能投影为图上的展开身份。 */
export function interfaceSelectionFromFocus(
  focus: WorkspaceFocus | null,
): InterfaceSelection | null {
  if (!focus?.domain || !focus.interface) return null;
  return {
    envName: focus.envName,
    domain: focus.domain,
    interface: focus.interface,
  };
}
