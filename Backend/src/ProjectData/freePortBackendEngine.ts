import { layoutFreePortGraphGpu, type AlgorithmGpuResult, type GpuLayoutProgress, type Options } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/algorithmGpu/freePortLayoutGpu";
import { scoreFreePortCandidatesOnNode } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/algorithmGpu/freePortLayoutNodeScorer";
import type { FreePortGraph } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";

export type NodeAlgorithmBResponse = AlgorithmGpuResult & { algorithm: "B" };

/** Execute the shared 021 Algorithm B in the Node.js backend without a native addon. */
export async function layoutFreePortGraphOnBackend(
  graph: FreePortGraph,
  onProgress?: (progress: GpuLayoutProgress) => void,
  onIncumbent?: Options["onIncumbent"],
): Promise<NodeAlgorithmBResponse> {
  const result = await layoutFreePortGraphGpu(graph, {
    spacing: 18,
    seed: 90_210,
    population: 512,
    generations: 6,
    finalists: 8,
    maxRuntimeMs: 600_000,
    candidateScorer: scoreFreePortCandidatesOnNode,
    onProgress,
    onIncumbent,
  });
  return { ...result, algorithm: "B" };
}
