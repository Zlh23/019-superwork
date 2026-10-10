/** Environment 标签文字：Domain 色序列 → 渐变（仅 1 色则纯色） */

/** 单色时返回色值；多色返回 CSS linear-gradient（下方 DocTabs 用） */
export function cssEnvLabelText(colors: string[]): {
  kind: "solid" | "gradient";
  value: string;
} | null {
  const list = (colors || []).filter(Boolean);
  if (!list.length) return null;
  if (list.length === 1) {
    return { kind: "solid", value: list[0] };
  }
  const stops = list
    .map((c, i) => {
      const pct = (i / (list.length - 1)) * 100;
      return `${c} ${pct}%`;
    })
    .join(", ");
  return { kind: "gradient", value: `linear-gradient(90deg, ${stops})` };
}

function parseCssColor(input: string): [number, number, number] | null {
  const s = String(input || "").trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) {
      h = h
        .split("")
        .map((c) => c + c)
        .join("");
    }
    return [
      Number.parseInt(h.slice(0, 2), 16),
      Number.parseInt(h.slice(2, 4), 16),
      Number.parseInt(h.slice(4, 6), 16),
    ];
  }
  const rgb = s.match(
    /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i,
  );
  if (rgb) {
    return [
      Number(rgb[1]),
      Number(rgb[2]),
      Number(rgb[3]),
    ];
  }
  return null;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): string {
  const u = Math.min(1, Math.max(0, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * u);
  const g = Math.round(a[1] + (b[1] - a[1]) * u);
  const bl = Math.round(a[2] + (b[2] - a[2]) * u);
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * 沿 Domain 色序采样；图上用实色 tspan，避免 SVG 缩小后 url(#gradient) 掉色。
 */
export function sampleEnvTextColors(
  colors: string[],
  count: number,
): string[] {
  const list = (colors || []).filter(Boolean);
  if (count <= 0) return [];
  if (!list.length) return Array.from({ length: count }, () => "#e8eaed");
  if (list.length === 1) {
    return Array.from({ length: count }, () => list[0]);
  }
  const parsed = list.map(parseCssColor);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const pos = t * (list.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(list.length - 1, i0 + 1);
    const local = pos - i0;
    const c0 = parsed[i0];
    const c1 = parsed[i1];
    if (c0 && c1) out.push(mixRgb(c0, c1, local));
    else out.push(list[i0] || list[0]);
  }
  return out;
}
