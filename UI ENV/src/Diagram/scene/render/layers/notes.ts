import type { ActorNode, FlowScene } from "../../types";
import type { RenderHandlers } from "../handlers";
import {
  LABEL_BG,
  el,
  eventInTag,
  eventOutTag,
  setBox,
  solidTint,
  UI_FONT_SIZE,
} from "../primitives";

function isStub(actor: { kind: string } | null | undefined) {
  return !!actor && actor.kind === "env-stub";
}

export function drawNotes(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
  handlers: RenderHandlers = {},
  tabScope = "_",
): void {
  for (const note of scene.notes) {
    const noteActor = note.actorId ? actorMap.get(note.actorId) : undefined;
    if (isStub(noteActor)) continue;
    if (note.role === "event") continue;

    const actor = note.actorId ? actorMap.get(note.actorId) : null;
    const color = actor?.color || "#9aa4b2";
    const fontSize = UI_FONT_SIZE;
    const cy = note.box.y + note.box.height / 2;
    const cx = actor ? actor.centerX : note.box.x + note.box.width / 2;

    if (note.role === "event-in" || note.role === "event-out") {
      const name = note.text
        .replace(/^in-event\s+/i, "")
        .replace(/^out-event\s+/i, "")
        .trim();
      const tag =
        note.role === "event-in"
          ? eventInTag(cx, cy, name, color, { fontSize })
          : eventOutTag(cx, cy, name, color, { fontSize });
      tag.setAttribute("data-element", "1");
      tag.setAttribute("data-id", note.id);
      tag.setAttribute("data-note-role", note.role);
      tag.setAttribute(
        "data-kind",
        note.role === "event-in" ? "event-in-tag" : "event-out-tag",
      );
      if (note.role === "event-in" && name) {
        tag.setAttribute("data-entry-event", name);
        tag.setAttribute("data-event", name);
      }
      tag.setAttribute(
        "data-morph-base",
        `note|${tabScope}|${note.role}|${note.actorId || ""}|${name}`,
      );
      if (note.actorId) tag.setAttribute("data-actor", note.actorId);
      if (actor?.envId) tag.setAttribute("data-env", actor.envId);
      if (actor?.name) tag.setAttribute("data-domain", actor.name);
      svg.appendChild(tag);
      continue;
    }

    const shownText =
      note.role === "interface"
        ? note.text.replace(/^(?:interface|method)\s+/i, "").trim()
        : note.text;
    const interfaceName =
      note.role === "interface"
        ? shownText.replace(/\s*·\s*.*$/, "").trim()
        : shownText;

    const interfaceMorphBase =
      note.role === "interface" && actor?.envId
        ? `interface|${actor.envId}|${actor.name}|${interfaceName}`
        : `note|${tabScope}|${note.role}|${note.actorId || ""}|${shownText}`;

    const g = el("g");
    g.setAttribute("data-element", "1");
    g.setAttribute("data-kind", "note");
    g.setAttribute("data-id", note.id);
    g.setAttribute("data-note-role", note.role);
    g.setAttribute("data-declaration-kind", note.declarationKind || "interface");
    if (note.declarationKind === "stage-behavior") g.setAttribute("aria-label", "阶段行为 " + interfaceName);
    g.setAttribute("data-morph-base", interfaceMorphBase);
    if (note.actorId) g.setAttribute("data-actor", note.actorId);
    if (actor?.envId) g.setAttribute("data-env", actor.envId);
    if (actor?.name) g.setAttribute("data-domain", actor.name);

    const noteColor =
      note.role === "human" || note.role === "mount" || note.role === "interface"
        ? color
        : "#9aa4b2";
    const isInterface = note.role === "interface";
    let box = { ...note.box };
    if (isInterface) {
      const textW = Math.max(
        shownText.length * (fontSize * 0.58),
        fontSize * 1.6,
      );
      const padX = 7;
      const w = textW + padX * 2;
      const h = Math.max(fontSize + 10, 22);
      box = {
        x: cx - w / 2,
        y: note.box.y + (note.box.height - h) / 2,
        width: w,
        height: h,
      };
    }

    const pad = note.role === "human" ? 2 : 0;
    const rect = el("rect");
    setBox(rect, {
      x: box.x - pad,
      y: box.y - (pad ? 1 : 0),
      width: box.width + pad * 2,
      height: box.height + (pad ? 2 : 0),
    });
    rect.setAttribute("rx", note.role === "human" || isInterface ? "8" : "4");
    if (note.role === "human" || isInterface) {
      rect.setAttribute("fill", solidTint(noteColor));
      rect.setAttribute("stroke", noteColor);
      rect.setAttribute("stroke-width", "1.25");
    } else if (note.role === "mount") {
      rect.setAttribute("fill", LABEL_BG);
      rect.setAttribute("stroke", noteColor);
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
    text.setAttribute("fill", noteColor);
    text.setAttribute("font-size", String(fontSize));
    text.setAttribute("font-weight", isInterface ? "600" : "500");
    if (note.role === "mount") text.setAttribute("font-style", "italic");
    text.textContent = shownText;
    g.appendChild(text);

    if (
      isInterface &&
      actor?.envId &&
      actor.kind === "module" &&
      handlers.onInterfaceSelect
    ) {
      g.style.cursor = "pointer";
      g.setAttribute("data-interface", interfaceName);
      g.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onInterfaceSelect?.(
          {
            envName: actor.envId,
            domain: actor.name,
            interface: interfaceName,
          },
          e,
        );
      });
    }

    svg.appendChild(g);
  }
}
