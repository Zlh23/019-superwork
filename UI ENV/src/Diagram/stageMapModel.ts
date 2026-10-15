import { buildStageMapLayout } from "./geometry/stageMapLayout";
import type {FlowScene} from "@/Diagram/geometry/types";
import type {StageMapLayout, StageMapTabGroup, ControlPortOrder, ControlPortOrderByIdentity} from "@/Diagram/geometry/stageMapLayout";
import type {StageMapProjectionDTO, StageMapProjectionRequestDTO, ErrorEnvelope} from "../shared/bridge/appBridge";
import type {StageMapTopology, StageNavigationTarget} from "../shared/bridge/Compiler/flow/types";
export type {StageMapLayout, StageMapTabGroup, ControlPortOrder, ControlPortOrderByIdentity} from "@/Diagram/geometry/stageMapLayout";
export const PORT_R=7, EXIT_R=7, START_R=22;

/**
 * Shared production target resolution: resolve compiled port navigation
 * by exact port ID. Used by StageMap event handlers and tests.
 */
export function resolveStageMapTarget(
  layout: StageMapLayout & { parentLayout?: StageMapLayout; parentStage?: string },
  portId: string,
  layoutToUse?: StageMapLayout,
): StageNavigationTarget | undefined {
  const l = layoutToUse || layout;
  return l.ports.find(p => p.id === portId)?.navigation;
}

/**
 * Shared production exit target resolution: resolve unique exact exit
 * navigation by exit ID. Used by StageMap event handlers and tests.
 */
export function resolveExitTarget(
  exitNavigation: Record<string, StageNavigationTarget> | undefined,
  exitId: string,
): StageNavigationTarget | undefined {
  if (!exitNavigation) return undefined;
  return exitNavigation[exitId];
}

/**
 * Apply production topology root kinds to the built layout ports using exact
 * compiled input port IDs. U-14 response projection, no geometry change.
 */
function applyInputKinds(layout:StageMapLayout, topology:StageMapTopology):StageMapLayout {
 if (!topology.inputKinds) return layout;
 const updatedPorts = layout.ports.map(port => {
   const kind = topology.inputKinds[port.id];
   if (kind && kind !== port.rootKind) {
     return {...port, rootKind: kind};
   }
   return port;
 });
 return {...layout, ports: updatedPorts};
}

/**
 * Build exact exit navigation map from topology.
 * Uses canonical compiled output IDs as keys for collision-free resolution.
 * Only outputs with unique exact stage/event/condition and non-empty domain/interface are mapped.
 */
function buildExitNavigation(layout:StageMapLayout, topology:StageMapTopology):Record<string,StageNavigationTarget> {
 const exitNavigation:Record<string,StageNavigationTarget> = {};
 if (!topology.stageOuts) return exitNavigation;
 for (const exit of layout.exits) {
   const outs = topology.stageOuts[exit.stage] || [];
   // Find outputs matching this exit's stage, event label, and exact condition
   const matches = outs.filter(o =>
     o.eventLabel === exit.emitsEvent &&
     (o.condition || "") === (exit.condition || "")
   );
   // Only map if there's a unique exact match with non-empty domain/interface
   if (matches.length === 1 && matches[0].domain && matches[0].interface) {
     const match = matches[0];
     // Use canonical compiled output ID as key for collision-free resolution
     const key = topology.ids.outputs[JSON.stringify([exit.stage, exit.emitsEvent, exit.condition || ""])] || exit.id;
     exitNavigation[key] = {domain: match.domain!, interface: match.interface!};
   }
 }
 return exitNavigation;
}

export async function requestStageMap(name:string, stages:string[], parentStage:string|null, controlPortOrder:ControlPortOrder|null, signal:AbortSignal, identityOrder?:ControlPortOrderByIdentity|null):Promise<StageMapLayout & {parentLayout?:StageMapLayout;parentStage?:string;exitNavigation?:Record<string,StageNavigationTarget>;parentExitNavigation?:Record<string,StageNavigationTarget>}> {
 const request:StageMapProjectionRequestDTO={name,viewKind:'stageMap',stages,parentStage};
 if (identityOrder) { request.controlPortOrderByIdentity=identityOrder; }
 else if (controlPortOrder) { request.controlPortOrder=controlPortOrder; }
 const response=await fetch('/api/project',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
 const payload=await response.json() as StageMapProjectionDTO & Partial<ErrorEnvelope>;
 if (!response.ok) throw new Error(payload.error || 'StageMap投影失败');
 if (payload.modelVersion !== 4 || !payload.topology || !Array.isArray(payload.stages)) throw new Error('服务端缺少StageMap逻辑拓扑');
 const groups=payload.tabGroups.map(g=>({...g,stage:g.stage || ""})) as StageMapTabGroup[];
 let layout=await buildStageMapLayout(payload.stages,groups,[],payload.controlPortOrder,payload.topology,payload.controlPortOrderByIdentity);
 // U-14 response projection: apply production inputKinds by exact compiled port ID
 layout = applyInputKinds(layout, payload.topology);
 // Build exact exit navigation map (canonical output ID keys)
 const exitNavigation = buildExitNavigation(layout, payload.topology);

 let parentLayout:StageMapLayout | undefined = undefined;
 let parentExitNavigation:Record<string,StageNavigationTarget> = {};
 if (payload.parentStage) {
   // Always build parent layout when parentStage is set
   // Use parentTopology from child response if provided; otherwise request separately
   let parentTopology = payload.parentTopology as StageMapTopology | undefined;
   if (!parentTopology) {
     // Request parent page separately
     const parentRequest:StageMapProjectionRequestDTO={name,viewKind:'stageMap',stages:[payload.parentStage],parentStage:null};
     const parentResponse=await fetch('/api/project',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(parentRequest)});
     const parentPayload=await parentResponse.json() as StageMapProjectionDTO & Partial<ErrorEnvelope>;
     if (parentPayload.topology) {
       parentTopology=parentPayload.topology;
     }
   }
   if (parentTopology) {
     parentLayout=await buildStageMapLayout([payload.parentStage],groups,[],null,parentTopology);
     parentLayout=applyInputKinds(parentLayout,parentTopology);
     parentExitNavigation=buildExitNavigation(parentLayout,parentTopology);
   }
 }
 signal.throwIfAborted();
 return {...layout,parentStage:payload.parentStage || undefined,parentLayout,exitNavigation,parentExitNavigation};
}
export function stageRailPortOrder(scene:FlowScene):ControlPortOrder|null {
 const rail=scene.stageRail;
 return rail ? {stage:rail.stage,inputs:rail.inputs.map(s=>s.label),outputs:rail.outputs.map(s=>({eventLabel:s.label,condition:String(s.condition || '').trim()}))} : null;
}
/** Derive semantic identity order from StageRail sockets' exact domain/interface. */
export function stageRailPortOrderByIdentity(scene:FlowScene):ControlPortOrderByIdentity|null {
 const rail=scene.stageRail;
 if (!rail) return null;
 const inputs = rail.inputs.map(s => ({domain: s.domain, interface: s.interface}));
 const outputs = rail.outputs.map(s => ({domain: s.domain, interface: s.interface, condition: s.condition || ""}));
 return {stage: rail.stage, inputs, outputs};
}