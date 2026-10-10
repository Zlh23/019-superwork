/**
 * Project 图渲染。
 * 主路径：L3 present → SequenceModel 布局 → FlowScene → SVG。
 */

export { fitSvgToHost } from "./fitSvg";
export { PROJECT_PALETTE, DOMAIN_PALETTE, SEMANTIC } from "./palette";
export {
  layoutSceneFromSequence,
  parseSequenceGraph,
  renderSceneSvg,
  finalizeSvgViewport,
  buildSceneMeta,
} from "./scene";
export type {
  FlowScene,
  SceneMeta,
  ParsedSequenceGraph,
  RenderHandlers,
  ActorCenter,
  CallOwners,
} from "./scene";
