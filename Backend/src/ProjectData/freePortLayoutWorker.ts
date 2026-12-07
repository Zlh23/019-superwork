import { parentPort, workerData } from "node:worker_threads";
import { layoutFreePortGraphOnBackend } from "./freePortBackendEngine";
import type { FreePortGraph, FreePortLayoutSnapshot } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";
import { freePortLayoutCacheKey } from "./freePortLayoutIdentity";
import { freePortLayoutSnapshotKey } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";

type WorkerInput = { graph: FreePortGraph; key: string };
const input = workerData as WorkerInput;

try {
  const cacheKey = freePortLayoutCacheKey(input.graph);
  const snapshotKey = freePortLayoutSnapshotKey(input.graph);
  if (cacheKey !== input.key) throw new Error("排队期间图输入已变化，丢弃旧布局任务。");
  parentPort?.postMessage({ type: "progress", key: cacheKey, progress: { stage: "021 原生 Algorithm B 完整布局", generation: 0, generations: 1, evaluated: 0, checked: 0, proxyScore: 0, exactCrossings: null, elapsedMs: 0 } });
  const result = layoutFreePortGraphOnBackend(input.graph);
  if (result.algorithm !== "B") throw new Error(`预期 021 Algorithm B，实际返回 ${result.algorithm}。`);
  if (!result.hardValid || result.result.optimized.geometryChecks?.ok !== true) throw new Error("021 Algorithm B 后端布局未通过硬几何约束。");
  const snapshot: FreePortLayoutSnapshot = { key: snapshotKey, result: result.result };
  parentPort?.postMessage({ type: "complete", key: cacheKey, snapshot, elapsedMs: result.elapsedMs, scorer: result.gpuDevice, optimizationStopped: false });
} catch (error) {
  parentPort?.postMessage({ type: "failed", key: input.key, message: error instanceof Error ? error.message : String(error) });
}
