"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FocusInput, WorkspaceFocus, WorkspaceProject } from "@/Context/model";
import { ProjectOverviewCard } from "./ProjectOverviewCard";
import { ProjectTypes, resolveProjectTypeTarget, type ProjectTypeTarget } from "./ProjectTypes";
import { TestsTree } from "./TestsTree";

type InspectionTab = "overview" | "error" | "warn" | "tests" | "types";
type Point = { x: number; y: number };
type DragSession = { pointerId: number; x: number; y: number; left: number; top: number; moved: boolean };
type ResizeSession = { pointerId: number; x: number; y: number; width: number; height: number; left: number; top: number };

const tabs: Array<{ kind: InspectionTab; label: string }> = [
  { kind: "overview", label: "项目概览" }, { kind: "error", label: "错误" },
  { kind: "warn", label: "警告" }, { kind: "tests", label: "测试" }, { kind: "types", label: "类型" },
];

export type InspectionSurfaceProps = {
  project: WorkspaceProject | null;
  focus?: WorkspaceFocus | null;
  onNavigate: (target: FocusInput) => void;
  status?: "idle" | "loading" | "ready" | "error";
  readError?: string;
};

function clampPosition(point: Point, width: number, height: number): Point {
  if (typeof window === "undefined") return point;
  return {
    x: Math.max(0, Math.min(point.x, Math.max(0, window.innerWidth - width))),
    y: Math.max(0, Math.min(point.y, Math.max(0, window.innerHeight - height))),
  };
}

