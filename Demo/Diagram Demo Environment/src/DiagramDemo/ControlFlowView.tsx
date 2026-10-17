import { useLayoutEffect, useState, useCallback, useRef, useMemo } from "react";
import { buildNormalReadFixture, buildWarningFixture, buildErrorFixture } from "./engine/flowFixture";
import { renderSceneSvg, finalizeSvgViewport } from "./engine/scene/render/renderScene";
import { fitSvgToHost } from "./engine/fitSvg";
import { morphFlowSvg } from "./engine/morphSvg";
import { drawingElements } from "./engine/geometry/drawingElements";
import { ENV_TAG_H, ENV_LABEL_GAP } from "./engine/geometry/metrics";
import { bindPathSparkHover } from "./engine/pathSpark";
import type { FlowScene } from "./engine/geometry/types";
import type { RenderHandlers } from "./engine/scene/render/handlers";
import { buildExecutionTree } from "./engine/executionTree";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pulseHit(target: EventTarget | null): Promise<void> {
  const el = target as Element | null;
  const hit =
    el?.closest?.(
      '[data-kind="environment"],[data-kind="env-frame"],[data-kind="env-label-top"],[data-kind="env-label-bottom"],[data-kind="actor-header"],[data-kind="actor-footer"]',
    ) || null;
  if (!hit || prefersReducedMotion()) return Promise.resolve();
  hit.classList.remove("flow-hit--press");
  void (hit as HTMLElement).offsetWidth;
  hit.classList.add("flow-hit--press");
  return new Promise((resolve) => {
    window.setTimeout(resolve, 100);
  });
}

function getScenario(kind: string) {
  switch (kind) {
    case "warning": return buildWarningFixture();
    case "error": return buildErrorFixture();
    default: return buildNormalReadFixture();
  }
}

