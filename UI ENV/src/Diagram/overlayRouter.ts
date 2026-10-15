export type OverlayPoint = { x: number; y: number };
export type OverlayRect = { x: number; y: number; width: number; height: number };

type Cubic = [OverlayPoint, OverlayPoint, OverlayPoint, OverlayPoint];
export type OverlayRoutePlan = { path: string; candidateId: number; score: number };

const pointAt = (curve: Cubic, t: number): OverlayPoint => {
  const u = 1 - t;
  const [p0, p1, p2, p3] = curve;
  return {
    x: u ** 3 * p0.x + 3 * u ** 2 * t * p1.x + 3 * u * t ** 2 * p2.x + t ** 3 * p3.x,
    y: u ** 3 * p0.y + 3 * u ** 2 * t * p1.y + 3 * u * t ** 2 * p2.y + t ** 3 * p3.y,
  };
};

const inside = (p: OverlayPoint, r: OverlayRect, pad = 7) =>
  p.x > r.x - pad && p.x < r.x + r.width + pad &&
  p.y > r.y - pad && p.y < r.y + r.height + pad;

function candidateScore(
  curves: Cubic[],
  obstacles: OverlayRect[],
  bounds?: OverlayRect,
): number {
  let collisions = 0;
  let length = 0;
  let previous = curves[0][0];
  for (const curve of curves) {
    for (let i = 1; i <= 48; i += 1) {
      const point = pointAt(curve, i / 48);
      if (obstacles.some((box) => inside(point, box))) collisions += 1;
      if (bounds && !inside(point, bounds, 0)) collisions += 100;
      length += Math.hypot(point.x - previous.x, point.y - previous.y);
      previous = point;
    }
  }
  return collisions * 100000 + length;
}

function asPath(curves: Cubic[]): string {
  const first = curves[0][0];
  return `M ${first.x} ${first.y} ` + curves
    .map(([, c1, c2, end]) => `C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`)
    .join(" ");
}

/**
 * Parse a cubic bezier SVG path string into sampled points.
 * Handles M and C commands; each C is six numbers (x1,y1,x2,y2,x,y).
 */
export function samplePath(path: string, segments: number = 48): OverlayPoint[] {
  const points: OverlayPoint[] = [];
  const parts = path.split(/(?=[MC])/);
  let prev = null;

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const cmd = trimmed[0];
    const nums = trimmed.match(/-?\d+\.?\d*/g);
    if (!nums) continue;
    const values = nums.map(Number);

    if (cmd === 'M') {
      prev = { x: values[0], y: values[1] };
      points.push(prev);
    } else if (cmd === 'C' && prev && values.length >= 6) {
      const p0 = prev;
      const p1 = { x: values[0], y: values[1] };
      const p2 = { x: values[2], y: values[3] };
      const p3 = { x: values[4], y: values[5] };
      for (let i = 1; i <= segments; i++) {
        const t = i / segments;
        const u = 1 - t;
        const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
        const y = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
        points.push({ x, y });
      }
      prev = p3;
    }
  }

  return points;
}

/**
 * Convert a routed path into sampled segment obstacles.
 * Each segment becomes a small rect with stroke padding so subsequent
 * routes avoid the actual curve, not just a huge bounding box.
 */
export function pathToSegmentObstacles(path: string, strokePadding: number = 8): OverlayRect[] {
  const samples = samplePath(path, 32);
  const obstacles: OverlayRect[] = [];

  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.1) continue;

    // Segment normal
    const nx = -dy / len;
    const ny = dx / len;

    // Build small rect around segment with padding
    const ax = (a.x + b.x) / 2;
    const ay = (a.y + b.y) / 2;
    const halfLen = len / 2;
    const halfPad = strokePadding;

    const x = ax - halfLen * (dx / len) - halfPad * Math.abs(nx);
    const y = ay - halfLen * (dy / len) - halfPad * Math.abs(ny);
    const w = halfLen * 2 * (dx / len) + 2 * halfPad * Math.abs(nx);
    const h = halfLen * 2 * (dy / len) + 2 * halfPad * Math.abs(ny);

    obstacles.push({
      x: Math.min(ax - halfPad, x),
      y: Math.min(ay - halfPad, y),
      width: Math.max(2 * halfPad, Math.abs(w)),
      height: Math.max(2 * halfPad, Math.abs(h)),
    });
  }

  return obstacles;
}

