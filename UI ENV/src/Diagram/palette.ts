/**
 * 图面颜色契约（唯一来源）。
 *
 * 全项目十六色按色相约 22.5° 均分（H≈0…337.5，S≈72%，L≈62%），深色底可辨。
 * 语义四色从中拎出；Domain 只用其余十二色，互不占用。
 *
 * 色相序（°）：
 *   0 红 · 22.5 朱红 · 45 琥珀 · 67.5 黄 · 90 黄绿 · 112.5 绿 ·
 *   135 翠绿 · 157.5 青绿 · 180 青 · 202.5 天蓝 · 225 靛蓝 · 247.5 靛紫 ·
 *   270 紫 · 292.5 品红 · 315 粉 · 337.5 玫红
 */

/** 十六色主表（色相序；勿打乱下标语义约定） */
export const PROJECT_PALETTE = [
  "#ef4444", // 0°   红
  "#f97316", // 22.5° 朱红
  "#fbbf24", // 45°  琥珀
  "#eab308", // 67.5° 黄（比琥珀更绿，拉开）
  "#a3e635", // 90°  黄绿
  "#39d98a", // 112.5° 绿
  "#10b981", // 135° 翠绿
  "#14b8a6", // 157.5° 青绿
  "#22d3ee", // 180° 青
  "#0ea5e9", // 202.5° 天蓝
  "#6366f1", // 225° 靛蓝（偏紫，避开天蓝）
  "#8b5cf6", // 247.5° 靛紫
  "#b780ff", // 270° 紫
  "#d946ef", // 292.5° 品红
  "#f472d0", // 315° 粉
  "#fb7185", // 337.5° 玫红
] as const;

/** 语义四色：红/绿状态点；天蓝=选中+Stage 输入；琥珀=Stage 输出 */
export const SEMANTIC = {
  statusFail: PROJECT_PALETTE[0],
  statusPass: PROJECT_PALETTE[5],
  stageOut: PROJECT_PALETTE[2],
  /** 选中高亮；与 stageIn 同色 */
  select: PROJECT_PALETTE[9],
  stageIn: PROJECT_PALETTE[9],
} as const;

export type SemanticColor = (typeof SEMANTIC)[keyof typeof SEMANTIC];

const SEMANTIC_SET = new Set<string>([
  SEMANTIC.statusFail,
  SEMANTIC.statusPass,
  SEMANTIC.stageOut,
  SEMANTIC.select,
  SEMANTIC.stageIn,
]);

/** Domain 十二色：主表去掉语义四色后的剩余，仍保持色相序 */
export const DOMAIN_PALETTE = PROJECT_PALETTE.filter(
  (hex) => !SEMANTIC_SET.has(hex),
) as unknown as readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
