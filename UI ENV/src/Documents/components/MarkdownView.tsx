"use client";

import {
  Children,
  useMemo,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { TypeRichText } from "@/Documents/components/TypeRichText";

type Props = {
  markdown: string;
  className?: string;
};

/** 在叶子文本里接入 {{Type}} 悬停芯片 */
function enrichTypeRefs(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    if (typeof child === "string") {
      return <TypeRichText text={child} />;
    }
    // Markdown 的 strong/a/code 等子组件会在自己的 renderer 中处理叶子文本。
    // 这里若递归 clone，父级 p 会提前把 code 的字符串换成 ReactElement，随后
    // code renderer 的 String(children) 就会显示成 "[object Object]"。
    return child;
  });
}

/** react-markdown 会传入 node；不可落到 DOM */
function omitNode<T extends Record<string, unknown>>(props: T): Omit<T, "node"> {
  const { node: _node, ...rest } = props;
  return rest;
}

const markdownComponents: Components = {
  pre: ({ children, node, ...rest }) => {
    const code = node?.children?.find(item => item.type === "element" && item.tagName === "code");
    const classes = code && code.type === "element" ? code.properties?.className : [];
    if (Array.isArray(classes) && classes.includes("language-pending")) {
      const text = code && code.type === "element" ? code.children.map(item => item.type === "text" ? item.value : "").join("") : "";
      return <section className="pending-design"><div className="pending-design-label">Pending · 待确定设计</div><MarkdownView markdown={text} /></section>;
    }
    return <pre className="md-code-block" {...omitNode(rest)}>{children}</pre>;
  },
  h1: ({ children, ...rest }) => (
    <h1 {...omitNode(rest)}>{enrichTypeRefs(children)}</h1>
  ),
  h2: ({ children, ...rest }) => (
    <h2 {...omitNode(rest)}>{enrichTypeRefs(children)}</h2>
  ),
  h3: ({ children, ...rest }) => (
    <h3 {...omitNode(rest)}>{enrichTypeRefs(children)}</h3>
  ),
  h4: ({ children, ...rest }) => (
    <h4 {...omitNode(rest)}>{enrichTypeRefs(children)}</h4>
  ),
  p: ({ children, ...rest }) => (
    <p {...omitNode(rest)}>{enrichTypeRefs(children)}</p>
  ),
  li: ({ children, ...rest }) => (
    <li {...omitNode(rest)}>{enrichTypeRefs(children)}</li>
  ),
  strong: ({ children, ...rest }) => (
    <strong {...omitNode(rest)}>{enrichTypeRefs(children)}</strong>
  ),
  em: ({ children, ...rest }) => (
    <em {...omitNode(rest)}>{enrichTypeRefs(children)}</em>
  ),
  td: ({ children, ...rest }) => (
    <td {...omitNode(rest)}>{enrichTypeRefs(children)}</td>
  ),
  th: ({ children, ...rest }) => (
    <th {...omitNode(rest)}>{enrichTypeRefs(children)}</th>
  ),
  a: ({ children, ...rest }) => (
    <a {...omitNode(rest)}>{enrichTypeRefs(children)}</a>
  ),
  blockquote: ({ children, ...rest }) => (
    <blockquote {...omitNode(rest)}>{enrichTypeRefs(children)}</blockquote>
  ),
  code({ className, children, ...rest }) {
    const text = String(children ?? "").replace(/\n$/, "");
    const isPseudo = /\blanguage-pseudo\b/.test(className || "");
    const clean = omitNode(rest);
    if (!className || isPseudo) {
      return (
        <code className={className} {...clean}>
          <TypeRichText text={text} />
        </code>
      );
    }
    return (
      <code className={className} {...clean}>
        {children}
      </code>
    );
  },
  table({ children, ...rest }) {
    return (
      <div className="md-table-wrap">
        <table {...omitNode(rest)}>{children}</table>
      </div>
    );
  },
};

/** 成熟 GFM Markdown：表格 / 列表 / 任务列表；`{{Type}}` 可悬停 */
export function MarkdownView({ markdown, className = "" }: Props) {
  const value = useMemo(
    () => String(markdown || "").trim() || "（空）",
    [markdown],
  );

  return (
    <div className={`markdown-content leading-[1.55] text-zinc-300 ${/^\s*<!--\s*pending\s*-->/i.test(value) ? "pending-design" : ""} ${className}`}>
      {/^\s*<!--\s*pending\s*-->/i.test(value) ? <div className="pending-design-label">Pending · 待确定设计</div> : null}
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {value.replace(/^\s*<!--\s*pending\s*-->/i, "")}
      </ReactMarkdown>
    </div>
  );
}
