export function nearest(
  centers: Array<{ name: string; x: number }>,
  x: number,
  limit = 64,
): { name: string; x: number } | null {
  let best: { name: string; x: number } | null = null;
  let dist = limit;
  for (const c of centers) {
    const d = Math.abs(c.x - x);
    if (d < dist) {
      best = c;
      dist = d;
    }
  }
  return best;
}
