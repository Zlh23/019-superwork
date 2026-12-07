import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { FreePortGraph, FreePortLayoutResult } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";

type NativeAlgorithmBResponse = {
  contractVersion: number;
  algorithm: string;
  result: FreePortLayoutResult;
  elapsedMs: number;
  gpuDevice: string;
  gpuElapsedMs: number;
  gpuCandidates: number;
  exactCandidates: number;
  hardValid: boolean;
};

type NativeAlgorithmBEngine = {
  layoutJson(request: string): string;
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

/** Run the complete 021 native Algorithm B pipeline, including exact routing and refinement. */
export function layoutFreePortGraphOnBackend(graph: FreePortGraph): NativeAlgorithmBResponse {
  const request = {
    contractVersion: 1,
    graph,
    options: { spacing: 18, seed: 90_210, population: 512, generations: 6, finalists: 8 },
  };
  return JSON.parse(getEngine().layoutJson(JSON.stringify(request))) as NativeAlgorithmBResponse;
}
