import {
  colorForMessage,
  messageRole,
} from "../../../messageSemantics";
import type { ActorCenter, ActorNode, FlowScene } from "../../types";
import {
  LABEL_BG,
  PORT_W,
  UI_FONT_SIZE,
  el,
  eventSelfRing,
  isBlankArrowLabel,
  port,
  splitHopLabel,
  formatHopLine,
  stub,
  stubCaption,
} from "../primitives";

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
      // morph 身份来自 L3 messageMorphKeys，UI 不得按长相重算
      g.setAttribute("data-element", "1");
      g.setAttribute(
        "data-morph-base",
        msg.morphId || msg.id || `message|${msg.id}`,
      );
      {
        const pid = String(msg.morphId || "").split("\x1f");
        if (pid[0] === "m" && pid.length >= 3) {
          g.setAttribute("data-path-id", `${pid[1]}\x1f${pid[2]}`);
        }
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
          ? "#e8eaed"
          : colorForMessage(msg.label, fromCenter, toCenter) || "#e8eaed";
      if (role === "annotate") color = "#9aa4b2";

      const fromStub = isStub(from);
      const toStub = isStub(to);
      // 同 env 内部消息：折叠时随内部件压进中线
      const sharedEnv =
        from?.envId && to?.envId && from.envId === to.envId ? from.envId : "";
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
      if (msg.kind === "hop") {
        const hw = PORT_W / 2;
        const fromLeft = fromStub
          ? hopX1 <= hopX2
          : !from || from.centerX <= hopX1;
        const toRight = toStub
          ? hopX2 >= hopX1
          : !to || to.centerX >= hopX2;
        fromInner = fromLeft ? hopX1 - hw : hopX1 + hw;
        toInner = toRight ? hopX2 + hw : hopX2 - hw;
        const tip = 5;
        x1 = fromLeft ? hopX1 + hw + tip : hopX1 - hw - tip;
        x2 = toRight ? hopX2 - hw - tip : hopX2 + hw + tip;
      }

      // 先埠后线：两端都必须有 port
      if (msg.kind === "hop") {
        g.appendChild(port(hopX1, msg.y));
        g.appendChild(port(hopX2, msg.y));
      }

      const line = el("line");
      line.setAttribute("x1", String(x1));
      line.setAttribute("y1", String(msg.y));
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(msg.y));
      line.setAttribute("stroke", color);
      if (msg.kind === "hop") {
        line.setAttribute("stroke-width", "2");
        line.setAttribute("stroke-dasharray", "18 14");
        line.setAttribute("marker-end", "url(#arrow-hop)");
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
        // 展开侧 Domain→埠；若中间还隔着同图其他 Domain，不画长 stub（避免像“穿回 Client”）
        const actorBetween = (a: number, b: number) => {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          return scene.actors.some((act) => {
            if (from && act.id === from.id) return false;
            if (to && act.id === to.id) return false;
            return act.centerX > lo + 4 && act.centerX < hi - 4;
          });
        };
        const hopSplitEarly =
          msg.label && !isBlankArrowLabel(msg.label)
            ? splitHopLabel(msg.label)
            : null;
        if (
          from &&
          !fromStub &&
          Math.abs(from.centerX - hopX1) > 2 &&
          !actorBetween(from.centerX, hopX1)
        ) {
          g.appendChild(stub(from.centerX, msg.y, fromInner, msg.y));
          // 出站：Domain→port 标 send（不是 event）
          stubCaption(
            g,
            (from.centerX + fromInner) / 2,
            msg.y - 10,
            "send",
            from.color || color,
          );
        }
        if (
          to &&
          !toStub &&
          Math.abs(to.centerX - hopX2) > 2 &&
          !actorBetween(to.centerX, hopX2)
        ) {
          g.appendChild(stub(toInner, msg.y, to.centerX, msg.y));
          // 入站：port→对端 Domain 才标 event Xxx
          if (hopSplitEarly?.event) {
            stubCaption(
              g,
              (toInner + to.centerX) / 2,
              msg.y - 10,
              "event " + hopSplitEarly.event,
              to.color || color,
            );
          }
        }
      }

      if (msg.label && !isBlankArrowLabel(msg.label)) {
        let shown = msg.label;
        if (role === "annotate") {
          shown = shown.replace(/^＃\s*/, "# ").replace(/^#\s*/, "# ");
        }
        const midX =
          msg.kind === "hop" ? (hopX1 + hopX2) / 2 : (msg.x1 + msg.x2) / 2;
        const fontSize = UI_FONT_SIZE;
        const hopSplit =
          msg.kind === "hop" ? splitHopLabel(shown) : null;

        if (hopSplit) {
          // 单行：Http: «Snapshot»；Port 正体、载荷斜体（见 diagram-contract）
          const { portPart, payloadPart, line } = formatHopLine(hopSplit);
          const approxW = Math.max(28, line.length * (fontSize * 0.58));
          const approxH = fontSize + 4;
          const bg = el("rect");
          bg.setAttribute("data-kind", "message-label-bg");
          bg.setAttribute("x", String(midX - approxW / 2 - 5));
          bg.setAttribute("y", String(msg.y - 5 - approxH + 2));
          bg.setAttribute("width", String(approxW + 10));
          bg.setAttribute("height", String(approxH + 2));
          bg.setAttribute("rx", "3");
          bg.setAttribute("fill", LABEL_BG);
          bg.style.pointerEvents = "none";
          g.appendChild(bg);

          const label = el("text");
          label.setAttribute("data-kind", "hop-label");
          label.setAttribute("x", String(midX));
          label.setAttribute("y", String(msg.y - 5));
          label.setAttribute("text-anchor", "middle");
          label.setAttribute("fill", color);
          label.setAttribute("font-size", String(fontSize));
          label.style.whiteSpace = "nowrap";

          const portSpan = el("tspan");
          portSpan.setAttribute("data-kind", "hop-port");
          portSpan.setAttribute("font-style", "normal");
          portSpan.setAttribute("fill", "#a1a1aa");
          portSpan.textContent = portPart;
          label.appendChild(portSpan);

          if (payloadPart) {
            const payloadSpan = el("tspan");
            payloadSpan.setAttribute("data-kind", "hop-payload");
            payloadSpan.setAttribute("font-style", "italic");
            payloadSpan.setAttribute("fill", color);
            payloadSpan.textContent = payloadPart;
            const typeMatch = payloadPart.match(
              /^\{\{\s*([A-Za-z_][\w]*)\s*\}\}$|^«\s*([A-Za-z_][\w]*)\s*»$/,
            );
            if (typeMatch) {
              const typeName = typeMatch[1] || typeMatch[2];
              payloadSpan.textContent = typeName; // 源码标记不进画面
              payloadSpan.setAttribute("class", "type-ref");
              payloadSpan.setAttribute("data-type", typeName);
              payloadSpan.classList?.add?.("type-ref");
            }
            label.appendChild(payloadSpan);
          }
          g.appendChild(label);
        } else {
          const approxW = Math.max(24, shown.length * (fontSize * 0.62));
          const approxH = fontSize + 4;
          const bg = el("rect");
          bg.setAttribute("data-kind", "message-label-bg");
          bg.setAttribute("x", String(midX - approxW / 2 - 5));
          bg.setAttribute("y", String(msg.y - 5 - approxH + 2));
          bg.setAttribute("width", String(approxW + 10));
          bg.setAttribute("height", String(approxH + 2));
          bg.setAttribute("rx", "3");
          bg.setAttribute("fill", LABEL_BG);
          bg.style.pointerEvents = "none";
          g.appendChild(bg);

          const label = el("text");
          label.setAttribute("x", String(midX));
          label.setAttribute("y", String(msg.y - 5));
          label.setAttribute("text-anchor", "middle");
          label.setAttribute("fill", color);
          label.setAttribute("font-size", String(fontSize));
          if (msg.kind === "hop" || role === "annotate") {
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
