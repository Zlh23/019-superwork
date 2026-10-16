"use client";
import {useCallback, useState} from "react";
import type {ContextController} from "@/Context/useContextController";
import type {ControlPortOrder, ControlPortOrderByIdentity} from "./stageMapModel";
import {FlowDiagram} from "./FlowDiagram";
import {TypeHoverProvider,TypeHoverScope} from "@/Documents/components/TypeHover";
import {InterfaceExplanation} from "@/Documents/components/InterfaceExplanation";
export function ControlFlowPanel({context:workspace,onStagePortOrder,onStagePortOrderByIdentity}:{context:ContextController;onStagePortOrder:(order:ControlPortOrder | null)=>void;onStagePortOrderByIdentity:(order:ControlPortOrderByIdentity | null)=>void}) {
 const payload=workspace.project; const ir=payload?.ir;
 const documentView=workspace.documentView;
 const selectedEnv=payload?.environments.find((env)=>env.name===documentView.activeName);
 const selectedDomain=selectedEnv?.parts.domains.find((domain)=>domain.name===documentView.sectionId);
 const selectedAspect=selectedDomain?.documents?.find((doc)=>`__document__:${doc.id}`===documentView.designTab) || selectedDomain?.documents?.[0];
 const ownedInterfaces=selectedAspect?.implementedInterfaces || [];
 const selectedInterfaceSig=ownedInterfaces.includes(documentView.ifaceSig) ? documentView.ifaceSig : ownedInterfaces[0] || "";
 const selectedInterface=selectedDomain?.interfaces.find((iface)=>iface.sig===selectedInterfaceSig) || null;
 const selectedAspectSourceFiles=selectedAspect?.sourceClaims
  ? selectedAspect.sourceClaims.map((claim)=>claim.path)
  : [...new Set([...(selectedAspect?.resolvedImplementationFiles || []), ...(selectedAspect?.implementationFiles || [])])];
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
              <div className="control-flow-layout">
                  <aside
                    className="control-pseudocode-pane"
                    aria-label="选中接口的伪代码"
                    data-env={selectedEnv?.name}
                    data-domain={selectedDomain?.name}
                  >
                    <header className="control-pseudocode-caption">
                      <span>伪代码</span>
                      {selectedInterface ? <small>{selectedInterface.sig}</small> : null}
                    </header>
                    <div className="control-pseudocode-scroll">
                      {selectedInterface ? (
                        <TypeHoverProvider catalog={workspace.types}>
                          <TypeHoverScope className="h-full min-h-0">
                            <InterfaceExplanation iface={selectedInterface} sourceFiles={selectedAspectSourceFiles} />
                          </TypeHoverScope>
                        </TypeHoverProvider>
                      ) : (
                        <p className="workbench-empty text-sm text-zinc-500">选择接口查看伪代码</p>
                      )}
                    </div>
                  </aside>
                  <div className="control-diagram-pane diagram-section-canvas">
                    {payload?.hasFlow && ir ? (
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
                    ) : (
                      <p className="workbench-empty text-sm text-zinc-500">
                        {workspace.loading ? "正在加载…" : "无 Control 图"}
                      </p>
                    )}
                  </div>
              </div>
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
