"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import type { FloatingPreviewWindow } from "@/shared/environmentRuntime";

type Position = { left: number; top: number };
type Size = { width: number; height: number };

function PreviewWindow({ window: preview, index, total, onClose, onMinimize, onActivate }: {
  window: FloatingPreviewWindow;
  index: number;
  total: number;
  onClose: (id: number) => void;
  onMinimize: (id: number) => void;
  onActivate: (id: number) => void;
}) {
  const [position, setPosition] = useState<Position | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const positionRef = useRef<Position | null>(null);
  const resizeRef = useRef<{ pointerId: number; startX: number; startY: number; width: number; height: number } | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number } | null>(null);

  const updatePosition = (next: Position) => { positionRef.current = next; setPosition(next); };
  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    onActivate(preview.id);
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
    updatePosition({ left: rect.left, top: rect.top });
  };
  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const panel = panelRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !panel) return;
    updatePosition({ left: Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, drag.left + event.clientX - drag.startX)), top: Math.max(0, Math.min(window.innerHeight - panel.offsetHeight, drag.top + event.clientY - drag.startY)) });
  };
  const handlePointerEnd = (event: ReactPointerEvent<HTMLElement>) => { if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null; };
  const handleResizeStart = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onActivate(preview.id);
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    resizeRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, width: rect.width, height: rect.height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handleResizeMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    const panel = panelRef.current;
    if (!resize || resize.pointerId !== event.pointerId || !panel) return;
    const rect = panel.getBoundingClientRect();
    const minWidth = Math.min(240, window.innerWidth - rect.left);
    const minHeight = Math.min(160, window.innerHeight - rect.top);
    const maxWidth = Math.max(minWidth, window.innerWidth - rect.left);
    const maxHeight = Math.max(minHeight, window.innerHeight - rect.top);
    setSize({
      width: Math.max(minWidth, Math.min(maxWidth, resize.width + event.clientX - resize.startX)),
      height: Math.max(minHeight, Math.min(maxHeight, resize.height + event.clientY - resize.startY)),
    });
  };
  const handleResizeEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (resizeRef.current?.pointerId === event.pointerId) resizeRef.current = null;
  };

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || positionRef.current) return;
    const offset = (total - index - 1) * 28;
    const left = Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 20 - offset));
    const top = Math.max(0, Math.min(window.innerHeight - panel.offsetHeight, window.innerHeight - panel.offsetHeight - 20 - offset));
    updatePosition({ left, top });
  }, [index, total]);
  useEffect(() => {
    const keepPanelInViewport = () => {
      const panel = panelRef.current, current = positionRef.current;
      if (!panel || !current) return;
      const left = Math.max(0, Math.min(window.innerWidth - Math.min(240, panel.offsetWidth), current.left));
      const top = Math.max(0, Math.min(window.innerHeight - Math.min(160, panel.offsetHeight), current.top));
      setSize({ width: Math.max(Math.min(240, window.innerWidth - left), Math.min(window.innerWidth - left, panel.offsetWidth)), height: Math.max(Math.min(160, window.innerHeight - top), Math.min(window.innerHeight - top, panel.offsetHeight)) });
      updatePosition({ left, top });
    };
    window.addEventListener("resize", keepPanelInViewport);
    return () => window.removeEventListener("resize", keepPanelInViewport);
  }, []);

  return <aside ref={panelRef} className="environment-floating-page" aria-label={`${preview.environmentName} 浮动页面`} aria-hidden={preview.minimized} onPointerDown={() => onActivate(preview.id)}
    style={{ ...(position ? { left: position.left, top: position.top, right: "auto", bottom: "auto" } : {}), ...(size ? { width: size.width, height: size.height } : {}), zIndex: 1200 + index, visibility: preview.minimized ? "hidden" : "visible", pointerEvents: preview.minimized ? "none" : "auto" }}>
    <header className="environment-floating-page__header" onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerEnd} onPointerCancel={handlePointerEnd}>
      <strong>{preview.environmentName}</strong>
      <span className="environment-floating-page__actions">
        <button type="button" aria-label="最小化浮动页面" onClick={() => onMinimize(preview.id)}>−</button>
        <button type="button" aria-label="关闭浮动页面" onClick={() => onClose(preview.id)}>×</button>
      </span>
    </header>
    <iframe src={preview.previewUrl} title={`${preview.environmentName} 页面`} />
    <button type="button" className="environment-floating-page__resize" aria-label="调整浮动页面大小" title="拖动调整窗口大小" onPointerDown={handleResizeStart} onPointerMove={handleResizeMove} onPointerUp={handleResizeEnd} onPointerCancel={handleResizeEnd} />
  </aside>;
}

export function FloatingPagePreview({ windows, onClose, onMinimize, onActivate }: {
  windows: FloatingPreviewWindow[];
  onClose: (id: number) => void;
  onMinimize: (id: number) => void;
  onActivate: (id: number) => void;
}) {
  if (!windows.length || typeof document === "undefined") return null;
  return createPortal(<>{windows.map((preview, index) => <PreviewWindow key={preview.id} window={preview} index={index} total={windows.length} onClose={onClose} onMinimize={onMinimize} onActivate={onActivate} />)}</>, document.body);
}
