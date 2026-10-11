"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { routeOverlayCurvePlan } from "@/Diagram/overlayRouter";
import { annotationEdgeEndpoints, expandBox, layoutAnnotationCards, type AnnotationCardLayout, type Box } from "@/Review/annotationLayout";

type Target = {
  environment?: string;
  domain?: string;
  internalFile?: string;
  interface?: string;
  stage?: string;
  elementId?: string;
  flowElementId?: string;
  stepId?: string;
};
type Annotation = {
  id: string;
  title: string;
  message: string;
  kind: "debug" | "description";
  target: Target;
  severity: "note" | "suggestion" | "warning";
  placement: "auto" | "top" | "right" | "bottom" | "left";
  solutions: Array<{ id: string; title: string; description: string }>;
};
type AnnotationSet = { id: string; project: string; title: string; annotations: Annotation[]; selections: Record<string, string> };
type Props = {
  project: string;
  domainAliases?: Record<string,string>;
  rootRef: RefObject<HTMLDivElement | null>;
  onNavigate: (target: Target) => void;
};

const esc = (value: string) => typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, "\\$&");
const ifaceName = (value: string) => String(value || "").replace(/^(?:interface|method)\s+/i, "").split("(")[0].trim();
const internalFileName = (value: string) => String(value || "")
  .replace(/^__document__:/, "")
  .split(/[\\/]/)
  .pop()!
  .replace(/\.md$/i, "")
  .trim();
const environmentName = (value: string) => String(value || "")
  .trim()
  .replace(/\s*ENV$/i, "")
  .trim()
  .toLowerCase();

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

function targetCandidates(root: HTMLElement, target: Target): Element[] {
  if (target.flowElementId) {
    return [...root.querySelectorAll(`.flow-svg-host [data-id="${esc(target.flowElementId)}"]` )];
  }
  if (target.stepId) {
    return [...root.querySelectorAll(`[data-step-id="${esc(target.stepId)}"]` )];
  }
  if (target.elementId) {
    return [...root.querySelectorAll(`[data-annotation-id="${esc(target.elementId)}"]` )];
  }
  const selectors: string[] = [];
  if (target.interface) selectors.push(`[data-interface]`);
  else if (target.internalFile) selectors.push(`[data-internal-file]`);
  else if (target.domain) selectors.push(`[data-domain]`);
  else if (target.environment) selectors.push(`[data-env]`);
  const matched = selectors.flatMap((selector) => [...root.querySelectorAll(selector)]).filter((element) => {
    if (target.environment && environmentName(element.getAttribute("data-env") || "") !== environmentName(target.environment)) return false;
    if (target.domain && element.getAttribute("data-domain") !== target.domain) return false;
    if (target.internalFile) {
      const actual = element.getAttribute("data-internal-file") || "";
      if (internalFileName(actual) !== internalFileName(target.internalFile)) return false;
    }
    if (target.interface && ifaceName(element.getAttribute("data-interface") || "") !== ifaceName(target.interface)) return false;
    return true;
  });
  if (matched.length) return matched;
  if (target.stage) return [...root.querySelectorAll(`.stage-map-node[data-stage="${esc(target.stage)}"]` )];
  return [];
}

