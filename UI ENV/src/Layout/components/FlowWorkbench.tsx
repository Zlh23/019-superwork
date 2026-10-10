"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { FlowDiagram } from "@/Diagram/FlowDiagram";
import { StageMap } from "@/Diagram/StageMap";
import { EnvironmentPanel } from "@/Layout/components/EnvironmentPanel";
import { ItemBar } from "@/Floating/components/ItemBar";
import { ProjectOverviewCard } from "@/Layout/components/ProjectOverviewCard";
import { ProjectDockBar } from "@/Layout/components/ProjectDockBar";
import { TypeHoverProvider, TypeHoverScope } from "@/Layout/components/TypeHover";
import { PseudoDiagramConnectors } from "@/Layout/components/PseudoDiagramConnectors";
import { AnnotationWorkspace } from "@/Annotation/components/AnnotationWorkspace";
import { useWorkspace } from "@/Layout/workspace/useWorkspace";
import { useWorkbenchLayout } from "@/Layout/workspace/useWorkbenchLayout";
import { useWorkspaceLifecycle } from "@/Layout/workspace/useWorkspaceLifecycle";
import type { ControlPortOrder } from "@/Diagram/stageMapModel";
import {
  DEFAULT_FLOW_LAYER,
  FLOW_LAYERS,
  stagesInLayer,
  type FlowLayerId,
} from "@backend/Compiler/flow/flowLayers";

type Props = { initialProjects: string[]; initialListError?: string };

type WorkspaceNotice = { kind: "error" | "warn"; text: string };

