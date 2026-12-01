"use client";

import { useMemo, type CSSProperties } from "react";
import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { environmentFreePortGraph, environmentGroupLabelColor } from "../graphAdapters/environmentFreePortGraph";
import { PersistentFreePortGraphCanvas } from "./PersistentFreePortGraphCanvas";

type EnvironmentGraphSpaceCanvasProps = {
  projectKey: string;
  graph: ProjectGraph;
  environmentId: string;
  onSelectEnvironment?: (environmentName: string) => void;
  onSelectDomain?: (domainId: string) => void;
  onSelectInterface?: (interfaceId: string) => void;
};

export function EnvironmentGraphSpaceCanvas({ projectKey, graph, environmentId, onSelectEnvironment, onSelectDomain, onSelectInterface }: EnvironmentGraphSpaceCanvasProps) {
  const model = useMemo(() => environmentFreePortGraph(graph, environmentId), [graph, environmentId]);
  const onSelect = (selection: { kind: "node" | "port"; id: string }) => {
    if (selection.kind === "port") {
      const interfaceId = model.portInterfaces.get(selection.id);
      if (interfaceId) onSelectInterface?.(interfaceId);
      return;
    }
    const target = model.nodeSelections.get(selection.id);
    if (target?.kind === "domain") onSelectDomain?.(target.id);
    else if (target?.kind === "environment" && target.name) onSelectEnvironment?.(target.name);
  };
  const name = graph.environments.find(item => item.id === environmentId)?.name || environmentId;
  const groupLabelColor = environmentGroupLabelColor(graph, environmentId);
  return <div className="project-graph__free-port-environment" style={{ "--environment-group-label-color": groupLabelColor } as CSSProperties}>
    <PersistentFreePortGraphCanvas projectKey={projectKey} scope={`environment:${environmentId}`} graph={model.graph} ariaLabel={`${name} Environment 关系图`} onSelect={onSelect}/>
  </div>;
}
