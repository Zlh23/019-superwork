"use client";

import { forwardRef, type CSSProperties } from "react";
import { ScrollFadeViewport as FrontendEngineScrollFadeViewport, type ScrollFadeViewportProps } from "@021/frontend-engine-ui";

export const ScrollFadeViewport = forwardRef<HTMLDivElement, ScrollFadeViewportProps>(function ScrollFadeViewport(
  { className = "", viewportClassName = "", contentClassName = "", edgeClassName = "", topEdgeClassName = "", bottomEdgeClassName = "", style, ...props },
  ref,
) {
  return <FrontendEngineScrollFadeViewport
    {...props}
    ref={ref}
    className={`project-plan-scroll-region ${className}`.trim()}
    viewportClassName={`project-plan-scroll-region__viewport ${viewportClassName}`.trim()}
    contentClassName={`project-plan-scroll-region__content ${contentClassName}`.trim()}
    edgeClassName={`project-plan-scroll-region__edge ${edgeClassName}`.trim()}
    topEdgeClassName={`project-plan-scroll-region__edge--top ${topEdgeClassName}`.trim()}
    bottomEdgeClassName={`project-plan-scroll-region__edge--bottom ${bottomEdgeClassName}`.trim()}
    style={{ ...style, "--fe-fade-size": "34px" } as CSSProperties}
  />;
});