function WorkspaceDiagnostics({ notices }: { notices: WorkspaceNotice[] }) {
  const errors = notices.filter((item) => item.kind === "error");
  const warnings = notices.filter((item) => item.kind === "warn");
  const [activeKind, setActiveKind] = useState<WorkspaceNotice["kind"]>(
    errors.length ? "error" : "warn",
  );

  if (!notices.length) return null;
  const visible = activeKind === "error" ? errors : warnings;
  return (
    <section className={`workspace-diagnostics workspace-diagnostics-${activeKind}`} role="status" aria-live="polite" aria-label="项目诊断">
      <div className="workspace-diagnostics-tabs" role="tablist" aria-label="诊断类别">
        <button type="button" role="tab" aria-selected={activeKind === "error"} className={activeKind === "error" ? "is-active" : ""} onClick={() => setActiveKind("error")}>
          <span>错误</span><span className="workspace-diagnostics-count">{errors.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={activeKind === "warn"} className={activeKind === "warn" ? "is-active" : ""} onClick={() => setActiveKind("warn")}>
          <span>警告</span><span className="workspace-diagnostics-count">{warnings.length}</span>
        </button>
      </div>
      <div className="workspace-diagnostics-body" role="tabpanel">
        {visible.length ? (
          <ul>{visible.map((item, index) => <li key={`${item.text}:${index}`}>{item.text}</li>)}</ul>
        ) : (
          <p>没有{activeKind === "error" ? "错误" : "警告"}</p>
        )}
      </div>
    </section>
  );
}

export function FlowWorkbench({ initialProjects, initialListError = "" }: Props) {
  const workspace = useWorkspace(initialProjects);
  const layout = useWorkbenchLayout();
  const [controlPortOrder, setControlPortOrder] = useState<ControlPortOrder | null>(null);
  const controlPortOrderKey = useRef("");
  const mainSplitRef = useRef<HTMLDivElement>(null);
  const rightSplitRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const applyFocus = () => {
      const focus = workspace.focus;
      for (const element of root.querySelectorAll<HTMLElement | SVGElement>(
        "[data-env], [data-domain], [data-internal-file], [data-interface]",
      )) {
        const envName = element.getAttribute("data-env") || "";
        const domain = element.getAttribute("data-domain") || "";
        const internalFile = element.getAttribute("data-internal-file") || "";
        const iface = element.getAttribute("data-interface") || "";
        const bare = (value: string) => value.replace(/^(?:interface|method)\s+/i, "").split("(")[0].trim();
        const muted = Boolean(
          focus && (
            (envName && envName !== focus.envName) ||
            (envName === focus.envName && focus.domain && domain && domain !== focus.domain) ||
            (domain === focus.domain && focus.internalFile && internalFile && internalFile !== focus.internalFile) ||
            (domain === focus.domain && focus.interface && iface && bare(iface) !== bare(focus.interface))
          )
        );
        if (muted) element.setAttribute("data-focus-muted", "1");
        else element.removeAttribute("data-focus-muted");
      }
    };
    applyFocus();
    const observer = new MutationObserver(applyFocus);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [workspace.focus]);

  const onStagePortOrder = useCallback((order: ControlPortOrder | null) => {
    const key = order
      ? `${order.stage}|${order.inputs.join(",")}|${order.outputs
          .map((o) => `${o.eventLabel}:${o.condition}`)
          .join(",")}`
      : "";
    if (key === controlPortOrderKey.current) return;
    controlPortOrderKey.current = key;
    setControlPortOrder(order);
  }, []);

  const onMainSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "main") return;
    const box = mainSplitRef.current?.getBoundingClientRect();
    if (!box || box.width < 80) return;
    layout.setMainSplit((event.clientX - box.left) / box.width);
  }, [layout]);

  const onStagesSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "stages") return;
    const box = rightSplitRef.current?.getBoundingClientRect();
    if (!box || box.height < 80) return;
    layout.dragOverviewStages((event.clientY - box.top) / box.height);
  }, [layout]);

  const onControlSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "control") return;
    const box = rightSplitRef.current?.getBoundingClientRect();
    if (!box || box.height < 80) return;
    layout.dragStagesControl((event.clientY - box.top) / box.height);
  }, [layout]);

  const payload = workspace.project;
  const ir = payload?.ir;
  const lifecycleStage = useWorkspaceLifecycle();
  const previousProjectName = useRef<string | null>(null);

  useEffect(() => {
    const name = payload?.name || "";
    if (previousProjectName.current && previousProjectName.current !== name) {
      controlPortOrderKey.current = "";
      setControlPortOrder(null);
    }
    previousProjectName.current = name || null;
  }, [payload?.name]);

  const activeScope = ir?.stageScopes?.find((scope) => scope.stage === workspace.activeStage);
  const runtimeEvents = ir?.handlerGroups?.find((group) => group.stage === workspace.activeStage);
  const runtimeEventId = runtimeEvents?.tabs.find((tab) => workspace.activeTabs.includes(tab.id))?.id || runtimeEvents?.tabs[0]?.id || "";

  const stageDetail = workspace.activeStage
    ? `${workspace.activeStage}${workspace.activeEventLabel ? ` · ${workspace.activeEventLabel}` : ""}`
    : null;

  const activeFlowLayer = (workspace.activeFlowLayer || DEFAULT_FLOW_LAYER) as FlowLayerId;
  const layerStages = useMemo(
    () => stagesInLayer(activeFlowLayer, ir?.stages || []),
    [activeFlowLayer, ir?.stages],
  );

  return (
    <div ref={rootRef} className="workbench-root gap-2 p-3 text-zinc-100" data-lifecycle-stage={lifecycleStage}>
      <AnnotationWorkspace
        project={workspace.selected}
        rootRef={rootRef}
        onNavigate={(target) => workspace.revealAnnotationTarget({
          envName: target.environment || "",
          domain: target.domain,
          internalFile: target.internalFile,
          interface: target.interface,
          stage: target.stage,
          elementId: target.elementId,
          flowElementId: target.flowElementId,
          stepId: target.stepId,
        })}
      />
      <ItemBar />
      <WorkspaceDiagnostics notices={workspace.notices} />

      <div className="workbench-split" ref={mainSplitRef}>
        <PseudoDiagramConnectors />
        <section
          className="workbench-card workbench-left"
          style={{ flexBasis: `${layout.mainSplit * 100}%` }}
          aria-label="文档"
        >
          {payload ? (
            <main key={payload.name || "empty"} className="flow-workbench-panel docs-workspace">
              <div className="side-pane docs-pane">
                <div className="side-panel-content">
                  <EnvironmentPanel
                    environments={payload.environments || []}
                    focus={workspace.focus}
                    onDocsFocus={workspace.setDocsFocus}
                    onInterfaceActivate={workspace.activateVisibleInterface}
                  />
                </div>
              </div>
            </main>
          ) : (
            <p className="workbench-empty text-sm text-zinc-500">选择一个项目查看文档</p>
          )}
        </section>

        <div
          className="workbench-v-splitter"
          role="separator"
          aria-orientation="vertical"
          aria-valuemin={28}
          aria-valuemax={72}
          aria-valuenow={Math.round(layout.mainSplit * 100)}
          aria-label="拖动调整文档与右侧栏宽度"
          onPointerDown={(event) => layout.beginDrag("main", event)}
          onPointerMove={onMainSplitMove}
          onPointerUp={layout.endDrag}
          onPointerCancel={layout.endDrag}
        />

        <section className="workbench-card workbench-right" ref={rightSplitRef} aria-label="图表与项目">
          <div
            className="workbench-right-pane workbench-overview"
            style={{ flexBasis: `${layout.stagesSplit * 100}%` }}
            aria-label="项目概览"
          >
            <div className="workbench-pane-caption workbench-overview-caption">
              <span>项目概览</span>
              <ProjectDockBar
                projects={initialProjects}
                selected={workspace.selected}
                loading={workspace.loading}
                listError={initialListError}
                onSelect={(name) => void workspace.requestProjectSnapshot(name)}
              />
            </div>
            <div className="workbench-pane-body workbench-overview-body">
              {payload?.projectDoc ? (
                <ProjectOverviewCard doc={payload.projectDoc} types={workspace.types} />
              ) : (
                <p className="workbench-empty text-sm text-zinc-500">
                  {workspace.loading ? "正在加载项目…" : "无项目概览"}
                </p>
              )}
            </div>
          </div>

          <div
            className="workbench-h-splitter"
            role="separator"
            aria-orientation="horizontal"
            aria-valuemin={12}
            aria-valuemax={40}
            aria-valuenow={Math.round(layout.stagesSplit * 100)}
            aria-label="拖动调整项目概览高度"
            onPointerDown={(event) => layout.beginDrag("stages", event)}
            onPointerMove={onStagesSplitMove}
            onPointerUp={layout.endDrag}
            onPointerCancel={layout.endDrag}
          />

          <div
            className="workbench-right-pane workbench-stages"
            style={{ flexBasis: `${layout.controlSplit * 100}%` }}
            aria-label="STAGES"
          >
            <div className="workbench-pane-caption">
              <span>STAGES</span>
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
              <small>下一步去哪</small>
              {stageDetail ? <small>{stageDetail}</small> : null}
            </div>
            <div className="workbench-pane-body">
              {payload?.hasFlow && ir ? (
                <div className="diagram-section-canvas">
                  <StageMap
                    ir={ir}
                    stages={layerStages}
                    activeStage={workspace.activeStage}
                    activeEventLabel={workspace.activeEventLabel}
                    onStageSelect={workspace.openStageDocument}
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
          </div>

          <div
            className="workbench-h-splitter"
            role="separator"
            aria-orientation="horizontal"
            aria-valuemin={22}
            aria-valuemax={55}
            aria-valuenow={Math.round(layout.controlSplit * 100)}
            aria-label="拖动调整 STAGES 与 CONTROL 高度"
            onPointerDown={(event) => layout.beginDrag("control", event)}
            onPointerMove={onControlSplitMove}
            onPointerUp={layout.endDrag}
            onPointerCancel={layout.endDrag}
          />

          <div className="workbench-right-pane workbench-control" aria-label="CONTROL">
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
                        onExpandedInterfacePresenceChange={workspace.confirmExpandedInterfacePresence}
                        expandedInterface={workspace.expandedInterface}
                        getInterfaceExpandSteps={workspace.getInterfaceSteps}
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
          </div>
        </section>
      </div>
    </div>
  );
}
