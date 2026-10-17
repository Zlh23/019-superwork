import { colorForMessage } from "../../../messageColors";
import type { ActorCenter, ActorNode, FlowScene } from "../../../geometry/types";
import { HOP_PAYLOAD, HOP_STROKE, LABEL_BG, UI_FONT_SIZE, el, eventInTag, eventSelfRing, isBlankArrowLabel, setBox, solidTint, splitHopLabel, stub } from "../primitives";
import type { RenderHandlers } from "../handlers";
import { markElement } from "../element";

export function drawMessages(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
): void {
    for (const msg of scene.messages) {
      const g = el("g", {
        "data-kind": "message", "data-id": msg.id, "data-message-kind": msg.kind,
        "data-self-loop": !!msg.selfLoop, "data-from": msg.fromId || "", "data-to": msg.toId || "",
      });
      if (msg.targetInterfaceNoteId) g.setAttribute("data-target-interface", msg.targetInterfaceNoteId);
      {
        const pathId = msg.pathId;
        if (pathId) g.setAttribute("data-path-id", pathId);
        if (msg.label) g.setAttribute("data-label", msg.label);
      }

      const from = actorMap.get(msg.fromId);
      const to = actorMap.get(msg.toId);
      const fromCenter: ActorCenter | null = from
        ? {
            name: from.name,
            x: from.centerX,
            color: from.color,
            isLink: false,
          }
        : null;
      const toCenter: ActorCenter | null = to
        ? {
            name: to.name,
            x: to.centerX,
            color: to.color,
            isLink: false,
          }
        : null;

      const role = msg.role || "call";
      let color =
        msg.kind === "hop"
          ? HOP_STROKE
          : colorForMessage(role, fromCenter, toCenter) || "#1e40af";
      if (role === "annotate") color = "#64748b";

      // Semantic coloring for warning/error return paths
      if (msg.pathId === "error" && (role === "return" || msg.dashed)) {
        color = "#dc2626";
      } else if (msg.pathId === "warning" && (role === "return" || msg.dashed)) {
        color = "#f59e0b";
      }

      const fromStub = isStub(from);
      const toStub = isStub(to);
      // 同 env 内部消息（含 Domain↔Human）：折叠时随内部件压进中线
      const sharedEnv =
        from?.envId && to?.envId && from.envId === to.envId
          ? from.envId
          : from?.envId && to?.kind === "human"
            ? from.envId
            : to?.envId && from?.kind === "human"
              ? to.envId
              : "";
      if (sharedEnv) g.setAttribute("data-env", sharedEnv);

      // 入口 event / coroutine / thread：画在 Domain 自环上，不走时间轴 Note
      const eventSelf = !!msg.selfLoop;
      if (eventSelf && from) {
        if (isStub(from)) {
          continue; // stub 上无内部入口自环
        }
        const cx = from.centerX;
        const cy = msg.y;
        g.appendChild(eventSelfRing(cx, cy, from.color || color));
        const raw = String(msg.label || "").trim();
        const shown = /^event\s+/i.test(raw)
          ? "event " + raw.replace(/^event\s+/i, "").trim()
          : raw; // coroutine | thread
        if (shown) {
          const text = el("text", {
            "x": cx + 22, "y": cy + 1, "text-anchor": "start", "dominant-baseline": "middle",
            "fill": "#1e40af", "font-size": UI_FONT_SIZE,
          });
          text.textContent = shown;
          g.appendChild(text);
        }
        svg.appendChild(g);
        continue;
      }

      let x1 = msg.x1;
      let x2 = msg.x2;
      let fromInner = msg.x1;
      let toInner = msg.x2;
      // hop 端点已在 materialize 写死；此处只算 port 几何
      const hopX1 = msg.x1;
      const hopX2 = msg.x2;
      /** 箭头落在真实目标 Domain 上时，中段 port↔port 不再带 tip/箭头 */
      let hopArrowOnDomain = false;
      if (msg.kind === "hop") {
        const toRight = toStub
          ? hopX2 >= hopX1
          : !to || to.centerX >= hopX2;
        // 边界点不再画圆环；Domain stub 与跨 ENV 中段直接在边界相接。
        fromInner = hopX1;
        toInner = hopX2;
        const tip = 5;
        x1 = hopX1;
        // 目标是展开 Domain 时箭头在 Domain stub 上；折叠 stub 时箭头仍在中段末端
        hopArrowOnDomain = !!(to && !toStub);
        if (hopArrowOnDomain) {
          x2 = hopX2;
        } else {
          x2 = toRight ? hopX2 - tip : hopX2 + tip;
        }
      }

      const line = el("line", {
        "x1": x1, "y1": msg.y, "x2": x2, "y2": msg.y, "stroke": color,
      });
      if (msg.kind === "hop") {
        line.setAttribute("stroke-width", "3");
        line.setAttribute("stroke-linecap", "round");
        // 折叠目标 / 画不出 Domain stub 时，箭头仍落在结果侧 port
        if (!hopArrowOnDomain) {
          if (color === "#dc2626") {
            line.setAttribute("marker-end", "url(#arrow-return-error)");
          } else if (color === "#f59e0b") {
            line.setAttribute("marker-end", "url(#arrow-return-warning)");
          } else {
            line.setAttribute("marker-end", "url(#arrow-hop)");
          }
        }
      } else if (msg.dashed || role === "annotate" || role === "return") {
        line.setAttribute("stroke-width", "1.5");
        line.setAttribute("stroke-dasharray", "4 3");
        // Use semantic marker for warning/error return lines
        if (color === "#dc2626") {
          line.setAttribute("marker-end", "url(#arrow-return-error)");
        } else if (color === "#f59e0b") {
          line.setAttribute("marker-end", "url(#arrow-return-warning)");
        } else {
          line.setAttribute("marker-end", "url(#arrow-return)");
        }
      } else {
        line.setAttribute("stroke-width", "1.5");
        line.setAttribute("marker-end", "url(#arrow-call)");
      }
      g.appendChild(line);

      if (msg.kind === "hop") {
        // 展开侧 Domain→本 ENV 边埠。同 ENV 内其它 Domain 不挡 stub（否则靠内侧的
        // Builder/Tester 永远画不出 send）。仅当中间隔着「别的 ENV」的 Domain 才跳过，
        // 避免长 stub 看起来像穿回对侧。
        const foreignBetween = (a: number, b: number, ownEnv: string) => {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          return scene.actors.some((act) => {
            if (from && act.id === from.id) return false;
            if (to && act.id === to.id) return false;
            if (act.kind === "env-stub") return false;
            if (ownEnv && act.envId === ownEnv) return false;
            return act.centerX > lo + 4 && act.centerX < hi - 4;
          });
        };
        if (
          from &&
          !fromStub &&
          Math.abs(from.centerX - hopX1) > 2 &&
          !foreignBetween(from.centerX, hopX1, from.envId || "")
        ) {
          // Domain→port 短 stub；出站无箭头
          g.appendChild(stub(from.centerX, msg.y, fromInner, msg.y));
        }
        if (
          to &&
          !toStub &&
          Math.abs(to.centerX - hopX2) > 2 &&
          !foreignBetween(to.centerX, hopX2, to.envId || "")
        ) {
          // port→真实 Domain：有 interface 框则贴外缘，否则贴生命线
          const tip = 5;
          const toRightOfPort = to.centerX >= toInner;
          const endX =
            msg.interfaceEndX != null
              ? msg.interfaceEndX
              : toRightOfPort
                ? to.centerX - tip
                : to.centerX + tip;
          // Semantic color/marker for warning/error hop returns
          let stubColor = color;
          let stubMarker = "arrow-hop";
          if (color === "#dc2626") {
            stubMarker = "arrow-return-error";
          } else if (color === "#f59e0b") {
            stubMarker = "arrow-return-warning";
          }
          g.appendChild(stub(toInner, msg.y, endX, msg.y, {
            arrow: true, color: stubColor, marker: stubMarker,
          }));
        } else if (hopArrowOnDomain) {
          // 本该指 Domain 但 stub 画不出：退回中段末端箭头
          const marker =
            color === "#dc2626"
              ? "arrow-return-error"
              : color === "#f59e0b"
                ? "arrow-return-warning"
                : "arrow-hop";
          line.setAttribute("marker-end", `url(#${marker})`);
        }
      }

      if (msg.label && !isBlankArrowLabel(msg.label)) {
        let shown = msg.label;
        if (role === "annotate") {
          shown = shown.replace(/^＃\s*/, "# ").replace(/^#\s*/, "# ");
        }
        const fontSize = UI_FONT_SIZE;
        const hopSplit =
          msg.kind === "hop" ? splitHopLabel(shown) : null;

        if (hopSplit) {
          // 线上方：载荷；线下方：桥/端口。贴 interface 时抬到框外，避免字被挡住
          let payloadText = (hopSplit.payload || "").trim();
          const typeMatch = payloadText.match(
            /^\{\{\s*([A-Za-z_][\w]*)\s*\}\}$|^«\s*([A-Za-z_][\w]*)\s*»$/,
          );
          if (typeMatch) {
            payloadText = typeMatch[1] || typeMatch[2];
          }
          const portText = (hopSplit.port || "").trim();
          const place = msg.labelPlacement;
          if (!place) throw new Error("消息缺少 UI 计算的标签布局几何");

          if (payloadText) {
            const above = el("text", {
              "data-kind": "hop-payload", "x": place.midX, "y": place.aboveY, "text-anchor": "middle",
              "dominant-baseline": "auto", "fill": HOP_PAYLOAD, "font-size": fontSize, "font-style": "italic",
              "font-weight": "600",
            });
            above.textContent = payloadText;
            if (typeMatch) {
              above.setAttribute("class", "type-ref");
              above.setAttribute("data-type", payloadText);
              above.classList?.add?.("type-ref");
            }
            g.appendChild(above);
          }

          if (portText) {
            const below = el("text", {
              "data-kind": "hop-port", "x": place.midX, "y": place.belowY, "text-anchor": "middle",
              "dominant-baseline": "hanging", "fill": "#94a3b8", "font-size": fontSize, "font-style": "normal",
            });
            below.textContent = portText;
            g.appendChild(below);
          }
        } else {
          const place = msg.labelPlacement;
          if (!place) throw new Error("消息缺少 UI 计算的标签布局几何");
          const label = el("text", {
            "data-kind": "message-label", "x": place.midX, "y": place.aboveY, "text-anchor": "middle",
            "dominant-baseline": "auto", "fill": color, "font-size": fontSize,
          });
          if (msg.kind === "hop" || role === "annotate" || role === "return") {
            label.setAttribute("font-style", "italic");
          }
          label.textContent = shown;
          const pureType = shown.match(
            /^\{\{\s*([A-Za-z_][\w]*)\s*\}\}$|^«\s*([A-Za-z_][\w]*)\s*»$/,
          );
          if (pureType) {
            const typeName = pureType[1] || pureType[2];
            label.textContent = typeName;
            label.setAttribute("class", "type-ref");
            label.setAttribute("data-type", typeName);
            label.classList?.add?.("type-ref");
          }
          g.appendChild(label);
        }
      }
      svg.appendChild(g);
    }
}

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
    if (note.role === "event") continue;

    const actor = note.actorId ? actorMap.get(note.actorId) : null;
    const color = actor?.color || "#64748b";
    const fontSize = UI_FONT_SIZE;
    const cy = note.box.y + note.box.height / 2;
    const cx = actor ? actor.centerX : note.box.x + note.box.width / 2;

    if (note.role === "event-in") {
      const name = note.text.replace(/^in-event\s+/i, "").trim();
      const tag = eventInTag(cx, cy, name, color, { fontSize });
      tag.setAttribute("data-element", "1");
      tag.setAttribute("data-id", note.id);
      tag.setAttribute("data-note-role", note.role);
      tag.setAttribute("data-kind", "event-in-tag");
      if (name) {
        tag.setAttribute("data-entry-event", name);
        tag.setAttribute("data-event", name);
      }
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
        ? note.interfaceTarget?.interface || ""
        : shownText;

    const g = el("g", {
      "data-element": "1", "data-kind": "note", "data-id": note.id, "data-note-role": note.role,
      "data-declaration-kind": "interface",
    });
    if (note.actorId) g.setAttribute("data-actor", note.actorId);
    if (actor?.envId) g.setAttribute("data-env", actor.envId);
    if (actor?.name) g.setAttribute("data-domain", actor.name);

    const noteColor =
      note.role === "human" || note.role === "mount" || note.role === "interface"
        ? color
        : "#64748b";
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

    const text = el("text", {
      "x": box.x + box.width / 2, "y": box.y + box.height / 2 + 1, "text-anchor": "middle",
      "dominant-baseline": "middle", "fill": noteColor, "font-size": fontSize,
      "font-weight": isInterface ? "600" : "500",
    });
    if (note.role === "mount") text.setAttribute("font-style", "italic");
    if (isInterface) text.setAttribute("font-weight", "600");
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

export function drawActivations(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
): void {
  for (const act of scene.activations) {
    // lit（激活条）已嵌在 lifeline 内；这里只画 bar（await）
    if (act.kind === "lit") continue;
    const actor = actorMap.get(act.actorId);
    if (!actor || actor.id.startsWith("__env__:")) continue;
    // 收起态 ENV：bar 也画在 stub 时间线上

    const kind = act.kind === "await" ? "await-bar" : "activation";
    const id = act.id;

    const g = el("g");
    markElement(g, kind, id, {
      "data-actor": act.actorId,
      ...(actor.envId ? { "data-env": actor.envId } : {}),
      ...(actor.name ? { "data-domain": actor.name } : {}),
      ...(actor.kind === "env-stub" ? { "data-env-stub": "1" } : {}),
      ...(act.label ? { "data-await-type": act.label } : {}),
    });

    const rect = el("rect");
    setBox(rect, act.box);
    rect.setAttribute("fill", solidTint(actor.color));
    rect.setAttribute("stroke", actor.color);
    rect.setAttribute("stroke-width", "1");
    if (act.kind === "await") rect.setAttribute("rx", "2");
    g.appendChild(rect);
    svg.appendChild(g);
  }
}
