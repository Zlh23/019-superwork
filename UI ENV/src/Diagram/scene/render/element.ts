/**
 * 画面上每一个可动画单元都是 Element：
 * - 必须带 data-element="1"
 * - 绘制层写入 binding，场景登记写入后端身份
 * morph 只认 [data-element]，不再维护白名单特例。
 */

export const DECORATION_KINDS = new Set([
  "message-label-bg",
  "hop-payload",
  "hop-port",
  "hop-label",
  "env-tag",
  "env-box",
  "env-title",
  "tabs-wrap",
  "event-row",
  "lifelines-layer", // 容器，线本身才是元素
  "timeline-lit", // 嵌在 lifeline 内；禁止独立 FLIP，否则与芯线错位
  "flow-scene",
  "hop-stub-caption",
]);

export function markElement(
  el: Element,
  kind: string,
  id: string,
  extra?: Record<string, string>,
): void {
  el.setAttribute("data-element", "1");
  el.setAttribute("data-kind", kind);
  el.setAttribute("data-id", id);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v != null && v !== "") el.setAttribute(k, v);
    }
  }
}

/** Bind final backend drawing parts once. Morph never stamps or repairs nodes. */
export function stampAllElements(root: ParentNode, declarations?: import("@/Diagram/geometry/drawingElements").DrawingElement[]): void {
  if (!declarations) throw new Error("服务端场景缺少绘制身份");
  const bindings = new Map(declarations.map(part => [JSON.stringify([part.kind, part.bindingId]), part]));
  const seen = new Set<string>();
  for (const node of root.querySelectorAll<Element>("[data-kind]")) {
    const kind = node.getAttribute("data-kind") || "";
    const id = node.getAttribute("data-id");
    const part = id ? bindings.get(JSON.stringify([kind, id])) : undefined;
    if (!part) {
      node.removeAttribute("data-element");
      node.removeAttribute("data-morph-base");
      if (id && !DECORATION_KINDS.has(kind)) throw new Error(`绘制对象未声明：${kind}/${id}`);
      continue;
    }
    if (seen.has(part.identity)) throw new Error(`绘制实例重复：${part.identity}`);
    seen.add(part.identity);
    node.setAttribute("data-drawing-id", part.identity);
    node.setAttribute("data-animation-role", part.role);
    node.setAttribute("data-env", part.envId);
    if (part.flowElementId) node.setAttribute("data-flow-element-id", part.flowElementId);
    if (part.role === "reveal") {
      node.removeAttribute("data-element");
      node.removeAttribute("data-morph-base");
    }
    if (part.role === "morph") {
      node.setAttribute("data-element", "1");
      node.setAttribute("data-morph-base", part.identity);
    }
  }
}
