"use client";
import type {ContextController} from "@/Context/useContextController";
import type {ControlPortOrder} from "./stageMapModel";
import {StageMap} from "./StageMap";
import {DEFAULT_FLOW_LAYER,FLOW_LAYERS} from "../shared/bridge/Compiler/flow/flowLayers";
export function StageMapPanel({context:workspace,controlPortOrder}:{context:ContextController;controlPortOrder:ControlPortOrder | null}) {
 const payload=workspace.project; const ir=payload?.ir;
 const {stageMapParent,setStageMapParent,hierarchicalStages,layerStages,stageAncestors,openStageChildren}=workspace;
 const activeFlowLayer=workspace.activeFlowLayer || DEFAULT_FLOW_LAYER;
 const stageDetail=workspace.activeStage ? `${workspace.activeStage}${workspace.activeEventLabel ? ` · ${workspace.activeEventLabel}` : ""}` : null;
 return <>
            <div className="workbench-pane-caption">
              <span>STAGES</span>
              {hierarchicalStages ? (
                <nav className="stage-hierarchy-path" aria-label="Stage 目录">
                  <button type="button" onClick={() => setStageMapParent(null)}>Stages</button>
                  {stageAncestors.map((stage) => <span key={stage}>
                    <span className="stage-hierarchy-divider">/</span>
                    <button type="button" aria-current={stage === stageMapParent ? "page" : undefined} onClick={() => openStageChildren(stage)}>{stage}</button>
                  </span>)}
                </nav>
              ) : (
              <div className="stage-flow-layer-tabs" role="tablist" aria-label="流程层">
                {FLOW_LAYERS.map((layer) => {
                  const active = layer.id === activeFlowLayer;
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={
                        active
                          ? "stage-flow-layer-tab is-active"
                          : "stage-flow-layer-tab"
                      }
                      onClick={() => workspace.selectFlowLayer(layer.id)}
                    >
                      {layer.id}
                    </button>
                  );
                })}
              </div>
              )}
              <small>下一步去哪</small>
              {stageDetail ? <small>{stageDetail}</small> : null}
            </div>
            <div className="workbench-pane-body">
              {payload?.hasFlow && ir ? (
                <div className="diagram-section-canvas">
                  <StageMap
                    ir={ir}
                    projectName={workspace.selected}
                    stages={layerStages}
                    parentStage={hierarchicalStages ? stageMapParent : null}
                    activeStage={workspace.activeStage}
                    activeEventLabel={workspace.activeEventLabel}
                    onStageSelect={workspace.openStageDocument}
                    onStageOpen={openStageChildren}
                    onSourceReveal={workspace.openStageDocument}
                    controlPortOrder={controlPortOrder}
                  />
                </div>
              ) : (
                <p className="workbench-empty text-sm text-zinc-500">
                  {workspace.loading ? "正在加载…" : "无 Stage 图"}
                </p>
              )}
            </div>
 </>;
}
