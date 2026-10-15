"use client";

import { useCallback, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useDocumentScrollEdges } from "@/Documents/useDocumentScrollEdges";
import { EnvironmentPanel } from "@/Documents/components/EnvironmentPanel";
import { ProjectDockBar } from "@/Context/ProjectDockBar";
import { PseudoDiagramConnectors } from "@/Documents/components/PseudoDiagramConnectors";
import { useContextFocus } from "@/Context/useContextFocus";
import { useContextController } from "@/Context/useContextController";
import { useWorkbenchLayout } from "@/Layout/workspace/useWorkbenchLayout";
import { useContextLifecycle } from "@/Context/useContextLifecycle";
import { StageMapPanel } from "@/Diagram/StageMapPanel";
import { ControlFlowPanel, useDiagramPortOrder } from "@/Diagram/ControlFlowPanel";
import { renderAnnotations } from "@/Annotations";
import { renderProjectInspector } from "@/ProjectInspector";
import {
  CONTROL_SPLIT_MAX,
  CONTROL_SPLIT_MIN,
  DIVIDER_SIZE_PX,
  MAIN_SPLIT_MIN,
  MAIN_SPLIT_MAX,
  splitRatioFromDividerCenter,
} from "@/Layout/layoutSettings";


type Props = { initialProjects: string[]; initialListError?: string };

type DividerOrientation = "vertical" | "horizontal";
type WorkbenchDividerProps = {
  className: string;
  orientation: DividerOrientation;
  label: string;
  min: number;
  max: number;
  value: number;
  onValueChange: (value: number) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

/** The production separator keeps ARIA values and keyboard movement tied to the same limits as its split. */
export function WorkbenchDivider({
  className,
  orientation,
  label,
  min,
  max,
  value,
  onValueChange,
  ...pointerHandlers
}: WorkbenchDividerProps) {
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const negative = orientation === "vertical" ? "ArrowLeft" : "ArrowUp";
    const positive = orientation === "vertical" ? "ArrowRight" : "ArrowDown";
    let next: number | null = null;
    if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    else if (event.key === negative) next = Math.max(min, value - 0.02);
    else if (event.key === positive) next = Math.min(max, value + 0.02);
    if (next === null) return;
    event.preventDefault();
    onValueChange(next);
  };

  return <div
    className={className}
    role="separator"
    aria-orientation={orientation}
    aria-valuemin={Math.round(min * 100)}
    aria-valuemax={Math.round(max * 100)}
    aria-valuenow={Math.round(value * 100)}
    aria-label={label}
    tabIndex={0}
    onKeyDown={onKeyDown}
    {...pointerHandlers}
  />;
}

export function FlowWorkbench({ initialProjects, initialListError = "" }: Props) {
  const workspace = useContextController(initialProjects);
  const layout = useWorkbenchLayout();
  const {controlPortOrder,controlPortOrderByIdentity,onStagePortOrder,onStagePortOrderByIdentity} = useDiagramPortOrder(workspace.project?.name || "");
  const mainSplitRef = useRef<HTMLDivElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useContextFocus(rootRef, workspace.focus);
  useDocumentScrollEdges(rootRef);

  const onMainSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "main") return;
    const box = mainSplitRef.current?.getBoundingClientRect();
    if (!box || box.width <= DIVIDER_SIZE_PX) return;
    layout.setMainSplit(splitRatioFromDividerCenter(event.clientX - box.left, box.width));
  }, [layout]);

  const onControlSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "control") return;
    const box = panesRef.current?.getBoundingClientRect();
    if (!box || box.height <= DIVIDER_SIZE_PX) return;
    layout.setControlSplit(splitRatioFromDividerCenter(event.clientY - box.top, box.height));
  }, [layout]);

  const payload = workspace.project;
  const lifecycleStage = useContextLifecycle();
  return (
    <div ref={rootRef} className="workbench-root gap-2 p-3 text-zinc-100" data-lifecycle-stage={lifecycleStage}>
      {renderAnnotations({
        projectName: workspace.selected,
        projectSnapshot: payload,
        rootRef,
        revealAnnotation: workspace.revealAnnotationTarget,
      })}
      {renderProjectInspector({ project: payload, focus: workspace.focus, onNavigate: workspace.setDocsFocus })}

      <div className="workbench-split" ref={mainSplitRef} style={{ gridTemplateColumns: `minmax(0, ${layout.mainSplit}fr) ${DIVIDER_SIZE_PX}px minmax(0, ${1 - layout.mainSplit}fr)` }}>
        <PseudoDiagramConnectors />
        <section
          className="workbench-card workbench-left"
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

        <WorkbenchDivider
          className="workbench-v-splitter"
          orientation="vertical"
          min={MAIN_SPLIT_MIN}
          max={MAIN_SPLIT_MAX}
          value={layout.mainSplit}
          label="拖动调整文档与右侧栏宽度"
          onValueChange={layout.setMainSplit}
          onPointerDown={(event) => layout.beginDrag("main", event)}
          onPointerMove={onMainSplitMove}
          onPointerUp={layout.endDrag}
          onPointerCancel={layout.endDrag}
        />

        <section className="workbench-card workbench-right" aria-label="图表与项目">
          <div className="workbench-project-selector">
            <ProjectDockBar projects={initialProjects} selected={workspace.selected} loading={workspace.loading} listError={initialListError} onSelect={(name) => void workspace.requestProjectSnapshot(name)} />
          </div>
          <div className="workbench-panes" ref={panesRef} style={{ gridTemplateRows: `minmax(0, ${layout.controlSplit}fr) ${DIVIDER_SIZE_PX}px minmax(0, ${1 - layout.controlSplit}fr)` }}>
          <div
            className="workbench-right-pane workbench-stages"
            aria-label="STAGES"
          >
            <StageMapPanel context={workspace} controlPortOrder={controlPortOrder} controlPortOrderByIdentity={controlPortOrderByIdentity} />
          </div>

          <WorkbenchDivider
            className="workbench-h-splitter"
            orientation="horizontal"
            min={CONTROL_SPLIT_MIN}
            max={CONTROL_SPLIT_MAX}
            value={layout.controlSplit}
            label="拖动调整 STAGES 与 CONTROL 高度"
            onValueChange={layout.setControlSplit}
            onPointerDown={(event) => layout.beginDrag("control", event)}
            onPointerMove={onControlSplitMove}
            onPointerUp={layout.endDrag}
            onPointerCancel={layout.endDrag}
          />

          <div className="workbench-right-pane workbench-control" aria-label="CONTROL">
            <ControlFlowPanel context={workspace} onStagePortOrder={onStagePortOrder} onStagePortOrderByIdentity={onStagePortOrderByIdentity} />
          </div>
          </div>
        </section>
      </div>
    </div>
  );
}
