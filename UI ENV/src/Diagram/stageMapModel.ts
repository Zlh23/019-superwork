import { buildStageMapLayout } from "./geometry/stageMapLayout";
import type {FlowScene} from "@/Diagram/geometry/types";
import type {StageMapLayout, StageMapTabGroup, ControlPortOrder} from "@/Diagram/geometry/stageMapLayout";
import type {StageMapProjectionDTO, StageMapProjectionRequestDTO, ErrorEnvelope} from "../shared/bridge/appBridge";
import type {StageMapTopology} from "../shared/bridge/Compiler/flow/types";
export type {StageMapLayout, StageMapTabGroup, ControlPortOrder} from "@/Diagram/geometry/stageMapLayout";
export const PORT_R=7, EXIT_R=7, START_R=22;
export async function requestStageMap(name:string, stages:string[], parentStage:string|null, controlPortOrder:ControlPortOrder|null, signal:AbortSignal):Promise<StageMapLayout & {parentLayout?:StageMapLayout;parentStage?:string}> {
 const request:StageMapProjectionRequestDTO={name,viewKind:'stageMap',stages,parentStage,controlPortOrder};
 const response=await fetch('/api/project',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
 const payload=await response.json() as StageMapProjectionDTO & Partial<ErrorEnvelope>;
 if (!response.ok) throw new Error(payload.error || 'StageMap投影失败');
 if (payload.modelVersion !== 4 || !payload.topology || !Array.isArray(payload.stages)) throw new Error('服务端缺少StageMap逻辑拓扑');
 const groups=payload.tabGroups.map(g=>({...g,stage:g.stage || ""})) as StageMapTabGroup[];
 const layout=await buildStageMapLayout(payload.stages,groups,[],payload.controlPortOrder,payload.topology);
 const parentLayout=payload.parentStage ? await buildStageMapLayout([payload.parentStage],groups,[],null,payload.parentTopology as StageMapTopology | undefined) : undefined;
 signal.throwIfAborted();
 return {...layout,parentStage:payload.parentStage || undefined,parentLayout};
}
export function stageRailPortOrder(scene:FlowScene):ControlPortOrder|null {
 const rail=scene.stageRail;
 return rail ? {stage:rail.stage,inputs:rail.inputs.map(s=>s.label),outputs:rail.outputs.map(s=>({eventLabel:s.label,condition:String(s.condition || '').trim()}))} : null;
}
