/** 工作台 chrome：左栏宽度 + 右栏概览/STAGES 高度比 */
export const LAYOUT_STORAGE_KEY = "my-ai-workspace:layout";
/** @deprecated 旧上下抽屉键；读取时仅用于迁移 */
export const DRAWERS_STORAGE_KEY = "my-ai-workspace:drawers";

export type PersistedLayoutState = {
  /** 左栏（文档）宽度比例 */
  mainSplit: number;
  /** 右栏最上（项目概览）高度比例 */
  stagesSplit: number;
  /** 右栏中间（STAGES）高度比例；CONTROL 占剩余 */
  controlSplit: number;
  /** Layout 左栏：ENV 概览 | Domain 框 */
  envSplit: number;
  /** Layout 左栏：Domain 概览 | 内容 */
  domainSplit: number;
  /** Layout 左栏：设计描述 | 方法区 */
  designSplit: number;
};

export const ENV_SPLIT_MIN = 0.16;
export const ENV_SPLIT_MAX = 0.58;
export const ENV_SPLIT_DEFAULT = 0.3;
export const DOMAIN_SPLIT_MIN = 0.09;
export const DOMAIN_SPLIT_MAX = 0.62;
export const DOMAIN_SPLIT_DEFAULT = 0.34;
export const DESIGN_SPLIT_MIN = 0.22;
export const DESIGN_SPLIT_MAX = 0.7;
export const DESIGN_SPLIT_DEFAULT = 0.42;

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

export function clampMainSplit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(0.72, Math.max(0.28, n));
}

export function clampEnvSplit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return ENV_SPLIT_DEFAULT;
  return Math.min(ENV_SPLIT_MAX, Math.max(ENV_SPLIT_MIN, n));
}

export function clampDomainSplit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DOMAIN_SPLIT_DEFAULT;
  return Math.min(DOMAIN_SPLIT_MAX, Math.max(DOMAIN_SPLIT_MIN, n));
}

export function clampDesignSplit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DESIGN_SPLIT_DEFAULT;
  return Math.min(DESIGN_SPLIT_MAX, Math.max(DESIGN_SPLIT_MIN, n));
}

/** 右栏各层最小高度比例；拖某一条分割线不得越过邻格下限去挤第三格。 */
export const OVERVIEW_SPLIT_MIN = 0.12;
export const OVERVIEW_SPLIT_MAX = 0.4;
export const STAGES_PANE_MIN = 0.18;
export const CONTROL_PANE_MIN = 0.22;

export function clampStagesSplit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.22;
  return Math.min(OVERVIEW_SPLIT_MAX, Math.max(OVERVIEW_SPLIT_MIN, n));
}

/** 中间 STAGES 高度；上限保证 CONTROL 不低于 CONTROL_PANE_MIN。 */
export function clampControlSplit(value: unknown, stagesSplit = 0.22): number {
  const n = Number(value);
  const overview = clampStagesSplit(stagesSplit);
  const max = Math.max(STAGES_PANE_MIN, 1 - overview - CONTROL_PANE_MIN);
  if (!Number.isFinite(n)) return Math.min(0.48, max);
  return Math.min(max, Math.max(STAGES_PANE_MIN, n));
}

/**
 * 上横线：只改概览|STAGES，冻结 CONTROL。
 * `y` 为指针相对右栏顶的比例。
 */
export function splitOverviewStages(
  y: unknown,
  overview: number,
  stages: number,
): { overview: number; stages: number } {
  const bottom = Math.max(
    CONTROL_PANE_MIN,
    1 - clampStagesSplit(overview) - clampControlSplit(stages, overview),
  );
  const topBlock = Math.max(OVERVIEW_SPLIT_MIN + STAGES_PANE_MIN, 1 - bottom);
  const raw = Number(y);
  const boundary = Number.isFinite(raw)
    ? Math.min(topBlock - STAGES_PANE_MIN, Math.max(OVERVIEW_SPLIT_MIN, raw))
    : overview;
  return {
    overview: boundary,
    stages: topBlock - boundary,
  };
}

/**
 * 下横线：只改 STAGES|CONTROL，冻结概览。
 * `y` 为指针相对右栏顶的比例。
 */
export function splitStagesControl(
  y: unknown,
  overview: number,
): { overview: number; stages: number } {
  const frozen = clampStagesSplit(overview);
  const raw = Number(y);
  const boundary = Number.isFinite(raw)
    ? Math.min(1 - CONTROL_PANE_MIN, Math.max(frozen + STAGES_PANE_MIN, raw))
    : frozen + STAGES_PANE_MIN;
  return {
    overview: frozen,
    stages: boundary - frozen,
  };
}

/** @deprecated 兼容旧测试名 */
export function clampStageSplit(value: unknown): number {
  return clampStagesSplit(value);
}

/** @deprecated 兼容旧测试名 */
export function clampRightSplit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.38;
  return Math.min(0.7, Math.max(0.2, n));
}

export function readPersistedLayout(): PersistedLayoutState | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(LAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedLayoutState> & {
        rightSplit?: number;
        stageSplit?: number;
      };
      const stagesSplit = clampStagesSplit(
        parsed.stagesSplit ?? parsed.stageSplit ?? 0.22,
      );
      const controlSplit = clampControlSplit(
        parsed.controlSplit ?? (parsed.rightSplit != null ? 1 - Number(parsed.rightSplit) : 0.48),
        stagesSplit,
      );
      return {
        mainSplit: clampMainSplit(parsed.mainSplit),
        stagesSplit,
        controlSplit,
        envSplit: clampEnvSplit(parsed.envSplit),
        domainSplit: clampDomainSplit(parsed.domainSplit),
        designSplit: clampDesignSplit(parsed.designSplit),
      };
    }
    const legacy = store.getItem(DRAWERS_STORAGE_KEY);
    if (!legacy) return null;
    const old = JSON.parse(legacy) as { stageSplit?: number };
    const stagesSplit = clampStagesSplit(old.stageSplit ?? 0.22);
    return {
      mainSplit: 0.5,
      stagesSplit,
      controlSplit: clampControlSplit(0.48, stagesSplit),
      envSplit: ENV_SPLIT_DEFAULT,
      domainSplit: DOMAIN_SPLIT_DEFAULT,
      designSplit: DESIGN_SPLIT_DEFAULT,
    };
  } catch {
    return null;
  }
}

/** 部分更新 layout；未给出的字段保留盘上/默认值，避免工作台与 Docs 分栏互相覆盖。 */
export function writePersistedLayout(
  state: Partial<PersistedLayoutState>,
): void {
  const store = storage();
  if (!store) return;
  try {
    const prev = readPersistedLayout();
    const stagesSplit = clampStagesSplit(
      state.stagesSplit ?? prev?.stagesSplit ?? 0.22,
    );
    store.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({
        mainSplit: clampMainSplit(state.mainSplit ?? prev?.mainSplit ?? 0.5),
        stagesSplit,
        controlSplit: clampControlSplit(
          state.controlSplit ?? prev?.controlSplit ?? 0.48,
          stagesSplit,
        ),
        envSplit: clampEnvSplit(state.envSplit ?? prev?.envSplit),
        domainSplit: clampDomainSplit(state.domainSplit ?? prev?.domainSplit),
        designSplit: clampDesignSplit(state.designSplit ?? prev?.designSplit),
      }),
    );
  } catch {
    /* ignore */
  }
}
