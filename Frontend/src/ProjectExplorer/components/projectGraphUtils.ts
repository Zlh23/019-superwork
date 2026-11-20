import type { ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";

export type Point = { x: number; y: number };

export type ProjectEnvironmentRelation = {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourceEnvironmentId: string;
  targetEnvironmentId: string;
  sourceExternal: boolean;
  targetExternal: boolean;
};

/** Collapse calls between the same pair of Environments into one directed project-level relation. */
export function projectEnvironmentRelations(graph: ProjectGraph): ProjectEnvironmentRelation[] {
  const environments = new Set(graph.environments.map(environment => environment.id));
  const externalEnvironments = new Set(graph.externalEnvironments.map(environment => environment.id));
  const domains = new Map(graph.domains.map(domain => [domain.id, domain]));
  const relations = new Map<string, ProjectEnvironmentRelation>();

  for (const communication of graph.communications) {
    if (communication.interfaceOwnerExternalEnvironmentId) {
      const caller = communication.callerDomainId ? domains.get(communication.callerDomainId) : undefined;
      const externalId = communication.interfaceOwnerExternalEnvironmentId;
      if (!caller || !externalEnvironments.has(externalId) || !environments.has(caller.environmentId)) continue;
      const sourceNodeId = `external-environment:${externalId}`;
      const targetNodeId = `environment:${caller.environmentId}`;
      const key = `${sourceNodeId}\u0000${targetNodeId}`;
      if (!relations.has(key)) relations.set(key, {
        id: `project-relation:${encodeURIComponent(sourceNodeId)}:${encodeURIComponent(targetNodeId)}`,
        sourceNodeId,
        targetNodeId,
        sourceEnvironmentId: externalId,
        targetEnvironmentId: caller.environmentId,
        sourceExternal: true,
        targetExternal: false,
      });
      continue;
    }
    if (!communication.definitionDomainId) continue;
    const definition = domains.get(communication.definitionDomainId);
    if (!definition || !environments.has(definition.environmentId)) continue;

    const sourceNodeId = `environment:${definition.environmentId}`;
    const caller = communication.callerDomainId ? domains.get(communication.callerDomainId) : undefined;
    const targetEnvironmentId = caller?.environmentId || communication.callerExternalEnvironmentId;
    if (!targetEnvironmentId) continue;
    const targetExternal = !caller;
    if (targetExternal ? !externalEnvironments.has(targetEnvironmentId) : !environments.has(targetEnvironmentId)) continue;
    if (!targetExternal && definition.environmentId === targetEnvironmentId) continue;

    const targetNodeId = `${targetExternal ? "external-environment" : "environment"}:${targetEnvironmentId}`;
    const key = `${sourceNodeId}\u0000${targetNodeId}`;
    if (!relations.has(key)) {
      relations.set(key, {
        id: `project-relation:${encodeURIComponent(sourceNodeId)}:${encodeURIComponent(targetNodeId)}`,
        sourceNodeId,
        targetNodeId,
        sourceEnvironmentId: definition.environmentId,
        targetEnvironmentId,
        sourceExternal: false,
        targetExternal,
      });
    }
  }

  return [...relations.values()];
}

export function safeGraphId(id: string) {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function graphDomainNodeId(id: string) {
  return `domain:${id}`;
}

export function graphInterfaceNodeId(id: string) {
  return `interface:${id}`;
}

export function graphExternalProviderInterfaceNodeId(environmentId: string, interfaceId: string) {
  return `external-provider-interface:${encodeURIComponent(environmentId)}:${encodeURIComponent(interfaceId)}`;
}

export function graphPeerInterfaceNodeId(peerId: string, interfaceId: string) {
  return `peer-interface:${encodeURIComponent(peerId)}:${encodeURIComponent(interfaceId)}`;
}

// Matches the shared --font-compact typography token used by SVG labels.
export const GRAPH_LABEL_FONT_SIZE = 10;
export const GRAPH_LABEL_LINE_HEIGHT = 13;

export function measureTextWidth(text: string, fontSize: number) {
  return [...text].reduce((width, character) => {
    if (/\s/.test(character)) return width + fontSize * .34;
    if (character.charCodeAt(0) > 255) return width + fontSize;
    if (/[ilI.,'`:;|!]/.test(character)) return width + fontSize * .34;
    if (/[MW@#%&]/.test(character)) return width + fontSize * .82;
    return width + fontSize * .57;
  }, 0);
}

export function wrapGraphLabel(text: string, maxWidth: number, fontSize = GRAPH_LABEL_FONT_SIZE) {
  const lines: string[] = [];
  let line = "";
  for (const character of [...text.trim()]) {
    if (line && measureTextWidth(line + character, fontSize) > maxWidth) {
      lines.push(line.trimEnd());
      line = character.trimStart();
    } else if (!line && /\s/.test(character)) {
      continue;
    } else {
      line += character;
    }
  }
  if (line || !lines.length) lines.push(line.trimEnd());
  return lines;
}
