import type { FlowScene, SceneMeta } from "../types";
import type { RenderHandlers } from "./handlers";
import { el, UI_FONT_SIZE } from "./primitives";
import { EVENT_CHIP_H } from "../layout/reserveEventChipSpace";

function isStub(actor: { kind: string } | null | undefined) {
  return !!actor && actor.kind === "env-stub";
}

/**
 * Stage / Substage / Tab 交互 chrome。
 * 唯一读取 meta.active（开着的 stage）的绘制层。
 */
export function drawChrome(
  svg: SVGSVGElement,
  scene: FlowScene,
  meta: SceneMeta,
  handlers: RenderHandlers,
): void {
    for (const stage of scene.stages) {
      const g = el("g");
      g.setAttribute("data-kind", "stage");
      g.setAttribute("data-id", stage.id);
      g.setAttribute("data-element", "1");
      g.setAttribute("data-morph-base", `stage|${stage.id}`);
      const open = meta.active.has(stage.label);
      g.style.cursor = "pointer";

      const x = stage.box.x;
      const y = stage.box.y;
      const w = stage.box.width;
      const h = 28;
      const r = 6;

      const header = el("path");
      header.setAttribute(
        "d",
        `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z`,
      );
      header.setAttribute("fill", "#4f5156");
      header.setAttribute("stroke", "#c6cbd2");
      header.setAttribute("stroke-width", "1");
      g.appendChild(header);

      const label = el("text");
      label.setAttribute("x", String(x + w / 2));
      label.setAttribute("y", String(y + h / 2));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("dominant-baseline", "middle");
      label.setAttribute("fill", "#000");
      label.setAttribute("stroke", "#fff");
      label.setAttribute("stroke-width", "3");
      label.setAttribute("paint-order", "stroke");
      label.setAttribute("stroke-linejoin", "round");
      label.setAttribute("font-size", String(UI_FONT_SIZE));
      label.setAttribute("font-weight", "600");
      label.textContent = `${open ? "▾" : "▸"} ${stage.label}`;
      g.appendChild(label);

      g.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onStageToggle?.(stage.label, e);
      });
      svg.appendChild(g);
    }

    // Stage 下方 event 芯片：同 stage 最多展开一个（复用 tab 几何）
    {
      const th = EVENT_CHIP_H;
      const tr = 5;
      for (const stage of scene.stages) {
        // Stage 收起：event 芯片一并隐藏
        if (!meta.active.has(stage.label)) continue;
        const groups = (scene.tabGroups || []).filter(
          (tg) => tg.stage === stage.label,
        );
        if (!groups.length) continue;

        // 同名合并：保留首个的 anchorDomain
        type Chip = {
          label: string;
          seed: string;
          active: boolean;
          anchorDomain: string;
        };
        const chips: Chip[] = [];
        const seen = new Set<string>();
        for (const group of groups) {
          for (const tab of group.tabs) {
            if (seen.has(tab.label)) continue;
            seen.add(tab.label);
            const participants = groups.filter((g) =>
              g.tabs.some((t) => t.label === tab.label),
            );
            const active = participants.every((g) => {
              const cur = g.tabs.find((t) => t.id === g.activeId);
              return cur?.label === tab.label;
            });
            const seed =
              participants[0]?.tabs.find((t) => t.label === tab.label)?.id ||
              tab.id;
            const anchorDomain =
              tab.anchorDomain ||
              tab.domains?.find((d) => !meta.exportNames.has(d)) ||
              tab.domains?.[0] ||
              "";
            chips.push({ label: tab.label, seed, active, anchorDomain });
          }
        }
        if (!chips.length) continue;

        // 紧贴 Stage 标题下沿（该行已在 layout 里预留占位）
        const ty = stage.box.y + stage.box.height + 2;
        const row = el("g");
        row.setAttribute("data-kind", "event-row");
        row.setAttribute("data-stage", stage.label);

        type Placed = Chip & {
          cx: number;
          tw: number;
          onStub: boolean;
          spreadKey: string;
        };
        const placed: Placed[] = [];

        for (const chip of chips) {
          const actor =
            scene.actors.find(
              (a) =>
                a.id === chip.anchorDomain ||
                a.name === chip.anchorDomain,
            ) ||
            scene.actors.find(
              (a) =>
                !!chip.anchorDomain &&
                (a.envId === chip.anchorDomain ||
                  a.id === `__env__:${chip.anchorDomain}`),
            );

          // materialize 已把折叠锚改写到 stub；cx 直接用 actor 中心
          const cx = actor?.centerX ?? stage.box.x + stage.box.width / 2;
          const onStub = isStub(actor);
          const tw = Math.max(52, chip.label.length * 14 + 22);
          const spreadKey = onStub
            ? `stub:${actor?.envId || actor?.id || chip.anchorDomain}`
            : `dom:${chip.anchorDomain || chip.label}`;
          placed.push({
            ...chip,
            cx,
            tw,
            onStub,
            spreadKey,
          });
        }

        const byKey = new Map<string, Placed[]>();
        for (const p of placed) {
          const bag = byKey.get(p.spreadKey) || [];
          bag.push(p);
          byKey.set(p.spreadKey, bag);
        }
        const tabGap = 4;
        for (const bag of byKey.values()) {
          if (bag.length <= 1) continue;
          const totalW =
            bag.reduce((s, p) => s + p.tw, 0) + tabGap * (bag.length - 1);
          const base = bag.reduce((s, p) => s + p.cx, 0) / bag.length;
          let cursor = base - totalW / 2;
          for (const p of bag) {
            p.cx = cursor + p.tw / 2;
            cursor += p.tw + tabGap;
          }
        }

        for (const chip of placed) {
          const cursor = chip.cx - chip.tw / 2;

          const tabG = el("g");
          tabG.setAttribute("data-kind", "event-chip");
          tabG.setAttribute("data-id", chip.seed);
          tabG.setAttribute("data-event-label", chip.label);
          tabG.setAttribute("data-stage", stage.label);
          tabG.setAttribute("data-active", chip.active ? "1" : "0");
          tabG.setAttribute("data-element", "1");
          tabG.setAttribute("data-morph-base", `event-chip|${chip.seed}`);
          if (chip.anchorDomain) {
            tabG.setAttribute("data-anchor-domain", chip.anchorDomain);
          }
          if (chip.onStub) {
            tabG.setAttribute("data-anchor-collapsed", "1");
          }
          tabG.style.cursor = "pointer";

          const path = el("path");
          path.setAttribute(
            "d",
            `M ${cursor} ${ty} H ${cursor + chip.tw} V ${ty + th - tr} Q ${cursor + chip.tw} ${ty + th} ${cursor + chip.tw - tr} ${ty + th} H ${cursor + tr} Q ${cursor} ${ty + th} ${cursor} ${ty + th - tr} Z`,
          );
          path.setAttribute(
            "fill",
            chip.active ? "rgba(212,216,222,0.95)" : "rgba(63,63,70,0.92)",
          );
          path.setAttribute(
            "stroke",
            chip.active ? "rgba(24,24,27,0.5)" : "rgba(82,82,91,0.75)",
          );
          path.setAttribute("stroke-width", "1");
          tabG.appendChild(path);

          const text = el("text");
          text.setAttribute("x", String(chip.cx));
          text.setAttribute("y", String(ty + th / 2 + 1));
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("dominant-baseline", "middle");
          text.setAttribute("fill", chip.active ? "#09090b" : "#d4d4d8");
          text.setAttribute("font-size", String(UI_FONT_SIZE));
          text.setAttribute("font-weight", chip.active ? "700" : "600");
          text.textContent = chip.label;
          tabG.appendChild(text);

          tabG.addEventListener("click", (e) => {
            e.stopPropagation();
            handlers.onTabSelect?.(chip.seed, e);
          });
          row.appendChild(tabG);
        }
        svg.appendChild(row);
      }
    }

    for (const sub of scene.substages || []) {
      const g = el("g");
      g.setAttribute("data-kind", "substage");
      g.setAttribute("data-id", sub.id);
      g.setAttribute("data-element", "1");
      g.setAttribute("data-morph-base", `substage|${sub.id}`);
      const open = meta.activeSubstages?.has(sub.id) ?? true;
      g.style.cursor = "pointer";

      const x = sub.box.x;
      const y = sub.box.y;
      const w = sub.box.width;
      const h = sub.box.height || 24;
      const r = 5;

      const header = el("path");
      header.setAttribute(
        "d",
        `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z`,
      );
      header.setAttribute("fill", "rgba(176,182,190,0.36)");
      header.setAttribute("stroke", "rgba(198,203,210,0.5)");
      header.setAttribute("stroke-width", "1");
      g.appendChild(header);

      const label = el("text");
      label.setAttribute("x", String(x + w / 2));
      label.setAttribute("y", String(y + h / 2));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("dominant-baseline", "middle");
      label.setAttribute("fill", "#000");
      label.setAttribute("stroke", "#fff");
      label.setAttribute("stroke-width", "2.5");
      label.setAttribute("paint-order", "stroke");
      label.setAttribute("stroke-linejoin", "round");
      label.setAttribute("font-size", String(UI_FONT_SIZE));
      label.setAttribute("font-weight", "600");
      label.textContent = `${open ? "▾" : "▸"} ${sub.label}`;
      g.appendChild(label);

      g.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onSubStageToggle?.(sub.id, e);
      });
      svg.appendChild(g);
    }
}
