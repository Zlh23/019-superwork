import type {
  ActorNode,
  EnvNode,
  FlowScene,
  SceneMeta,
  TabGroupNode,
} from "../types";

/**
 * 把 L3 折叠投影落实到 FlowScene。
 * 只信 collapsedStubs；L4 只认 env.collapsed / actor.kind===env-stub。
 */

export function markEnvStubs(
  actors: ActorNode[],
  environments: EnvNode[],
  meta: SceneMeta,
): void {
  const stubByEnv = meta.collapsedStubs || {};
  const collapsed = new Set(Object.keys(stubByEnv));

  for (const env of environments) {
    env.collapsed = collapsed.has(env.name);
  }

  for (const actor of actors) {
    const envName =
      actor.envId ||
      meta.moduleToEnv[actor.id] ||
      meta.moduleToEnv[actor.name] ||
      "";
    const stubId = stubByEnv[envName];
    const isStub =
      collapsed.has(envName) ||
      collapsed.has(actor.name) ||
      (!!stubId && (actor.id === stubId || actor.name === envName));
    if (!isStub) continue;

    actor.kind = "env-stub";
    // 收起态 ENV：主题色永远白色（底轴 muted 白，点亮实心白）
    actor.color = "#ffffff";
    const env = environments.find(
      (e) =>
        e.name === envName ||
        e.name === actor.name ||
        e.name === actor.id,
    );
    if (env) {
      actor.centerX = env.box.x + env.box.width / 2;
      actor.envId = env.name;
      actor.name = env.name;
      env.collapsed = true;
    }
  }

  // 折叠后 env 盒若被 stub 小头「冒充」，用时间线跨度撑开，避免线高为 0
  for (const env of environments) {
    if (!env.collapsed) continue;
    const stubs = actors.filter(
      (a) => a.kind === "env-stub" && (a.envId === env.name || a.name === env.name),
    );
    if (!stubs.length) continue;
    const y1 = Math.min(...stubs.map((a) => a.lineY1));
    const y2 = Math.max(...stubs.map((a) => a.lineY2));
    const padTop = 36;
    const padBot = 36;
    const top = Math.min(env.box.y, y1 - padTop);
    const bot = Math.max(env.box.y + env.box.height, y2 + padBot);
    const minH = padTop + padBot + 48;
    env.box = {
      ...env.box,
      y: top,
      height: Math.max(minH, bot - top),
    };
    const cx = env.box.x + env.box.width / 2;
    for (const s of stubs) s.centerX = cx;
  }
}

export function materializeCollapse(
  scene: FlowScene,
  meta: SceneMeta,
): FlowScene {
  markEnvStubs(scene.actors, scene.environments, meta);

  const actorById = indexActors(scene.actors);
  const liveIds = new Set(scene.actors.map((a) => a.id));
  const stubByEnv = meta.collapsedStubs || {};

  pinHopPortsToEnvBorders(scene, meta);

  scene.frames = scene.frames.filter((f) => {
    if (!f.domainId) return true;
    if (!liveIds.has(f.domainId)) return false;
    const a = actorById.get(f.domainId);
    return !a || a.kind !== "env-stub";
  });

  scene.notes = scene.notes.filter((n) => {
    if (!n.actorId) return true;
    if (!liveIds.has(n.actorId)) return false;
    const a = actorById.get(n.actorId);
    return !a || a.kind !== "env-stub";
  });

  scene.activations = scene.activations.filter((act) => {
    const a = actorById.get(act.actorId);
    return !!a && a.kind !== "env-stub";
  });

  scene.tabGroups = projectTabAnchors(scene.tabGroups, meta, scene.actors, stubByEnv);

  return scene;
}

/**
 * 跨 ENV hop 两端钉在 Environment 外边框。
 * 必须在最终 {@link refitEnvironmentBoxes} 之后再跑一次，否则框心/边变了而埠还停在旧坐标。
 */
export function pinHopPortsToEnvBorders(
  scene: FlowScene,
  meta: SceneMeta,
): void {
  const actorById = indexActors(scene.actors);

  for (const msg of scene.messages) {
    if (msg.kind !== "hop") continue;
    const from = actorById.get(msg.fromId);
    const to = actorById.get(msg.toId);
    const fromStub = from?.kind === "env-stub";
    const toStub = to?.kind === "env-stub";

    const fromEnv = envOf(from, meta, scene.environments);
    const toEnv = envOf(to, meta, scene.environments);
    if (!fromEnv || !toEnv) continue;

    const fromStubX = fromEnv.box.x + fromEnv.box.width / 2;
    const toStubX = toEnv.box.x + toEnv.box.width / 2;
    const peerForFrom = toStub ? toStubX : to ? to.centerX : msg.x2;
    const peerForTo = fromStub ? fromStubX : from ? from.centerX : msg.x1;

    if (fromStub) msg.x1 = fromStubX;
    else msg.x1 = envBorderX(fromEnv, peerForFrom);
    if (toStub) msg.x2 = toStubX;
    else msg.x2 = envBorderX(toEnv, peerForTo);

    // 相邻 ENV 贴边时两端重合 → 线宽为 0，看起来像「port 连线没画」
    if (Math.abs(msg.x2 - msg.x1) < 12) {
      const mid = (msg.x1 + msg.x2) / 2;
      msg.x1 = mid - 6;
      msg.x2 = mid + 6;
    }
  }
}

function indexActors(actors: ActorNode[]): Map<string, ActorNode> {
  const map = new Map<string, ActorNode>();
  for (const a of actors) {
    map.set(a.id, a);
    if (a.name && !map.has(a.name)) map.set(a.name, a);
    if (a.kind === "env-stub" && a.envId && !map.has(a.envId)) {
      map.set(a.envId, a);
    }
  }
  return map;
}

function envOf(
  actor: ActorNode | undefined,
  meta: SceneMeta,
  environments: EnvNode[],
): EnvNode | undefined {
  if (!actor) return undefined;
  const name =
    actor.envId ||
    meta.moduleToEnv[actor.id] ||
    meta.moduleToEnv[actor.name] ||
    actor.name;
  return environments.find((e) => e.name === name || e.id === name);
}

function envBorderX(env: EnvNode, peerX: number): number {
  const mid = env.box.x + env.box.width / 2;
  return peerX >= mid ? env.box.x + env.box.width : env.box.x;
}

function projectTabAnchors(
  groups: TabGroupNode[],
  meta: SceneMeta,
  actors: ActorNode[],
  stubByEnv: Record<string, string>,
): TabGroupNode[] {
  const stubActor = (envName: string) =>
    actors.find(
      (a) =>
        a.kind === "env-stub" &&
        (a.envId === envName ||
          a.name === envName ||
          a.id === stubByEnv[envName]),
    );

  return groups.map((g) => ({
    ...g,
    tabs: g.tabs.map((tab) => {
      const dom = tab.anchorDomain || "";
      if (!dom) return tab;
      const env = meta.moduleToEnv[dom] || (stubByEnv[dom] ? dom : "");
      if (!env || !stubByEnv[env]) return tab;
      const stub = stubActor(env);
      return {
        ...tab,
        anchorDomain: stub?.id || stubByEnv[env] || env,
      };
    }),
  }));
}