/**
 * 只输出三次贝塞尔。候选包含直接 S 曲线和上下/左右绕行的双曲线，
 * 通过最终布局障碍采样选路；端点所在障碍自动排除。
 */
export function routeOverlayCurve(
  from: OverlayPoint,
  to: OverlayPoint,
  obstacles: OverlayRect[],
  opts: {
    prefer?: "horizontal" | "vertical";
    clearance?: number;
    /** 起点切线的硬方向；right 禁止曲线从起点向左回折。 */
    fromDirection?: "right" | "left";
    /** 路由硬边界；候选不得越出 overlay 可视区域。 */
    bounds?: OverlayRect;
    /** 跨栏说明线只在起终点之间选曲线，禁止使用整图外围走廊。 */
    localOnly?: boolean;
    /** 同组局部曲线的分道序号。 */
    lane?: number;
    /** 起点边界的单位外法向。 */
    fromNormal?: OverlayPoint;
    /** 终点边界的单位外法向；曲线从此外侧沿反法向进入终点。 */
    toNormal?: OverlayPoint;
    /** 走廊相对起终点包围盒允许向外延伸的最大距离。 */
    maxDetour?: number;
    /** 上一帧采用的候选身份，用滞回避免近似同分候选来回跳变。 */
    preferredCandidateId?: number;
    /** 原候选允许比本帧最优候选多出的长度分；碰撞等级变化不受此阈值保护。 */
    routeHysteresis?: number;
  } = {},
): string {
  return routeOverlayCurvePlan(from, to, obstacles, opts).path;
}

