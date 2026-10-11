import type {
  ActorNode,
  EnvNode,
  FlowScene,
  SceneMeta,
} from "../types.ts";

/**
 * 把 L3 折叠投影落实到 FlowScene。
 * 只信 collapsedStubs；L4 只认 env.collapsed / actor.kind===env-stub。
 */

export function markEnvStubs(
  actors: ActorNode[],
  environments: EnvNode[],
  meta: SceneMeta,
): void {
  for (const env of environments) env.collapsed = false;
  for (const actor of actors) {
    if (!meta.collapsedActors.has(actor.id)) continue;
    actor.kind = "env-stub";
    actor.color = "#ffffff";
    const env = environments.find(item => item.name === actor.envId);
    if (!env) continue;
    actor.centerX = env.box.x + env.box.width / 2;
    actor.name = env.name;
    env.collapsed = true;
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

  pinHopPortsToEnvBorders(scene);
  const visible = new Set(scene.actors.filter(actor => actor.kind !== "env-stub").map(actor => actor.id));
  scene.frames = scene.frames.filter(frame => !frame.domainId || visible.has(frame.domainId));
  scene.notes = scene.notes.filter(note => !note.actorId || visible.has(note.actorId));
  scene.activations = scene.activations.filter(activation => visible.has(activation.actorId));

  return scene;
}

/**
 * 跨 ENV hop 两端钉在 Environment 外边框。
 * 必须在最终 {@link refitEnvironmentBoxes} 之后再跑一次，否则框心/边变了而埠还停在旧坐标。
 */
export function pinHopPortsToEnvBorders(
  scene: FlowScene,
): void {
  const actorById = indexActors(scene.actors);
  const environments = new Map(scene.environments.map(env => [env.name, env]));

  for (const msg of scene.messages) {
    if (msg.kind !== "hop") continue;
    const from = actorById.get(msg.fromId);
    const to = actorById.get(msg.toId);
    const fromStub = from?.kind === "env-stub";
    const toStub = to?.kind === "env-stub";

    const fromEnv = from && environments.get(from.envId);
    const toEnv = to && environments.get(to.envId);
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

function envBorderX(env: EnvNode, peerX: number): number {
  const mid = env.box.x + env.box.width / 2;
  return peerX >= mid ? env.box.x + env.box.width : env.box.x;
}
