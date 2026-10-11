/** Keep mounted Overlay nodes across geometry updates, including active animation targets. */
export function updateOverlay(target: Element, source: Element, mapping = new Map<Element, Element>()): Map<Element, Element> {
  mapping.set(source, target);
  for (const attr of Array.from(target.attributes)) {
    if (!source.hasAttribute(attr.name) && attr.name !== 'style') target.removeAttribute(attr.name);
  }
  for (const attr of Array.from(source.attributes)) {
    if (attr.name !== 'style' || attr.value) target.setAttribute(attr.name, attr.value);
  }
  const key = (node: Element, index: number) => JSON.stringify([node.tagName, node.getAttribute('data-kind'), node.getAttribute('data-side'), node.getAttribute('data-id') || node.getAttribute('id') || index]);
  const previous = new Map(Array.from(target.children).map((node, index) => [key(node, index), node]));
  if (!source.children.length) { target.textContent = source.textContent; return mapping; }
  Array.from(source.children).forEach((node, index) => {
    const identity = key(node, index);
    const current = previous.get(identity);
    if (current) { updateOverlay(current, node, mapping); target.appendChild(current); previous.delete(identity); }
    else { target.appendChild(node); mapping.set(node, node); }
  });
  for (const node of previous.values()) node.remove();
  return mapping;
}
