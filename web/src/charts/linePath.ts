interface Point {
  x: number;
  y: number;
}

/**
 * An SVG path through the given points, broken wherever a point is missing rather than
 * interpolated across the gap.
 *
 * A point with gaps on both sides leaves no line at all, so `lonePoints` finds those for the
 * chart to mark with a dot. Without one the value would vanish while still stretching the scale.
 */
export function linePath(points: readonly (Point | null)[]): string {
  let d = '';
  points.forEach((p, i) => {
    if (p == null) return;
    const joined = points[i - 1] != null;
    d += `${joined ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  });
  return d;
}

/** The points no line reaches: present themselves, with a gap or an end on either side. */
export function lonePoints(points: readonly (Point | null)[]): Point[] {
  return points.filter(
    (p, i): p is Point => p != null && points[i - 1] == null && points[i + 1] == null,
  );
}

/** The area between the line and a level, closed separately on each side of a gap. */
export function areaPath(points: readonly (Point | null)[], level: number): string {
  let d = '';
  points.forEach((p, i) => {
    if (p == null) return;
    if (points[i - 1] == null) d += `M${p.x.toFixed(1)} ${level.toFixed(1)}`;
    d += `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    if (points[i + 1] == null) d += `L${p.x.toFixed(1)} ${level.toFixed(1)}Z`;
  });
  return d;
}
