import type {
  ActorNode,
  ActivationNode,
  EnvNode,
  FrameNode,
  MessageNode,
  NoteNode,
  SceneMeta,
  StageNode,
  TabGroupNode,
} from "../../types.ts";

export function extractTabGroups(
  notes: NoteNode[],
  meta: SceneMeta,
  actors: ActorNode[],
  messages: MessageNode[],
  activations: ActivationNode[],
  frames: FrameNode[],
  stages: StageNode[],
  environments: EnvNode[],
): TabGroupNode[] {
  const out: TabGroupNode[] = [];
  const titleH = 22;
  const padX = 14;
  const padBottom = 12;
  const defs = (meta.tabGroups || []).filter(group => group.displayFrame !== false);
  if (!defs.length) return out;

  const stageByLabel = new Map(stages.map((s) => [s.label || s.id, s]));

  for (let gi = 0; gi < defs.length; gi++) {
    const def = defs[gi];
    const groupId = def.id;
    const tabs = def.tabs || [];
    if (!tabs.length) continue;
    const activeId =
      [...(meta.activeTabs || [])].find((id) =>
        tabs.some((t) => t.id === id),
      ) || tabs[0].id;
    const activeTab =
      tabs.find((t) => t.id === activeId) || tabs[0];
    const domains = new Set(
      activeTab.domains?.length ? activeTab.domains : def.domains || [],
    );
    const envNames = new Set(
      activeTab.envs?.length
        ? activeTab.envs
        : [...domains]
            .map((d) => meta.moduleToEnv[d])
            .filter(Boolean) as string[],
    );

    const domainActors = actors.filter(
      (a) => domains.has(a.id) || domains.has(a.name),
    );
    // 折叠 stub：显示名/envId 即 Environment，也算进占位
    for (const a of actors) {
      if (
        envNames.has(a.envId) ||
        envNames.has(a.name) ||
        envNames.has(a.id)
      ) {
        if (!domainActors.some((d) => d.id === a.id)) domainActors.push(a);
      }
    }

    const liveDomainActors = domainActors.filter(
      (a) => a.kind !== "env-stub",
    );
    // 该分支涉及的 Domain 全被折叠掉：不画内容虚线框；页签仍锚在 Domain/Stage 一带
    // 仅含 port/export：互斥/并行仍生效，但不画大虚线框
    // ——否则框会从 push 拉到 handle，中间 Session 空档像「大洞」
    const onlyExports =
      domains.size > 0 &&
      [...domains].every((d) => meta.exportNames.has(d));
    const skipContent = liveDomainActors.length === 0 || onlyExports;

    let minX = Infinity;
    let maxX = -Infinity;
    for (const a of (skipContent ? domainActors : liveDomainActors)) {
      const hx = a.header?.x ?? a.centerX - 40;
      const hw = a.header?.width ?? 80;
      minX = Math.min(minX, hx);
      maxX = Math.max(maxX, hx + hw);
    }
    let envMin = Infinity;
    let envMax = -Infinity;
    for (const env of environments) {
      if (!envNames.has(env.name) && !envNames.has(env.id)) continue;
      envMin = Math.min(envMin, env.box.x);
      envMax = Math.max(envMax, env.box.x + env.box.width);
    }
    if (Number.isFinite(envMin) && Number.isFinite(envMax)) {
      if (!Number.isFinite(minX)) {
        minX = envMin;
        maxX = envMax;
      } else {
        minX = Math.max(minX, envMin);
        maxX = Math.min(maxX, envMax);
      }
    }

    const stage = stageByLabel.get(def.stage || "");
    const stageY0 = stage ? stage.box.y + stage.box.height : 0;
    let stageY1 = Infinity;
    if (stage) {
      const idx = stages.findIndex((s) => s.id === stage.id);
      if (idx >= 0 && idx + 1 < stages.length) {
        stageY1 = stages[idx + 1].box.y - 4;
      }
    }

    const touches = (id: string | null | undefined) =>
      !!id &&
      (domains.has(id) ||
        liveDomainActors.some((a) => a.id === id) ||
        (!skipContent && domainActors.some((a) => a.id === id)));

    let contentMinY = Infinity;
    let contentMaxY = -Infinity;
    const clampX = (lo: number, hi: number) => {
      if (Number.isFinite(envMin)) lo = Math.max(lo, envMin);
      if (Number.isFinite(envMax)) hi = Math.min(hi, envMax);
      if (hi < lo) return;
      minX = Math.min(minX, lo);
      maxX = Math.max(maxX, hi);
    };

    if (!skipContent) {
      for (const msg of messages) {
        if (msg.kind === "hop") continue;
        if (msg.y < stageY0 - 2 || msg.y > stageY1) continue;
        const fromOk = touches(msg.fromId);
        const toOk = touches(msg.toId);
        if (!fromOk && !toOk) continue;
        contentMinY = Math.min(contentMinY, msg.y);
        contentMaxY = Math.max(contentMaxY, msg.y + 10);
        const xs: number[] = [];
        if (fromOk) xs.push(msg.x1);
        if (toOk) xs.push(msg.x2);
        if (xs.length) clampX(Math.min(...xs) - 6, Math.max(...xs) + 6);
      }
      for (const n of notes) {
        if (
          n.role === "tabs-group" ||
          n.role === "async-open" ||
          n.role === "async-close"
        ) {
          continue;
        }
        if (n.box.y < stageY0 - 2 || n.box.y > stageY1) continue;
        if (!touches(n.actorId)) continue;
        contentMinY = Math.min(contentMinY, n.box.y);
        contentMaxY = Math.max(contentMaxY, n.box.y + n.box.height + 6);
        clampX(n.box.x, n.box.x + n.box.width);
      }
      for (const act of activations) {
        if (act.box.y + act.box.height < stageY0 || act.box.y > stageY1) continue;
        if (!touches(act.actorId)) continue;
        contentMinY = Math.min(contentMinY, act.box.y);
        contentMaxY = Math.max(contentMaxY, act.box.y + act.box.height + 6);
        clampX(act.box.x, act.box.x + act.box.width);
      }
      for (const fr of frames) {
        if (fr.box.y + fr.box.height < stageY0 || fr.box.y > stageY1) continue;
        if (fr.domainId && !touches(fr.domainId)) continue;
        contentMinY = Math.min(contentMinY, fr.box.y);
        contentMaxY = Math.max(contentMaxY, fr.box.y + fr.box.height + 6);
        clampX(fr.box.x, fr.box.x + fr.box.width);
      }
    }

    if (skipContent) {
      out.push({
        id: groupId,
        stage: def.stage || "",
        box: { x: 0, y: 0, width: 0, height: 0 },
        tabs,
        activeId,
        domains: [...domains],
      });
      continue;
    }

    if (!Number.isFinite(minX)) {
      minX = stage?.box.x ?? 40;
      maxX = minX + 120;
    }
    const y0 = Number.isFinite(contentMinY)
      ? Math.max(stageY0, contentMinY - 8)
      : stageY0 + 8;
    let y1 = Number.isFinite(contentMaxY)
      ? contentMaxY + padBottom
      : y0 + titleH + 24;
    if (Number.isFinite(stageY1)) y1 = Math.min(y1, stageY1);

    // 同 stage 多组：按出现顺序纵向错开一点，避免完全重叠
    const sameStageBefore = defs
      .slice(0, gi)
      .filter((g) => (g.stage || "") === (def.stage || "")).length;
    const yShift = sameStageBefore * 4;

    out.push({
      id: groupId,
      stage: def.stage || "",
      box: {
        x: minX - padX,
        y: y0 + yShift,
        width: Math.max(80, maxX - minX + padX * 2),
        height: Math.max(titleH + 8, y1 - y0),
      },
      tabs,
      activeId,
      domains: [...domains],
    });
  }
  return out.sort((a, b) => a.box.y - b.box.y);
}
