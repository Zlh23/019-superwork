"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { routeOverlayCurvePlan } from "@/Diagram/overlayRouting";
import { annotationEdgeEndpoints, expandBox, layoutAnnotationCards, type AnnotationCardLayout, type Box } from "@/Annotations/annotationLayout";
import type { AnnotationChoiceRequestDTO, ErrorEnvelope, SourceAnnotationDTO, SourceAnnotationViewDTO } from "@/shared/bridge/appBridge";
import type { SourceAnnotationNavigationTarget } from "@/Context/model";
import type { AnnotationCardSize, AnnotationOffset } from "@/Annotations/types";

type Props = {
  project: string;
  projectSnapshot: { name: string; sourceRevision?: string } | null;
  rootRef: RefObject<HTMLDivElement | null>;
  onRevealAnnotation: (target: SourceAnnotationNavigationTarget) => void;
};

const esc = (value: string) => typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, "\\$&");
const ANNOTATION_OFFSET_STORAGE_PREFIX = "my-ai-workspace:annotations:";

function subscribeToAnnotationStorage(callback: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function getAnnotationOffsetSnapshot(project: string) {
  if (!project || typeof window === "undefined") return "";
  try {
    return JSON.stringify(window.localStorage.getItem(`${ANNOTATION_OFFSET_STORAGE_PREFIX}${project}`));
  } catch {
    return "";
  }
}

const getServerAnnotationOffsetSnapshot = () => "";

type AnnotationSnapshot = {
  targets: Map<string, Box>;
  layouts: AnnotationCardLayout[];
  obstacles: Box[];
  routes: Map<string, ReturnType<typeof routeOverlayCurvePlan>>;
};

const EMPTY_ANNOTATION_SNAPSHOT: AnnotationSnapshot = {
  targets: new Map(),
  layouts: [],
  obstacles: [],
  routes: new Map(),
};

function rectInRoot(element: Element, rootRect: DOMRect): Box | null {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const left = Math.max(rect.left, rootRect.left);
  const top = Math.max(rect.top, rootRect.top);
  const right = Math.min(rect.right, rootRect.right);
  const bottom = Math.min(rect.bottom, rootRect.bottom);
  if (right <= left || bottom <= top) return null;
  return { x: rect.left - rootRect.left, y: rect.top - rootRect.top, width: rect.width, height: rect.height };
}

function flowTargetCandidates(root: HTMLElement, elementRef: string): Element[] {
  const matches = [...root.querySelectorAll(`.flow-svg-host [data-flow-element-id="${esc(elementRef)}"]` )];
  return matches;
}

function bestFlowTarget(root: HTMLElement, elementRef: string): { element: Element; box: Box } | null {
  const rootRect = root.getBoundingClientRect();
  const candidates = flowTargetCandidates(root, elementRef)
    .map((element) => ({ element, box: rectInRoot(element, rootRect) }))
    .filter((item): item is { element: Element; box: Box } => Boolean(item.box));
  if (candidates.length !== 1) return null;
  return candidates[0];
}

const OBSTACLE_SELECTOR = [
  ".workbench-pane-caption",
  ".doc-tab",
  ".domain-tabs button",
  '[data-kind="actor-header"]',
  '[data-kind="note"]',
  '[data-kind="decision"]',
  '[data-kind="stage-io-chip"]',
].join(",");

function collectObstacles(root: HTMLElement, rootRect: DOMRect, targets: Map<string, Box>): Box[] {
  const targetBoxes = [...targets.values()];
  return [...root.querySelectorAll(OBSTACLE_SELECTOR)]
    .map((element) => rectInRoot(element, rootRect))
    .filter((box): box is Box => Boolean(box))
    .filter((box) => !targetBoxes.some((target) =>
      Math.abs(target.x - box.x) < 1 && Math.abs(target.y - box.y) < 1 &&
      Math.abs(target.width - box.width) < 1 && Math.abs(target.height - box.height) < 1));
}

export function AnnotationWorkspace({ project, projectSnapshot, rootRef, onRevealAnnotation }: Props) {
  const [view, setView] = useState<SourceAnnotationViewDTO | null>(null);
  const [viewProject, setViewProject] = useState("");
  const [selectedAnnotation, setSelectedAnnotation] = useState<{ project: string; key: string | null } | null>(null);
  const [offsetOverrides, setOffsetOverrides] = useState<{ project: string; offsets: Record<string, AnnotationOffset> } | null>(null);
  const [cardSizes, setCardSizes] = useState<Record<string, AnnotationCardSize>>({});
  const [geometryVersion, setGeometryVersion] = useState(0);
  const [readError, setReadError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [writingProject, setWritingProject] = useState<string | null>(null);
  const [staleRevision, setStaleRevision] = useState<string | null>(null);
  const offsetSnapshot = useSyncExternalStore(
    subscribeToAnnotationStorage,
    useCallback(() => getAnnotationOffsetSnapshot(project), [project]),
    getServerAnnotationOffsetSnapshot,
  );
  const offsetsHydrated = offsetSnapshot !== "";
  const storedOffsets = useMemo(() => {
    try {
      const raw = JSON.parse(offsetSnapshot) as string | null;
      const saved = raw ? JSON.parse(raw) as { offsets?: Record<string, AnnotationOffset> } : null;
      return saved?.offsets || {};
    } catch {
      return {};
    }
  }, [offsetSnapshot]);
  const projectOffsets = offsetOverrides?.project === project ? offsetOverrides.offsets : storedOffsets;
  const selectedAnnotationKey = selectedAnnotation?.project === project ? selectedAnnotation.key : null;
  const isWriting = writingProject === project;
  const activeView = viewProject === project ? view : null;

  const requestGeneration = useRef(0);
  const writeGeneration = useRef(0);
  const geometryKey = useRef("");
  const drag = useRef<{ id: string; startX: number; startY: number; offset: { x: number; y: number } } | null>(null);
  const routeCandidates = useRef(new Map<string, number>());
  const currentAbortController = useRef<AbortController | null>(null);
  const projectRef = useRef(project);
  const activeProject = useRef(project);
  useLayoutEffect(() => {
    projectRef.current = project;
  }, [project]);

  const loadAnnotations = useCallback(async (signal: AbortSignal, preserveStale = false) => {
    const loadProject = projectRef.current;
    if (!loadProject) return;
    const generation = ++requestGeneration.current;
    try {
      const response = await fetch(`/api/annotations?${new URLSearchParams({ project: loadProject })}`, {
        cache: "no-store",
        signal,
      });
      if (generation !== requestGeneration.current) return;
      if (!response.ok) {
        if (response.status === 409) {
          setStaleRevision("Stale source revision; refresh required.");
          return;
        }
        const body = await response.json().catch(() => null) as ErrorEnvelope | null;
        setReadError(body?.error || `HTTP ${response.status}`);
        return;
      }
      const body = await response.json() as SourceAnnotationViewDTO;
      if (generation !== requestGeneration.current) return;
      routeCandidates.current.clear();
      setView(body);
      setViewProject(loadProject);
      setReadError(null);
      setWriteError(null);
      if (!preserveStale) setStaleRevision(null);
      setCardSizes({});
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (generation !== requestGeneration.current) return;
      setReadError(err instanceof Error ? err.message : "Failed to load annotations");
    }
  }, []);

  useEffect(() => {
    const previousProject = activeProject.current;
    activeProject.current = project;
    projectRef.current = project;
    requestGeneration.current += 1;
    writeGeneration.current += 1;
    currentAbortController.current?.abort();
    currentAbortController.current = null;
    routeCandidates.current.clear();
    if (previousProject !== project) {
      setView(null);
      setViewProject("");
      setReadError(null);
      setWriteError(null);
      setStaleRevision(null);
    }

    const controller = new AbortController();
    currentAbortController.current = controller;
    // Starts a fetch; state updates in loadAnnotations occur only after response awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAnnotations(controller.signal);

    return () => {
      controller.abort();
      if (currentAbortController.current === controller) currentAbortController.current = null;
      requestGeneration.current += 1;
      writeGeneration.current += 1;
    };
  }, [project, projectSnapshot?.name, projectSnapshot?.sourceRevision, loadAnnotations]);

  useEffect(() => () => {
    currentAbortController.current?.abort();
    requestGeneration.current += 1;
    writeGeneration.current += 1;
  }, []);

  useEffect(() => {
    if (!project || !offsetsHydrated) return;
    try {
      localStorage.setItem(`${ANNOTATION_OFFSET_STORAGE_PREFIX}${project}`, JSON.stringify({ offsets: projectOffsets }));
    } catch { /* ignore write errors */ }
  }, [project, offsetsHydrated, projectOffsets]);

  const handleManualRefresh = useCallback(() => {
    currentAbortController.current?.abort();
    const controller = new AbortController();
    currentAbortController.current = controller;
    void loadAnnotations(controller.signal, false);
  }, [loadAnnotations]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !activeView?.annotations.length) return;
    let raf = 0;
    let disposed = false;
    let stableFrames = 0;
    let remainingFrames = 0;
    const geometrySignature = () => {
      const rr = root.getBoundingClientRect();
      return activeView.annotations.map((annotation) => {
        const flowRef = annotation.flowTarget?.elementRef;
        const hit = flowRef ? bestFlowTarget(root, flowRef) : null;
        return hit ? `${annotation.annotationKey}:${Math.round(hit.box.x * 2)},${Math.round(hit.box.y * 2)},${Math.round(hit.box.width * 2)},${Math.round(hit.box.height * 2)}` : `${annotation.annotationKey}:missing`;
      }).join("|") + `|${rr.width},${rr.height}`;
    };
    const measure = () => {
      raf = 0;
      if (disposed) return;
      const next = geometrySignature();
      if (next !== geometryKey.current) {
        geometryKey.current = next;
        setGeometryVersion((value) => value + 1);
        stableFrames = 0;
      } else {
        stableFrames += 1;
      }
      remainingFrames -= 1;
      if (remainingFrames > 0 && stableFrames < 4) raf = requestAnimationFrame(measure);
    };
    const invalidate = (frames = 45) => {
      remainingFrames = Math.max(remainingFrames, frames);
      stableFrames = 0;
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(() => invalidate());
    const intersection = new IntersectionObserver(() => invalidate(), { root, threshold: [0, 0.01, 0.5, 0.99, 1] });
    const observeKnownGeometry = () => {
      resize.observe(root);
      for (const annotation of activeView.annotations) {
        const flowRef = annotation.flowTarget?.elementRef;
        if (flowRef) {
          for (const element of flowTargetCandidates(root, flowRef)) {
            resize.observe(element);
            intersection.observe(element);
          }
        }
      }
      for (const element of root.querySelectorAll("[data-annotation-card]")) resize.observe(element);
    };
    const mutation = new MutationObserver(() => {
      observeKnownGeometry();
      invalidate();
    });
    mutation.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "data-collapsed", "data-interface-expand"] });
    observeKnownGeometry();
    invalidate();
    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      mutation.disconnect();
      resize.disconnect();
      intersection.disconnect();
    };
  }, [rootRef, activeView]);

  const [snapshot, setSnapshot] = useState(EMPTY_ANNOTATION_SNAPSHOT);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !activeView) {
      setSnapshot(EMPTY_ANNOTATION_SNAPSHOT);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const targets = new Map<string, Box>();
    for (const annotation of activeView.annotations) {
      const flowRef = annotation.flowTarget?.elementRef;
      if (flowRef) {
        const hit = bestFlowTarget(root, flowRef);
        if (hit) targets.set(annotation.annotationKey, hit.box);
      }
    }
    const toolbar = root.querySelector(".annotation-toolbar")?.getBoundingClientRect();
    const bounds = { x: 8, y: toolbar ? toolbar.bottom - rootRect.top + 8 : 44, width: Math.max(280, root.clientWidth - 16), height: Math.max(140, root.clientHeight - (toolbar ? toolbar.height : 36) - 16) };
    const obstacles = collectObstacles(root, rootRect, targets);
    if (toolbar) obstacles.unshift({ x: toolbar.left - rootRect.left, y: toolbar.top - rootRect.top, width: toolbar.width, height: toolbar.height });
    const layouts = layoutAnnotationCards(activeView.annotations.map((item) => ({
      id: item.annotationKey,
      target: targets.get(item.annotationKey) || { x: bounds.x + 100, y: bounds.y + 100, width: 40, height: 20 },
      placement: item.placement || "auto",
      manualOffset: projectOffsets[item.annotationKey],
      cardSize: cardSizes[item.annotationKey] || {
        width: 268,
        height: Math.max(item.kind === "description" ? 86 : 116, 66 + Math.ceil(item.message.length / 32) * 16 + (item.solutions?.length || 0) * 54),
      },
    })), bounds, obstacles);
    const routeBounds = { x: 4, y: 4, width: root.clientWidth - 8, height: root.clientHeight - 8 };
    const routes = new Map<string, ReturnType<typeof routeOverlayCurvePlan>>();
    for (const [lane, layout] of layouts.entries()) {
      const target = targets.get(layout.id);
      if (!target) continue;
      const annotation = activeView.annotations.find((item) => item.annotationKey === layout.id);
      if (!annotation) continue;
      const highlight = expandBox(target, 4);
      const { from, to } = annotationEdgeEndpoints(layout, highlight, 8, 7);
      const routeObstacles = [...obstacles, ...layouts.filter((item) => item.id !== layout.id)];
      const route = routeOverlayCurvePlan(from.point, to.point, routeObstacles, {
        prefer: "horizontal",
        bounds: routeBounds,
        clearance: 18,
        lane,
        fromNormal: from.normal,
        toNormal: to.normal,
        maxDetour: 72,
        preferredCandidateId: routeCandidates.current.get(layout.id),
        routeHysteresis: 48,
      });
      routeCandidates.current.set(layout.id, route.candidateId);
      routes.set(layout.id, route);
    }
    setSnapshot({ targets, layouts, obstacles, routes });
  }, [activeView, cardSizes, geometryVersion, projectOffsets, rootRef]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !activeView) return;
    const measured: Record<string, { width: number; height: number }> = {};
    for (const element of root.querySelectorAll<HTMLElement>("[data-annotation-card]")) {
      const id = element.dataset.annotationCard || "";
      const rect = element.getBoundingClientRect();
      if (id && rect.width > 0 && rect.height > 0) measured[id] = { width: rect.width, height: rect.height };
    }
    setCardSizes((current) => {
      const changed = Object.entries(measured).some(([id, size]) =>
        !current[id] || Math.abs(current[id].width - size.width) > 0.5 || Math.abs(current[id].height - size.height) > 0.5);
      return changed ? { ...current, ...measured } : current;
    });
  }, [activeView, geometryVersion, rootRef, snapshot.layouts]);

  const reveal = useCallback((annotation: SourceAnnotationDTO) => {
    setSelectedAnnotation({ project, key: annotation.annotationKey });
    onRevealAnnotation({
      project,
      sourceRevision: activeView!.sourceRevision,
      sourceFile: annotation.documentTarget.sourceFile,
      annotationKey: annotation.annotationKey,
    });
  }, [project, activeView, onRevealAnnotation]);

  const chooseSolution = useCallback(async (annotationKey: string, solutionId: string | null) => {
    const writeProject = projectRef.current;
    const writeRevision = activeView?.sourceRevision;
    if (!writeProject || !activeView || activeView.annotations.every((item) => item.annotationKey !== annotationKey) || isWriting) return;
    const generation = ++writeGeneration.current;
    setWriteError(null);
    setWritingProject(writeProject);
    try {
      const request: AnnotationChoiceRequestDTO = { project: writeProject, sourceRevision: writeRevision!, annotationKey, solutionId };
      const response = await fetch("/api/annotations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
      });
      if (generation !== writeGeneration.current) return;
      if (!response.ok) {
        if (response.status === 409) {
          setStaleRevision("Source revision changed; refresh and reselect.");
          currentAbortController.current?.abort();
          const controller = new AbortController();
          currentAbortController.current = controller;
          void loadAnnotations(controller.signal, true);
          return;
        }
        const body = await response.json().catch(() => null) as ErrorEnvelope | null;
        throw new Error(body?.error || `HTTP ${response.status}`);
      }
      const updated = await response.json() as SourceAnnotationViewDTO;
      if (generation !== writeGeneration.current) return;
      routeCandidates.current.clear();
      setView(updated);
      setViewProject(writeProject);
      setCardSizes({});
      if (solutionId === null) {
        setSelectedAnnotation({ project: writeProject, key: null });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (generation !== writeGeneration.current) return;
      setWriteError(err instanceof Error ? err.message : "Failed to choose solution");
    } finally {
      if (generation === writeGeneration.current) {
        setWritingProject(null);
      }
    }
  }, [activeView, isWriting, loadAnnotations]);

  const startDrag = (event: ReactPointerEvent, annotation: SourceAnnotationDTO, layout: AnnotationCardLayout) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const target = snapshot.targets.get(annotation.annotationKey) || layout;
    drag.current = {
      id: annotation.annotationKey,
      startX: event.clientX,
      startY: event.clientY,
      offset: projectOffsets[annotation.annotationKey] || {
        x: layout.x - (target.x + target.width / 2),
        y: layout.y - (target.y + target.height / 2),
      },
    };
  };
  const moveDrag = (event: ReactPointerEvent) => {
    if (!drag.current) return;
    const state = drag.current;
    setOffsetOverrides((current) => {
      const offsets = current?.project === project ? current.offsets : projectOffsets;
      return {
        project,
        offsets: {
          ...offsets,
          [state.id]: { x: state.offset.x + event.clientX - state.startX, y: state.offset.y + event.clientY - state.startY },
        },
      };
    });
  };
  const endDrag = (event: ReactPointerEvent) => {
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* released */ }
    drag.current = null;
  };

  if (!project) return null;

  if (!activeView) {
    return (
      <div className="annotation-toolbar" aria-label="Agent annotations">
        <strong>Annotations</strong>
        <span className="annotation-toolbar-items">
          {readError ? (
            <span className="annotation-chip is-unavailable" title={readError}>
              Failed to load
            </span>
          ) : (
            <span className="annotation-chip is-unavailable">
              Loading...
            </span>
          )}
        </span>
        <button type="button" className="annotation-refresh" onClick={handleManualRefresh} aria-label="Refresh annotations">
          Refresh
        </button>
        {readError && <span className="annotation-error" role="alert">{readError}</span>}
        {staleRevision && <span className="annotation-stale" role="alert">{staleRevision}</span>}
      </div>
    );
  }

  if (activeView.annotations.length === 0) {
    return (
      <div className="annotation-toolbar" aria-label="Agent annotations">
        <strong>Annotations</strong>
        <span className="annotation-toolbar-items">
          {readError ? (
            <span className="annotation-chip is-unavailable" title={readError}>
              Failed to load annotations
            </span>
          ) : (
            <span className="annotation-chip is-unavailable">
              No annotations
            </span>
          )}
        </span>
        <button type="button" className="annotation-refresh" onClick={handleManualRefresh} aria-label="Refresh annotations">
          Refresh
        </button>
        {readError && <span className="annotation-error" role="alert">{readError}</span>}
        {staleRevision && <span className="annotation-stale" role="alert">{staleRevision}</span>}
      </div>
    );
  }

  return (
    <>
      <div className="annotation-toolbar" aria-label="Agent annotations">
        <strong>Annotations</strong>
        <div className="annotation-toolbar-items">
          {activeView.annotations.map((annotation, index) => {
            const available = snapshot.targets.has(annotation.annotationKey);
            const selectedSolution = annotation.solutions?.find((item) => item.id === annotation.selectedSolutionId);
            return (
              <button
                key={annotation.annotationKey}
                type="button"
                className={`annotation-chip is-${annotation.kind}${available ? " is-available" : " is-unavailable"}${selectedAnnotationKey === annotation.annotationKey ? " is-selected" : ""}`}
                title={available ? annotation.message : `${annotation.message}\nClick to navigate to target`}
                onClick={() => reveal(annotation)}
              >
                <span className="annotation-index" aria-hidden="true"><span>{index + 1}</span></span>
                <span className="annotation-chip-label">{annotation.title || annotation.message.slice(0, 32)}</span>
                {annotation.kind === "debug" ? <span className={`annotation-choice-state${selectedSolution ? " is-chosen" : " is-pending"}`}>{selectedSolution ? selectedSolution.title : "Not chosen"}</span> : null}
              </button>
            );
          })}
        </div>
        <button type="button" className="annotation-refresh" onClick={handleManualRefresh} aria-label="Refresh annotations">
          Refresh
        </button>
        {writeError && <span className="annotation-error" role="alert">{writeError}</span>}
        {readError && <span className="annotation-error" role="alert">Could not refresh annotations: {readError}</span>}
        {staleRevision && <span className="annotation-stale" role="alert">{staleRevision}</span>}
      </div>
      <svg className="annotation-overlay-svg" aria-hidden="true">
        {snapshot.layouts.map((layout) => {
          const target = snapshot.targets.get(layout.id);
          const route = snapshot.routes.get(layout.id);
          if (!target || !route) return null;
          const annotation = activeView.annotations.find((item) => item.annotationKey === layout.id);
          if (!annotation) return null;
          const highlight = expandBox(target, 4);
          const { to } = annotationEdgeEndpoints(layout, highlight, 8, 7);
          return (
            <g key={layout.id} data-annotation-overlay={layout.id}>
              <rect className={`annotation-target is-${annotation.kind} annotation-${annotation.severity}`} x={highlight.x} y={highlight.y} width={highlight.width} height={highlight.height} rx="7" />
              <path className={`annotation-arrow is-${annotation.kind} annotation-${annotation.severity}`} d={route.path} />
              <circle className={`annotation-arrow-tip is-${annotation.kind} annotation-${annotation.severity}`} cx={to.point.x} cy={to.point.y} r="3.5" />
            </g>
          );
        })}
      </svg>
      <div className="annotation-card-layer">
        {snapshot.layouts.map((layout) => {
          const annotation = activeView.annotations.find((item) => item.annotationKey === layout.id)!;
          const annotationIndex = activeView.annotations.findIndex((item) => item.annotationKey === layout.id) + 1;
          return (
            <article
              key={layout.id}
              data-annotation-card={layout.id}
              className={`annotation-card is-${annotation.kind} annotation-${annotation.severity || "suggestion"}${selectedAnnotationKey === annotation.annotationKey ? " is-selected" : ""}`}
              style={{ left: layout.x, top: layout.y, width: layout.width }}
              onPointerDown={(event) => startDrag(event, annotation, layout)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onClick={() => setSelectedAnnotation({ project, key: annotation.annotationKey })}
            >
              <strong><span className="annotation-index" aria-hidden="true"><span>{annotationIndex}</span></span><span>{annotation.title || annotation.message.slice(0, 32)}</span></strong>
              <section className={annotation.kind === "description" ? "annotation-description" : "annotation-problem"}><small>{annotation.kind === "description" ? "Description" : "Debug"}</small><p>{annotation.message}</p></section>
              {annotation.kind === "debug" && annotation.solutions?.length ? (
                <fieldset className="annotation-solutions" onPointerDown={(event) => event.stopPropagation()}>
                  <legend>Solutions</legend>
                  {annotation.solutions.map((solution) => (
                    <label key={solution.id} className={annotation.selectedSolutionId === solution.id ? "is-selected" : ""}>
                <input type="radio" name={`annotation-solution-${annotation.annotationKey}`} checked={annotation.selectedSolutionId === solution.id} readOnly disabled={isWriting} onClick={() => {
                        if (annotation.selectedSolutionId === solution.id) {
                          void chooseSolution(annotation.annotationKey, null);
                        } else {
                          void chooseSolution(annotation.annotationKey, solution.id);
                        }
                      }} />
                      <span><b>{solution.title}</b><em>{solution.description}</em></span>
                    </label>
                  ))}
                  {annotation.selectedSolutionId && (
                    <button type="button" className="annotation-clear-solution" disabled={isWriting} onClick={() => void chooseSolution(annotation.annotationKey, null)}>
                      Clear selection
                    </button>
                  )}
                </fieldset>
              ) : null}
            </article>
          );
        })}
      </div>
    </>
  );
}
