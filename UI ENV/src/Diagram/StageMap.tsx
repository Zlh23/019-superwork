"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FlowIR } from "../shared/bridge/Compiler/flow";
import { fitSvgToHost } from "@/Diagram/fitSvg";
import { SEMANTIC } from "@/shared/palette";
import {
  requestStageMap,
  resolveStageMapTarget,
  resolveExitTarget,
  EXIT_R,
  PORT_R,
  START_R,
  type ControlPortOrder,
  type StageMapLayout,
} from "@/Diagram/stageMapModel";

type Props = {
  ir: FlowIR;
  projectName: string;
  /** 当前流程层可见 Stage；缺省用 ir.stages */
  stages?: string[];
  parentStage?: string | null;
  activeStage: string | null;
  activeEventLabel?: string | null;
  onStageSelect: (stage: string, eventTabId?: string, target?: import("../shared/bridge/Compiler/flow/types").StageNavigationTarget) => void;
  onStageOpen?: (stage: string) => void;
  onSourceReveal?: (stage: string, eventTabId?: string, target?: import("../shared/bridge/Compiler/flow/types").StageNavigationTarget) => void;
  /** 下方 Control IO 栏序；决定当前 Stage 在图上的 port 上下序 */
  controlPortOrder?: ControlPortOrder | null;
  /** 语义身份端口排序；优先于 controlPortOrder */
  controlPortOrderByIdentity?: import("./stageMapModel").ControlPortOrderByIdentity | null;
};

function escapeXml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pointsToPath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  const [p0, ...rest] = points;
  return `M ${p0.x} ${p0.y}` + rest.map((p) => ` L ${p.x} ${p.y}`).join("");
}

type ScopedStageMapLayout = StageMapLayout & { parentLayout?: StageMapLayout; parentStage?: string; exitNavigation?: Record<string, import("../shared/bridge/Compiler/flow/types").StageNavigationTarget>; parentExitNavigation?: Record<string, import("../shared/bridge/Compiler/flow/types").StageNavigationTarget> };

