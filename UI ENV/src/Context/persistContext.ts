import {normalizeReviewDomain} from "./legacyNavigation.ts";
import type { FlowIR } from "../shared/bridge/Compiler/flow/types";
import {
  DEFAULT_FLOW_LAYER,
  defaultStageForLayer,
  resolveFlowLayer,
  stagesInLayer,
} from "../shared/bridge/Compiler/flow/flowLayers";
import type {
  WorkspaceFocus,
  WorkspaceViewState,
} from "./model.ts";

export const VIEW_STORAGE_PREFIX = "my-ai-workspace:view:";
type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

function storage(): StorageLike | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function viewStorageKey(projectName: string): string {
  return VIEW_STORAGE_PREFIX + String(projectName || "").trim();
}

export function usesStageDirectory(ir: FlowIR | null | undefined): boolean {
  return Object.keys(ir?.stageParents || {}).length > 0 || Boolean(ir?.pendingDesigns?.some(item => item.kind === "stage"));
}

export function defaultViewForIr(ir: FlowIR | null | undefined): WorkspaceViewState {
  const activeFlowLayer = DEFAULT_FLOW_LAYER;
  const stage = usesStageDirectory(ir)
    ? (ir?.stages || []).find(stage => !ir?.stageParents?.[stage]) || null
    : defaultStageForLayer(activeFlowLayer, ir?.stages || []);
  const tabs = ([...(ir?.tabGroups || []), ...(ir?.handlerGroups || [])])
    .filter((group) => !stage || group.stage === stage)
    .map((group) => group.tabs[0]?.id)
    .filter((id): id is string => Boolean(id));
  return {
    openStages: stage ? [stage] : [],
    activeFlowLayer,
    activeTabs: tabs,
    collapsedEnvs: [],
    focus: null,
  };
}

function knownEnvs(ir: FlowIR | null | undefined): Set<string> {
  return new Set((ir?.envs || []).map((env) => env.name).filter(Boolean));
}

function allTabIds(ir: FlowIR | null | undefined): Set<string> {
  const ids = new Set<string>();
  for (const group of [...(ir?.tabGroups || []), ...(ir?.handlerGroups || [])]) {
    for (const tab of group.tabs || []) {
      if (tab.id) ids.add(tab.id);
    }
  }
  return ids;
}

/** 相对当前 FlowIR 丢弃失效身份；必要时补默认 Stage/tab */
export function sanitizeViewState(
  raw: Partial<WorkspaceViewState> | null | undefined,
  ir: FlowIR | null | undefined,
): WorkspaceViewState {
  const fallback = defaultViewForIr(ir);
  if (!raw) return fallback;

  const stages = new Set(ir?.stages || []);
  const openStages = (raw.openStages || []).filter((s) => stages.has(s));
  const activeFlowLayer = resolveFlowLayer(raw.activeFlowLayer, openStages);
  const layerStages = usesStageDirectory(ir) ? (ir?.stages || []) : stagesInLayer(activeFlowLayer, ir?.stages || []);
  let stage =
    openStages.find((s) => layerStages.includes(s)) || layerStages[0] || null;
  // 本层无 Stage（如生命层尚未声明入口）时保持空，不回落到其他层
  if (!stage && !layerStages.length && activeFlowLayer === DEFAULT_FLOW_LAYER) {
    stage = fallback.openStages[0] || null;
  }

  const tabIds = allTabIds(ir);
  let activeTabs = (raw.activeTabs || []).map(id => {
    if (tabIds.has(id)) return id;
    const migrated = id.replace(/\|Annotation\./g, "|Review.");
    return tabIds.has(migrated) ? migrated : id;
  }).filter((id) => tabIds.has(id));
  if (stage) {
    for (const group of [...(ir?.tabGroups || []), ...(ir?.handlerGroups || [])].filter((g) => g.stage === stage)) {
      const hasActive = group.tabs.some((t) => activeTabs.includes(t.id));
      if (!hasActive && group.tabs[0]?.id) {
        activeTabs = [...activeTabs.filter((id) => !group.tabs.some((t) => t.id === id)), group.tabs[0].id];
      }
    }
  }
  if (!activeTabs.length) activeTabs = fallback.activeTabs;

  const envs = knownEnvs(ir);
  const collapsedEnvs = (raw.collapsedEnvs || []).filter((name) => envs.has(name));

  let focus: WorkspaceFocus | null = null;
  if (raw.focus?.envName && envs.has(raw.focus.envName)) {
    const candidate = raw.focus;
    const previousDomain = String(candidate.domain || "").trim();
    const migratedDomain = normalizeReviewDomain(previousDomain, candidate.envName);
    const domain = !ir?.moduleEnv?.[previousDomain] && ir?.moduleEnv?.[migratedDomain] ? migratedDomain : previousDomain;
    // Docs Domain 名以文档为准；IR moduleEnv 有则校验归属，无则仍保留焦点
    const mappedEnv = domain ? ir?.moduleEnv?.[domain] : "";
    const domainOk = !domain || !mappedEnv || mappedEnv === candidate.envName;
    if (domainOk) {
      focus = {
        envName: candidate.envName,
        domain,
        interface: String(candidate.interface || "").trim(),
        internalFile: String(candidate.internalFile || "").trim(),
        rev: (Number(candidate.rev) || 0) + 1,
      };
    }
  }

  return {
    openStages: stage ? [stage] : [],
    activeFlowLayer,
    activeTabs,
    collapsedEnvs,
    focus,
  };
}

