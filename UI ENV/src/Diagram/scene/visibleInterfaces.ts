import type { FlowScene } from "./types";

export type VisibleInterface = {
  envName: string;
  domain: string;
  interface: string;
};

export function visibleInterfacesFromScene(scene: FlowScene): VisibleInterface[] {
  const actors = new Map(scene.actors.map((actor) => [actor.id, actor]));
  const environments = new Map(scene.environments.map((environment) => [environment.id, environment]));
  const found = new Map<string, VisibleInterface>();
  for (const note of scene.notes) {
    if (note.role !== "interface" || !note.actorId) continue;
    const actor = actors.get(note.actorId);
    const environment = actor ? environments.get(actor.envId) : null;
    if (!actor || !environment) continue;
    const interfaceName = note.text.replace(/^(?:interface|method)\s+/i, "").trim();
    const target = { envName: environment.name, domain: actor.name, interface: interfaceName };
    found.set(`${target.envName}|${target.domain}|${target.interface}`, target);
  }
  return [...found.values()];
}

function interfaceName(value: string): string {
  return String(value || "")
    .replace(/^(?:interface|method)\s+/i, "")
    .split("(")[0]
    .trim();
}

export function sceneHasExpandedInterface(
  scene: FlowScene,
  target: VisibleInterface,
): boolean {
  const actors = new Map(scene.actors.map((actor) => [actor.id, actor]));
  const environments = new Map(scene.environments.map((environment) => [environment.id, environment]));
  return scene.notes.some((note) => {
    if (note.role !== "interface" || !note.expand || !note.actorId) return false;
    const actor = actors.get(note.actorId);
    const environment = actor ? environments.get(actor.envId) : null;
    return Boolean(
      actor &&
      environment &&
      environment.name === target.envName &&
      actor.name === target.domain &&
      interfaceName(note.text) === interfaceName(target.interface),
    );
  });
}
