"use client";

import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from "react";
import {useDocumentScrollEdges} from "@/Documents/useDocumentScrollEdges";
import { EnvironmentPanel } from "@/Documents/components/EnvironmentPanel";
import { ProjectDockBar } from "@/Context/ProjectDockBar";
import { PseudoDiagramConnectors } from "@/Documents/components/PseudoDiagramConnectors";
import { ReviewWorkspace } from "@/Review/ReviewWorkspace";
import {useContextFocus} from "@/Context/useContextFocus";
import { useContextController } from "@/Context/useContextController";
import { useWorkbenchLayout } from "@/Layout/workspace/useWorkbenchLayout";
import { useContextLifecycle } from "@/Context/useContextLifecycle";
import {StageMapPanel} from "@/Diagram/StageMapPanel";
import {ControlFlowPanel, useDiagramPortOrder} from "@/Diagram/ControlFlowPanel";


type Props = { initialProjects: string[]; initialListError?: string };

export function FlowWorkbench({ initialProjects, initialListError = "" }: Props) {
  const workspace = useContextController(initialProjects);
  const layout = useWorkbenchLayout();
  const {controlPortOrder,controlPortOrderByIdentity,onStagePortOrder,onStagePortOrderByIdentity} = useDiagramPortOrder(workspace.project?.name || "");
  const mainSplitRef = useRef<HTMLDivElement>(null);
  const rightSplitRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useContextFocus(rootRef, workspace.focus);
  useDocumentScrollEdges(rootRef);

  const onMainSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "main") return;
    const box = mainSplitRef.current?.getBoundingClientRect();
    if (!box || box.width < 80) return;
    layout.setMainSplit((event.clientX - box.left) / box.width);
  }, [layout]);

  const onControlSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "control") return;
    const box = rightSplitRef.current?.getBoundingClientRect();
    if (!box || box.height < 80) return;
    layout.dragStagesControl((event.clientY - box.top) / box.height);
  }, [layout]);

  const payload = workspace.project;
  const lifecycleStage = useContextLifecycle();
  return (
    <div ref={rootRef} className="workbench-root gap-2 p-3 text-zinc-100" data-lifecycle-stage={lifecycleStage}>
      <ReviewWorkspace
        focus={workspace.focus} projectName={workspace.selected} project={payload} rootRef={rootRef}
        onDocsFocus={workspace.setDocsFocus}
        onAnnotationNavigate={workspace.revealAnnotationTarget}
      />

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
                    view={workspace.documentView}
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
          <div className="workbench-project-selector">
            <ProjectDockBar projects={initialProjects} selected={workspace.selected} loading={workspace.loading} listError={initialListError} onSelect={name=>void workspace.requestProjectSnapshot(name)}/>
          </div>
          <div
            className="workbench-right-pane workbench-stages"
            style={{ flexBasis: `${layout.controlSplit / (1-layout.stagesSplit) * 100}%` }}
            aria-label="STAGES"
          >
            <StageMapPanel context={workspace} controlPortOrder={controlPortOrder} controlPortOrderByIdentity={controlPortOrderByIdentity} />
          </div>

          <div
            className="workbench-h-splitter"
            role="separator"
            aria-orientation="horizontal"
            aria-valuemin={22}
            aria-valuemax={55}
            aria-valuenow={Math.round(layout.controlSplit / (1-layout.stagesSplit) * 100)}
            aria-label="拖动调整 STAGES 与 CONTROL 高度"
            onPointerDown={(event) => layout.beginDrag("control", event)}
            onPointerMove={onControlSplitMove}
            onPointerUp={layout.endDrag}
            onPointerCancel={layout.endDrag}
          />

          <div className="workbench-right-pane workbench-control" aria-label="CONTROL">
            <ControlFlowPanel context={workspace} onStagePortOrder={onStagePortOrder} onStagePortOrderByIdentity={onStagePortOrderByIdentity} />
          </div>
        </section>
      </div>
    </div>
  );
}
