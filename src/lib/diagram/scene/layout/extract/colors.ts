import type { SceneMeta } from "../../types";

const DOMAIN_PALETTE = [
  "#4da3ff",
  "#ffd43b",
  "#b780ff",
  "#39d98a",
  "#ff7a90",
  "#ff9f43",
  "#4dd9d0",
  "#f472d0",
];

export function assignColors(meta: SceneMeta): Record<string, string> {
  const names = Object.keys(meta.moduleToEnv);
  const out: Record<string, string> = {};
  const used = new Set<string>();
  let i = 0;
  for (const name of names) {
    let color = DOMAIN_PALETTE[i % DOMAIN_PALETTE.length];
    while (used.has(color)) {
      color = `hsl(${(i * 47) % 360} 72% 62%)`;
      i++;
    }
    out[name] = color;
    used.add(color);
    i++;
  }
  return out;
}
