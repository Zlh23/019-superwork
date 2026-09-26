"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { marked } from "marked";
import {
  markTypeRefsHtml,
  splitTypeRefs,
  type TypesCatalog,
} from "@/lib/docs/typeRefs";

marked.setOptions({ breaks: true, gfm: true });

type TipState = {
  name: string;
  markdown: string;
  envName: string;
  x: number;
  y: number;
};

type Ctx = {
  catalog: TypesCatalog;
  /** 当前面板所属 ENV；条目未带 envName 时回退 */
  defaultEnvName: string;
  showAt: (name: string, clientX: number, clientY: number) => void;
  hide: () => void;
};

const TypeHoverContext = createContext<Ctx | null>(null);

export function useTypeCatalog(): TypesCatalog {
  return useContext(TypeHoverContext)?.catalog || Object.create(null);
}

export function TypeHoverProvider({
  catalog,
  envName = "",
  children,
}: {
  catalog: TypesCatalog;
  /** 当前 Environment；浮层右上角来源标记 */
  envName?: string;
  children: ReactNode;
}) {
  const [tip, setTip] = useState<TipState | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setTip(null), 80);
  }, []);

  const showAt = useCallback(
    (name: string, clientX: number, clientY: number) => {
      const entry = catalog?.[name];
      if (!entry?.markdown) {
        setTip(null);
        return;
      }
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setTip({
        name,
        markdown: entry.markdown,
        envName: entry.envName || envName || "",
        x: clientX,
        y: clientY,
      });
    },
    [catalog, envName],
  );

  const value = useMemo(
    () => ({
      catalog: catalog || Object.create(null),
      defaultEnvName: envName || "",
      showAt,
      hide,
    }),
    [catalog, envName, showAt, hide],
  );

  useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  return (
    <TypeHoverContext.Provider value={value}>
      {children}
      {tip ? (
        <TypeHoverPopover
          tip={tip}
          onEnter={() => {
            if (hideTimer.current) clearTimeout(hideTimer.current);
          }}
          onLeave={hide}
        />
      ) : null}
    </TypeHoverContext.Provider>
  );
}

function TypeHoverPopover({
  tip,
  onEnter,
  onLeave,
}: {
  tip: TipState;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const html = useMemo(
    () => marked.parse(tip.markdown.trim() || "（无定义）") as string,
    [tip.markdown],
  );

  const style = useMemo(() => {
    const pad = 12;
    const maxW = 360;
    let left = tip.x + 14;
    let top = tip.y + 16;
    if (typeof window !== "undefined") {
      if (left + maxW + pad > window.innerWidth) {
        left = Math.max(pad, tip.x - maxW - 14);
      }
      if (top + 280 > window.innerHeight) {
        top = Math.max(pad, tip.y - 200);
      }
    }
    return { left, top, maxWidth: maxW };
  }, [tip.x, tip.y]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="type-hover-pop"
      style={style}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      {tip.envName ? (
        <div className="type-hover-env" title={tip.envName}>
          {tip.envName}
        </div>
      ) : null}
      <div
        className="markdown-content type-hover-md"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>,
    document.body,
  );
}

/** 容器级委托：任意 `.type-ref` hover 出 tip */
export function TypeHoverScope({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ctx = useContext(TypeHoverContext);

  const onOver = useCallback(
    (e: ReactMouseEvent) => {
      if (!ctx) return;
      const el = (e.target as HTMLElement | null)?.closest?.(
        ".type-ref",
      ) as HTMLElement | null;
      if (!el) return;
      const name = el.getAttribute("data-type") || "";
      if (!name) return;
      ctx.showAt(name, e.clientX, e.clientY);
    },
    [ctx],
  );

  const onOut = useCallback(
    (e: ReactMouseEvent) => {
      if (!ctx) return;
      const from = e.target as HTMLElement | null;
      const to = e.relatedTarget as HTMLElement | null;
      const leavingRef =
        from?.closest?.(".type-ref") &&
        !to?.closest?.(".type-ref") &&
        !to?.closest?.(".type-hover-pop");
      if (leavingRef) ctx.hide();
    },
    [ctx],
  );

  return (
    <div className={className} onMouseOver={onOver} onMouseOut={onOut}>
      {children}
    </div>
  );
}

/** 纯文本里的 {{Type}} → 可悬停芯片 */
export function TypeRichText({ text }: { text: string }) {
  const parts = useMemo(() => splitTypeRefs(text), [text]);
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "text" ? (
          <span key={i}>{p.value}</span>
        ) : (
          <span key={i} className="type-ref" data-type={p.name}>
            {p.name}
          </span>
        ),
      )}
    </>
  );
}

/** 把一段纯文本直接变成带 Type 标记的 HTML（给需要 __html 的场景） */
export function typeMarkedHtml(text: string): string {
  return markTypeRefsHtml(text);
}
