"use client";

import { useCallback, useLayoutEffect, useRef, useState, type RefObject, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useDocumentScrollEdges } from "@/Documents/useDocumentScrollEdges";
import { AspectPanel, EnvironmentPanel } from "@/Documents/components/EnvironmentPanel";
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
  DOCUMENT_SPLIT_MIN,
  DOCUMENT_SPLIT_MAX,
  DIVIDER_SIZE_PX,
  MAIN_SPLIT_MIN,
  MAIN_SPLIT_MAX,
  splitRatioFromDividerCenter,
} from "@/Layout/layoutSettings";


type Props = { initialProjects: string[]; initialListError?: string };

/** One outline follows the union of Domain and Aspect, leaving Environment outside. */
function DomainAspectFrame({ containerRef, scopeKey }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string }) {
  const [frame, setFrame] = useState<{ points: string; color: string } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".env-domains-slot");
    const aspect = container.querySelector<HTMLElement>(".workbench-middle");
    let animation = 0;
    const measure = () => {
      if (!domain || !aspect) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const d = domain.getBoundingClientRect();
      const a = aspect.getBoundingClientRect();
      if (!d.width || !d.height || !a.width || !a.height) {
        setFrame(null);
        return;
      }
      const left = d.left - bounds.left + 0.5;
      const top = a.top - bounds.top + 0.5;
      const right = a.right - bounds.left - 0.5;
      const bottom = Math.min(bounds.height, Math.max(d.bottom, a.bottom) - bounds.top) - 0.5;
      const elbowX = a.left - bounds.left + 0.5;
      const elbowY = d.top - bounds.top + 0.5;
      const cut = Math.max(0, Math.min(10, (right - elbowX) / 4, (elbowY - top) / 4, (bottom - elbowY) / 4));
      // The stepped rectangle has ten vertices: four outer chamfers and the Domain/Aspect elbow.
      const points = [
        [elbowX + cut, top], [right - cut, top], [right, top + cut],
        [right, bottom - cut], [right - cut, bottom], [left + cut, bottom],
        [left, bottom - cut], [left, elbowY], [elbowX, elbowY], [elbowX, top + cut],
      ].map(point => point.join(",")).join(" ");
      const color = getComputedStyle(domain).getPropertyValue("--domain-accent").trim() || "#59677a";
      setFrame(current => current?.points === points && current.color === color ? current : { points, color });
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    if (domain) observer.observe(domain);
    if (aspect) observer.observe(aspect);
    scheduleMeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [containerRef, scopeKey]);

  return frame ? <svg className="domain-aspect-frame" aria-hidden="true">
    <polygon points={frame.points} fill="none" stroke={frame.color} strokeWidth="1" strokeLinejoin="miter" />
  </svg> : null;
}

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
  const documentSplitRef = useRef<HTMLDivElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useContextFocus(rootRef, workspace.focus);
  useDocumentScrollEdges(rootRef);

  const onMainSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "main") return;
    const split = mainSplitRef.current;
    const box = split?.getBoundingClientRect();
    const availableWidth = box?.width || 0;
    if (!box || availableWidth <= DIVIDER_SIZE_PX) return;
    layout.setMainSplit(splitRatioFromDividerCenter(event.clientX - box.left, availableWidth));
  }, [layout]);

  const onControlSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "control") return;
    const box = panesRef.current?.getBoundingClientRect();
    if (!box || box.height <= DIVIDER_SIZE_PX) return;
    layout.setControlSplit(splitRatioFromDividerCenter(event.clientY - box.top, box.height));
  }, [layout]);

  const onDocumentSplitMove = useCallback((event: ReactPointerEvent) => {
    if (layout.draggingRef.current !== "documents") return;
    const split = documentSplitRef.current;
    const box = split?.getBoundingClientRect();
    const availableWidth = box?.width || 0;
    if (!box || availableWidth <= DIVIDER_SIZE_PX) return;
    layout.setDocumentSplit(splitRatioFromDividerCenter(event.clientX - box.left, availableWidth));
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
        <div
          className="workbench-documents"
          ref={documentSplitRef}
          style={{ gridTemplateColumns: `minmax(0, ${layout.documentSplit}fr) ${DIVIDER_SIZE_PX}px minmax(0, ${1 - layout.documentSplit}fr)` }}
        >
        <section className="workbench-card workbench-left" aria-label="Environment 和 Domain 内容">
          {payload ? (
            <main key={payload.name || "empty"} className="flow-workbench-panel docs-workspace">
              <EnvironmentPanel
                environments={payload.environments || []}
                view={workspace.documentView}
                focus={workspace.focus}
                onDocsFocus={workspace.setDocsFocus}
                onInterfaceActivate={workspace.activateVisibleInterface}
              />
            </main>
          ) : (
            <p className="workbench-empty text-sm text-zinc-500">选择一个项目查看文档</p>
          )}
        </section>

        <WorkbenchDivider
          className="workbench-v-splitter workbench-document-splitter"
          orientation="vertical"
          min={DOCUMENT_SPLIT_MIN}
          max={DOCUMENT_SPLIT_MAX}
          value={layout.documentSplit}
          label="拖动调整 Environment/Domain 与 Aspect 宽度"
          onValueChange={layout.setDocumentSplit}
          onPointerDown={(event) => layout.beginDrag("documents", event)}
          onPointerMove={onDocumentSplitMove}
          onPointerUp={layout.endDrag}
          onPointerCancel={layout.endDrag}
        />

        <section className="workbench-card workbench-middle" aria-label="Aspect 内容">
          {payload ? (
            <main key={`${payload.name || "empty"}:${workspace.documentView.activeName}:${workspace.documentView.sectionId}`} className="flow-workbench-panel docs-workspace">
              <AspectPanel
                environments={payload.environments || []}
                view={workspace.documentView}
                focus={workspace.focus}
                onDocsFocus={workspace.setDocsFocus}
                onInterfaceActivate={workspace.activateVisibleInterface}
              />
            </main>
          ) : (
            <p className="workbench-empty text-sm text-zinc-500">选择一个项目查看 Aspect</p>
          )}
        </section>
        <DomainAspectFrame containerRef={documentSplitRef} scopeKey={`${payload?.name}:${workspace.documentView.activeName}:${workspace.documentView.sectionId}`} />
        </div>

        <WorkbenchDivider
          className="workbench-v-splitter"
          orientation="vertical"
          min={MAIN_SPLIT_MIN}
          max={MAIN_SPLIT_MAX}
          value={layout.mainSplit}
          label="拖动调整文档与右侧图示宽度"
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
