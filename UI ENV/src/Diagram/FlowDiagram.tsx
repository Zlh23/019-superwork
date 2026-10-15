"use client";
import {stageRailPortOrder, stageRailPortOrderByIdentity} from "./stageMapModel";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { requestControlFlow } from "./requestControlFlow";
import type { FlowIR, ViewState } from "../shared/bridge/Compiler/flow";
import { fitSvgToHost } from "@/Diagram/fitSvg";
import { morphFlowSvg } from "@/Diagram/morphSvg";
import { finalizeSvgViewport } from "@/Diagram/scene/render/renderScene";
import {
  mountStageRailOverlay,
  railOverlayPads,
} from "@/Diagram/scene/render/stageRailOverlay";
import { captureSceneMapper } from "./scene/render/viewport";
import { mountInterfaceExpandOverlay } from "@/Diagram/scene/render/interfaceExpandOverlay";

import type { FlowScene } from "@/Diagram/scene/types";
import {
  visibleInterfacesFromScene,
} from "@/Diagram/scene/visibleInterfaces";
import type { ExpandedInterface } from "@/Diagram/scene/render/handlers";
import type { ControlPortOrder, ControlPortOrderByIdentity } from "@/Diagram/stageMapModel";

function flowSourceBody(source: string): string {
  const m = String(source || "").match(
    /```controlled-flow[^\n]*\r?\n([\s\S]*?)```/,
  );
  return (m?.[1] || source || "").trim();
}

