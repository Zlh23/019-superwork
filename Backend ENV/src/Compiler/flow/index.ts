export type {
  FlowIR,
  FlowEnv,
  FlowTab,
  FlowTabGroup,
  FlowViewModel,
  ViewState,
  CallStructure,
  CallNode,
  FlowAnnotationTarget,
} from "./types";
export { emitFromView } from "./emit";
export { project } from "./project";

// C-04 源码批注 Flow 目标投影：Compiler 内部实现，经此入口暴露。
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectSourceAnnotations } = require("./internal/sourceAnnotationProjection.cjs") as {
  projectSourceAnnotations: (
    sequenceModel: { rows?: unknown[] } | null,
    sourceMap: Array<{
      sourceFile: string;
      sourceRange: { startByte: number; endByte: number };
      compiledRange: { startByte: number; endByte: number };
    }>,
    records: Array<{
      sourceFile: string;
      key: string;
      anchorRange: { startByte: number; endByte: number };
    }>,
  ) => import("./types").FlowAnnotationTarget[];
};
export { projectSourceAnnotations };
// parse 仅服务端：请从 @backend/Compiler/flow/parse 导入
