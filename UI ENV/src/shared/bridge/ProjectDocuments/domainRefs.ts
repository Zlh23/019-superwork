/** 文案里的 Domain.interface / Domain.interface() 引用 */

export type DomainInterfacePart =
  | { kind: "text"; value: string }
  | { kind: "domain-interface"; domain: string; interface: string; raw: string };

/** 在已知 Domain 名集合上切分；长名优先，避免短名前缀误伤 */
export function splitDomainInterfaceRefs(
  text: string,
  domainNames: string[],
): DomainInterfacePart[] {
  const src = String(text || "");
  const names = [...new Set(domainNames.filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  if (!src || !names.length) {
    return src ? [{ kind: "text", value: src }] : [];
  }
  const alt = names.map(escapeRegExp).join("|");
  const re = new RegExp(
    `\\b(${alt})\\.([A-Za-z_]\\w*)(\\(\\))?`,
    "g",
  );
  const parts: DomainInterfacePart[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) {
      parts.push({ kind: "text", value: src.slice(last, m.index) });
    }
    parts.push({
      kind: "domain-interface",
      domain: m[1],
      interface: m[2],
      raw: m[0],
    });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ kind: "text", value: src.slice(last) });
  return parts.length ? parts : [{ kind: "text", value: src }];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
