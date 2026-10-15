"use client";

import { useEffect, useState } from "react";
import { EXPAND_ANCHOR_KIND } from "@/shared/diagramAnchors";
import { routeOverlayCurve, type OverlayRect } from "@/Diagram/overlayRouter";

const OVERLAY_CLASS = "pseudo-diagram-connectors";
const NS = "http://www.w3.org/2000/svg";

function rectKey(rect: DOMRect): string {
  const q = (value: number) => Math.round(value * 4) / 4;
  return [q(rect.left), q(rect.top), q(rect.width), q(rect.height)].join(",");
}

export function matchAnchor(
  group: HTMLElement,
  anchor: SVGElement,
  envName: string,
  domain: string,
): boolean {
  const groupIface = group.getAttribute("data-interface") || "";
  const anchorIface = anchor.getAttribute("data-interface") || "";
  const anchorEnv = anchor.getAttribute("data-env") || "";
  const anchorDomain = anchor.getAttribute("data-domain") || "";
  return (
    Boolean(groupIface) &&
    groupIface === anchorIface &&
    envName === anchorEnv &&
    domain === anchorDomain
  );
}

function ensureOverlay(root: HTMLElement): SVGSVGElement {
  if (getComputedStyle(root).position === "static") {
    root.style.position = "relative";
  }
  let svg = root.querySelector(`.${OVERLAY_CLASS}`) as SVGSVGElement | null;
  if (!svg) {
    svg = document.createElementNS(NS, "svg") as SVGSVGElement;
    svg.setAttribute("class", OVERLAY_CLASS);
    svg.style.cssText = [
      "position:absolute",
      "inset:0",
      "width:100%",
      "height:100%",
      "pointer-events:none",
      "z-index:40",
      "overflow:visible",
    ].join(";");
    svg.setAttribute("aria-hidden", "true");
    root.appendChild(svg);
  }
  const w = Math.max(root.clientWidth, 1);
  const h = Math.max(root.clientHeight, 1);
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  return svg;
}

function diagramObstacles(host: HTMLElement, origin: DOMRect): OverlayRect[] {
  const diagram = host.querySelector(".flow-svg-host");
  if (!diagram) return [];
  const selectors = [
    '[data-kind="actor-header"]',
    '[data-kind="actor-footer"]',
    '[data-kind="note"]',
    '[data-kind="decision"]',
    '[data-kind="message"]',
    '[data-kind="timeline-lit"]',
    '[data-kind="timeline-await"]',
    '[data-kind="stage-io-chip"]',
  ].join(",");
  return [...diagram.querySelectorAll<SVGGraphicsElement>(selectors)]
    .map((node) => node.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      x: rect.left - origin.left,
      y: rect.top - origin.top,
      width: rect.width,
      height: Math.max(rect.height, 3),
    }));
}

