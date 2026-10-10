export type Box = { x: number; y: number; width: number; height: number };
export type AnnotationLayoutInput = {
  id: string;
  target: Box;
  placement: "auto" | "top" | "right" | "bottom" | "left";
  manualOffset?: { x: number; y: number };
  cardSize?: { width: number; height: number };
};

export type AnnotationCardLayout = Box & { id: string };
export type Point = { x: number; y: number };
export type EdgeAnchor = { point: Point; normal: Point };

const CARD_W = 268;
const CARD_H = 116;
const GAP = 20;

/** Return the point where the ray from a box center toward `toward` exits the box. */
export function edgePointToward(box: Box, toward: Point): Point {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  let dx = toward.x - center.x;
  let dy = toward.y - center.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
    dx = 1;
    dy = 0;
  }
  const halfWidth = Math.max(0, box.width / 2);
  const halfHeight = Math.max(0, box.height / 2);
  const scaleX = dx === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(dx);
  const scaleY = dy === 0 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: center.x + dx * scale, y: center.y + dy * scale };
}

function insideRoundedRect(point: Point, box: Box, radius: number): boolean {
  const r = Math.max(0, Math.min(radius, box.width / 2, box.height / 2));
  const cx = Math.max(box.x + r, Math.min(box.x + box.width - r, point.x));
  const cy = Math.max(box.y + r, Math.min(box.y + box.height - r, point.y));
  return (point.x - cx) ** 2 + (point.y - cy) ** 2 <= r ** 2;
}

export function roundedRectAnchorToward(box: Box, radius: number, toward: Point): EdgeAnchor {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  let dx = toward.x - center.x;
  let dy = toward.y - center.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
    dx = 1;
    dy = 0;
  }
  let low = 0;
  let high = Math.hypot(box.width, box.height) / Math.hypot(dx, dy) + 1;
  for (let index = 0; index < 48; index += 1) {
    const mid = (low + high) / 2;
    const point = { x: center.x + dx * mid, y: center.y + dy * mid };
    if (insideRoundedRect(point, box, radius)) low = mid;
    else high = mid;
  }
  const point = { x: center.x + dx * low, y: center.y + dy * low };
  const r = Math.max(0, Math.min(radius, box.width / 2, box.height / 2));
  const cornerCenter = {
    x: Math.max(box.x + r, Math.min(box.x + box.width - r, point.x)),
    y: Math.max(box.y + r, Math.min(box.y + box.height - r, point.y)),
  };
  let nx = point.x - cornerCenter.x;
  let ny = point.y - cornerCenter.y;
  if (Math.hypot(nx, ny) < 1e-7) {
    const distances = [
      { value: Math.abs(point.x - box.x), normal: { x: -1, y: 0 } },
      { value: Math.abs(point.x - (box.x + box.width)), normal: { x: 1, y: 0 } },
      { value: Math.abs(point.y - box.y), normal: { x: 0, y: -1 } },
      { value: Math.abs(point.y - (box.y + box.height)), normal: { x: 0, y: 1 } },
    ].sort((a, b) => a.value - b.value);
    return { point, normal: distances[0].normal };
  }
  const length = Math.hypot(nx, ny);
  nx /= length;
  ny /= length;
  return { point, normal: { x: nx, y: ny } };
}

export function annotationEdgeEndpoints(card: Box, target: Box, cardRadius = 0, targetRadius = 0): { from: EdgeAnchor; to: EdgeAnchor } {
  const cardCenter = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
  const targetCenter = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const sameCenter = cardCenter.x === targetCenter.x && cardCenter.y === targetCenter.y;
  const cardToward = sameCenter ? { x: targetCenter.x + 1, y: targetCenter.y } : targetCenter;
  const targetToward = sameCenter ? { x: cardCenter.x - 1, y: cardCenter.y } : cardCenter;
  return {
    from: roundedRectAnchorToward(card, cardRadius, cardToward),
    to: roundedRectAnchorToward(target, targetRadius, targetToward),
  };
}

export function expandBox(box: Box, amount: number): Box {
  return {
    x: box.x - amount,
    y: box.y - amount,
    width: box.width + amount * 2,
    height: box.height + amount * 2,
  };
}

function overlapArea(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return w * h;
}

function clampBox(box: Box, bounds: Box): Box {
  return {
    ...box,
    x: Math.min(bounds.x + bounds.width - box.width, Math.max(bounds.x, box.x)),
    y: Math.min(bounds.y + bounds.height - box.height, Math.max(bounds.y, box.y)),
  };
}

function candidates(input: AnnotationLayoutInput): Box[] {
  const t = input.target;
  const cardWidth = input.cardSize?.width || CARD_W;
  const cardHeight = input.cardSize?.height || CARD_H;
  if (input.manualOffset) {
    return [{
      x: t.x + t.width / 2 + input.manualOffset.x,
      y: t.y + t.height / 2 + input.manualOffset.y,
      width: cardWidth,
      height: cardHeight,
    }];
  }
  const base: Record<"top" | "right" | "bottom" | "left", Box> = {
    right: { x: t.x + t.width + GAP, y: t.y + t.height / 2 - cardHeight / 2, width: cardWidth, height: cardHeight },
    left: { x: t.x - cardWidth - GAP, y: t.y + t.height / 2 - cardHeight / 2, width: cardWidth, height: cardHeight },
    top: { x: t.x + t.width / 2 - cardWidth / 2, y: t.y - cardHeight - GAP, width: cardWidth, height: cardHeight },
    bottom: { x: t.x + t.width / 2 - cardWidth / 2, y: t.y + t.height + GAP, width: cardWidth, height: cardHeight },
  };
  const first = input.placement === "auto" ? "right" : input.placement;
  const order = [first, ...(["right", "left", "bottom", "top"] as const).filter((p) => p !== first)];
  const out: Box[] = [];
  for (const placement of order) {
    const start = base[placement];
    out.push(start);
    for (const shift of [72, -72, 144, -144, 216, -216]) {
      out.push({
        ...start,
        x: start.x + (placement === "top" || placement === "bottom" ? shift : 0),
        y: start.y + (placement === "left" || placement === "right" ? shift : 0),
      });
    }
  }
  return out;
}

/** 手动卡片先占位；自动卡片再按冲突、遮挡目标和距离统一评分。 */
export function layoutAnnotationCards(
  inputs: AnnotationLayoutInput[],
  bounds: Box,
  obstacles: Box[] = [],
): AnnotationCardLayout[] {
  const ordered = [...inputs].sort((a, b) => Number(Boolean(b.manualOffset)) - Number(Boolean(a.manualOffset)));
  const placed: AnnotationCardLayout[] = [];
  for (const input of ordered) {
    let best: Box | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const raw of candidates(input)) {
      const box = clampBox(raw, bounds);
      const cardCollision = placed.reduce((sum, item) => sum + overlapArea(box, item), 0);
      const targetCollision = overlapArea(box, input.target);
      const obstacleCollision = obstacles.reduce((sum, item) => sum + overlapArea(box, item), 0);
      const distance = Math.hypot(
        box.x + box.width / 2 - (input.target.x + input.target.width / 2),
        box.y + box.height / 2 - (input.target.y + input.target.height / 2),
      );
      const score = cardCollision * 1000 + targetCollision * 800 + obstacleCollision * 20 + distance;
      if (score < bestScore) {
        bestScore = score;
        best = box;
      }
    }
    if (best) placed.push({ id: input.id, ...best });
  }
  return placed;
}