function bestTarget(root: HTMLElement, target: Target): { element: Element; box: Box } | null {
  const rootRect = root.getBoundingClientRect();
  const candidates = targetCandidates(root, target)
    .map((element) => ({ element, box: rectInRoot(element, rootRect) }))
    .filter((item): item is { element: Element; box: Box } => Boolean(item.box));
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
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

export function AnnotationWorkspace({ project, rootRef, onNavigate, domainAliases }: Props) {
  const [set, setSet] = useState<AnnotationSet | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const [cardSizes, setCardSizes] = useState<Record<string, { width: number; height: number }>>({});
  const [geometryVersion, setGeometryVersion] = useState(0);
  const selectionGeneration = useRef(0);
  useEffect(() => {
    selectionGeneration.current += 1;
    return () => { selectionGeneration.current += 1; };
  }, [project, set?.id]);
  const geometryKey = useRef("");
  const drag = useRef<{ id: string; startX: number; startY: number; offset: { x: number; y: number } } | null>(null);
  const routeCandidates = useRef(new Map<string, number>());

  useEffect(() => {
    if (!project) { setSet(null); return; }
    let disposed = false;
    const poll = async () => {
      try {
        const response = await fetch(`/api/annotations?${new URLSearchParams({ project })}`, { cache: "no-store" });
        const body = await response.json() as { set: AnnotationSet | null };
        if (!disposed) setSet((current) => current?.id === body.set?.id ? current : body.set);
      } catch { /* 下一轮重试 */ }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1500);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [project]);

  useEffect(() => {
    if (!project) return;
    try {
      const raw = localStorage.getItem(`my-ai-workspace:annotations:${project}`);
      if (!raw) return;
      const saved = JSON.parse(raw) as { offsets?: Record<string, { x: number; y: number }> };
      setOffsets(saved.offsets || {});
    } catch { /* ignore invalid view state */ }
  }, [project]);

  useEffect(() => {
    if (!project) return;
    localStorage.setItem(`my-ai-workspace:annotations:${project}`, JSON.stringify({ offsets }));
  }, [project, offsets]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !set?.annotations.length) return;
    let raf = 0;
    let disposed = false;
    let stableFrames = 0;
    let remainingFrames = 0;
    const geometrySignature = () => {
      const rr = root.getBoundingClientRect();
      return set.annotations.map((annotation) => {
        const hit = bestTarget(root, {...annotation.target, domain: domainAliases?.[annotation.target.domain || ""] || annotation.target.domain});
        return hit ? `${annotation.id}:${Math.round(hit.box.x * 2)},${Math.round(hit.box.y * 2)},${Math.round(hit.box.width * 2)},${Math.round(hit.box.height * 2)}` : `${annotation.id}:missing`;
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
      for (const annotation of set.annotations) {
        for (const element of targetCandidates(root, annotation.target)) {
          resize.observe(element);
          intersection.observe(element);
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
  }, [rootRef, set]);

  const snapshot = useMemo(() => {
    void geometryVersion;
    const root = rootRef.current;
    if (!root || !set) return { targets: new Map<string, Box>(), layouts: [] as AnnotationCardLayout[], obstacles: [] as Box[] };
    const rootRect = root.getBoundingClientRect();
    const targets = new Map<string, Box>();
    for (const annotation of set.annotations) {
      const hit = bestTarget(root, {...annotation.target, domain: domainAliases?.[annotation.target.domain || ""] || annotation.target.domain});
      if (hit) targets.set(annotation.id, hit.box);
    }
    const visible = set.annotations.filter((item) => targets.has(item.id));
    const toolbar = root.querySelector(".annotation-toolbar")?.getBoundingClientRect();
    const bounds = { x: 8, y: toolbar ? toolbar.bottom - rootRect.top + 8 : 44, width: Math.max(280, root.clientWidth - 16), height: Math.max(140, root.clientHeight - (toolbar ? toolbar.height : 36) - 16) };
    const obstacles = collectObstacles(root, rootRect, targets);
    if (toolbar) obstacles.unshift({ x: toolbar.left - rootRect.left, y: toolbar.top - rootRect.top, width: toolbar.width, height: toolbar.height });
    const layouts = layoutAnnotationCards(visible.map((item) => ({
      id: item.id,
      target: targets.get(item.id)!,
      placement: item.placement || "auto",
      manualOffset: offsets[item.id],
      cardSize: cardSizes[item.id] || {
        width: 268,
        height: Math.max(item.kind === "description" ? 86 : 116, 66 + Math.ceil(item.message.length / 32) * 16 + (item.solutions?.length || 0) * 54),
      },
    })), bounds, obstacles);
    return { targets, layouts, obstacles };
  }, [cardSizes, geometryVersion, offsets, rootRef, set, domainAliases]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !set) return;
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
  }, [geometryVersion, rootRef, set, snapshot.layouts]);

  const navigate = useCallback((annotation: Annotation) => {
    setSelectedId(annotation.id);
    onNavigate(annotation.target);
  }, [onNavigate]);

  const chooseSolution = useCallback(async (annotationId: string, solutionId: string) => {
    if (!set) return;
    const generation = ++selectionGeneration.current;
    const response = await fetch("/api/annotations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ project, setId: set.id, annotationId, solutionId }),
    });
    const body = await response.json() as { set?: AnnotationSet; error?: string };
    if (generation === selectionGeneration.current && response.ok && body.set) setSet(body.set);
  }, [project, set]);

  const startDrag = (event: ReactPointerEvent, annotation: Annotation, layout: AnnotationCardLayout, target: Box) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: annotation.id,
      startX: event.clientX,
      startY: event.clientY,
      offset: offsets[annotation.id] || {
        x: layout.x - (target.x + target.width / 2),
        y: layout.y - (target.y + target.height / 2),
      },
    };
  };
  const moveDrag = (event: ReactPointerEvent) => {
    if (!drag.current) return;
    const state = drag.current;
    setOffsets((current) => ({ ...current, [state.id]: { x: state.offset.x + event.clientX - state.startX, y: state.offset.y + event.clientY - state.startY } }));
  };
  const endDrag = (event: ReactPointerEvent) => {
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* released */ }
    drag.current = null;
  };

  if (!set?.annotations.length) return null;
  const root = rootRef.current;
  const routeBounds = root ? { x: 4, y: 4, width: root.clientWidth - 8, height: root.clientHeight - 8 } : { x: 0, y: 0, width: 1, height: 1 };

  return (
    <>
      <div className="annotation-toolbar" aria-label="Agent 注释">
        <strong>{set.title}</strong>
        <div className="annotation-toolbar-items">
          {set.annotations.map((annotation, index) => {
            const available = snapshot.targets.has(annotation.id);
            const selectedSolution = annotation.solutions?.find((item) => item.id === set.selections?.[annotation.id]);
            return (
              <button
                key={annotation.id}
                type="button"
                className={`annotation-chip is-${annotation.kind}${available ? " is-available" : " is-unavailable"}${selectedId === annotation.id ? " is-selected" : ""}`}
                title={available ? annotation.message : `${annotation.message}\n点击前往目标`}
                onClick={() => navigate(annotation)}
              >
                <span className="annotation-index" aria-hidden="true"><span>{index + 1}</span></span>
                <span className="annotation-chip-label">{annotation.title}</span>
                {annotation.kind === "debug" ? <span className={`annotation-choice-state${selectedSolution ? " is-chosen" : " is-pending"}`}>{selectedSolution ? selectedSolution.title : "未选"}</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      <svg className="annotation-overlay-svg" aria-hidden="true">
        {snapshot.layouts.map((layout, lane) => {
          const target = snapshot.targets.get(layout.id)!;
          const annotation = set.annotations.find((item) => item.id === layout.id)!;
          const highlight = expandBox(target, 4);
          const { from, to } = annotationEdgeEndpoints(layout, highlight, 8, 7);
          const obstacles = [...snapshot.obstacles, ...snapshot.layouts.filter((item) => item.id !== layout.id)];
          const route = routeOverlayCurvePlan(from.point, to.point, obstacles, {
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
          const annotation = set.annotations.find((item) => item.id === layout.id)!;
          const annotationIndex = set.annotations.findIndex((item) => item.id === layout.id) + 1;
          const target = snapshot.targets.get(layout.id)!;
          const selectedSolutionId = set.selections?.[annotation.id] || "";
          return (
            <article
              key={layout.id}
              data-annotation-card={layout.id}
              className={`annotation-card is-${annotation.kind} annotation-${annotation.severity}${selectedId === annotation.id ? " is-selected" : ""}`}
              style={{ left: layout.x, top: layout.y, width: layout.width }}
              onPointerDown={(event) => startDrag(event, annotation, layout, target)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onClick={() => setSelectedId(annotation.id)}
            >
              <strong><span className="annotation-index" aria-hidden="true"><span>{annotationIndex}</span></span><span>{annotation.title}</span></strong>
              <section className={annotation.kind === "description" ? "annotation-description" : "annotation-problem"}><small>{annotation.kind === "description" ? "说明" : "Debug"}</small><p>{annotation.message}</p></section>
              {annotation.kind === "debug" && annotation.solutions?.length ? (
                <fieldset className="annotation-solutions" onPointerDown={(event) => event.stopPropagation()}>
                  <legend>可选方案</legend>
                  {annotation.solutions.map((solution) => (
                    <label key={solution.id} className={selectedSolutionId === solution.id ? "is-selected" : ""}>
                      <input type="radio" name={`annotation-solution-${annotation.id}`} checked={selectedSolutionId === solution.id} readOnly onClick={() => void chooseSolution(annotation.id, solution.id)} />
                      <span><b>{solution.title}</b><em>{solution.description}</em></span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
            </article>
          );
        })}
      </div>
    </>
  );
}
