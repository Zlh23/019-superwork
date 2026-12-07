import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { CandidateScorerInput, CandidateScorerOutput } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/algorithmGpu/freePortLayoutGpu";

type NativeCandidate = { score: number; feasible: boolean };
type NativeScoreResponse = { elapsedMs: number; gpuDevice: string; candidates: NativeCandidate[] };
type NativeAlgorithmBEngine = {
  scoreCandidatesJson(request: string): string;
};
type NativeAlgorithmBModule = {
  AlgorithmBEngine: new () => NativeAlgorithmBEngine;
};

const nativeEnginePath = fileURLToPath(new URL(
  "../../../Frontend/vendor/021-FAE/Frontend Engine/Backend Engine/native/algorithm_b_backend_native.node",
  import.meta.url,
));
const require = createRequire(import.meta.url);
let engine: NativeAlgorithmBEngine | undefined;

function getEngine(): NativeAlgorithmBEngine {
  if (!engine) {
    const nativeModule = require(nativeEnginePath) as NativeAlgorithmBModule;
    engine = new nativeModule.AlgorithmBEngine();
  }
  return engine;
}

/** Score Algorithm B candidates on 021's native wgpu engine; exact routing stays in 021. */
export function scoreFreePortCandidatesOnBackend(input: CandidateScorerInput): CandidateScorerOutput {
  const nodeRects = Array.from({ length: input.nodeCount }, (_, index) => [
    input.nodeData[index * 4],
    input.nodeData[index * 4 + 1],
    input.nodeData[index * 4 + 2],
    input.nodeData[index * 4 + 3],
  ] as [number, number, number, number]);
  const edgePairs = Array.from({ length: input.edgePairs.length / 2 }, (_, index) => [
    input.edgePairs[index * 2],
    input.edgePairs[index * 2 + 1],
  ] as [number, number]);
  const response = JSON.parse(getEngine().scoreCandidatesJson(JSON.stringify({
    nodeRects,
    groupMembers: Array.from(input.groupMembers, member => member > 0.5),
    edgePairs,
    candidateCount: input.population,
    seed: input.seed,
    sigma: input.sigma,
    spacing: input.spacing,
    center: [input.center.x, input.center.y],
  }))) as NativeScoreResponse;

  return {
    scores: Float32Array.from(response.candidates, candidate => candidate.score),
    valid: Uint8Array.from(response.candidates, candidate => candidate.feasible ? 1 : 0),
    renderer: response.gpuDevice,
    elapsedMs: response.elapsedMs,
  };
}