export function InspectionSurface({ project, focus = null, onNavigate, status, readError }: InspectionSurfaceProps) {
  const [activeKind, setActiveKind] = useState<InspectionTab | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [position, setPosition] = useState<Point | null>(null);
  const [typeTarget, setTypeTarget] = useState<ProjectTypeTarget | null>(null);
  const revealRevision = useRef(0);
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<DragSession | null>(null);
  const sizing = useRef<ResizeSession | null>(null);
  const suppressClick = useRef(false);
  const suppressClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const inferredStatus = status || (project ? (project.error ? "error" : "ready") : "idle");
  const effectiveStatus = inferredStatus === "ready" && !project ? "idle" : inferredStatus;
  const panelWidth = size?.width || (typeof window === "undefined" ? 460 : Math.min(460, Math.max(0, window.innerWidth - 24)));
  const panelHeight = size?.height || (typeof window === "undefined" ? 520 : Math.min(520, Math.max(0, window.innerHeight - 24)));
  const panelDimensions = useRef({ width: panelWidth, height: panelHeight });
  useLayoutEffect(() => {
    panelDimensions.current = { width: panelWidth, height: panelHeight };
  }, [panelWidth, panelHeight]);

  useEffect(() => {
    const reveal = (event: Event) => {
      const detail = (event as CustomEvent<{ envName?: unknown; name?: unknown }>).detail || {};
      const canonical = resolveProjectTypeTarget(project, detail);
      if (!canonical) return;
      revealRevision.current += 1;
      setTypeTarget({ ...canonical, revision: revealRevision.current });
      setActiveKind("types");
      setExpanded(true);
    };
    window.addEventListener("workspace-type-reveal", reveal);
    return () => window.removeEventListener("workspace-type-reveal", reveal);
  }, [project]);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const session = drag.current;
      if (session && session.pointerId === event.pointerId) {
        const distance = Math.hypot(event.clientX - session.x, event.clientY - session.y);
        if (!session.moved && distance <= 4) return;
        session.moved = true;
        suppressClick.current = true;
        const bounds = panel.current?.getBoundingClientRect();
        setPosition(clampPosition({ x: session.left + event.clientX - session.x, y: session.top + event.clientY - session.y }, bounds?.width || panelDimensions.current.width, bounds?.height || 80));
      }
      const resize = sizing.current;
      if (resize && resize.pointerId === event.pointerId) {
        const left = Math.max(0, resize.left);
        const top = Math.max(0, resize.top);
        const maxWidth = Math.max(0, window.innerWidth - left);
        const maxHeight = Math.max(0, window.innerHeight - top);
        setSize({
          width: Math.min(maxWidth, Math.max(Math.min(320, maxWidth), resize.width + event.clientX - resize.x)),
          height: Math.min(maxHeight, Math.max(Math.min(160, maxHeight), resize.height + event.clientY - resize.y)),
        });
        setPosition({ x: left, y: top });
      }
    };
    const finish = (event: PointerEvent) => {
      if (drag.current?.pointerId === event.pointerId) {
        const moved = drag.current.moved;
        drag.current = null;
        if (event.type === "pointercancel") {
          suppressClick.current = false;
          if (suppressClickTimer.current) clearTimeout(suppressClickTimer.current);
          suppressClickTimer.current = null;
        } else if (moved) {
          if (suppressClickTimer.current) clearTimeout(suppressClickTimer.current);
          suppressClickTimer.current = setTimeout(() => {
            suppressClick.current = false;
            suppressClickTimer.current = null;
          }, 0);
        }
      }
      if (sizing.current?.pointerId === event.pointerId) sizing.current = null;
    };
    const onResize = () => setPosition((current) => current ? clampPosition(current, panel.current?.offsetWidth || panelDimensions.current.width, panel.current?.offsetHeight || panelDimensions.current.height) : null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("resize", onResize);
      drag.current = null;
      sizing.current = null;
      if (suppressClickTimer.current) clearTimeout(suppressClickTimer.current);
      suppressClickTimer.current = null;
      suppressClick.current = false;
    };
  }, []);

  const notices = activeKind === "error" ? project?.errors || [] : activeKind === "warn" ? project?.warnings || [] : [];
  const labels = Object.fromEntries(tabs.map((tab) => [tab.kind, tab.label])) as Record<InspectionTab, string>;
  const style = {
    ...(position ? { left: position.x, top: position.y, right: "auto" as const } : {}),
    ...(size ? { width: size.width, height: expanded ? size.height : "auto", maxHeight: "calc(100vh - 12px)" } : {}),
  };

  return <section ref={panel} style={style} className={`workspace-diagnostics${activeKind ? ` workspace-diagnostics-${activeKind}` : ""}`}
    role="region" aria-label="项目检查" data-inspection-status={effectiveStatus}>
    <div className="workspace-diagnostics-tabs" role="tablist" aria-label="项目检查页签"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const bounds = panel.current?.getBoundingClientRect();
        drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: bounds?.left || 0, top: bounds?.top || 0, moved: false };
      }}
      onPointerCancel={(event) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        drag.current = null;
        suppressClick.current = false;
        if (suppressClickTimer.current) clearTimeout(suppressClickTimer.current);
        suppressClickTimer.current = null;
      }}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        event.preventDefault(); event.stopPropagation(); suppressClick.current = false;
      }}>
      {tabs.map(({ kind, label }) => <button key={kind} type="button" role="tab" aria-selected={activeKind === kind}
        aria-controls={expanded ? "project-inspector-panel" : undefined} className={activeKind === kind ? "is-active" : ""}
        onClick={() => {
          if (activeKind === kind && expanded) {
            setExpanded(false);
            setActiveKind(null);
          } else {
            setActiveKind(kind);
            setExpanded(true);
          }
        }}>
        <span>{label}</span>{kind === "error" || kind === "warn" ? <span className="workspace-diagnostics-count">{(kind === "error" ? project?.errors : project?.warnings)?.length || 0}</span> : null}
      </button>)}
    </div>
    {expanded && activeKind ? <div id="project-inspector-panel" className="workspace-diagnostics-body" role="tabpanel" aria-label={labels[activeKind]}>
      {effectiveStatus === "loading" ? <p role="status">正在读取项目检查信息</p>
        : effectiveStatus === "error" ? <p role="alert">{readError || project?.error || "项目检查信息读取失败"}</p>
          : effectiveStatus === "idle" && !project ? <p>选择项目查看检查信息</p>
            : activeKind === "overview" ? <ProjectOverviewCard doc={project?.projectDoc || null} types={Object.assign({}, ...(project?.environments || []).map((env) => env.types || {}))} />
              : activeKind === "types" ? <ProjectTypes project={project} focus={focus} onNavigate={onNavigate} target={typeTarget} />
                : activeKind === "tests" ? <TestsTree node={project?.testTree} focus={focus} onNavigate={onNavigate} />
                  : notices.length ? <ul>{notices.map((notice, index) => <li key={`${index}:${notice}`}>{notice}</li>)}</ul> : <p>没有{labels[activeKind]}</p>}
    </div> : null}
    {expanded ? <div className="workspace-diagnostics-resize" role="separator" aria-label="调整项目检查窗口大小"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const bounds = panel.current?.getBoundingClientRect();
        if (!bounds) return;
        setPosition({ x: bounds.left, y: bounds.top });
        sizing.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, width: bounds.width, height: bounds.height, left: bounds.left, top: bounds.top };
      }}
      onPointerUp={(event) => { if (sizing.current?.pointerId === event.pointerId) sizing.current = null; }}
      onPointerCancel={(event) => { if (sizing.current?.pointerId === event.pointerId) sizing.current = null; }} /> : null}
  </section>;
}

/** ProjectInspector public rendering boundary; Layout supplies Context-owned project and navigation. */
export function renderProjectInspector(input: InspectionSurfaceProps) {
  return <InspectionSurface {...input} />;
}
