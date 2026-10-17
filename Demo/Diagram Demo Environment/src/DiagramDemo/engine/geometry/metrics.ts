export const UI_FONT_SIZE = 15;
export const ENV_TAG_H = 28;
export function estimateLabelWidth(text: string, fontSize = UI_FONT_SIZE): number {
  return Math.max(String(text || "").length * (fontSize * 0.58), fontSize * 1.6);
}

export const ENV_LABEL_GAP = 18;
