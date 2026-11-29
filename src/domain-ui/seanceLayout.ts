export interface LayoutPoint {
  x: number;
  y: number;
}

/**
 * Places n candles on a circle of radius 0.38 * size centred at (size/2, size/2).
 * Point 0 is at the top; points run clockwise (screen coordinates, y down) at equal angles.
 * Returns [] when n is not an integer >= 1 or size is not a finite number > 0.
 */
export function seanceLayout(n: number, size: number): LayoutPoint[] {
  if (!Number.isInteger(n) || n < 1) return [];
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return [];
  const radius = 0.38 * size;
  const centre = size / 2;
  const points: LayoutPoint[] = [];
  for (let i = 0; i < n; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
    points.push({
      x: centre + radius * Math.cos(angle),
      y: centre + radius * Math.sin(angle),
    });
  }
  return points;
}