export function renderSvg(
  layout: ScopedStageMapLayout,
  activeStage: string | null,
  activeNorm: string,
  stageParents: Record<string, string>,
): string {
  if (!layout.width) return "";
  const framed = Boolean(layout.parentStage && layout.parentLayout);
  const width = layout.width + (framed ? 120 : 0);
  const height = layout.height + (framed ? 136 : 0);
  const parts: string[] = [];
  parts.push(
    `<svg class="stage-map-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
  );
  parts.push(
    `<defs><marker id="sm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#a1a1aa"/></marker></defs>`,
  );

  if (framed) {
    const parent = escapeXml(layout.parentStage || "");
    parts.push(`<g class="stage-map-parent-shell" data-stage="${parent}"><rect class="stage-map-parent-border" x="20" y="16" width="${width - 40}" height="${height - 32}" rx="14" fill="#17212b" stroke="#3b718f" stroke-width="1.5"/><text x="${width / 2}" y="39" text-anchor="middle" fill="#7dd3fc" font-size="14" font-weight="600">${parent}</text>`);
    for (const [index, port] of (layout.parentLayout?.ports || []).entries()) {
      const y = 60 + index * 22;
      parts.push(`<g class="stage-map-port" data-stage="${parent}" data-port-id="${escapeXml(port.id)}" data-tab="${escapeXml(port.tabId || "")}" data-event="${escapeXml(port.eventLabel)}"><path d="M 2 ${y} H 20" stroke="${SEMANTIC.stageIn}" fill="none" marker-end="url(#sm-arrow)"/><circle cx="20" cy="${y}" r="5" fill="#15171a" stroke="${SEMANTIC.stageIn}"/><text x="31" y="${y + 4}" fill="#bae6fd" font-size="11">in · ${escapeXml(port.eventLabel)}</text></g>`);
    }
    for (const [index, exit] of (layout.parentLayout?.exits || []).entries()) {
      const y = 60 + index * 22;
      parts.push(`<g class="stage-map-exit" data-exit-id="${escapeXml(exit.id)}" data-stage="${parent}" data-event="${escapeXml(exit.emitsEvent)}" data-condition="${escapeXml(exit.condition || "")}"><text x="${width - 31}" y="${y + 4}" text-anchor="end" fill="#fde68a" font-size="11">out · ${escapeXml(exit.emitsEvent)}</text><circle cx="${width - 20}" cy="${y}" r="5" fill="#15171a" stroke="${SEMANTIC.stageOut}"/><path d="M ${width - 20} ${y} H ${width - 2}" stroke="${SEMANTIC.stageOut}" fill="none" marker-end="url(#sm-arrow)"/></g>`);
    }
    parts.push(`</g><g class="stage-map-subgraph" transform="translate(60,80)">`);
  }

  for (const box of layout.boxes) {
    const childCount = Object.values(stageParents).filter((parent) => parent === box.stage).length;
    const active = activeStage && box.stage === activeStage;
    const stroke = active ? SEMANTIC.select : "#596273";
    const strokeW = active ? 2 : 1;
    const fill = active ? "#0c4a6e" : "#1c1f24";
    parts.push(
      `<g class="stage-map-node" data-stage="${escapeXml(box.stage)}" style="cursor:pointer">`,
    );
    parts.push(
      `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="10" ry="10" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>`,
    );
    parts.push(
      `<text x="${box.x + box.w / 2}" y="${box.y + 18}" text-anchor="middle" fill="#e8eaed" font-size="13" font-family="ui-sans-serif,system-ui,sans-serif">${escapeXml(box.stage)}</text>`,
    );

    if (childCount) {
      parts.push(`<g data-open-stage="${escapeXml(box.stage)}" role="button" tabindex="0" aria-label="展开 ${escapeXml(box.stage)} 的子 Stage" style="cursor:pointer"><rect x="${box.x + box.w - 36}" y="${box.y + 4}" width="32" height="22" rx="5" fill="#293440"/><text x="${box.x + box.w - 20}" y="${box.y + 19}" text-anchor="middle" fill="#7dd3fc" font-size="11">▸ ${childCount}</text></g>`);
    }

    for (const p of layout.ports.filter((x) => x.stage === box.stage)) {
      const hit =
        activeNorm && p.eventLabel.replace(/\s+/g, "") === activeNorm;
      const sw = hit ? 2 : 1.25;
      const lab = p.eventLabel || "·";
      parts.push(
        `<g class="stage-map-port" data-stage="${escapeXml(p.stage)}" data-port-id="${escapeXml(p.id)}" data-root-kind="${escapeXml(p.rootKind || "in")}" data-event="${escapeXml(p.eventLabel)}" data-tab="${escapeXml(p.tabId || "")}" style="cursor:pointer">`,
      );
      parts.push(
        `<circle cx="${p.cx}" cy="${p.cy}" r="${PORT_R}" fill="#15171a" stroke="${SEMANTIC.stageIn}" stroke-width="${sw}"/>`,
      );
      parts.push(
        `<text x="${p.cx + PORT_R + 4}" y="${p.cy + 4}" text-anchor="start" fill="#e8eaed" font-size="11" font-family="ui-sans-serif,system-ui,sans-serif">${escapeXml(lab)}</text>`,
      );
      parts.push(`</g>`);
    }

    for (const x of layout.exits.filter((e) => e.stage === box.stage)) {
      const lab = x.emitsEvent || "·";
      parts.push(
        `<g class="stage-map-exit" data-exit-id="${escapeXml(x.id)}" data-stage="${escapeXml(x.stage)}" data-event="${escapeXml(x.emitsEvent)}" data-condition="${escapeXml(x.condition || "")}">`,
      );
      parts.push(
        `<text x="${x.cx - EXIT_R - 4}" y="${x.cy + 4}" text-anchor="end" fill="#e8eaed" font-size="11" font-family="ui-sans-serif,system-ui,sans-serif">${escapeXml(lab)}</text>`,
      );
      parts.push(
        `<circle cx="${x.cx}" cy="${x.cy}" r="${EXIT_R}" fill="#15171a" stroke="${SEMANTIC.stageOut}" stroke-width="1.25"/>`,
      );
      parts.push(`</g>`);
    }

    parts.push(`</g>`);
  }

  if (layout.start && !layout.parentStage) {
    parts.push(
      `<g class="stage-map-start" transform="translate(${layout.start.cx},${layout.start.cy})">`,
    );
    parts.push(
      `<circle cx="0" cy="0" r="${START_R}" fill="#15171a" stroke="#a1a1aa" stroke-width="2"/>`,
    );
    parts.push(
      `<text x="0" y="4" text-anchor="middle" fill="#e8eaed" font-size="11" font-family="ui-sans-serif,system-ui,sans-serif">entry</text>`,
    );
    parts.push(`</g>`);
  }

  for (const e of layout.edges) {
    if (layout.parentStage && e.fromId === "__stage_map_entry__") continue;
    parts.push(
      `<path class="stage-map-edge" data-target-stage="${escapeXml(e.targetStage)}" data-event="${escapeXml(e.eventLabel)}" data-tab="${escapeXml(e.tabId || "")}" data-to-port-id="${escapeXml(e.toPortId)}" d="${pointsToPath(e.points)}" fill="none" stroke="#a1a1aa" stroke-width="1.5" marker-end="url(#sm-arrow)"/>`,
    );
  }

  for (const m of layout.mergeArrows || []) {
    const dx = m.toX - m.x;
    const dy = m.toY - m.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = (dx / len) * 10;
    const uy = (dy / len) * 10;
    parts.push(
      `<path class="stage-map-merge-arrow" data-port="${escapeXml(m.toPortId)}" d="M ${m.x} ${m.y} L ${m.x + ux} ${m.y + uy}" fill="none" stroke="#a1a1aa" stroke-width="1.5" marker-end="url(#sm-arrow)"/>`,
    );
  }

  if (framed) parts.push(`</g>`);
  parts.push(`</svg>`);
  return parts.join("");
}

function stagesKeyOf(stages: string[]): string {
  return stages.join("\0");
}

export function StageMap({
  ir,
  projectName,
  stages: stagesProp,
  parentStage = null,
  activeStage,
  activeEventLabel = null,
  onStageSelect,
  onStageOpen,
  onSourceReveal,
  controlPortOrder = null,
  controlPortOrderByIdentity = null,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const expansionRect = useRef<DOMRect | null>(null);
  const selectRef = useRef(onStageSelect);
  const openRef = useRef(onStageOpen);
  const sourceRef = useRef(onSourceReveal);
  useLayoutEffect(() => {
    selectRef.current = onStageSelect;
    openRef.current = onStageOpen;
    sourceRef.current = onSourceReveal;
  }, [onStageSelect, onStageOpen, onSourceReveal]);

  const tabGroups = ir.tabGroups || [];
  const stages = stagesProp ?? ir.stages ?? [];
  const stagesKey = stagesKeyOf(stages);
  const identityOrderKey = controlPortOrderByIdentity
    ? `${controlPortOrderByIdentity.stage}|${JSON.stringify(controlPortOrderByIdentity.inputs)}|${JSON.stringify(controlPortOrderByIdentity.outputs)}`
    : "";
  const orderKey = controlPortOrder
    ? `${controlPortOrder.stage}|${controlPortOrder.inputs.join(",")}|${controlPortOrder.outputs
        .map((o) => `${o.eventLabel}:${o.condition}`)
        .join(",")}`
    : "";
  const hasFlowKey = ir.hasFlow ? "1" : "0";

  const [layoutErrorState, setLayoutErrorState] = useState<{ key: string; error: string } | null>(null);
  const [layoutState, setLayoutState] = useState<{ key: string; layout: ScopedStageMapLayout | null }>({ key: "", layout: null });
  const layoutGen = useRef(0);
  const layoutKey = `${projectName}|${stagesKey}|${parentStage || ""}|${hasFlowKey}`;
  const requestKey = `${layoutKey}|${orderKey}|${identityOrderKey}`;
  const layout = layoutState.key === layoutKey ? layoutState.layout : null;
  const layoutError = layoutErrorState?.key === requestKey ? layoutErrorState.error : null;

  useEffect(() => {
    if (!stages.length) {
      return;
    }
    const gen = ++layoutGen.current;
    let cancelled = false;
    const controller = new AbortController();
    requestStageMap(projectName,stages,parentStage,controlPortOrder,controller.signal,controlPortOrderByIdentity).then(laid => {
      if (!cancelled && gen === layoutGen.current) {
        setLayoutState({ key: layoutKey, layout: laid });
        setLayoutErrorState((current) => current?.key === requestKey ? null : current);
      }
    }).catch(error => {
      if (!cancelled && gen === layoutGen.current) {
        setLayoutState({ key: layoutKey, layout: null });
        setLayoutErrorState({ key: requestKey, error: error instanceof Error ? error.message : "StageMap布局失败" });
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // orderKey 足够表达 controlPortOrder；勿把对象引用放进 deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stagesKey, projectName, orderKey, identityOrderKey, parentStage, hasFlowKey]);

  const activeNorm = String(activeEventLabel || "")
    .replace(/\s+/g, "")
    .trim();

  const svgMarkup = useMemo(() => {
    if (!layout) return "";
    return renderSvg(layout, activeStage, activeNorm, ir.stageParents || {});
  }, [layout, activeStage, activeNorm, ir.stageParents]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !svgMarkup) return;
    host.innerHTML = svgMarkup;
    const svg = host.querySelector("svg");
    if (svg) fitSvgToHost(svg as SVGSVGElement, host, { contain: true });
    const oldRect = expansionRect.current;
    const shell = host.querySelector<SVGGraphicsElement>(".stage-map-parent-shell");
    const border = shell?.querySelector<SVGGraphicsElement>(".stage-map-parent-border");
    if (shell) expansionRect.current = null;
    if (svg && shell && border && oldRect && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const target = border.getBoundingClientRect();
      const matrix = (svg as SVGSVGElement).getScreenCTM();
      if (matrix && target.width > 0 && target.height > 0) {
        shell.style.transformBox = "fill-box";
        shell.style.transformOrigin = "center";
        const dx = (oldRect.x + oldRect.width / 2 - target.x - target.width / 2) / matrix.a;
        const dy = (oldRect.y + oldRect.height / 2 - target.y - target.height / 2) / matrix.d;
        shell.animate([
          { transform: `translate(${dx}px, ${dy}px) scale(${oldRect.width / target.width}, ${oldRect.height / target.height})` },
          { transform: "translate(0px, 0px) scale(1, 1)" },
        ], { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
        host.querySelector(".stage-map-subgraph")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 100, fill: "backwards" });
      }
    }


    const pick = (stage: string, tabId?: string, target?: import("../shared/bridge/Compiler/flow/types").StageNavigationTarget) => selectRef.current(stage,tabId,target);

    // Use shared production resolvers for target resolution
    const resolvePortTarget = (portId: string) => layout ? resolveStageMapTarget(layout, portId) : undefined;
    const resolveExitTargetForId = (exitId: string) => layout ? resolveExitTarget(layout.exitNavigation, exitId) : undefined;
    const resolveParentPortTarget = (portId: string) => layout?.parentLayout ? resolveStageMapTarget(layout, portId, layout.parentLayout) : undefined;
    const resolveParentExitTarget = (exitId: string) => layout?.parentExitNavigation ? resolveExitTarget(layout.parentExitNavigation, exitId) : undefined;

    const onClick = (ev: Event) => {
      const open = (ev.target as Element | null)?.closest?.("[data-open-stage]");
      if (open) {
        ev.preventDefault();
        ev.stopPropagation();
        const card = open.closest(".stage-map-node")?.querySelector("rect");
        expansionRect.current = card?.getBoundingClientRect() || null;
        openRef.current?.(open.getAttribute("data-open-stage") || "");
        return;
      }
      const el = (ev.target as Element | null)?.closest?.(
        ".stage-map-port, .stage-map-node, .stage-map-edge, .stage-map-exit, .stage-map-parent-shell",
      ) as HTMLElement | null;
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      const stage =
        el.getAttribute("data-stage") ||
        el.getAttribute("data-target-stage");
      if (!stage) return;
      if (el.classList.contains("stage-map-node") && Object.values(ir.stageParents || {}).includes(stage)) {
        expansionRect.current = el.querySelector("rect")?.getBoundingClientRect() || null;
        openRef.current?.(stage);
        return;
      }
      if (el.classList.contains("stage-map-edge")) {
        const toPortId = el.getAttribute("data-to-port-id");
        if (toPortId) {
          // Check if edge belongs to parent layout
          const isParentEdge = el.closest(".stage-map-parent-shell") !== null;
          if (isParentEdge && layout?.parentLayout) {
            pick(stage, undefined, resolveStageMapTarget(layout, toPortId, layout.parentLayout));
          } else {
            pick(stage, undefined, resolvePortTarget(toPortId));
          }
        }
        return;
      }
      if (el.classList.contains("stage-map-exit")) {
        const exitId = el.getAttribute("data-exit-id");
        if (exitId) {
          // Check if exit belongs to parent layout
          const isParentExit = el.closest(".stage-map-parent-shell") !== null;
          if (isParentExit) {
            pick(stage, undefined, resolveParentExitTarget(exitId));
          } else {
            pick(stage, undefined, resolveExitTargetForId(exitId));
          }
        }
        return;
      }
      if (el.classList.contains("stage-map-parent-shell")) {
        const exitId = el.getAttribute("data-exit-id");
        if (exitId) {
          pick(stage, undefined, resolveParentExitTarget(exitId));
        }
        return;
      }
      const portId = el.getAttribute("data-port-id");
      if (portId) {
        // Check if port belongs to parent layout
        const isParentPort = el.closest(".stage-map-parent-shell") !== null;
        if (isParentPort && layout?.parentLayout) {
          pick(stage, undefined, resolveStageMapTarget(layout, portId, layout.parentLayout));
        } else {
          pick(stage, undefined, resolvePortTarget(portId));
        }
      } else {
        pick(stage, el.getAttribute("data-tab") || undefined, undefined);
      }
    };

    const onContextMenu = (ev: Event) => {
      const el = (ev.target as Element | null)?.closest?.(
        ".stage-map-port, .stage-map-node, .stage-map-edge, .stage-map-exit, .stage-map-parent-shell",
      ) as HTMLElement | null;
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      const stage = el.getAttribute("data-stage") || el.getAttribute("data-target-stage");
      if (!stage) return;
      if (el.classList.contains("stage-map-edge")) {
        const toPortId = el.getAttribute("data-to-port-id");
        if (toPortId) {
          const isParentEdge = el.closest(".stage-map-parent-shell") !== null;
          if (isParentEdge && layout?.parentLayout) {
            sourceRef.current?.(stage, undefined, resolveStageMapTarget(layout, toPortId, layout.parentLayout));
          } else {
            sourceRef.current?.(stage, undefined, resolvePortTarget(toPortId));
          }
        }
        return;
      }
      if (el.classList.contains("stage-map-exit")) {
        const exitId = el.getAttribute("data-exit-id");
        if (exitId) {
          const isParentExit = el.closest(".stage-map-parent-shell") !== null;
          if (isParentExit) {
            sourceRef.current?.(stage, undefined, resolveParentExitTarget(exitId));
          } else {
            sourceRef.current?.(stage, undefined, resolveExitTargetForId(exitId));
          }
        }
        return;
      }
      const portId = el.getAttribute("data-port-id");
      if (portId) {
        const isParentPort = el.closest(".stage-map-parent-shell") !== null;
        if (isParentPort && layout?.parentLayout) {
          sourceRef.current?.(stage, undefined, resolveStageMapTarget(layout, portId, layout.parentLayout));
        } else {
          sourceRef.current?.(stage, undefined, resolvePortTarget(portId));
        }
      } else {
        sourceRef.current?.(stage, el.getAttribute("data-tab") || undefined, undefined);
      }
    };

    const refit = () => {
      const s = host.querySelector("svg");
      if (s) fitSvgToHost(s as SVGSVGElement, host, { contain: true });
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.key === "Enter" || ev.key === " ") && (ev.target as Element)?.hasAttribute("data-open-stage")) onClick(ev);
    };
    host.addEventListener("keydown", onKeyDown);
    host.addEventListener("click", onClick);
    host.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("resize", refit);
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => refit())
        : null;
    ro?.observe(host);

    return () => {
      host.removeEventListener("keydown", onKeyDown);
      host.removeEventListener("click", onClick);
      host.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("resize", refit);
      ro?.disconnect();
    };
  }, [svgMarkup, tabGroups, ir.stageParents, layout]);

  if (!stages.length) {
    return (
      <p className="stage-map-empty px-3 py-2 text-xs text-zinc-500">
        本层暂无 Stage
      </p>
    );
  }

  return (
    <div className="stage-map-host" ref={hostRef}>
      {layoutError ? <p role="alert">{layoutError}</p> : !layout ? (
        <div
          className="stage-map-skeleton"
          role="status"
          aria-label="正在排版 StageMap"
        >
          <span />
          <span />
          <span />
        </div>
      ) : null}
    </div>
  );
}
