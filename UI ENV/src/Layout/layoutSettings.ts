/** Shared browser chrome preferences for workbench and document dividers. */
export const LAYOUT_STORAGE_KEY = "my-ai-workspace:layout";
/** @deprecated Old drawer key, read only for one-time migration. */
export const DRAWERS_STORAGE_KEY = "my-ai-workspace:drawers";
export const LAYOUT_STORAGE_VERSION = 2;

export type PersistedLayoutState = {
  /** Format 2 stores the actual STAGES share of the area below the project selector. */
  version: 2;
  mainSplit: number;
  documentSplit: number;
  controlSplit: number;
  envSplit: number;
  domainSplit: number;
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

/** The single right-side divider keeps both panes above their minimum shares. */
export const STAGES_PANE_MIN = 0.18;
export const CONTROL_PANE_MIN = 0.22;
export const CONTROL_SPLIT_MIN = STAGES_PANE_MIN;
export const CONTROL_SPLIT_MAX = 1 - CONTROL_PANE_MIN;
export const CONTROL_SPLIT_DEFAULT = 0.48;
export const MAIN_SPLIT_MIN = 0.28;
export const MAIN_SPLIT_MAX = 0.72;
export const MAIN_SPLIT_DEFAULT = 0.5;
export const DOCUMENT_SPLIT_MIN = 0.3;
export const DOCUMENT_SPLIT_MAX = 0.75;
export const DOCUMENT_SPLIT_DEFAULT = 0.58;
export const DIVIDER_SIZE_PX = 8;

/** Convert the pointer's divider-center coordinate to the panes-only ratio. */
export function splitRatioFromDividerCenter(
  position: number,
  size: number,
  dividerSize = DIVIDER_SIZE_PX,
): number {
  return (position - dividerSize / 2) / (size - dividerSize);
}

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

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function clampMainSplit(value: unknown): number {
  return clamp(value, MAIN_SPLIT_MIN, MAIN_SPLIT_MAX, MAIN_SPLIT_DEFAULT);
}

export function clampDocumentSplit(value: unknown): number {
  return clamp(value, DOCUMENT_SPLIT_MIN, DOCUMENT_SPLIT_MAX, DOCUMENT_SPLIT_DEFAULT);
}

export function clampControlSplit(value: unknown): number {
  return clamp(value, CONTROL_SPLIT_MIN, CONTROL_SPLIT_MAX, CONTROL_SPLIT_DEFAULT);
}

export function clampEnvSplit(value: unknown): number {
  return clamp(value, ENV_SPLIT_MIN, ENV_SPLIT_MAX, ENV_SPLIT_DEFAULT);
}

export function clampDomainSplit(value: unknown): number {
  return clamp(value, DOMAIN_SPLIT_MIN, DOMAIN_SPLIT_MAX, DOMAIN_SPLIT_DEFAULT);
}

export function clampDesignSplit(value: unknown): number {
  return clamp(value, DESIGN_SPLIT_MIN, DESIGN_SPLIT_MAX, DESIGN_SPLIT_DEFAULT);
}

type StoredLayout = Partial<PersistedLayoutState> & {
  /** Legacy format: overview share followed by an absolute STAGES boundary. */
  stagesSplit?: number;
  stageSplit?: number;
  rightSplit?: number;
};

function toCurrentLayout(value: StoredLayout): PersistedLayoutState {
  const isCurrent = value.version === LAYOUT_STORAGE_VERSION;
  let controlSplit: number;
  if (isCurrent) {
    controlSplit = clampControlSplit(value.controlSplit);
  } else {
    const overview = clamp(value.stagesSplit ?? value.stageSplit ?? 0.22, 0.12, 0.4, 0.22);
    const legacyStagesBoundary = value.controlSplit ?? (
      value.rightSplit == null ? 0.48 : 1 - Number(value.rightSplit)
    );
    const finiteBoundary = Number.isFinite(Number(legacyStagesBoundary))
      ? Number(legacyStagesBoundary)
      : 0.48;
    // The old Overview pane is gone; preserve the relative STAGES/CONTROL split.
    controlSplit = clampControlSplit(finiteBoundary / (1 - overview));
  }
  return {
    version: LAYOUT_STORAGE_VERSION,
    mainSplit: clampMainSplit(value.mainSplit),
    documentSplit: clampDocumentSplit(value.documentSplit),
    controlSplit,
    envSplit: clampEnvSplit(value.envSplit),
    domainSplit: clampDomainSplit(value.domainSplit),
    designSplit: clampDesignSplit(value.designSplit),
  };
}

export function readPersistedLayout(): PersistedLayoutState | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(LAYOUT_STORAGE_KEY);
    if (raw) return toCurrentLayout(JSON.parse(raw) as StoredLayout);

    const legacy = store.getItem(DRAWERS_STORAGE_KEY);
    if (!legacy) return null;
    const old = JSON.parse(legacy) as { stageSplit?: number };
    return toCurrentLayout({
      mainSplit: MAIN_SPLIT_DEFAULT,
      stagesSplit: old.stageSplit,
      controlSplit: 0.48,
      envSplit: ENV_SPLIT_DEFAULT,
      domainSplit: DOMAIN_SPLIT_DEFAULT,
      designSplit: DESIGN_SPLIT_DEFAULT,
    });
  } catch {
    return null;
  }
}

/** Partial updates preserve the other domain-owned ratios in the shared key. */
export function writePersistedLayout(state: Partial<PersistedLayoutState>): void {
  const store = storage();
  if (!store) return;
  try {
    const previous = readPersistedLayout();
    const next = toCurrentLayout({
      version: LAYOUT_STORAGE_VERSION,
      mainSplit: state.mainSplit ?? previous?.mainSplit ?? MAIN_SPLIT_DEFAULT,
      documentSplit: state.documentSplit ?? previous?.documentSplit ?? DOCUMENT_SPLIT_DEFAULT,
      controlSplit: state.controlSplit ?? previous?.controlSplit ?? CONTROL_SPLIT_DEFAULT,
      envSplit: state.envSplit ?? previous?.envSplit ?? ENV_SPLIT_DEFAULT,
      domainSplit: state.domainSplit ?? previous?.domainSplit ?? DOMAIN_SPLIT_DEFAULT,
      designSplit: state.designSplit ?? previous?.designSplit ?? DESIGN_SPLIT_DEFAULT,
    });
    store.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Browser storage can be unavailable or quota constrained. */
  }
}
