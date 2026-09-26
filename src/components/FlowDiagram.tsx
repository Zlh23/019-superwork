"use client";

import { useEffect, useRef, useState } from "react";
import { present, type FlowIR, type ViewState } from "@/lib/flow";
import { fitSvgToHostWidth } from "@/lib/diagram/fitSvg";
import { morphFlowSvg } from "@/lib/diagram/morphSvg";
import { bindPathSparkHover } from "@/lib/diagram/pathSpark";
import { finalizeSvgViewport } from "@/lib/diagram/scene";

type Props = {
  ir: FlowIR;
  source: string;
  viewState: ViewState;
  onStageToggle?: (label: string) => void;
  onTabSelect?: (tabId: string) => void;
  onEnvToggle?: (envName: string) => void;
  onDomainSelect?: (target: {
    envName: string;
    domain: string;
  }) => void;
  onMethodSelect?: (target: {
    envName: string;
    domain: string;
    method: string;
  }) => void;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pulseHit(target: EventTarget | null): Promise<void> {
  const el = target as Element | null;
  const hit =
    el?.closest?.(
      '[data-kind="stage"],[data-kind="event-chip"],[data-kind="environment"],[data-kind="env-frame"],[data-kind="env-label-top"],[data-kind="env-label-bottom"],[data-kind="substage"],[data-kind="actor-header"],[data-kind="actor-footer"],[data-kind="note"][data-note-role="method"]',
    ) || null;
  if (!hit || prefersReducedMotion()) return Promise.resolve();
  hit.classList.remove("flow-hit--press");
  void (hit as HTMLElement).offsetWidth;
  hit.classList.add("flow-hit--press");
  return new Promise((resolve) => {
    window.setTimeout(resolve, 100);
  });
}

/**
 * L3 出图：viewState 变化时按元素 FLIP（坐标+形状）/ 张开 / 消失。
 */
export function FlowDiagram({
  ir,
  source,
  viewState,
  onStageToggle,
  onTabSelect,
  onEnvToggle,
  onDomainSelect,
  onMethodSelect,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageToggleRef = useRef(onStageToggle);
  stageToggleRef.current = onStageToggle;
  const tabSelectRef = useRef(onTabSelect);
  tabSelectRef.current = onTabSelect;
  const envToggleRef = useRef(onEnvToggle);
  envToggleRef.current = onEnvToggle;
  const domainSelectRef = useRef(onDomainSelect);
  domainSelectRef.current = onDomainSelect;
  const methodSelectRef = useRef(onMethodSelect);
  methodSelectRef.current = onMethodSelect;
  const [error, setError] = useState("");
  const genRef = useRef(0);

  const openStages = [...(viewState.openStages || [])];
  const activeTabs = [...(viewState.activeTabs || [])];
  const collapsedEnvs = [...(viewState.collapsedEnvs || [])];
  const stagesKey = openStages.slice().sort().join(",");
  const tabsKey = activeTabs.slice().sort().join(",");
  const collapseKey = collapsedEnvs.slice().sort().join(",");

  useEffect(() => {
    const gen = ++genRef.current;
    let cancelled = false;
    const sparkUnbind = { current: undefined as (() => void) | undefined };
    setError("");
    const host = hostRef.current;
    if (!host || !ir?.hasFlow) return;

    const refit = (svg: SVGSVGElement) => {
      if (cancelled || !hostRef.current) return;
      finalizeSvgViewport(svg, 28);
      fitSvgToHostWidth(svg, hostRef.current);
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
        const { svg } = await present(
          ir,
          viewState,
          {
            onStageToggle: (label, ev) => {
              void wrapHandler(stageToggleRef.current)(label, ev);
            },
            onTabSelect: (id, ev) => {
              void wrapHandler(tabSelectRef.current)(id, ev);
            },
            onEnvToggle: (envName, ev) => {
              void wrapHandler(envToggleRef.current)(envName, ev);
            },
            onDomainSelect: (target, ev) => {
              void wrapHandler(domainSelectRef.current)(target, ev);
            },
            onMethodSelect: (target, ev) => {
              void wrapHandler(methodSelectRef.current)(target, ev);
            },
          },
          source,
        );
        if (cancelled || gen !== genRef.current) return;

        await morphFlowSvg(host, svg, refit);
        if (cancelled || gen !== genRef.current) return;
        requestAnimationFrame(() => {
          const cur = hostRef.current?.querySelector("svg.flow-scene-svg");
          if (cur) {
            refit(cur as SVGSVGElement);
            sparkUnbind.current?.();
            sparkUnbind.current = bindPathSparkHover(cur as SVGSVGElement);
          }
        });
      } catch (err) {
        if (!cancelled && gen === genRef.current) {
          setError(String((err as Error).message || err));
        }
      }
    })();

    const onResize = () => {
      if (hostRef.current?.dataset.flowMorphing === "1") return;
      const svg = hostRef.current?.querySelector("svg.flow-scene-svg");
      if (svg) refit(svg as SVGSVGElement);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);
    window.addEventListener("resize", onResize);

    return () => {
      cancelled = true;
      sparkUnbind.current?.();
      ro.disconnect();
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ir, source, stagesKey, tabsKey, collapseKey]);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-2">
      {error ? (
        <p className="mb-3 shrink-0 text-sm text-red-300">图渲染失败：{error}</p>
      ) : null}
      <div
        ref={hostRef}
        className="flow-svg-host flex min-h-0 w-full flex-1 items-center justify-center overflow-auto [&_svg]:max-w-none"
      />
    </div>
  );
}
