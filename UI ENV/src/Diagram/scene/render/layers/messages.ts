import {
  colorForMessage,
  messageRole,
} from "../../../messageSemantics";
import { litPathKeyFromMorph } from "../../../litPathKey.ts";
import type { ActorCenter, ActorNode, FlowScene } from "../../types";
import {
  HOP_PAYLOAD,
  HOP_STROKE,
  UI_FONT_SIZE,
  el,
  eventSelfRing,
  isBlankArrowLabel,
  splitHopLabel,
  stub,
} from "../primitives";
import { labelPlacementForMessage } from "./messageLabelPlace";

export { labelPlacementForMessage } from "./messageLabelPlace";

function isStub(actor: { kind: string } | null | undefined) {
  return !!actor && actor.kind === "env-stub";
}

export function drawMessages(
  svg: SVGSVGElement,
  scene: FlowScene,
  actorMap: Map<string, ActorNode>,
): void {
    for (const msg of scene.messages) {
      const g = el("g");
      g.setAttribute("data-kind", "message");
      g.setAttribute("data-id", msg.id);
      g.setAttribute("data-message-kind", msg.kind);
      g.setAttribute("data-from", msg.fromId || "");
      g.setAttribute("data-to", msg.toId || "");
      if (msg.targetInterfaceNoteId) g.setAttribute("data-target-interface", msg.targetInterfaceNoteId);
      // morph 身份来自 L3 messageMorphKeys，UI 不得按长相重算
      g.setAttribute("data-element", "1");
      g.setAttribute(
        "data-morph-base",
        msg.morphId || msg.id || `message|${msg.id}`,
      );
      {
        const pathId = litPathKeyFromMorph(msg.morphId || "");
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

      const role = messageRole(msg.label);
      let color =
        msg.kind === "hop"
          ? HOP_STROKE
          : colorForMessage(msg.label, fromCenter, toCenter) || "#e8eaed";
      if (role === "annotate") color = "#9aa4b2";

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
      const eventSelf =
        msg.selfLoop ||
        (from &&
          to &&
          from.id === to.id &&
          /^(event\s+|coroutine\s*$|thread\s*$)/i.test(msg.label || ""));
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
          const text = el("text");
          text.setAttribute("x", String(cx + 22));
          text.setAttribute("y", String(cy + 1));
          text.setAttribute("text-anchor", "start");
          text.setAttribute("dominant-baseline", "middle");
          text.setAttribute("fill", from.color || color);
          text.setAttribute("font-size", String(UI_FONT_SIZE));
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

      const line = el("line");
      line.setAttribute("x1", String(x1));
      line.setAttribute("y1", String(msg.y));
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(msg.y));
      line.setAttribute("stroke", color);
      if (msg.kind === "hop") {
        line.setAttribute("stroke-width", "3");
        line.setAttribute("stroke-linecap", "round");
        // 折叠目标 / 画不出 Domain stub 时，箭头仍落在结果侧 port
        if (!hopArrowOnDomain) {
          line.setAttribute("marker-end", "url(#arrow-hop)");
        }
      } else if (msg.dashed || role === "annotate" || role === "return") {
        line.setAttribute("stroke-width", "1.5");
        line.setAttribute("stroke-dasharray", "4 3");
        line.setAttribute("marker-end", "url(#arrow-return)");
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
          g.appendChild(stub(toInner, msg.y, endX, msg.y, { arrow: true }));
        } else if (hopArrowOnDomain) {
          // 本该指 Domain 但 stub 画不出：退回中段末端箭头
          line.setAttribute("marker-end", "url(#arrow-hop)");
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
        const openX1 =
          msg.kind === "hop"
            ? hopX1
            : msg.x1;
        const openX2 =
          msg.kind === "hop"
            ? msg.interfaceEndX != null
              ? msg.interfaceEndX
              : hopX2
            : msg.x2;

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
          const place = labelPlacementForMessage(
            scene,
            msg,
            openX1,
            openX2,
            fontSize,
            Math.max(payloadText.length, portText.length),
          );

          if (payloadText) {
            const above = el("text");
            above.setAttribute("data-kind", "hop-payload");
            above.setAttribute("x", String(place.midX));
            above.setAttribute("y", String(place.aboveY));
            above.setAttribute("text-anchor", "middle");
            above.setAttribute("dominant-baseline", "auto");
            above.setAttribute("fill", HOP_PAYLOAD);
            above.setAttribute("font-size", String(fontSize));
            above.setAttribute("font-style", "italic");
            above.setAttribute("font-weight", "600");
            above.textContent = payloadText;
            if (typeMatch) {
              above.setAttribute("class", "type-ref");
              above.setAttribute("data-type", payloadText);
              above.classList?.add?.("type-ref");
            }
            g.appendChild(above);
          }

          if (portText) {
            const below = el("text");
            below.setAttribute("data-kind", "hop-port");
            below.setAttribute("x", String(place.midX));
            below.setAttribute("y", String(place.belowY));
            below.setAttribute("text-anchor", "middle");
            below.setAttribute("dominant-baseline", "hanging");
            below.setAttribute("fill", "#a1a1aa");
            below.setAttribute("font-size", String(fontSize));
            below.setAttribute("font-style", "normal");
            below.textContent = portText;
            g.appendChild(below);
          }
        } else {
          const place = labelPlacementForMessage(
            scene,
            msg,
            openX1,
            openX2,
            fontSize,
            shown.length,
          );
          const label = el("text");
          label.setAttribute("data-kind", "message-label");
          label.setAttribute("x", String(place.midX));
          label.setAttribute("y", String(place.aboveY));
          label.setAttribute("text-anchor", "middle");
          label.setAttribute("dominant-baseline", "auto");
          label.setAttribute("fill", color);
          label.setAttribute("font-size", String(fontSize));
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
