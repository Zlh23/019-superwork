/** Convert a screen-space vector into SVG parent coordinates (no translation). */
export function screenDeltaToLocal(
  dx: number,
  dy: number,
  matrix: { a: number; b: number; c: number; d: number } | null,
): { dx: number; dy: number } {
  if (!matrix) return { dx, dy };
  const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return { dx, dy };
  return {
    dx: (matrix.d * dx - matrix.c * dy) / determinant,
    dy: (matrix.a * dy - matrix.b * dx) / determinant,
  };
}
