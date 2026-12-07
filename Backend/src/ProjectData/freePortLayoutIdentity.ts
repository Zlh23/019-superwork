import { freePortLayoutSnapshotKey, type FreePortGraph } from "../../../Frontend/vendor/021-FAE/Frontend Engine/src/ArchitectureEngine/packages/frontend-engine-ui/src/graph/freePortLayout";

// Keep persisted layouts distinct from snapshots produced by the former TS orchestration path.
export const FREE_PORT_LAYOUT_ENGINE_VERSION = "algorithm-b-node-native-v15-wider-joint-push-budget";

export function freePortLayoutCacheKey(graph: FreePortGraph): string {
  return `${FREE_PORT_LAYOUT_ENGINE_VERSION}:${freePortLayoutSnapshotKey(graph)}`;
}
