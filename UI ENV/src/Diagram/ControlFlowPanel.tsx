"use client";
import {useCallback, useState} from "react";
import type {ContextController} from "@/Context/useContextController";
import type {ControlPortOrder} from "./stageMapModel";
import {FlowDiagram} from "./FlowDiagram";
import {MarkdownView} from "@/Documents/components/MarkdownView";
import {TypeHoverProvider,TypeHoverScope} from "@/Documents/components/TypeHover";
export function ControlFlowPanel({context:workspace,onStagePortOrder}:{context:ContextController;onStagePortOrder:(order:ControlPortOrder | null)=>void}) {
 const payload=workspace.project; const ir=payload?.ir;
 const pendingFlow=ir?.pendingDesigns?.find(item=>(item.kind==="stage" || item.kind==="control") && item.name===workspace.activeStage);
 const activeScope=ir?.stageScopes?.find(scope=>scope.stage===workspace.activeStage);
 const runtimeEvents=ir?.handlerGroups?.find(group=>group.stage===workspace.activeStage);
 const runtimeEventId=runtimeEvents?.tabs.find(tab=>workspace.activeTabs.includes(tab.id))?.id || runtimeEvents?.tabs[0]?.id || "";
 return <>
            <div className="workbench-pane-caption">
              <span>CONTROL</span>
              <small>{pendingFlow ? "Pending · 待确定设计" : activeScope?.rootKind === "scope" ? "阶段作用域内的事件处理" : "阶段内的调用与事件"}</small>
              {runtimeEvents ? (
                <label>触发事件 <select aria-label="触发事件" value={runtimeEventId} onChange={(event) => workspace.selectRuntimeEvent(event.target.value)}>
                  {runtimeEvents.tabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
                </select></label>
              ) : null}
            </div>
            <div className="workbench-pane-body">
              {pendingFlow ? (
                <section className="pending-design" data-pending-stage={pendingFlow.name} aria-label="Pending Control Flow"><div className="pending-design-label">Pending · {pendingFlow.name}</div><MarkdownView markdown={pendingFlow.markdown} /></section>
              ) : payload?.hasFlow && ir ? (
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

/** 两张图的局部展示协调；不能修改编译端口集合。 */
export function useDiagramPortOrder(projectName: string) {
 const [state,setState] = useState<{projectName:string;order:ControlPortOrder|null}>({projectName,order:null});
 const onStagePortOrder = useCallback((order:ControlPortOrder|null)=>{
  setState(current=>current.projectName===projectName && JSON.stringify(current.order)===JSON.stringify(order) ? current : {projectName,order});
 },[projectName]);
 return {controlPortOrder:state.projectName===projectName ? state.order : null,onStagePortOrder};
}
