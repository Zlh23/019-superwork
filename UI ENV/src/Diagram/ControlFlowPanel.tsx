"use client";
import {useCallback, useState} from "react";
import type {ContextController} from "@/Context/useContextController";
import type {ControlPortOrder, ControlPortOrderByIdentity} from "./stageMapModel";
import {FlowDiagram} from "./FlowDiagram";
import {MarkdownView} from "@/Documents/components/MarkdownView";
import {TypeHoverProvider,TypeHoverScope} from "@/Documents/components/TypeHover";
export function ControlFlowPanel({context:workspace,onStagePortOrder,onStagePortOrderByIdentity}:{context:ContextController;onStagePortOrder:(order:ControlPortOrder | null)=>void;onStagePortOrderByIdentity:(order:ControlPortOrderByIdentity | null)=>void}) {
 const payload=workspace.project; const ir=payload?.ir;
 const activeScope=ir?.stageScopes?.find(scope=>scope.stage===workspace.activeStage);
 const runtimeEvents=ir?.handlerGroups?.find(group=>group.stage===workspace.activeStage);
 const runtimeEventId=runtimeEvents?.tabs.find(tab=>workspace.activeTabs.includes(tab.id))?.id || runtimeEvents?.tabs[0]?.id || "";
 return <>
            <div className="workbench-pane-caption">
              <span>CONTROL</span>
              <small>{activeScope?.rootKind === "scope" ? "阶段作用域内的事件处理" : "阶段内的调用与事件"}</small>
              {runtimeEvents ? (
                <label>触发事件 <select aria-label="触发事件" value={runtimeEventId} onChange={(event) => workspace.selectRuntimeEvent(event.target.value)}>
                  {runtimeEvents.tabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
                </select></label>
              ) : null}
            </div>
            <div className="workbench-pane-body">
              {payload?.hasFlow && ir ? (
                <div className="diagram-section-canvas">
                  <TypeHoverProvider catalog={workspace.types}>
                    <TypeHoverScope className="h-full min-h-0">
                      <FlowDiagram
                        projectName={payload.name}
                        ir={ir}
                        source={payload.source || ""}
                        viewState={{
                          openStages: workspace.openStages,
                          activeTabs: workspace.activeTabs,
                          collapsedEnvs: workspace.collapsedEnvs,
                        }}
                        onEnvToggle={workspace.handleEnvToggle}
                        onDomainSelect={workspace.selectDomain}
                        onInterfaceSelect={workspace.selectInterface}
                        onVisibleInterfacesChange={workspace.setVisibleInterfaces}
                        expandedInterface={workspace.expandedInterface}
                        onStagePortOrder={onStagePortOrder}
                        onStagePortOrderByIdentity={onStagePortOrderByIdentity}
                      />
                    </TypeHoverScope>
                  </TypeHoverProvider>
                </div>
              ) : (
                <p className="workbench-empty text-sm text-zinc-500">
                  {workspace.loading ? "正在加载…" : "无 Control 图"}
                </p>
              )}
            </div>
 </>;
}

export interface DiagramPortOrderState {
  projectName: string;
  order: ControlPortOrder | null;
  orderByIdentity: ControlPortOrderByIdentity | null;
}

export type DiagramPortOrderAction =
  | {type: "SET_ORDER"; projectName: string; order: ControlPortOrder | null}
  | {type: "SET_IDENTITY_ORDER"; projectName: string; order: ControlPortOrderByIdentity | null}
  | {type: "SET_PROJECT"; projectName: string};

export function diagramPortOrderReducer(state: DiagramPortOrderState, action: DiagramPortOrderAction): DiagramPortOrderState {
  switch (action.type) {
    case "SET_PROJECT": {
      // Project switched: discard stale order, establish new project identity
      if (action.projectName === state.projectName) return state;
      return {projectName: action.projectName, order: null, orderByIdentity: null};
    }
    case "SET_ORDER": {
      if (action.projectName !== state.projectName) return state;
      if (action.order === null) return {...state, order: null, orderByIdentity: null};
      if (JSON.stringify(state.order) === JSON.stringify(action.order)) return state;
      return {...state, order: action.order, orderByIdentity: null};
    }
    case "SET_IDENTITY_ORDER": {
      if (action.projectName !== state.projectName) return state;
      if (action.order === null) return {...state, order: null, orderByIdentity: null};
      if (JSON.stringify(state.orderByIdentity) === JSON.stringify(action.order)) return state;
      return {...state, order: null, orderByIdentity: action.order};
    }
    default: return state;
  }
}

/** 两张图的局部展示协调；不能修改编译端口集合。 */
export function useDiagramPortOrder(projectName: string) {
 const [state,setState] = useState<DiagramPortOrderState>({projectName,order:null,orderByIdentity:null});
 const currentState = state.projectName === projectName
  ? state
  : {projectName,order:null,orderByIdentity:null};
 const onStagePortOrder = useCallback((order:ControlPortOrder|null)=>{
  setState(current=>diagramPortOrderReducer(
   current.projectName === projectName ? current : {projectName,order:null,orderByIdentity:null},
   {type:"SET_ORDER",projectName,order},
  ));
 },[projectName]);
 const onStagePortOrderByIdentity = useCallback((order:ControlPortOrderByIdentity|null)=>{
  setState(current=>diagramPortOrderReducer(
   current.projectName === projectName ? current : {projectName,order:null,orderByIdentity:null},
   {type:"SET_IDENTITY_ORDER",projectName,order},
  ));
 },[projectName]);
 return {controlPortOrder:currentState.order,controlPortOrderByIdentity:currentState.orderByIdentity,onStagePortOrder,onStagePortOrderByIdentity};
}
