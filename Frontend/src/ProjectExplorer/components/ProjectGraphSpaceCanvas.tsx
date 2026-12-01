"use client";

import { useMemo } from "react";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { projectFreePortGraph } from "../graphAdapters/projectFreePortGraph";
import { PersistentFreePortGraphCanvas } from "./PersistentFreePortGraphCanvas";

export function ProjectGraphSpaceCanvas({ projectKey, graph, onSelectEnvironment }: { projectKey: string; graph: ProjectGraph; onSelectEnvironment?: (environmentName: string) => void }) {
  const model = useMemo(() => projectFreePortGraph(graph), [graph]);
  const onSelect = (selection: { kind: "node" | "port"; id: string }) => {
    if (selection.kind !== "node") return;
    const id = selection.id.startsWith("environment:") ? selection.id.slice("environment:".length) : undefined;
    const name = id ? model.environmentNames.get(id) : undefined;
    if (name) onSelectEnvironment?.(name);
  };
  return <div className="project-graph__free-port-project">
    <PersistentFreePortGraphCanvas projectKey={projectKey} scope="project" graph={model.graph} ariaLabel="项目图：Environment 及其通信关系" onSelect={onSelect}/>
  </div>;
}
