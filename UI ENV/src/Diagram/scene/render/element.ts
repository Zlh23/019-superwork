/**
 * 画面上每一个可动画单元都是 Element：
 * - 必须带 data-element="1"
 * - data-kind / data-morph-base 由 markElement 写入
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
  el.setAttribute("data-morph-base", `${kind}|${id}`);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v != null && v !== "") el.setAttribute(k, v);
    }
  }
}

/** 给已有 data-kind 的节点补上 data-element / morph-base（兜底） */
export function ensureElementMark(el: Element): void {
  const kind = el.getAttribute("data-kind") || "";
  if (!kind || DECORATION_KINDS.has(kind)) {
    el.removeAttribute("data-element");
    el.removeAttribute("data-morph-base");
    return;
  }
  if (el.closest("[data-element=\"1\"]") && el.getAttribute("data-element") !== "1") {
    // 已在某个元素组内部的装饰子节点，不单独动画
    const parent = el.parentElement;
    if (parent?.getAttribute("data-element") === "1" && parent !== el) {
      el.removeAttribute("data-element");
      el.removeAttribute("data-morph-base");
      return;
    }
  }
  const id =
    el.getAttribute("data-id") ||
    el.getAttribute("data-actor") ||
    el.getAttribute("data-stage") ||
    "";
  const baseExtra = [
    el.getAttribute("data-from") || "",
    el.getAttribute("data-to") || "",
    el.getAttribute("data-note-role") || "",
    el.getAttribute("data-await-type") || "",
    el.getAttribute("data-message-kind") || "",
  ]
    .filter(Boolean)
    .join(":");
  const morphId = id || baseExtra || kind;
  el.setAttribute("data-element", "1");
  if (!el.getAttribute("data-morph-base")) {
    el.setAttribute(
      "data-morph-base",
      baseExtra ? `${kind}|${morphId}|${baseExtra}` : `${kind}|${morphId}`,
    );
  }
}

export function stampAllElements(root: ParentNode): void {
  for (const el of root.querySelectorAll<Element>("[data-kind]")) {
    ensureElementMark(el);
  }
  // 去掉嵌套：若祖先已是 element，则子 element 取消独立动画（避免双重位移）
  for (const el of root.querySelectorAll<Element>('[data-element="1"]')) {
    const ancestor = el.parentElement?.closest('[data-element="1"]');
    if (ancestor && ancestor !== el) {
      el.removeAttribute("data-element");
      el.removeAttribute("data-morph-base");
    }
  }
}
