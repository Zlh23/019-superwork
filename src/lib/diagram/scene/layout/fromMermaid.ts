import type { FlowScene, SceneMeta } from "../types";
import { extractScene } from "./extractScene";

/**
 * 用 Mermaid 只做布局：parse 拿语义 + 隐式 render 量坐标，
 * 丢弃 Mermaid SVG，产出我们自己的 FlowScene。
 */
export async function layoutSceneFromMermaid(
  mermaidGraph: string,
  meta: SceneMeta,
): Promise<FlowScene> {
  const mermaid = (await import("mermaid")).default;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "dark",
    flowchart: { htmlLabels: false },
    sequence: { messageMargin: 16, actorMargin: 32, boxMargin: 5, noteMargin: 6 },
  });

  const id = `layout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const { svg } = await mermaid.render(id, mermaidGraph);

  const holder = document.createElement("div");
  holder.style.cssText =
    "position:absolute;left:-99999px;top:0;width:2400px;height:4000px;overflow:hidden;opacity:0;pointer-events:none";
  holder.innerHTML = svg;
  document.body.appendChild(holder);
  const rootEl = holder.querySelector("svg");
  if (!rootEl) {
    holder.remove();
    throw new Error("Mermaid 布局未产出 SVG");
  }

  try {
    return extractScene(rootEl, meta);
  } finally {
    holder.remove();
    document.getElementById(id)?.remove();
  }
}