export function routeOverlayCurvePlan(
  from: OverlayPoint,
  to: OverlayPoint,
  obstacles: OverlayRect[],
  opts: Parameters<typeof routeOverlayCurve>[3] = {},
): OverlayRoutePlan {
  const clearance = opts.clearance ?? 18;
  const usable = obstacles.filter((box) => !inside(from, box, 1) && !inside(to, box, 1));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const bow = Math.max(14, Math.min(64, Math.abs(dx) * 0.12));
  const normal = Math.max(10, Math.min(28, Math.abs(dx) * 0.16));
  const boundedY = (y: number) => opts.bounds
    ? Math.max(opts.bounds.y + 6, Math.min(opts.bounds.y + opts.bounds.height - 6, y))
    : y;
  const horizontalWithBow = (direction: number, scale = 1): Cubic => [
    from,
    {
      x: opts.fromDirection === "right"
        ? from.x + normal
        : opts.fromDirection === "left"
          ? from.x - normal
          : from.x + dx * 0.38,
      // 有显式边缘方向时，第一切线严格沿水平外法线。
      y: from.y,
    },
    {
      x: to.x - dx * 0.38,
      y: boundedY(to.y + bow * direction * scale),
    },
    to,
  ];
  const horizontal = horizontalWithBow(dy >= 0 ? 1 : -1);
  const vertical: Cubic = [
    from,
    { x: from.x, y: from.y + dy * 0.38 },
    { x: to.x, y: to.y - dy * 0.38 },
    to,
  ];
  const laneDirection = ((opts.lane || 0) % 2 === 0 ? -1 : 1);
  const laneScale = 0.7 + Math.floor((opts.lane || 0) / 2) * 0.35;
  const candidates: Cubic[][] = opts.prefer === "vertical"
    ? [[vertical]]
    : [
        [horizontalWithBow(laneDirection, laneScale)],
        [horizontalWithBow(-laneDirection, laneScale)],
        [horizontalWithBow(-1, 1.35)],
        [horizontalWithBow(1, 1.35)],
        [horizontal],
      ];

  const endpointMinX = Math.min(from.x, to.x);
  const endpointMaxX = Math.max(from.x, to.x);
  const endpointMinY = Math.min(from.y, to.y);
  const endpointMaxY = Math.max(from.y, to.y);
  const detour = opts.maxDetour ?? Number.POSITIVE_INFINITY;
  const corridorObstacles = usable.filter((r) =>
    r.x + r.width >= endpointMinX - detour && r.x <= endpointMaxX + detour &&
    r.y + r.height >= endpointMinY - detour && r.y <= endpointMaxY + detour);
  const minX = Math.max(endpointMinX - detour, Math.min(from.x, to.x, ...corridorObstacles.map((r) => r.x)));
  const maxX = Math.min(endpointMaxX + detour, Math.max(from.x, to.x, ...corridorObstacles.map((r) => r.x + r.width)));
  const minY = Math.max(endpointMinY - detour, Math.min(from.y, to.y, ...corridorObstacles.map((r) => r.y)));
  const maxY = Math.min(endpointMaxY + detour, Math.max(from.y, to.y, ...corridorObstacles.map((r) => r.y + r.height)));
  const clampX = (x: number) => opts.bounds
    ? Math.max(opts.bounds.x + clearance, Math.min(opts.bounds.x + opts.bounds.width - clearance, x))
    : x;
  const clampY = (y: number) => opts.bounds
    ? Math.max(opts.bounds.y + clearance, Math.min(opts.bounds.y + opts.bounds.height - clearance, y))
    : y;
  const corridorXs = opts.fromDirection === "right"
    ? [clampX(maxX + clearance)]
    : opts.fromDirection === "left"
      ? [clampX(minX - clearance)]
      : [clampX(minX - clearance), clampX(maxX + clearance)];
  for (const corridorX of opts.localOnly ? [] : corridorXs) {
    const mid = { x: corridorX, y: (from.y + to.y) / 2 };
    const joinSpan = Math.max(6, Math.min(24, Math.abs(to.y - from.y) * 0.18));
    const joinDirection = Math.sign(to.y - from.y) || 1;
    candidates.push([
      [from, { x: corridorX, y: from.y }, { x: corridorX, y: mid.y - joinDirection * joinSpan }, mid],
      [mid, { x: corridorX, y: mid.y + joinDirection * joinSpan }, { x: corridorX, y: to.y }, to],
    ]);
  }
  for (const corridorY of opts.localOnly
    ? []
    : [clampY(minY - clearance), clampY(maxY + clearance)]) {
    const mid = { x: (from.x + to.x) / 2, y: corridorY };
    const joinSpan = Math.max(6, Math.min(24, Math.abs(to.x - from.x) * 0.18));
    const joinDirection = Math.sign(to.x - from.x) || 1;
    candidates.push([
      [from, { x: from.x, y: corridorY }, { x: mid.x - joinDirection * joinSpan, y: corridorY }, mid],
      [mid, { x: mid.x + joinDirection * joinSpan, y: corridorY }, { x: to.x, y: corridorY }, to],
    ]);
  }
  if (!opts.localOnly) {
    candidates.push([opts.prefer === "vertical" ? horizontal : vertical]);
  }
  const normalHandle = Math.max(3, Math.min(30, Math.hypot(dx, dy) * 0.16));
  const constrained = candidates.map((curves) => {
    const next = curves.map((curve) => curve.map((point) => ({ ...point })) as Cubic);
    if (opts.fromNormal) {
      next[0][1] = { x: from.x + opts.fromNormal.x * normalHandle, y: from.y + opts.fromNormal.y * normalHandle };
    }
    if (opts.toNormal) {
      const last = next[next.length - 1];
      last[2] = { x: to.x + opts.toNormal.x * normalHandle, y: to.y + opts.toNormal.y * normalHandle };
    }
    return next;
  });
  const indexed = constrained.map((curves, candidateId) => ({ curves, candidateId }));
  const directionFiltered = indexed.filter(({ curves }) => {
    const firstControl = curves[0][1];
    if (opts.fromDirection === "right") return firstControl.x > from.x;
    if (opts.fromDirection === "left") return firstControl.x < from.x;
    return true;
  });
  const eligible = directionFiltered.length ? directionFiltered : indexed;
  const scored = eligible.map((candidate) => ({
    ...candidate,
    score: candidateScore(candidate.curves, usable, opts.bounds),
  })).sort((a, b) => a.score - b.score || a.candidateId - b.candidateId);
  const best = scored[0];
  const preferred = scored.find((candidate) => candidate.candidateId === opts.preferredCandidateId);
  const hysteresis = opts.routeHysteresis ?? Math.max(24, Math.hypot(dx, dy) * 0.2);
  // candidateScore 每个碰撞样本增加 100000；先比较碰撞等级，再允许小幅长度劣化。
  const sameCollisionBand = preferred && Math.floor(preferred.score / 100000) === Math.floor(best.score / 100000);
  const chosen = preferred && sameCollisionBand && preferred.score <= best.score + hysteresis ? preferred : best;
  return { path: asPath(chosen.curves), candidateId: chosen.candidateId, score: chosen.score };
}