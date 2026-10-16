"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type Position = { x: number; y: number };

function clampPosition(point: Position, width: number, height: number): Position {
  return {
    x: Math.max(0, Math.min(point.x, Math.max(0, window.innerWidth - width))),
    y: Math.max(0, Math.min(point.y, Math.max(0, window.innerHeight - height))),
  };
}

/** A compact, draggable warning-only panel for document structure diagnostics. */
export function WarningFloat({ warnings }: { warnings: string[] }) {
  const [expanded, setExpanded] = useState(true);
  const [position, setPosition] = useState<Position | null>(null);
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);

  if (!warnings.length) return null;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (event.target instanceof HTMLElement && event.target.closest("button")) return;
    const bounds = panel.current?.getBoundingClientRect();
    if (!bounds) return;
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = drag.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const bounds = panel.current?.getBoundingClientRect();
    setPosition(clampPosition({
      x: session.left + event.clientX - session.x,
      y: session.top + event.clientY - session.y,
    }, bounds?.width || 320, bounds?.height || 44));
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  };

  return <section
    ref={panel}
    className={`warning-float${expanded ? " is-expanded" : ""}`}
    style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}
    role="region"
    aria-label="文档警告"
  >
    <div className="warning-float-head" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
      <span className="warning-float-title">警告 <span className="warning-float-count">{warnings.length}</span></span>
      <button type="button" aria-expanded={expanded} aria-label={expanded ? "收起警告" : "展开警告"} onClick={() => setExpanded((value) => !value)}>
        {expanded ? "−" : "+"}
      </button>
    </div>
    {expanded ? <ul className="warning-float-list">{warnings.map((warning, index) => <li key={`${index}:${warning}`}>{warning}</li>)}</ul> : null}
  </section>;
}
