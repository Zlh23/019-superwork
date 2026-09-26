import type { ActorNode, FlowScene } from "../../types";
import type { RenderHandlers } from "../handlers";
import { LABEL_BG, el, setBox, solidTint, UI_FONT_SIZE } from "../primitives";

function isStub(actor: { kind: string } | null | undefined) {
  return !!actor && actor.kind === "env-stub";
}

export function drawNotes(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
  handlers: RenderHandlers = {},
): void {
    for (const note of scene.notes) {
      const noteActor = note.actorId ? actorMap.get(note.actorId) : undefined;
      if (isStub(noteActor)) continue;
      const g = el("g");
      const shownText =
        note.role === "method"
          ? note.text.replace(/^method\s+/i, "").trim()
          : note.text;
      // event 已画在消息箭头/自环上；遗留 Note 不再落时间轴
      if (note.role === "event") {
        continue;
      }

      g.setAttribute("data-element", "1");
      g.setAttribute("data-kind", "note");
      g.setAttribute("data-id", note.id);
      g.setAttribute("data-note-role", note.role);
      // 用生成编号，不靠「同 actor 同文案」糊成一条
      g.setAttribute(
        "data-morph-base",
        `note|${note.role}|${note.actorId || ""}|${shownText}`,
      );
      if (note.actorId) g.setAttribute("data-actor", note.actorId);

      const actor = note.actorId ? actorMap.get(note.actorId) : null;
      if (actor?.envId) g.setAttribute("data-env", actor.envId);
      const color =
        note.role === "human" ||
        note.role === "mount" ||
        note.role === "method"
          ? actor?.color || "#9aa4b2"
          : "#9aa4b2";
      const isMethod = note.role === "method";
      const fontSize = UI_FONT_SIZE;
      // 方法方块：按短函数名重算宽度（Mermaid note 默认太宽）
      let box = { ...note.box };
      if (isMethod) {
        const cx = note.box.x + note.box.width / 2;
        const textW = Math.max(
          shownText.length * (fontSize * 0.58),
          fontSize * 1.6,
        );
        const padX = 7;
        const w = textW + padX * 2;
        const h = Math.max(fontSize + 10, 22);
        box = { x: cx - w / 2, y: note.box.y + (note.box.height - h) / 2, width: w, height: h };
      }

      const pad = note.role === "human" ? 2 : 0;
      const rect = el("rect");
      setBox(rect, {
        x: box.x - pad,
        y: box.y - (pad ? 1 : 0),
        width: box.width + pad * 2,
        height: box.height + (pad ? 2 : 0),
      });
      rect.setAttribute("rx", note.role === "human" || isMethod ? "8" : "4");
      if (note.role === "human" || isMethod) {
        rect.setAttribute("fill", solidTint(color));
        rect.setAttribute("stroke", color);
        rect.setAttribute("stroke-width", "1.25");
      } else if (note.role === "mount") {
        rect.setAttribute("fill", LABEL_BG);
        rect.setAttribute("stroke", color);
        rect.setAttribute("stroke-width", "1");
      } else {
        rect.setAttribute("fill", LABEL_BG);
        rect.setAttribute("stroke", "rgba(113,113,122,0.55)");
      }
      g.appendChild(rect);

      const text = el("text");
      text.setAttribute("x", String(box.x + box.width / 2));
      text.setAttribute("y", String(box.y + box.height / 2 + 1));
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("dominant-baseline", "middle");
      text.setAttribute("fill", color);
      text.setAttribute("font-size", String(fontSize));
      text.setAttribute("font-weight", isMethod ? "600" : "500");
      if (note.role === "mount") text.setAttribute("font-style", "italic");
      text.textContent = shownText;
      g.appendChild(text);

      if (
        isMethod &&
        actor?.envId &&
        actor.kind === "module" &&
        handlers.onMethodSelect
      ) {
        const methodName = shownText.replace(/\s*·\s*.*$/, "").trim();
        g.style.cursor = "pointer";
        g.setAttribute("data-method", methodName);
        g.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onMethodSelect?.(
            {
              envName: actor.envId,
              domain: actor.name,
              method: methodName,
            },
            e,
          );
        });
      }

      svg.appendChild(g);
    }
}