export function readPersistedView(projectName: string): WorkspaceViewState | null {
  const key = viewStorageKey(projectName);
  if (!key.endsWith(":") && !projectName) return null;
  const store = storage();
  if (!store || !projectName) return null;
  try {
    const raw = store.getItem(viewStorageKey(projectName));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceViewState> & {
      environmentFocus?: { envName?: string; domain?: string; ifaceSig?: string; designTab?: string; rev?: number };
    };
    if (!parsed || typeof parsed !== "object") return null;
    return {
      openStages: Array.isArray(parsed.openStages) ? parsed.openStages.map(String) : [],
      activeFlowLayer:
        parsed.activeFlowLayer == null ? null : String(parsed.activeFlowLayer),
      activeTabs: Array.isArray(parsed.activeTabs) ? parsed.activeTabs.map(String) : [],
      collapsedEnvs: Array.isArray(parsed.collapsedEnvs)
        ? parsed.collapsedEnvs.map(String)
        : [],
      focus: parsed.focus
        ? {
            envName: String(parsed.focus.envName || ""),
            domain: String(parsed.focus.domain || ""),
            interface: String(parsed.focus.interface || ""),
            internalFile: String(parsed.focus.internalFile || ""),
            rev: Number(parsed.focus.rev) || 0,
          }
        : parsed.environmentFocus
        ? {
            envName: String(parsed.environmentFocus.envName || ""),
            domain: String(parsed.environmentFocus.domain || ""),
            interface: String(parsed.environmentFocus.ifaceSig || ""),
            internalFile: String(parsed.environmentFocus.designTab || ""),
            rev: Number(parsed.environmentFocus.rev) || 0,
          }
        : null,
    };
  } catch {
    return null;
  }
}

export function writePersistedView(
  projectName: string,
  view: WorkspaceViewState,
): void {
  const store = storage();
  if (!store || !projectName) return;
  try {
    store.setItem(
      viewStorageKey(projectName),
      JSON.stringify({
        openStages: view.openStages,
        activeFlowLayer: view.activeFlowLayer,
        activeTabs: view.activeTabs,
        collapsedEnvs: view.collapsedEnvs,
        focus: view.focus
          ? {
              envName: view.focus.envName,
              domain: view.focus.domain || "",
              interface: view.focus.interface || "",
              internalFile: view.focus.internalFile || "",
              rev: view.focus.rev || 0,
            }
          : null,
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

/** 同名重载优先内存；否则读盘；皆无则默认 */
export function resolveViewOnAccept(args: {
  projectName: string;
  ir: FlowIR | null | undefined;
  previousProjectName: string | null | undefined;
  memory: WorkspaceViewState | null | undefined;
}): WorkspaceViewState {
  const same =
    Boolean(args.previousProjectName) &&
    args.previousProjectName === args.projectName;
  if (same && args.memory) {
    return sanitizeViewState(args.memory, args.ir);
  }
  const persisted = readPersistedView(args.projectName);
  if (persisted) return sanitizeViewState(persisted, args.ir);
  return defaultViewForIr(args.ir);
}
