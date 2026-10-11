import type { FlowScene } from "./types";
export type VisibleInterface = {envName:string; domain:string; interface:string};
export function visibleInterfacesFromScene(scene:FlowScene):VisibleInterface[] {
  return [...new Map(scene.notes.filter(note=>note.role === "interface" && note.interfaceTarget).map(note=>[JSON.stringify(note.interfaceTarget),note.interfaceTarget!] as const)).values()];
}
