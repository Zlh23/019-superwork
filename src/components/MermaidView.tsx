"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTypeCatalog } from "@/components/TypeHover";
import { TYPE_REF_RE } from "@/lib/docs/typeRefs";
import { prepareMermaidTypes } from "@/lib/diagram/prepareTypes";
import { fitSvgToHostWidth } from "@/lib/diagram/fitSvg";

type Props = {
  source: string;
  className?: string;
};

function decorateTypeRefs(root: HTMLElement) {
  const texts = root.querySelectorAll("text");
  texts.forEach((node) => {
    const raw = node.textContent || "";
    const re = new RegExp(TYPE_REF_RE.source, "g");
    let m: RegExpExecArray | null;
    const names: string[] = [];
    while ((m = re.exec(raw))) {
      names.push(m[1] || m[2]);
    }
    if (!names.length) return;
    // 界面去掉 {{ }} / « »，只留类型名
    node.textContent = raw.replace(TYPE_REF_RE, (_all, a, b) => a || b);
    node.classList.add("type-ref-host");
    node.setAttribute("data-types", names.join(","));
    if (names.length === 1) {
      node.classList.add("type-ref");
      node.setAttribute("data-type", names[0]);
    }
  });
}

/** 渲染接口内 ```mermaid```；居中 fit、最大 100%；图中 «Type» 可悬停。 */
export function MermaidView({ source, className = "" }: Props) {
  const reactId = useId().replace(/:/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const catalog = useTypeCatalog();

  useEffect(() => {
    const code = prepareMermaidTypes(String(source || "").trim());
    if (!code) {
      setSvg("");
      setError("");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "dark",
          flowchart: { htmlLabels: false },
        });
        const id = `iface-mm-${reactId}-${Date.now().toString(36)}`;
        const result = await mermaid.render(id, code);
        if (cancelled) {
          document.getElementById(id)?.remove();
          return;
        }
        setSvg(result.svg);
        setError("");
      } catch (err) {
        if (cancelled) return;
        setSvg("");
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, reactId]);

  useEffect(() => {
    const root = wrapRef.current;
    if (!root || !svg) return;

    const applyFit = () => {
      const el = root.querySelector("svg");
      if (el) fitSvgToHostWidth(el as SVGSVGElement, root);
      decorateTypeRefs(root);
    };

    applyFit();
    const ro = new ResizeObserver(() => applyFit());
    ro.observe(root);
    return () => ro.disconnect();
  }, [svg, catalog]);

  if (!String(source || "").trim()) {
    return (
      <p className={`text-xs text-zinc-500 ${className}`.trim()}>
        该接口没有 Mermaid
      </p>
    );
  }

  if (error) {
    return (
      <div className={`mermaid-error ${className}`.trim()}>
        <p className="mb-1 text-xs text-red-300">Mermaid 渲染失败：{error}</p>
        <pre className="overflow-auto rounded bg-zinc-900/80 p-2 text-[12px] text-zinc-400">
          {source}
        </pre>
      </div>
    );
  }

  if (!svg) {
    return (
      <p className={`text-xs text-zinc-500 ${className}`.trim()}>
        接口 Mermaid 加载中…
      </p>
    );
  }

  return (
    <div
      ref={wrapRef}
      className={`interface-mermaid ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: svg }}
      onMouseOver={(e) => {
        const t = e.target as Element | null;
        if (!t) return;
        const host = t.closest?.(".type-ref-host") as SVGTextElement | null;
        if (!host || host.classList.contains("type-ref")) return;
        const names = (host.getAttribute("data-types") || "")
          .split(",")
          .filter(Boolean);
        if (names.length !== 1) return;
        host.classList.add("type-ref");
        host.setAttribute("data-type", names[0]);
      }}
    />
  );
}
