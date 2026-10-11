export const UI_FONT_SIZE = 15;
export const ENV_TAG_H = 28;
export function estimateLabelWidth(text: string, fontSize = UI_FONT_SIZE): number {
  return Math.max(String(text || "").length * (fontSize * 0.58), fontSize * 1.6);
}

export function fitActorTagBox(
  box: { x: number; y: number; width: number; height: number },
  name: string,
  centerX: number,
  role: "header" | "footer",
): { x: number; y: number; width: number; height: number } {
  const tagH = 26;
  const tagW = Math.max(52, Math.min(box.width, name.length * 8.6 + 20));
  if (role === "header") {
    // 底边贴原盒底 → 与 lineY1 相接
    return {
      x: centerX - tagW / 2,
      y: box.y + Math.max(0, box.height - tagH),
      width: tagW,
      height: tagH,
    };
  }
  // footer：顶边贴原盒顶 → 与 lineY2 相接
  return {
    x: centerX - tagW / 2,
    y: box.y,
    width: tagW,
    height: tagH,
  };
}

export const ENV_LABEL_GAP = 18;
export const ENV_LABEL_BAND = ENV_TAG_H + ENV_LABEL_GAP;