type Props = {
  ir: FlowIR;
  projectName: string;
  source: string;
  viewState: ViewState;
  onEnvToggle?: (envName: string) => void;
  onDomainSelect?: (target: {
    envName: string;
    domain: string;
  }) => void;
  onInterfaceSelect?: (target: {
    envName: string;
    domain: string;
    interface: string;
  }) => void;
  onVisibleInterfacesChange?: (targets: Array<{
    envName: string;
    domain: string;
    interface: string;
  }>) => void;
  expandedInterface?: ExpandedInterface | null;
  /** Control IO 栏上→下序，供 StageMap 对齐 */
  onStagePortOrder?: (order: ControlPortOrder | null) => void;
  /** 语义身份端口排序，优先于 label-only order */
  onStagePortOrderByIdentity?: (order: ControlPortOrderByIdentity | null) => void;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pulseHit(target: EventTarget | null): Promise<void> {
  const el = target as Element | null;
  const hit =
    el?.closest?.(
      '[data-kind="environment"],[data-kind="env-frame"],[data-kind="env-label-top"],[data-kind="env-label-bottom"],[data-kind="actor-header"],[data-kind="actor-footer"],[data-kind="note"][data-note-role="interface"],[data-interface-expand="1"]',
    ) || null;
  if (!hit || prefersReducedMotion()) return Promise.resolve();
  hit.classList.remove("flow-hit--press");
  void (hit as HTMLElement).offsetWidth;
  hit.classList.add("flow-hit--press");
  return new Promise((resolve) => {
    window.setTimeout(resolve, 100);
  });
}

/** 接口就地展开：时序内联 morph，不镜头聚焦。 */
export function FlowDiagram({
  ir,
  projectName,
  source,
  viewState,
  onEnvToggle,
  onDomainSelect,
  onInterfaceSelect,
  onVisibleInterfacesChange,
  expandedInterface = null,
  onStagePortOrder,
  onStagePortOrderByIdentity,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const envToggleRef = useRef(onEnvToggle);
  const domainSelectRef = useRef(onDomainSelect);
  const interfaceSelectRef = useRef(onInterfaceSelect);
  const visibleInterfacesRef = useRef(onVisibleInterfacesChange);
  const portOrderRef = useRef(onStagePortOrder);
  const portOrderByIdentityRef = useRef(onStagePortOrderByIdentity);
  useLayoutEffect(() => {
    envToggleRef.current = onEnvToggle;
    domainSelectRef.current = onDomainSelect;
    interfaceSelectRef.current = onInterfaceSelect;
    visibleInterfacesRef.current = onVisibleInterfacesChange;
    portOrderRef.current = onStagePortOrder;
    portOrderByIdentityRef.current = onStagePortOrderByIdentity;
  }, [onEnvToggle, onDomainSelect, onInterfaceSelect, onVisibleInterfacesChange, onStagePortOrder, onStagePortOrderByIdentity]);
  const [renderError, setRenderError] = useState<{
    projectName: string;
    ir: FlowIR | null;
    source: string;
    stagesKey: string;
    tabsKey: string;
    collapseKey: string;
    expandKey: string;
    message: string;
  } | null>(null);
  const [mode, setMode] = useState<"render" | "source">("render");
  const genRef = useRef(0);
  const sourceText = useMemo(() => flowSourceBody(source), [source]);

  const openStages = [...(viewState.openStages || [])];
  const activeTabs = [...(viewState.activeTabs || [])];
  const collapsedEnvs = [...(viewState.collapsedEnvs || [])];
  const stagesKey = openStages.slice().sort().join(",");
  const tabsKey = activeTabs.slice().sort().join(",");
  const collapseKey = collapsedEnvs.slice().sort().join(",");
  const expandKey = expandedInterface
    ? `${expandedInterface.envName}|${expandedInterface.domain}|${expandedInterface.interface}`
    : "";
  const error = renderError && renderError.projectName === projectName &&
    renderError.ir === ir && renderError.source === source &&
    renderError.stagesKey === stagesKey && renderError.tabsKey === tabsKey &&
    renderError.collapseKey === collapseKey && renderError.expandKey === expandKey
    ? renderError.message
    : "";

  useEffect(() => {
    if (mode !== "render") return;
    const gen = ++genRef.current;
    let cancelled = false;
    const requestController = new AbortController();
    const host = hostRef.current;
    if (!host || !ir?.hasFlow) return;

    let lastScene: FlowScene | null = null;
    const measuredViewports = new WeakSet<SVGSVGElement>();
    const layoutFit = (svg: SVGSVGElement) => {
      if (cancelled || !hostRef.current) return;
      // Measure final geometry once, before FLIP transforms can affect getBBox().
      if (!measuredViewports.has(svg)) {
        finalizeSvgViewport(svg, 12);
        measuredViewports.add(svg);
      }
      svg.style.transition = "none";
      svg.style.transform = "";
      const { leftPad, rightPad } = railOverlayPads(lastScene?.stageRail);
      fitSvgToHost(svg, hostRef.current, { contain: true, leftPad, rightPad });
      // 展开框/锚点可能落在主 SVG 外侧，允许画出宿主盒
      hostRef.current.style.overflow = "visible";
      if (lastScene) {
        // 右栏 IO；接口展开只画虚线框与锚点（伪代码在左栏 Layout 阅读界面）
        const map = captureSceneMapper(svg, hostRef.current);
        mountStageRailOverlay(hostRef.current, svg, lastScene, {map});
        mountInterfaceExpandOverlay(hostRef.current, svg, lastScene, map);
        const identityOrder = stageRailPortOrderByIdentity(lastScene);
        if (identityOrder) {
          portOrderByIdentityRef.current?.(identityOrder);
        } else {
          portOrderRef.current?.(stageRailPortOrder(lastScene));
        }
      }
    };

    const wrapHandler =
      <T,>(fn: ((arg: T) => void) | undefined) =>
      async (arg: T, ev?: Event) => {
        await pulseHit(ev?.target ?? null);
        if (cancelled) return;
        fn?.(arg);
      };

    (async () => {
      try {
        const stableScrollLeft = host.scrollLeft;
        const stableScrollTop = host.scrollTop;
        const projectedViewState = { ...viewState, expandedInterface };
        const presented = await requestControlFlow(
          projectName,
          projectedViewState,
          {
            onEnvToggle: (envName, ev) => {
              void wrapHandler(envToggleRef.current)(envName, ev);
            },
            onDomainSelect: (target, ev) => {
              void wrapHandler(domainSelectRef.current)(target, ev);
            },
            onInterfaceSelect: (target, ev) => {
              void wrapHandler(interfaceSelectRef.current)(target, ev);
            },
          },
          requestController.signal,
        );
        if (cancelled || gen !== genRef.current) return;
        const scene = presented.scene;
        if (!scene) throw new Error("FlowScene 未生成");
        lastScene = scene;
        visibleInterfacesRef.current?.(visibleInterfacesFromScene(scene));
        const { svg } = presented;

        await morphFlowSvg(host, svg, layoutFit, { signal: requestController.signal });

        if (cancelled || gen !== genRef.current) return;
        host.scrollLeft = stableScrollLeft;
        host.scrollTop = stableScrollTop;

      } catch (err) {
        if (cancelled || gen !== genRef.current) return;
        lastScene = null;
        host.replaceChildren();
        visibleInterfacesRef.current?.([]);
        portOrderByIdentityRef.current?.(null);
        portOrderRef.current?.(null);
        setRenderError({
          projectName,
          ir,
          source,
          stagesKey,
          tabsKey,
          collapseKey,
          expandKey,
          message: String((err as Error).message || err),
        });
      }
    })();

    const onWinResize = () => {
      // Until projection resolves, the visible SVG still belongs to the old scene.
      // Fitting it with an empty stageRail would clear its reserved IO padding.
      if (!lastScene || hostRef.current?.dataset.flowMorphing === "1") return;
      const svgEl = hostRef.current?.querySelector(
        "svg.flow-scene-svg",
      ) as SVGSVGElement | null;
      if (!svgEl || !hostRef.current) return;
      layoutFit(svgEl);
    };
    const ro = new ResizeObserver(onWinResize);
    ro.observe(host);
    window.addEventListener("resize", onWinResize);

    return () => {
      cancelled = true;
      requestController.abort();
      ro.disconnect();
      window.removeEventListener("resize", onWinResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectName, ir, source, stagesKey, tabsKey, collapseKey, expandKey, mode]);

  const toggleMode = (e: MouseEvent) => {
    e.preventDefault();
    setRenderError(null);
    setMode((m) => (m === "render" ? "source" : "render"));
  };

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-auto p-2"
      onContextMenu={toggleMode}
    >
      {error && mode === "render" ? (
        <p role="alert" className="mb-3 shrink-0 text-sm text-red-300">图渲染失败：{error}</p>
      ) : null}
      {mode === "source" ? (
        <pre className="flow-source-view m-0 min-h-0 flex-1 overflow-auto rounded bg-zinc-950/60 p-3 text-[12px] leading-5 text-zinc-300">
          {sourceText || "（无源码）"}
        </pre>
      ) : (
        <div
          ref={hostRef}
          className="flow-svg-host flex min-h-0 w-full flex-1 items-center justify-center overflow-visible [&_svg]:max-w-full [&_svg]:max-h-full"
        />
      )}
    </div>
  );
}
