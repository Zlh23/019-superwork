import {DIVIDER_SIZE_PX,findSplitDefinition,WORKBENCH_LAYOUT_TREE} from "./workspace/workbenchLayoutTree";

export {DIVIDER_SIZE_PX};
export type PersistedLayoutState = { splits: Record<string, number[]> };
const key = "my-ai-workspace:alpha-1.4:layout";
const clampRatio = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) ? Math.max(0.01, Math.min(0.99, value)) : fallback;

function defaults(): PersistedLayoutState {
  const splits: Record<string, number[]> = {};
  const visit = (node: typeof WORKBENCH_LAYOUT_TREE) => {
    splits[node.id] = [...node.sizes];
    node.children.forEach(child => { if ("id" in child) visit(child); });
  };
  visit(WORKBENCH_LAYOUT_TREE);
  return { splits };
}

function migrate(value: Record<string, unknown>): PersistedLayoutState {
  if (value.splits && typeof value.splits === "object") {
    const splits = {...defaults().splits};
    for (const [id, raw] of Object.entries(value.splits as Record<string, unknown>)) {
      const definition = findSplitDefinition(id);
      if (!definition || !Array.isArray(raw) || raw.length !== definition.sizes.length) continue;
      const next = raw.map((item, index) => clampRatio(item, definition.sizes[index]));
      const total = next.reduce((sum, item) => sum + item, 0);
      if (total > 0) splits[id] = next.map(item => item / total);
    }
    return {splits};
  }

  // Convert the previous per-component ratios into the new declarative split map.
  const main = clampRatio(value.mainSplit, 0.72);
  const document = clampRatio(value.documentSplit, 0.45);
  const initial = defaults();
  initial.splits.workspace = [main * document, main * (1 - document), 1 - main];
  initial.splits.environmentContent = [clampRatio(value.envSplit, 0.3), 1 - clampRatio(value.envSplit, 0.3)];
  initial.splits.interfaceSource = [clampRatio(value.interfaceSplit, 0.42), 1 - clampRatio(value.interfaceSplit, 0.42)];
  initial.splits.interfacePanel = [clampRatio(value.interfaceHeight, 0.22), 1 - clampRatio(value.interfaceHeight, 0.22)];
  return initial;
}

export function readPersistedLayout(): PersistedLayoutState | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || "null");
    return value && typeof value === "object" ? migrate(value) : null;
  } catch { return null; }
}

export function writePersistedLayout(state: PersistedLayoutState) {
  try { window.localStorage.setItem(key, JSON.stringify(state)); } catch { /* Storage is optional. */ }
}