export function ControlFlowView() {
  const [collapsedEnvs, setCollapsedEnvs] = useState<string[]>([]);
  const [showSource, setShowSource] = useState<boolean>(false);
  const [activeKind, setActiveKind] = useState<string>("normal");
  const hostRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastSceneRef = useRef<FlowScene | null>(null);
  const sparkRef = useRef<(() => void) | null>(null);

  const scenarioSource = useMemo(() => {
    const source: Record<string, string> = {
      normal: `sequence {
  Client -> Gateway: GET /api/project
  Gateway -> Workspace: readProject()
  Workspace -> ProjectDocuments: loadStructure()
  ProjectDocuments -> FileRules: validate()
  FileRules -> ProjectDocuments: rules OK
  ProjectDocuments -> Workspace: project data
  Workspace -> Gateway: project snapshot
  Gateway -> Client: project
}`,
      warning: `sequence {
  Client -> Gateway: GET /api/project
  Gateway -> Workspace: readProject()
  Workspace -> ProjectDocuments: loadStructure()
  ProjectDocuments -> FileRules: validate()
  FileRules -> ProjectDocuments: warnings found
  ProjectDocuments -> Workspace: data + warnings
  Workspace -> Gateway: snapshot + warnings
  Gateway -> Client: project (warnings)
}`,
      error: `sequence {
  Client -> Gateway: GET /api/project
  Gateway -> Workspace: readProject()
  Workspace -> ProjectDocuments: loadStructure()
  ProjectDocuments -> Workspace: file not found
  Workspace -> Gateway: error: not found
  Gateway -> Client: error
}`,
    };
    return source;
  }, []);

  const renderScenario = useCallback((kind: string) => {
    const host = hostRef.current;
    if (!host) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const signal = controller.signal;

    if (showSource) {
      host.classList.add("flow-source-mode");
      host.style.display = "flex";
      host.style.alignItems = "stretch";
      host.style.justifyContent = "stretch";
      host.style.overflow = "auto";
      const src = scenarioSource[kind] || scenarioSource.normal;
      const pre = document.createElement("pre");
      pre.className = "flow-source-view";
      pre.textContent = src;
      host.innerHTML = "";
      host.appendChild(pre);
      return;
    }
    host.classList.remove("flow-source-mode");

    let scene = getScenario(kind);

    if (collapsedEnvs.length > 0) {
      const internalActors = new Set<string>();
      const stubActors: typeof scene.actors = [];

      for (const envName of collapsedEnvs) {
        const env = scene.environments.find(e => e.name === envName);
        if (!env || env.collapsed) continue;

        env.collapsed = true;

        const internal = scene.actors
          .filter(a => a.envId === env.id || (a.envId === null && a.name === env.name))
          .map(a => a.id);
        for (const id of internal) {
          internalActors.add(id);
        }

        const stub = {
          id: `stub-${env.id}`,
          name: env.name,
          envId: env.id,
          kind: "env-stub" as const,
          color: "#e8eaed",
          centerX: env.box.x + env.box.width / 2,
          header: { x: env.box.x, y: env.box.y, width: env.box.width, height: 24 },
          footer: null,
          lineY1: env.box.y + ENV_TAG_H + ENV_LABEL_GAP,
          lineY2: env.box.y + env.box.height - ENV_TAG_H - ENV_LABEL_GAP,
        };
        stubActors.push(stub);
      }

      scene = {
        ...scene,
        actors: [...scene.actors.filter(a => !internalActors.has(a.id)), ...stubActors],
      };

      const remapX = (actorId: string): number | null => {
        if (!internalActors.has(actorId)) return null;
        for (const stub of stubActors) {
          const env = scene.environments.find(e => e.id === stub.envId);
          if (env && internalActors.has(actorId) && env.actorIds.includes(actorId)) {
            return stub.centerX;
          }
        }
        return null;
      };

      const filteredMessages = scene.messages
        .filter(m => !(internalActors.has(m.fromId) && internalActors.has(m.toId)))
        .map(m => {
          const newM = { ...m };
          const lp = m.labelPlacement || { midX: (m.x1 + m.x2) / 2, aboveY: m.y - 8, belowY: m.y + 8 };
          const fromStub = remapX(m.fromId);
          if (fromStub !== null) {
            newM.x1 = fromStub;
            newM.labelPlacement = {
              midX: (fromStub + newM.x2) / 2,
              aboveY: lp.aboveY,
              belowY: lp.belowY,
            };
          }
          const toStub = remapX(m.toId);
          if (toStub !== null) {
            newM.x2 = toStub;
            newM.labelPlacement = {
              midX: (newM.x1 + toStub) / 2,
              aboveY: newM.labelPlacement?.aboveY ?? lp.aboveY,
              belowY: newM.labelPlacement?.belowY ?? lp.belowY,
            };
          }
          return newM;
        });

      const filteredActivations = scene.activations.filter(
        a => !internalActors.has(a.actorId)
      );

      scene = {
        ...scene,
        messages: filteredMessages,
        activations: filteredActivations,
      };

      scene.drawingElements = drawingElements(scene);
    }

    const handlers: RenderHandlers = {
      onEnvToggle: async (envName: string, ev) => {
        await pulseHit(ev?.target || null);
        setCollapsedEnvs(prev => {
          if (prev.includes(envName)) {
            return prev.filter(name => name !== envName);
          }
          return [...prev, envName];
        });
      },
    };

    const executionTree = buildExecutionTree(scene);
    const svg = renderSceneSvg(scene, executionTree, handlers);

    const layoutFit = (svgEl: SVGSVGElement) => {
      finalizeSvgViewport(svgEl, 12);
      if (hostRef.current) {
        fitSvgToHost(svgEl, hostRef.current, { contain: true });
      }
    };

    layoutFit(svg);

    const currentSvg = host.querySelector("svg[data-kind='flow-scene']") as SVGSVGElement;
    if (currentSvg) {
      morphFlowSvg(host, svg, layoutFit, { signal }).then(() => {
        if (signal.aborted) return;
        const finalSvg = host.querySelector("svg[data-kind='flow-scene']") as SVGSVGElement;
        if (finalSvg) {
          sparkRef.current?.();
          sparkRef.current = bindPathSparkHover(finalSvg);
        }
      }).catch((err) => {
        if (signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        const finalSvg = host.querySelector("svg[data-kind='flow-scene']") as SVGSVGElement;
        if (finalSvg) {
          sparkRef.current?.();
          sparkRef.current = bindPathSparkHover(finalSvg);
        }
      });
    } else {
      host.innerHTML = "";
      host.appendChild(svg);
      sparkRef.current?.();
      sparkRef.current = bindPathSparkHover(svg);
    }

    lastSceneRef.current = scene;
  }, [collapsedEnvs, showSource, scenarioSource]);

  useLayoutEffect(() => {
    renderScenario(activeKind);
  }, [activeKind, renderScenario]);

  const handleContextMenu = useCallback((ev: React.MouseEvent) => {
    ev.preventDefault();
    setShowSource(prev => !prev);
  }, []);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const onResize = () => {
      const svg = host.querySelector("svg[data-kind='flow-scene']") as SVGSVGElement;
      if (!svg || !lastSceneRef.current) return;
      fitSvgToHost(svg, host, { contain: true });
    };

    const ro = new ResizeObserver(onResize);
    ro.observe(host);
    window.addEventListener("resize", onResize);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      abortRef.current?.abort();
      sparkRef.current?.();
      sparkRef.current = null;
    };
  }, []);

  return (
    <div className="control-flow-view">
      <div className="workbench-pane-caption">
        <span>CONTROL</span>
        <small>Interface Call Sequence</small>
        <label>
          Scenario
          <select aria-label="Scenario" value={activeKind} onChange={(e) => setActiveKind(e.target.value)}>
            <option value="normal">Normal</option>
            <option value="warning">Warning</option>
            <option value="error">Error</option>
          </select>
        </label>
      </div>
      <div className="control-flow-scroll">
        <div id="control-flow-host" ref={hostRef} className="control-flow-host" onContextMenu={handleContextMenu} />
      </div>
    </div>
  );
}