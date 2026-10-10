"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FlowIR } from "@backend/Compiler/flow";
import { fitSvgToHost } from "@/Diagram/fitSvg";
import { SEMANTIC } from "@/Diagram/palette";
import {
  buildStageMapLayout,
  entryTabForStage,
  EXIT_R,
  PORT_R,
  START_R,
  type ControlPortOrder,
  type StageMapLayout,
  type StageMapTabGroup,
} from "@/Diagram/stageMapModel";

type Props = {
  ir: FlowIR;
  /** 当前流程层可见 Stage；缺省用 ir.stages */
  stages?: string[];
  activeStage: string | null;
  activeEventLabel?: string | null;
  onStageSelect: (stage: string, eventTabId?: string) => void;
  onSourceReveal?: (stage: string, eventTabId?: string) => void;
  /** 下方 Control IO 栏序；决定当前 Stage 在图上的 port 上下序 */
  controlPortOrder?: ControlPortOrder | null;
};

export {
  buildStageMapLayout,
  buildStageMapEdges,
  entryTabForStage,
} from "@/Diagram/stageMapModel";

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

function renderSvg(
  layout: StageMapLayout,
  activeStage: string | null,
  activeNorm: string,
): string {
  if (!layout.width) return "";
  const parts: string[] = [];
  parts.push(
    `<svg class="stage-map-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}">`,
  );
  parts.push(
    `<defs><marker id="sm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#a1a1aa"/></marker></defs>`,
  );

  for (const box of layout.boxes) {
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

    for (const p of layout.ports.filter((x) => x.stage === box.stage)) {
      const hit =
        activeNorm && p.eventLabel.replace(/\s+/g, "") === activeNorm;
      const sw = hit ? 2 : 1.25;
      const lab = p.eventLabel || "·";
      parts.push(
        `<g class="stage-map-port" data-stage="${escapeXml(p.stage)}" data-root-kind="${escapeXml(p.rootKind || "in")}" data-event="${escapeXml(p.eventLabel)}" data-tab="${escapeXml(p.tabId || "")}" style="cursor:pointer">`,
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
        `<g class="stage-map-exit" data-stage="${escapeXml(x.stage)}" data-event="${escapeXml(x.emitsEvent)}">`,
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

  if (layout.start) {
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
    parts.push(
      `<path class="stage-map-edge" data-target-stage="${escapeXml(e.targetStage)}" data-event="${escapeXml(e.eventLabel)}" data-tab="${escapeXml(e.tabId || "")}" d="${pointsToPath(e.points)}" fill="none" stroke="#a1a1aa" stroke-width="1.5" marker-end="url(#sm-arrow)"/>`,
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

  parts.push(`</svg>`);
  return parts.join("");
}

function stagesKeyOf(stages: string[]): string {
  return stages.join("\0");
}

export function StageMap({
  ir,
  stages: stagesProp,
  activeStage,
  activeEventLabel = null,
  onStageSelect,
  onSourceReveal,
  controlPortOrder = null,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef(onStageSelect);
  selectRef.current = onStageSelect;
  const sourceRef = useRef(onSourceReveal);
  sourceRef.current = onSourceReveal;

  const stages = stagesProp ?? ir.stages ?? [];
  const tabGroups = (ir.tabGroups || []) as StageMapTabGroup[];
  const blocks = ir.blocks as never;
  const stagesKey = stagesKeyOf(stages);
  const orderKey = controlPortOrder
    ? `${controlPortOrder.stage}|${controlPortOrder.inputs.join(",")}|${controlPortOrder.outputs
        .map((o) => `${o.eventLabel}:${o.condition}`)
        .join(",")}`
    : "";

  const [layout, setLayout] = useState<StageMapLayout | null>(null);
  const layoutGen = useRef(0);
  const lastStagesKey = useRef("");

  useEffect(() => {
    if (!stages.length) {
      setLayout(null);
      lastStagesKey.current = "";
      return;
    }
    // 仅换项目 / Stage 集合时清空；port 序或 IR 微调时保留旧图直到新 ELK 就绪，避免骨架闪烁
    if (lastStagesKey.current && lastStagesKey.current !== stagesKey) {
      setLayout(null);
    }
    lastStagesKey.current = stagesKey;

    const gen = ++layoutGen.current;
    let cancelled = false;
    buildStageMapLayout(stages, tabGroups, blocks, controlPortOrder).then(
      (laid) => {
        if (!cancelled && gen === layoutGen.current) setLayout(laid);
      },
    );
    return () => {
      cancelled = true;
    };
    // orderKey 足够表达 controlPortOrder；勿把对象引用放进 deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stagesKey, tabGroups, blocks, orderKey]);

  const activeNorm = String(activeEventLabel || "")
    .replace(/\s+/g, "")
    .trim();

  const svgMarkup = useMemo(() => {
    if (!layout) return "";
    return renderSvg(layout, activeStage, activeNorm);
  }, [layout, activeStage, activeNorm]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !svgMarkup) return;
    host.innerHTML = svgMarkup;
    const svg = host.querySelector("svg");
    if (svg) fitSvgToHost(svg as SVGSVGElement, host, { contain: true });

    const pick = (stage: string, tabId?: string, eventLabel?: string) => {
      if (tabId) {
        selectRef.current(stage, tabId);
        return;
      }
      if (eventLabel) {
        const named = (
          tabGroups.find((g) => g.stage === stage)?.tabs || []
        ).find((t) => t.label === eventLabel);
        if (named) {
          selectRef.current(stage, named.id);
          return;
        }
      }
      const entry = entryTabForStage(tabGroups, stage);
      selectRef.current(stage, entry?.id);
    };

    const onClick = (ev: Event) => {
      const el = (ev.target as Element | null)?.closest?.(
        ".stage-map-port, .stage-map-node, .stage-map-edge",
      ) as HTMLElement | null;
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      const stage =
        el.getAttribute("data-stage") ||
        el.getAttribute("data-target-stage");
      if (!stage) return;
      pick(
        stage,
        el.getAttribute("data-tab") || undefined,
        el.getAttribute("data-event") || undefined,
      );
    };

    const onContextMenu = (ev: Event) => {
      const el = (ev.target as Element | null)?.closest?.(
        ".stage-map-port, .stage-map-node, .stage-map-edge, .stage-map-exit",
      ) as HTMLElement | null;
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      const stage = el.getAttribute("data-stage") || el.getAttribute("data-target-stage");
      if (!stage) return;
      const tabId = el.getAttribute("data-tab") || undefined;
      const eventLabel = el.getAttribute("data-event") || undefined;
      if (tabId) sourceRef.current?.(stage, tabId);
      else if (eventLabel) {
        const named = (tabGroups.find((g) => g.stage === stage)?.tabs || []).find((t) => t.label === eventLabel);
        sourceRef.current?.(stage, named?.id);
      } else sourceRef.current?.(stage, entryTabForStage(tabGroups, stage)?.id);
    };

    const refit = () => {
      const s = host.querySelector("svg");
      if (s) fitSvgToHost(s as SVGSVGElement, host, { contain: true });
    };

    host.addEventListener("click", onClick);
    host.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("resize", refit);
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => refit())
        : null;
    ro?.observe(host);

    return () => {
      host.removeEventListener("click", onClick);
      host.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("resize", refit);
      ro?.disconnect();
    };
  }, [svgMarkup, tabGroups]);

  if (!stages.length) {
    return (
      <p className="stage-map-empty px-3 py-2 text-xs text-zinc-500">
        本层暂无 Stage
      </p>
    );
  }

  return (
    <div className="stage-map-host" ref={hostRef}>
      {!layout ? (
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
