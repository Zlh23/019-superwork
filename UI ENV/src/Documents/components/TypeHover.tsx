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
import { MarkdownView } from "@/Documents/components/MarkdownView";
import {
  type TypesCatalog,
} from "../../shared/bridge/ProjectDocuments/typeRefs";
import { parseTypeDocMarkdown } from "../../shared/bridge/ProjectDocuments/parseTypeDoc";
import { TypeRichText } from "@/Documents/components/TypeRichText";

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
  const style = useMemo(() => {
    const pad = 12;
    const maxW = 420;
    let left = tip.x + 14;
    let top = tip.y + 16;
    if (typeof window !== "undefined") {
      if (left + maxW + pad > window.innerWidth) {
        left = Math.max(pad, tip.x - maxW - 14);
      }
      if (top + 320 > window.innerHeight) {
        top = Math.max(pad, tip.y - 220);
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
      {tip.envName ? <div className="type-hover-env" title={tip.envName}>{tip.envName}</div> : null}
      <TypeDefinitionContent markdown={tip.markdown} fallbackTitle={tip.name} showTitle />
    </div>,
    document.body,
  );
}

/** Shared type presentation for hover previews and the floating-window detail. */
export function TypeDefinitionContent({
  markdown,
  fallbackTitle,
  showTitle = false,
}: {
  markdown: string;
  fallbackTitle?: string;
  showTitle?: boolean;
}) {
  const parsed = useMemo(() => parseTypeDocMarkdown(markdown), [markdown]);
  if (!parsed.rows.length) {
    return <MarkdownView className="type-hover-md" markdown={markdown.trim() || "（无定义）"} />;
  }
  return <div className="type-hover-md type-hover-def">
    {showTitle ? <h2>{parsed.title || fallbackTitle}</h2> : null}
    {parsed.desc ? <p className="type-hover-desc"><TypeRichText text={parsed.desc} /></p> : null}
    <div className="type-hover-table-wrap">
      <table className="type-hover-fields">
        <thead><tr><th>字段名</th><th>类型</th><th>含义</th></tr></thead>
        <tbody>{parsed.rows.map(row => <tr key={`${row.field}-${row.typeName}`}>
          <td className="type-hover-field-name"><code>{row.field}</code></td>
          <td className="type-hover-field-type"><code><TypeRichText text={row.typeName} /></code></td>
          <td className="type-hover-field-meaning"><TypeRichText text={row.meaning} /></td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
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
    <div className={className} onMouseOver={onOver} onMouseOut={onOut} onKeyDown={event=>{if((event.key==="Enter" || event.key===" ") && (event.target as HTMLElement).matches(".type-ref")){event.preventDefault();(event.target as HTMLElement).click();}}} onClick={event=>{
      const ref=(event.target as HTMLElement).closest<HTMLElement>(".type-ref");
      const name=ref?.dataset.type;const entry=name ? ctx?.catalog[name] : null;
      if(!name || !entry)return;
      event.stopPropagation();ctx?.hide();window.dispatchEvent(new CustomEvent("workspace-type-reveal",{detail:{name,envName:entry.envName || ctx?.defaultEnvName}}));
    }}>
      {children}
    </div>
  );
}

/** 纯文本里的 {{Type}} → 可悬停芯片（兼容旧 import） */
export { TypeRichText, typeMarkedHtml } from "@/Documents/components/TypeRichText";
