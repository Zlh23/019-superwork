import { parentPort, workerData } from "node:worker_threads";
import { layoutFreePortGraphOnBackend } from "./freePortBackendEngine";
import type { FreePortBounds, FreePortGraph, FreePortLayout, FreePortLayoutSnapshot } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";
import { freePortLayoutCacheKey } from "./freePortLayoutIdentity";
import { freePortLayoutSnapshotKey } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";

type WorkerInput = { graph: FreePortGraph; key: string };
const input = workerData as WorkerInput;

function layoutWithoutEdges(graph: FreePortGraph): FreePortLayout {
  const spacing = 18;
  const headerHeight = 26;
  const positions: FreePortLayout["positions"] = {};
  const bounds: Record<string, FreePortBounds> = {};
  const ports: FreePortLayout["ports"] = {};
  const portSides: FreePortLayout["portSides"] = {};
  const portOrders: FreePortLayout["portOrders"] = {};
  const grouped = graph.nodes.filter(node => node.containerGroupId);
  const ungrouped = graph.nodes.filter(node => !node.containerGroupId);
  let x = spacing;
  const y = spacing + headerHeight + Math.max(...grouped.map(node => node.height), 0) / 2;
  for (const node of grouped) {
    positions[node.id] = { x: x + node.width / 2, y };
    bounds[node.id] = { x, y: y - node.height / 2, width: node.width, height: node.height };
    x += node.width + spacing;
  }
  const groupBounds: Record<string, FreePortBounds> = {};
  for (const group of graph.containerGroups ?? []) {
    const members = grouped.filter(node => node.containerGroupId === group.id).map(node => bounds[node.id]).filter((value): value is FreePortBounds => Boolean(value));
    if (!members.length) continue;
    const left = Math.min(...members.map(value => value.x));
    const top = Math.min(...members.map(value => value.y));
    const right = Math.max(...members.map(value => value.x + value.width));
    const bottom = Math.max(...members.map(value => value.y + value.height));
    groupBounds[group.id] = { x: left - spacing, y: top - spacing - headerHeight, width: right - left + spacing * 2, height: bottom - top + spacing * 2 + headerHeight };
  }
  const firstGroupRight = Math.max(...Object.values(groupBounds).map(value => value.x + value.width), spacing);
  x = grouped.length ? firstGroupRight + spacing : spacing;
  const ungroupedHeight = Math.max(...ungrouped.map(node => node.height), 0);
  const ungroupedY = grouped.length ? y : spacing + headerHeight + ungroupedHeight / 2;
  for (const node of ungrouped) {
    positions[node.id] = { x: x + node.width / 2, y: ungroupedY };
    bounds[node.id] = { x, y: ungroupedY - node.height / 2, width: node.width, height: node.height };
    x += node.width + spacing;
  }
  const extents = [
    ...Object.values(bounds).flatMap(value => [{ x: value.x, y: value.y }, { x: value.x + value.width, y: value.y + value.height }]),
    ...Object.values(groupBounds).flatMap(value => [{ x: value.x, y: value.y }, { x: value.x + value.width, y: value.y + value.height }]),
  ];
  const left = Math.min(...extents.map(point => point.x)) - spacing;
  const top = Math.min(...extents.map(point => point.y)) - spacing;
  const right = Math.max(...extents.map(point => point.x)) + spacing;
  const bottom = Math.max(...extents.map(point => point.y)) + spacing;
  const graphBounds = { x: left, y: top, width: right - left, height: bottom - top };
  const geometryChecks = { ok: true, pairwiseClear: true, laneClean: true, noParallelRouteOverlap: true, atMostOneIntersectionPerPair: true, portLabelsClean: true, portLabelCollisions: [], orthogonal: true, groupBoundaryClean: true, groupBoundaryViolations: [], routesClearOfNodes: true, nodesOutsideGroups: true };
  const layout: FreePortLayout = { positions, portOrders, bounds, containerGroupBounds: groupBounds, graphBounds, ports, portSides, routes: [], crossings: 0, quality: { crossings: 0, laneViolations: 0, parallelOverlapPairs: 0, multiCrossingPairs: 0, bends: 0, nodeOverlaps: 0, totalLength: 0, routeCost: 0, shapeCost: 0, aspectRatioError: 0, sideConflictPenalty: 0, directionPreferencePenalty: 0, spacingPreference: 0, compactGapPenalty: 0 }, geometryChecks, geometryFailureIds: { lane: [], orthogonal: [], node: [], group: [] }, improvingNodeSwaps: 0, improvingPortReorders: 0, totalLength: 0 };
  return layout;
}

try {
  const cacheKey = freePortLayoutCacheKey(input.graph);
  const snapshotKey = freePortLayoutSnapshotKey(input.graph);
  if (cacheKey !== input.key) throw new Error("排队期间图输入已变化，丢弃旧布局任务。");
  parentPort?.postMessage({ type: "progress", key: cacheKey, progress: { stage: "021 Algorithm B Node.js 完整布局", generation: 0, generations: 1, evaluated: 0, checked: 0, proxyScore: 0, exactCrossings: null, elapsedMs: 0 } });
  if (!input.graph.nodes.length) throw new Error("不能为没有节点的图保存布局快照。");
  if (!input.graph.edges.length) {
    const layout = layoutWithoutEdges(input.graph);
    const snapshot: FreePortLayoutSnapshot = { key: snapshotKey, result: { initial: layout, optimized: layout } };
    parentPort?.postMessage({ type: "complete", key: cacheKey, snapshot, elapsedMs: 0, scorer: "deterministic-isolated-node-layout", optimizationStopped: false });
  } else {
    const result = await layoutFreePortGraphOnBackend(
      input.graph,
      progress => parentPort?.postMessage({ type: "progress", key: cacheKey, progress }),
      incumbent => parentPort?.postMessage({
        type: "incumbent",
        key: cacheKey,
        snapshot: { key: snapshotKey, result: incumbent.result },
        score: incumbent.score,
        stage: incumbent.stage,
        elapsedMs: incumbent.elapsedMs,
        gpuCandidates: incumbent.gpuCandidates,
        exactCandidates: incumbent.exactCandidates,
        generation: incumbent.generation,
        generations: incumbent.generations,
      }),
    );
    if (result.algorithm !== "B") throw new Error(`预期 021 Algorithm B，实际返回 ${result.algorithm}。`);
    if (!result.hardValid || result.result.optimized.geometryChecks?.ok !== true) throw new Error("021 Algorithm B 后端布局未通过硬几何约束。");
    const snapshot: FreePortLayoutSnapshot = { key: snapshotKey, result: result.result };
    parentPort?.postMessage({ type: "complete", key: cacheKey, snapshot, elapsedMs: result.elapsedMs, scorer: result.gpuDevice, optimizationStopped: false });
  }
} catch (error) {
  parentPort?.postMessage({ type: "failed", key: input.key, message: error instanceof Error ? error.message : String(error) });
}
