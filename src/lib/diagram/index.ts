/**
 * Project 图渲染。
 * 主路径：L3 present → Mermaid 布局 → FlowScene → 自有 SVG。
 */

export { prepareMermaidTypes } from "./prepareTypes";
export { fitSvgToHostWidth } from "./fitSvg";
export {
  layoutSceneFromMermaid,
  renderSceneSvg,
  finalizeSvgViewport,
  buildSceneMeta,
} from "./scene";
export type {
  FlowScene,
  SceneMeta,
  RenderHandlers,
  ActorCenter,
  CallOwners,
} from "./scene";
