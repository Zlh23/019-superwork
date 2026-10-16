"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

type Props = {
  markdown: string;
  className?: string;
};

/** react-markdown 会传入 node；不可落到 DOM */
function omitNode<T extends Record<string, unknown>>(props: T): Omit<T, "node"> {
  const { node, ...rest } = props;
  void node;
  return rest;
}

const markdownComponents: Components = {
  pre: ({ children, ...rest }) => {
    return <pre className="md-code-block" {...omitNode(rest)}>{children}</pre>;
  },
  table({ children, ...rest }) {
    return (
      <div className="md-table-wrap">
        <table {...omitNode(rest)}>{children}</table>
      </div>
    );
  },
};

/** 渲染 README Markdown 与 GFM 表格、列表、任务清单。 */
export function MarkdownView({ markdown, className = "" }: Props) {
  const value = String(markdown || "").trim() || "（空）";

  return (
    <div className={`markdown-content leading-[1.55] text-zinc-300 ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {value}
      </ReactMarkdown>
    </div>
  );
}