/** 左栏伪代码组 → 图上展开锚点：跨工作台画真实虚线 */
export function paintPseudoDiagramConnectors(root?: HTMLElement | null): void {
  const host =
    root ||
    (document.querySelector(".workbench-split") as HTMLElement | null);
  if (!host) return;
  const svg = ensureOverlay(host);
  svg.replaceChildren();

  const origin = host.getBoundingClientRect();
  const obstacles = diagramObstacles(host, origin);
  const routeObstacles = [...obstacles];
  const routeBounds = {
    x: 4,
    y: 4,
    width: Math.max(1, host.clientWidth - 8),
    height: Math.max(1, host.clientHeight - 8),
  };
  const groups = [
    ...host.querySelectorAll<HTMLElement>(".interface-pseudo-group[data-group]"),
  ];
  const anchors = [
    ...host.querySelectorAll<SVGElement>(`[data-kind="${EXPAND_ANCHOR_KIND}"]`),
  ];
  if (!groups.length || !anchors.length) return;

  for (const group of groups) {
    const groupIndex = group.getAttribute("data-group") || "";
    const iface = group.getAttribute("data-interface") || "";
    const envName = group.closest("[data-env]")?.getAttribute("data-env") || "";
    const domain = group.closest("[data-domain]")?.getAttribute("data-domain") || "";
    const anchor = anchors.find((node) => {
      if ((node.getAttribute("data-group") || "") !== groupIndex) return false;
      return matchAnchor(group, node, envName, domain);
    });
    if (!anchor) continue;

    const groupRect = group.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const x1 = groupRect.right - origin.left;
    const y1 = groupRect.top - origin.top + Math.min(groupRect.height * 0.35, 28);
    const x2 = anchorRect.left - origin.left + anchorRect.width / 2;
    const y2 = anchorRect.top - origin.top + anchorRect.height / 2;
    if (!Number.isFinite(x1) || !Number.isFinite(x2)) continue;

    const color =
      anchor.getAttribute("data-color") ||
      getComputedStyle(group).getPropertyValue("--domain-accent").trim() ||
      "#93c5fd";
    const path = document.createElementNS(NS, "path");
    path.setAttribute("data-kind", "pseudo-diagram-connector");
    path.setAttribute("data-group", groupIndex);
    path.setAttribute(
      "d",
      routeOverlayCurve(
        { x: x1, y: y1 },
        { x: x2, y: y2 },
        routeObstacles,
        {
          prefer: "horizontal",
          clearance: 22 + Number(groupIndex || 0) * 7,
          fromDirection: "right",
          bounds: routeBounds,
          localOnly: true,
          lane: Number(groupIndex || 0),
        },
      ),
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-opacity", "0.85");
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-dasharray", "6 5");
    svg.appendChild(path);

    // 已画曲线成为后续曲线的细障碍，防止多条说明线复用同一路径。
    const length = path.getTotalLength?.() || 0;
    if (length > 0) {
      const samples = Math.max(16, Math.ceil(length / 8));
      for (let sample = 1; sample < samples; sample += 1) {
        const point = path.getPointAtLength((length * sample) / samples);
        routeObstacles.push({
          x: point.x - 5,
          y: point.y - 5,
          width: 10,
          height: 10,
        });
      }
    }
  }
}

/**
 * Overlay 的唯一失效依据：真实连接端点（及承载图）的屏幕几何发生变化。
 * 浏览器没有 position observer，因此逐帧比较只读快照；几何不变时不重画。
 */
export function pseudoConnectorGeometryKey(root: HTMLElement): string {
  const groups = [
    ...root.querySelectorAll<HTMLElement>(".interface-pseudo-group[data-group]"),
  ];
  const anchors = [
    ...root.querySelectorAll<SVGElement>(`[data-kind="${EXPAND_ANCHOR_KIND}"]`),
  ];
  const parts = [
    `${root.clientWidth}x${root.clientHeight}`,
    `host:${rectKey(root.getBoundingClientRect())}`,
  ];
  for (const group of groups) {
    const groupIndex = group.getAttribute("data-group") || "";
    const iface = group.getAttribute("data-interface") || "";
    const envName = group.closest("[data-env]")?.getAttribute("data-env") || "";
    const domain = group.closest("[data-domain]")?.getAttribute("data-domain") || "";
    const anchor = anchors.find((node) =>
      (node.getAttribute("data-group") || "") === groupIndex &&
      matchAnchor(group, node, envName, domain),
    );
    parts.push(`from:${groupIndex}:${iface}:${rectKey(group.getBoundingClientRect())}`);
    parts.push(
      anchor
        ? `to:${groupIndex}:${anchor.getAttribute("data-color") || ""}:${rectKey(anchor.getBoundingClientRect())}`
        : `to:${groupIndex}:missing`,
    );
  }
  const diagram = root.querySelector<HTMLElement>(".flow-svg-host");
  if (diagram) parts.push(`diagram:${rectKey(diagram.getBoundingClientRect())}`);
  return parts.join("|");
}

export function setupConnectorInvalidation(
  root: HTMLElement,
  onInvalidate: () => void,
): () => void {
  let observer: ResizeObserver | null = null;

  const invalidate = () => {
    onInvalidate();
  };

  // Initial update
  invalidate();

  window.addEventListener("pseudo-diagram-connectors", invalidate);

  observer = new ResizeObserver(() => {
    onInvalidate();
  });
  observer.observe(root);

  const diagram = root.querySelector(".flow-svg-host") as HTMLElement | null;
  if (diagram) {
    observer.observe(diagram);
  }

  root.addEventListener("scroll", invalidate, { capture: true, passive: true });
  window.addEventListener("scroll", invalidate, { passive: true });

  const cleanup = () => {
    window.removeEventListener("pseudo-diagram-connectors", invalidate);
    root.removeEventListener("scroll", invalidate, true);
    window.removeEventListener("scroll", invalidate, false);
    if (observer) {
      observer.disconnect();
    }
    root.querySelector(`.${OVERLAY_CLASS}`)?.remove();
  };

  return cleanup;
}

/**
 * 挂在工作台分栏上：左栏伪代码分组与右栏图锚点之间画虚线。
 */
export function PseudoDiagramConnectors() {
  const [paintCount, setPaintCount] = useState(0);

  useEffect(() => {
    const root = document.querySelector(".workbench-split") as HTMLElement | null;
    if (!root) return;

    const paint = () => {
      setPaintCount((c) => c + 1);
    };

    const cleanup = setupConnectorInvalidation(root, paint);
    return cleanup;
  }, []);

  useEffect(() => {
    const root = document.querySelector(".workbench-split") as HTMLElement | null;
    if (root) {
      paintPseudoDiagramConnectors(root);
    }
  }, [paintCount]);

  return null;
}