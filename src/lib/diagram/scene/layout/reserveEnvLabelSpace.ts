import type { FlowScene } from "../types";

/** 与 environments 绘制共用的标签高度 */
export const ENV_TAG_H = 28;
/** 内容与上下 env 标签之间的空隙（上下对称） */
export const ENV_LABEL_GAP = 12;
/** 标签带总高：标签 + 空隙 */
export const ENV_LABEL_BAND = ENV_TAG_H + ENV_LABEL_GAP;

function contentYRange(
  scene: FlowScene,
  envName: string,
): { top: number; bot: number } | null {
  const members = scene.actors.filter(
    (a) =>
      a.envId === envName ||
      a.name === envName ||
      (a.kind === "env-stub" && (a.envId === envName || a.name === envName)),
  );
  if (!members.length) return null;
  let top = Infinity;
  let bot = -Infinity;
  for (const a of members) {
    top = Math.min(top, a.header.y, a.lineY1);
    bot = Math.max(bot, a.lineY2, a.header.y + a.header.height);
    if (a.footer) {
      top = Math.min(top, a.footer.y);
      bot = Math.max(bot, a.footer.y + a.footer.height);
    }
  }
  if (!Number.isFinite(top) || !Number.isFinite(bot)) return null;
  return { top, bot };
}

/**
 * 为 Environment 上下标签预留对称带，避免底标签贴死 Domain 脚/内容。
 */
export function reserveEnvLabelSpace(scene: FlowScene): void {
  let maxBottom = scene.height;
  for (const env of scene.environments) {
    const range = contentYRange(scene, env.name);
    const pad = ENV_LABEL_BAND + 4;

    if (range) {
      const wantTop = range.top - pad;
      if (wantTop < env.box.y) {
        const lift = env.box.y - wantTop;
        env.box.y = wantTop;
        env.box.height += lift;
      }
      const wantBot = range.bot + pad;
      const curBot = env.box.y + env.box.height;
      if (wantBot > curBot) {
        env.box.height += wantBot - curBot;
      }
    } else {
      const minH = pad * 2 + 48;
      if (env.box.height < minH) env.box.height = minH;
    }

    maxBottom = Math.max(maxBottom, env.box.y + env.box.height + 24);
  }
  scene.height = Math.max(scene.height, maxBottom);
}
