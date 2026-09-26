"use client";

import { marked } from "marked";
import { useMemo } from "react";
import { markTypeRefsInHtml } from "@/lib/docs/typeRefs";

marked.setOptions({ breaks: true, gfm: true });

type Props = {
  markdown: string;
  className?: string;
};

/** 只读 Markdown；`{{Type}}` 标成可悬停 type-ref */
export function MarkdownView({ markdown, className = "" }: Props) {
  const html = useMemo(() => {
    const value = String(markdown || "").trim() || "（空）";
    return markTypeRefsInHtml(marked.parse(value) as string);
  }, [markdown]);

  return (
    <div
      className={`markdown-content leading-[1.55] text-zinc-300 ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
