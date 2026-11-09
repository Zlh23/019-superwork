import {DIVIDER_SIZE_PX,findSplitDefinition,WORKBENCH_LAYOUT_TREE} from "./workspace/workbenchLayoutTree";

export {DIVIDER_SIZE_PX};
export type PersistedLayoutState = { splits: Record<string, number[]> };
const key = "superwork:layout:v1";
const clampRatio = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) ? Math.max(0.01, Math.min(0.99, value)) : fallback;

function defaults(): PersistedLayoutState {
  const splits: Record<string, number[]> = {};
  const visit = (node: typeof WORKBENCH_LAYOUT_TREE) => {
    splits[node.id] = [...node.sizes];
    node.children.forEach(child => { if ("id" in child) visit(child); else if(child.layout)visit(child.layout); });
  };
  visit(WORKBENCH_LAYOUT_TREE);
  return { splits };
}

function parseLayout(value: unknown): PersistedLayoutState | null {
  if (!value || typeof value !== "object" || !("splits" in value) || !value.splits || typeof value.splits !== "object") return null;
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

export function readPersistedLayout(): PersistedLayoutState | null {
  if (typeof window === "undefined") return null;
  try {
    return parseLayout(JSON.parse(window.localStorage.getItem(key) || "null"));
  } catch { return null; }
}

export function writePersistedLayout(state: PersistedLayoutState) {
  try { window.localStorage.setItem(key, JSON.stringify(state)); } catch { /* Storage is optional. */ }
}
