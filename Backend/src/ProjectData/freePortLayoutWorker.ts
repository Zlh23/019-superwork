import { parentPort, workerData } from "node:worker_threads";
import { layoutFreePortGraphGpu } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/algorithmGpu/freePortLayoutGpu";
import { scoreFreePortCandidatesOnBackend } from "./freePortBackendScorer";
import { freePortLayoutSnapshotKey, type FreePortGraph, type FreePortLayoutSnapshot } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";

type WorkerInput = { graph: FreePortGraph; key: string };
const input = workerData as WorkerInput;

try {
  const key = freePortLayoutSnapshotKey(input.graph);
  if (key !== input.key) throw new Error("排队期间图输入已变化，丢弃旧布局任务。");
  const result = await layoutFreePortGraphGpu(input.graph, {
    spacing: undefined,
    seed: 90210,
    population: 512,
    generations: 6,
    finalists: 24,
    maxCompactionEvaluations: 128,
    maxPortOrderEvaluations: 4,
    maxRuntimeMs: 10 * 60 * 1000,
    candidateScorer: scoreFreePortCandidatesOnBackend,
    onProgress: progress => parentPort?.postMessage({ type: "progress", key, progress }),
    onIncumbent: checkpoint => {
      const snapshot: FreePortLayoutSnapshot = { key, result: checkpoint.result };
      parentPort?.postMessage({ type: "incumbent", key, snapshot, score: checkpoint.score, stage: checkpoint.stage, elapsedMs: checkpoint.elapsedMs, gpuCandidates: checkpoint.gpuCandidates, exactCandidates: checkpoint.exactCandidates, generation: checkpoint.generation, generations: checkpoint.generations });
    },
  });
  if (!result.hardValid) throw new Error("Algorithm B 后端布局未通过硬几何约束。");
  const snapshot: FreePortLayoutSnapshot = { key, result: result.result };
  parentPort?.postMessage({ type: "complete", key, snapshot, elapsedMs: result.elapsedMs, scorer: result.gpuDevice, optimizationStopped: result.optimizationStopped });
} catch (error) {
  parentPort?.postMessage({ type: "failed", key: input.key, message: error instanceof Error ? error.message : String(error) });
}
