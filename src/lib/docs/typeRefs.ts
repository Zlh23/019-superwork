/** `{{Type}}` / `«Type»` 是文档里固定的 Type 标记位 */

export const TYPE_REF_RE =
  /\{\{\s*([A-Za-z_][\w]*)\s*\}\}|«\s*([A-Za-z_][\w]*)\s*»/g;

export type EnvTypeEntry = {
  name: string;
  markdown: string;
  /** 定义该 Type 的 Environment 名 */
  envName?: string;
};
export type TypesCatalog = Record<string, EnvTypeEntry>;

export type TypeRefPart =
  | { kind: "text"; value: string }
  | { kind: "type"; name: string };

export function splitTypeRefs(text: string): TypeRefPart[] {
  const src = String(text || "");
  if (!src) return [];
  const parts: TypeRefPart[] = [];
  let last = 0;
  const re = new RegExp(TYPE_REF_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) {
      parts.push({ kind: "text", value: src.slice(last, m.index) });
    }
    parts.push({ kind: "type", name: m[1] || m[2] });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ kind: "text", value: src.slice(last) });
  return parts.length ? parts : [{ kind: "text", value: src }];
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 把纯文本里的 Type 标记换成可悬停的 span（源码用 {{Name}}，界面只显示 Name） */
export function markTypeRefsHtml(text: string): string {
  return splitTypeRefs(text)
    .map((p) => {
      if (p.kind === "text") return escapeHtml(p.value);
      const n = escapeHtml(p.name);
      return `<span class="type-ref" data-type="${n}">${n}</span>`;
    })
    .join("");
}

/** 在已生成的 HTML 字符串里再包一层 Type 标记（不碰标签本身；界面不显示括号） */
export function markTypeRefsInHtml(html: string): string {
  return String(html || "").replace(TYPE_REF_RE, (_all, a, b) => {
    const name = a || b;
    const n = escapeHtml(name);
    return `<span class="type-ref" data-type="${n}">${n}</span>`;
  });
}

export function mergeTypeCatalogs(
  ...catalogs: Array<TypesCatalog | null | undefined>
): TypesCatalog {
  const out: TypesCatalog = Object.create(null);
  for (const c of catalogs) {
    if (!c) continue;
    for (const [k, v] of Object.entries(c)) {
      if (v && !out[k]) out[k] = v;
    }
  }
  return out;
}
