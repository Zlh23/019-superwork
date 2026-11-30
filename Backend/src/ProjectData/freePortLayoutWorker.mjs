import { parentPort, workerData } from "node:worker_threads";
import {
  DEFAULT_FREE_PORT_SPACING,
  freePortLayoutCanvasSize,
  layoutFreePortGraph,
  resolveFreePortGraph,
} from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout.ts";

try {
  const graph = resolveFreePortGraph(workerData.graph);
  const spacing = DEFAULT_FREE_PORT_SPACING;
  const canvas = freePortLayoutCanvasSize(graph, spacing);
  // Keep the engine's Algorithm A defaults; this is the same public layout
  // behavior used by FreePortGraphCanvas, now moved into a backend Worker.
  // Dense Environment graphs use four seed candidates and strict geometry
  // checks. The derived Project overview has no boundary Group; one seed keeps
  // its first persisted view responsive while retaining Algorithm A routing.
  const result = layoutFreePortGraph(graph, {
    ...canvas,
    spacing,
    seedCount: workerData.seedCount,
  });
  const geometry = result.optimized.geometryChecks;
  if (!geometry?.ok || !geometry.pairwiseClear || !geometry.laneClean || !geometry.portLabelsClean || !geometry.orthogonal || !geometry.groupBoundaryClean) {
    throw new Error("算法 A Project/Environment 快照未通过几何验收，已拒绝保存");
  }
  parentPort?.postMessage({ snapshot: { key: workerData.key, result } });
} catch (error) {
  parentPort?.postMessage({ error: error instanceof Error ? error.message : String(error) });
}
