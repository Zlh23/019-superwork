import { DOMAIN_PALETTE } from "./palette.ts";

export { DOMAIN_PALETTE, SEMANTIC } from "./palette.ts";

/**
 * 只取真实 Domain 名。折叠时 moduleToEnv 会多出 stub id、ENV 显示名，那些不参与赋色。
 */
export function realDomainNames(
  moduleToEnv: Record<string, string> | null | undefined,
  collapsedStubs?: Record<string, string> | null,
): string[] {
  const map = moduleToEnv || {};
  const stubIds = new Set(Object.values(collapsedStubs || {}));
  return Object.keys(map).filter((name) => {
    if (stubIds.has(name)) return false;
    // project() 会写 moduleToEnv[envName] = envName，不是 Domain
    if (map[name] === name) return false;
    return true;
  });
}

/** 按名字排序后赋色；同一组 Domain 名 → 永远同一套色 */
export function colorsForDomains(names: string[]): Record<string, string> {
  const unique = [...new Set(names.filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  const out: Record<string, string> = {};
  const used = new Set<string>();
  let i = 0;
  for (const name of unique) {
    let color = DOMAIN_PALETTE[i % DOMAIN_PALETTE.length];
    while (used.has(color)) {
      // 语义四色与色板禁区：溢出时跳开红/绿/天蓝/琥珀附近
      color = `hsl(${(i * 41 + 15) % 360} 70% 62%)`;
      i++;
    }
    out[name] = color;
    used.add(color);
    i++;
  }
  return out;
}

export function colorForDomain(
  name: string,
  among: string[] = [name],
): string {
  if (!name) return "#9aa4b2";
  return colorsForDomains(among)[name] || "#9aa4b2";
}

export function assignColors(meta: { moduleToEnv: Record<string, string>; collapsedStubs?: Record<string, string> }): Record<string, string> {
  return colorsForDomains(
    realDomainNames(meta.moduleToEnv, meta.collapsedStubs),
  );
}

/** 某 ENV 标签用的色序：该 ENV 下真实 Domain，声明序；色值来自全项目固定表 */
export function domainColorsForEnvName(
  envName: string,
  moduleToEnv?: Record<string, string> | null,
  collapsedStubs?: Record<string, string> | null,
): string[] {
  const map = moduleToEnv || {};
  const all = realDomainNames(map, collapsedStubs);
  const palette = colorsForDomains(all);
  const stubIds = new Set(Object.values(collapsedStubs || {}));
  const declared = Object.keys(map).filter(
    (d) => map[d] === envName && d !== envName && !stubIds.has(d),
  );
  return declared.map((n) => palette[n]).filter(Boolean);
}
